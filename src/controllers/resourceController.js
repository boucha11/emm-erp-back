/**
 * Controllers complets :
 * - Pièces détachées (CDC §3.1)
 * - Plans de maintenance (CDC §3.1)
 * - FMEA / Analyse pannes (CDC §3.4)
 * - Utilisateurs / RBAC (CDC §7.2)
 */
const Utilisateur  = require('../models/Utilisateur');
const Equipement   = require('../models/Equipement');
const OrdreTravail = require('../models/OrdreTravail');
const { PieceDetachee, PlanMaintenance, AuditTrail } = require('../models/gmaoModels');
const logger = require('../config/logger');

// ══════════════════════════════════════════════════
//  PIÈCES DÉTACHÉES   (CDC §3.1)
// ══════════════════════════════════════════════════

exports.getAllPieces = async (req, res) => {
  try {
    const { alerte, categorie, search, page = 1, limit = 30 } = req.query;
    const filter = {};
    if (alerte === 'true') filter.$expr = { $lte: ['$stockActuel', '$stockMinimum'] };
    if (categorie)         filter.categorie = categorie;
    if (search)            filter.$or = [
      { nom:       { $regex: search, $options: 'i' } },
      { reference: { $regex: search, $options: 'i' } },
    ];

    const [data, total] = await Promise.all([
      PieceDetachee.find(filter)
        .populate('equipementsCompatibles', 'code nom')
        .skip((page - 1) * limit).limit(+limit)
        .sort({ reference: 1 }),
      PieceDetachee.countDocuments(filter),
    ]);

    // Ajouter flag alerte
    const enriched = data.map(p => ({
      ...p.toObject(),
      enAlerte:    p.stockActuel <= p.stockMinimum,
      valeurStock: +(p.stockActuel * p.prixUnitaire).toFixed(2),
    }));

    return res.json({ data: enriched, pagination: { page: +page, limit: +limit, total } });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

exports.getPieceById = async (req, res) => {
  try {
    const piece = await PieceDetachee.findById(req.params.id)
      .populate('equipementsCompatibles', 'code nom statut');
    if (!piece) return res.status(404).json({ error: 'Pièce introuvable' });
    return res.json(piece);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

exports.createPiece = async (req, res) => {
  try {
    const piece = await PieceDetachee.create(req.body);
    logger.info('Pièce créée', { ref: piece.reference, userId: req.user.id });
    return res.status(201).json(piece);
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ error: 'Référence déjà utilisée' });
    return res.status(400).json({ error: err.message });
  }
};

exports.updatePiece = async (req, res) => {
  try {
    const piece = await PieceDetachee.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
    if (!piece) return res.status(404).json({ error: 'Pièce introuvable' });
    return res.json(piece);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
};

// PATCH /api/pieces-detachees/:id/mouvement  — Entrée/Sortie stock
exports.mouvementStock = async (req, res) => {
  try {
    const { mouvement, quantite, motif, otId } = req.body;
    if (!['entree','sortie','inventaire'].includes(mouvement)) {
      return res.status(400).json({ error: 'Mouvement invalide (entree|sortie|inventaire)' });
    }
    const piece = await PieceDetachee.findById(req.params.id);
    if (!piece) return res.status(404).json({ error: 'Pièce introuvable' });

    const avant = piece.stockActuel;
    if (mouvement === 'entree')     piece.stockActuel += quantite;
    else if (mouvement === 'sortie') piece.stockActuel  = Math.max(0, piece.stockActuel - quantite);
    else                             piece.stockActuel  = quantite; // inventaire = remise à niveau

    await piece.save();

    logger.info('Mouvement stock', { ref: piece.reference, mouvement, avant, apres: piece.stockActuel });
    return res.json({
      piece,
      mouvement: { type: mouvement, quantite, avant, apres: piece.stockActuel, motif, otId },
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

// GET /api/pieces-detachees/alertes-stock  — Pièces sous seuil minimum
exports.getAlertesStock = async (req, res) => {
  try {
    const pieces = await PieceDetachee.find({
      $expr: { $lte: ['$stockActuel', '$stockMinimum'] },
      actif: true,
    }).sort({ stockActuel: 1 });

    return res.json({
      total: pieces.length,
      pieces: pieces.map(p => ({
        id: p._id, reference: p.reference, nom: p.nom,
        stockActuel: p.stockActuel, stockMinimum: p.stockMinimum,
        manque: p.stockMinimum - p.stockActuel,
        fournisseur: p.fournisseur, delaiLivraison: p.delaiLivraison,
      })),
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

// ══════════════════════════════════════════════════
//  PLANS DE MAINTENANCE   (CDC §3.1)
// ══════════════════════════════════════════════════

exports.getAllPlans = async (req, res) => {
  try {
    const { equipementId, type, actif = 'true' } = req.query;
    const filter = { actif: actif === 'true' };
    if (equipementId) filter.equipement = equipementId;
    if (type)         filter.type       = type;

    const plans = await PlanMaintenance.find(filter)
      .populate('equipement', 'code nom criticite statut')
      .populate('operations.piecesNecessaires.piece', 'reference nom stockActuel')
      .sort({ dateProchainOT: 1 });

    // Enrichir avec compliance KPI (CDC §6.2 – objectif > 90%)
    return res.json(plans.map(p => ({
      ...p.toObject(),
      urgence: p.dateProchainOT && p.dateProchainOT < new Date(Date.now() + 3 * 86400000),
    })));
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

exports.getPlanById = async (req, res) => {
  try {
    const plan = await PlanMaintenance.findById(req.params.id)
      .populate('equipement')
      .populate('operations.piecesNecessaires.piece');
    if (!plan) return res.status(404).json({ error: 'Plan introuvable' });
    return res.json(plan);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

exports.createPlan = async (req, res) => {
  try {
    // Calculer dateProchainOT depuis aujourd'hui
    const plan = new PlanMaintenance(req.body);
    const facteurs = { heures: 3600000, jours: 86400000, semaines: 604800000, mois: 2592000000, cycles: 86400000 };
    plan.dateProchainOT = new Date(Date.now() + plan.frequence.valeur * (facteurs[plan.frequence.unite] || 86400000));
    await plan.save();
    logger.info('Plan maintenance créé', { id: plan._id, userId: req.user.id });
    return res.status(201).json(plan);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
};

exports.updatePlan = async (req, res) => {
  try {
    const plan = await PlanMaintenance.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
    if (!plan) return res.status(404).json({ error: 'Plan introuvable' });
    return res.json(plan);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
};

// POST /api/plans-maintenance/:id/generer-ot  — Génération automatique OT
exports.genererOT = async (req, res) => {
  try {
    const plan = await PlanMaintenance.findById(req.params.id).populate('equipement');
    if (!plan) return res.status(404).json({ error: 'Plan introuvable' });

    const ot = await OrdreTravail.create({
      equipement: plan.equipement._id,
      type: 'preventive',
      titre: `[AUTO] ${plan.nom} — ${plan.equipement.code}`,
      description: `Généré automatiquement depuis le plan de maintenance "${plan.nom}". ${plan.operations.length} opération(s) à réaliser.`,
      priorite: 'normale',
      statut: 'planifie',
      datePrevisionnelle: plan.dateProchainOT,
      dateLimite: new Date(plan.dateProchainOT.getTime() + 3 * 86400000),
    });

    // Mettre à jour dates du plan
    const facteurs = { heures: 3600000, jours: 86400000, semaines: 604800000, mois: 2592000000, cycles: 86400000 };
    plan.dateDernierOT  = new Date();
    plan.dateProchainOT = new Date(Date.now() + plan.frequence.valeur * (facteurs[plan.frequence.unite] || 86400000));
    await plan.save();

    logger.info('OT préventif généré', { numero: ot.numero, plan: plan.nom });
    return res.status(201).json({ ot, plan });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

// GET /api/plans-maintenance/compliance  — KPI compliance (CDC §6.2)
exports.getCompliance = async (req, res) => {
  try {
    const { mois, annee } = req.query;
    const m = parseInt(mois) || new Date().getMonth() + 1;
    const y = parseInt(annee) || new Date().getFullYear();
    const debut = new Date(y, m - 1, 1);
    const fin   = new Date(y, m, 0);

    const [planifies, realises] = await Promise.all([
      PlanMaintenance.countDocuments({ actif: true, dateProchainOT: { $gte: debut, $lte: fin } }),
      OrdreTravail.countDocuments({ type: 'preventive', statut: 'cloture', dateFin: { $gte: debut, $lte: fin } }),
    ]);

    const compliance = planifies > 0 ? +((realises / planifies) * 100).toFixed(1) : 100;
    return res.json({ mois: m, annee: y, planifies, realises, compliance, objectif: 90 });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

// ══════════════════════════════════════════════════
//  FMEA & ANALYSE PANNES   (CDC §3.4)
// ══════════════════════════════════════════════════

// GET /api/fmea/mtbf-mttr  — Indicateurs MTBF/MTTR par équipement
exports.getMTBF = async (req, res) => {
  try {
    const { limite = 20 } = req.query;

    const stats = await OrdreTravail.aggregate([
      { $match: { type: 'curative', statut: 'cloture', dateDebut: { $exists: true }, dateFin: { $exists: true } } },
      {
        $group: {
          _id: '$equipement',
          nbPannes:   { $sum: 1 },
          dureeTotal: { $sum: { $divide: [{ $subtract: ['$dateFin', '$dateDebut'] }, 3600000] } },
          coutTotal:  { $sum: '$coutTotal' },
          derniereDate: { $max: '$dateFin' },
        }
      },
      { $sort: { nbPannes: -1 } },
      { $limit: +limite },
      { $lookup: { from: 'equipements', localField: '_id', foreignField: '_id', as: 'equip' } },
      { $unwind: '$equip' },
      {
        $project: {
          equipement:   '$equip.nom',
          code:         '$equip.code',
          criticite:    '$equip.criticite',
          nbPannes:     1,
          mttr:         { $round: [{ $divide: ['$dureeTotal', '$nbPannes'] }, 1] },
          coutTotal:    { $round: ['$coutTotal', 0] },
          derniereDate: 1,
        }
      }
    ]);

    // Récupérer MTBF stocké sur chaque équipement
    const result = await Promise.all(stats.map(async (s) => {
      const eq = await Equipement.findById(s._id).select('indicateurs');
      return { ...s, mtbf: eq?.indicateurs?.mtbf || 0, disponibilite: eq?.indicateurs?.disponibilite || 100 };
    }));

    return res.json({ data: result, total: result.length });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

// GET /api/fmea/pareto  — Pareto 80/20 pannes (CDC §3.4)
exports.getPareto = async (req, res) => {
  try {
    const { dateDebut, dateFin } = req.query;
    const match = { type: 'curative' };
    if (dateDebut) match.createdAt = { $gte: new Date(dateDebut) };
    if (dateFin)   match.createdAt = { ...(match.createdAt||{}), $lte: new Date(dateFin) };

    const pareto = await OrdreTravail.aggregate([
      { $match: match },
      { $group: { _id: '$equipement', pannes: { $sum: 1 }, coutTotal: { $sum: '$coutTotal' } } },
      { $sort: { pannes: -1 } },
      { $lookup: { from: 'equipements', localField: '_id', foreignField: '_id', as: 'eq' } },
      { $unwind: '$eq' },
      { $project: { nom: '$eq.nom', code: '$eq.code', pannes: 1, coutTotal: 1 } },
    ]);

    const total = pareto.reduce((s, p) => s + p.pannes, 0);
    let cumul = 0;
    const result = pareto.map(p => {
      cumul += p.pannes;
      return { ...p, pct: +((p.pannes / total) * 100).toFixed(1), pctCumul: +((cumul / total) * 100).toFixed(1) };
    });

    // Trouver le seuil Pareto 80%
    const seuil80 = result.findIndex(p => p.pctCumul >= 80) + 1;

    return res.json({ pareto: result, total, seuil80pct: seuil80, message: `${seuil80} équipements génèrent 80% des pannes` });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

// GET /api/fmea/tendances  — Tendances pannes dans le temps
exports.getTendances = async (req, res) => {
  try {
    const { mois = 6 } = req.query;
    const debut = new Date(Date.now() - +mois * 30 * 86400000);

    const tendances = await OrdreTravail.aggregate([
      { $match: { type: 'curative', createdAt: { $gte: debut } } },
      {
        $group: {
          _id: { mois: { $month: '$createdAt' }, annee: { $year: '$createdAt' } },
          pannes:    { $sum: 1 },
          coutTotal: { $sum: '$coutTotal' },
          mttrMoy:   { $avg: { $divide: [{ $subtract: ['$dateFin', '$dateDebut'] }, 3600000] } },
        }
      },
      { $sort: { '_id.annee': 1, '_id.mois': 1 } },
    ]);

    return res.json(tendances.map(t => ({
      periode: `${t._id.mois}/${t._id.annee}`,
      pannes:  t.pannes,
      cout:    Math.round(t.coutTotal),
      mttr:    t.mttrMoy ? +t.mttrMoy.toFixed(1) : 0,
    })));
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

// ══════════════════════════════════════════════════
//  UTILISATEURS / RBAC   (CDC §7.2)
// ══════════════════════════════════════════════════

exports.getAllUtilisateurs = async (req, res) => {
  try {
    const users = await Utilisateur.find({}).sort({ nom: 1 });
    return res.json(users);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

exports.getUtilisateurById = async (req, res) => {
  try {
    const user = await Utilisateur.findById(req.params.id);
    if (!user) return res.status(404).json({ error: 'Utilisateur introuvable' });
    return res.json(user);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

exports.createUtilisateur = async (req, res) => {
  try {
    const user = await Utilisateur.create(req.body);
    logger.info('Utilisateur créé', { email: user.email, role: user.role, adminId: req.user.id });
    return res.status(201).json(user);
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ error: 'Email déjà utilisé' });
    return res.status(400).json({ error: err.message });
  }
};

exports.updateUtilisateur = async (req, res) => {
  try {
    const { password, ...updates } = req.body; // empêcher reset pwd ici
    const user = await Utilisateur.findByIdAndUpdate(req.params.id, updates, { new: true, runValidators: true });
    if (!user) return res.status(404).json({ error: 'Utilisateur introuvable' });
    return res.json(user);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
};

exports.toggleActif = async (req, res) => {
  try {
    const user = await Utilisateur.findById(req.params.id);
    if (!user) return res.status(404).json({ error: 'Utilisateur introuvable' });
    user.actif = !user.actif;
    await user.save();
    logger.info('Utilisateur activé/désactivé', { email: user.email, actif: user.actif, adminId: req.user.id });
    return res.json({ message: `Compte ${user.actif ? 'activé' : 'désactivé'}`, user });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

exports.resetPassword = async (req, res) => {
  try {
    const { newPassword } = req.body;
    if (!newPassword || newPassword.length < 8) return res.status(400).json({ error: 'Mot de passe trop court (min 8)' });
    const user = await Utilisateur.findById(req.params.id);
    if (!user) return res.status(404).json({ error: 'Utilisateur introuvable' });
    user.password = newPassword;
    await user.save();
    logger.info('Password reset', { userId: req.params.id, adminId: req.user.id });
    return res.json({ message: 'Mot de passe réinitialisé' });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

// GET /api/utilisateurs/techniciens-disponibles  — Pour affectation OT
exports.getTechniciensDisponibles = async (req, res) => {
  try {
    const { competence, date } = req.query;
    const filter = { role: 'technicien_maintenance', actif: true, disponible: true };
    if (competence) filter.competences = competence;

    const techniciens = await Utilisateur.find(filter).select('nom prenom competences certifications disponible');

    // Vérifier charge du technicien à la date donnée
    const result = await Promise.all(techniciens.map(async (t) => {
      const otEnCours = await OrdreTravail.countDocuments({
        'techniciens.technicien': t._id,
        statut: { $in: ['planifie','en_cours'] },
        ...(date ? { datePrevisionnelle: { $eq: new Date(date) } } : {}),
      });
      return { ...t.toObject(), nbOTEnCours: otEnCours, disponibleDate: otEnCours < 3 };
    }));

    return res.json(result);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

// GET /api/audit-trail  — Journal audit (CDC §7.2)
exports.getAuditTrail = async (req, res) => {
  try {
    const { userId, resource, action, page = 1, limit = 50 } = req.query;
    const filter = {};
    if (userId)   filter.userId   = userId;
    if (resource) filter.resource = resource;
    if (action)   filter.action   = action;

    const [data, total] = await Promise.all([
      AuditTrail.find(filter)
        .populate('userId', 'nom prenom email role')
        .skip((page - 1) * limit).limit(+limit)
        .sort({ timestamp: -1 }),
      AuditTrail.countDocuments(filter),
    ]);

    return res.json({ data, pagination: { page: +page, limit: +limit, total } });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};
