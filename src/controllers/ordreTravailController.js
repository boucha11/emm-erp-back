const OrdreTravail = require('../models/OrdreTravail');
const Equipement   = require('../models/Equipement');
const { PieceDetachee } = require('../models/gmaoModels');
const logger       = require('../config/logger');

// GET /api/ordres-travail
exports.getAll = async (req, res) => {
  try {
    const { statut, type, priorite, technicienId, page = 1, limit = 20 } = req.query;
    const filter = {};
    if (statut)      filter.statut     = statut;
    if (type)        filter.type       = type;
    if (priorite)    filter.priorite   = priorite;
    if (technicienId) filter['techniciens.technicien'] = technicienId;

    const [data, total] = await Promise.all([
      OrdreTravail.find(filter)
        .populate('equipement', 'code nom localisation criticite statut')
        .populate('techniciens.technicien', 'nom prenom')
        .populate('createdBy', 'nom prenom')
        .skip((page - 1) * limit)
        .limit(+limit)
        .sort({ priorite: -1, dateLimite: 1 }),
      OrdreTravail.countDocuments(filter),
    ]);

    return res.json({ data, pagination: { page: +page, limit: +limit, total } });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

// GET /api/ordres-travail/:id
exports.getById = async (req, res) => {
  try {
    const ot = await OrdreTravail.findById(req.params.id)
      .populate('equipement')
      .populate('techniciens.technicien', 'nom prenom competences')
      .populate('piecesConsommees.pieceId', 'reference nom prixUnitaire')
      .populate('compteRendu.technicienSignature', 'nom prenom')
      .populate('createdBy', 'nom prenom');
    if (!ot) return res.status(404).json({ error: 'OT introuvable' });
    return res.json(ot);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

// POST /api/ordres-travail  — Créer un OT
exports.create = async (req, res) => {
  try {
    const ot = await OrdreTravail.create({ ...req.body, createdBy: req.user.id });

    // Mettre à jour statut équipement si OT curatif urgent
    if (ot.type === 'curative' && ot.priorite === 'urgente') {
      await Equipement.findByIdAndUpdate(ot.equipement, { statut: 'en_panne' });
    }

    logger.info('OT créé', { numero: ot.numero, type: ot.type, userId: req.user.id });
    return res.status(201).json(await ot.populate('equipement', 'code nom'));
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
};

// PATCH /api/ordres-travail/:id/statut  — Workflow validation (CDC §3.3)
exports.updateStatut = async (req, res) => {
  try {
    const { statut, etapeValidation, commentaire } = req.body;
    const ot = await OrdreTravail.findById(req.params.id);
    if (!ot) return res.status(404).json({ error: 'OT introuvable' });

    ot.statut          = statut          || ot.statut;
    ot.etapeValidation = etapeValidation || ot.etapeValidation;
    if (statut === 'en_cours' && !ot.dateDebut) ot.dateDebut = new Date();
    await ot.save();

    logger.info('OT statut mis à jour', { numero: ot.numero, statut, userId: req.user.id });
    return res.json(ot);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

// POST /api/ordres-travail/:id/cloture  — Clôturer un OT avec compte-rendu (CDC §3.3)
exports.cloturer = async (req, res) => {
  try {
    const { compteRendu, piecesConsommees, heuresReelles, coutMainOeuvre } = req.body;
    const ot = await OrdreTravail.findById(req.params.id);
    if (!ot) return res.status(404).json({ error: 'OT introuvable' });
    if (ot.statut === 'cloture') return res.status(400).json({ error: 'OT déjà clôturé' });

    ot.statut     = 'cloture';
    ot.dateFin    = new Date();
    ot.compteRendu = { ...compteRendu, technicienSignature: req.user.id, dateSignature: new Date() };
    ot.coutMainOeuvre = coutMainOeuvre || 0;

    // Consommation pièces + déstockage (CDC §3.1)
    let coutPieces = 0;
    for (const pc of (piecesConsommees || [])) {
      const piece = await PieceDetachee.findById(pc.pieceId);
      if (piece) {
        piece.stockActuel = Math.max(0, piece.stockActuel - pc.quantite);
        await piece.save();
        coutPieces += pc.quantite * (piece.prixUnitaire || 0);
        ot.piecesConsommees.push({ ...pc, coutUnitaire: piece.prixUnitaire });
      }
    }
    ot.coutPieces = coutPieces;

    // Mettre à jour heures réelles techniciens
    if (heuresReelles) {
      ot.techniciens = ot.techniciens.map((t, i) => ({
        ...t.toObject(),
        heuresReelles: heuresReelles[i] || t.heuresEstimees,
      }));
    }

    await ot.save();

    // Remettre équipement en service
    await Equipement.findByIdAndUpdate(ot.equipement, { statut: 'en_service' });

    // Ajouter à l'historique équipement
    await Equipement.findByIdAndUpdate(ot.equipement, {
      $push: {
        historique: {
          otId: ot._id,
          type: ot.type,
          description: compteRendu?.actionsRealisees,
          duree: Math.round((ot.dateFin - ot.dateDebut) / 60000),
          date: new Date(),
          technicien: req.user.id,
        }
      }
    });

    logger.info('OT clôturé', { numero: ot.numero, coutTotal: ot.coutTotal });
    return res.json(ot);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

// GET /api/ordres-travail/kpis  — KPIs GMAO (CDC §6.2)
exports.getKPIs = async (req, res) => {
  try {
    const { dateDebut, dateFin } = req.query;
    const debut = dateDebut ? new Date(dateDebut) : new Date(Date.now() - 30 * 24 * 3600000);
    const fin   = dateFin   ? new Date(dateFin)   : new Date();

    const [total, parStatut, parType, retards, mttr] = await Promise.all([
      OrdreTravail.countDocuments({ createdAt: { $gte: debut, $lte: fin } }),

      OrdreTravail.aggregate([
        { $match: { createdAt: { $gte: debut, $lte: fin } } },
        { $group: { _id: '$statut', count: { $sum: 1 } } },
      ]),

      OrdreTravail.aggregate([
        { $match: { createdAt: { $gte: debut, $lte: fin } } },
        { $group: { _id: '$type', count: { $sum: 1 } } },
      ]),

      // Taux retard OT (CDC §6.2 – objectif < 10%)
      OrdreTravail.countDocuments({
        dateLimite: { $lt: new Date() },
        statut: { $nin: ['cloture', 'annule'] },
      }),

      // MTTR moyen (CDC §6.2 – objectif < 4h)
      OrdreTravail.aggregate([
        { $match: { statut: 'cloture', type: 'curative', dateDebut: { $exists: true }, dateFin: { $exists: true } } },
        { $project: { dureeH: { $divide: [{ $subtract: ['$dateFin', '$dateDebut'] }, 3600000] } } },
        { $group: { _id: null, mttrMoyen: { $avg: '$dureeH' }, count: { $sum: 1 } } },
      ]),
    ]);

    return res.json({
      total,
      parStatut: Object.fromEntries(parStatut.map(s => [s._id, s.count])),
      parType:   Object.fromEntries(parType.map(t => [t._id, t.count])),
      tauxRetard: total > 0 ? +((retards / total) * 100).toFixed(1) : 0,
      objectifTauxRetard: 10,                     // CDC §6.2
      mttrMoyen: mttr[0]?.mttrMoyen?.toFixed(1) || 0,
      objectifMTTR: 4,                             // CDC §6.2 < 4h
      periode: { debut, fin },
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

// GET /api/ordres-travail/pareto  — Pareto pannes (CDC §3.4)
exports.getPareto = async (req, res) => {
  try {
    const pareto = await OrdreTravail.aggregate([
      { $match: { type: 'curative', statut: 'cloture' } },
      { $group: { _id: '$equipement', count: { $sum: 1 }, coutTotal: { $sum: '$coutTotal' } } },
      { $sort: { count: -1 } },
      { $limit: 20 },
      { $lookup: { from: 'equipements', localField: '_id', foreignField: '_id', as: 'eq' } },
      { $unwind: '$eq' },
      { $project: { equipement: '$eq.nom', code: '$eq.code', count: 1, coutTotal: 1 } },
    ]);

    const totalPannes = pareto.reduce((a, p) => a + p.count, 0);
    let cumulPct = 0;
    const result = pareto.map(p => {
      cumulPct += (p.count / totalPannes) * 100;
      return { ...p, pctCumule: +cumulPct.toFixed(1) };
    });

    return res.json({ pareto: result, totalPannes });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};
