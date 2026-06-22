const Equipement = require('../models/Equipement');
const logger     = require('../config/logger');

// GET /api/equipements  — liste avec filtres
exports.getAll = async (req, res) => {
  try {
    const { site, statut, criticite, search, page = 1, limit = 20 } = req.query;
    const filter = { actif: true };
    if (site)      filter['localisation.site'] = site;
    if (statut)    filter.statut               = statut;
    if (criticite) filter.criticite            = criticite;
    if (search)    filter.$or = [
      { nom:  { $regex: search, $options: 'i' } },
      { code: { $regex: search, $options: 'i' } },
    ];

    const [data, total] = await Promise.all([
      Equipement.find(filter)
        .select('-historique -documents')   // allège la réponse liste
        .skip((page - 1) * limit)
        .limit(+limit)
        .sort({ criticite: 1, nom: 1 }),
      Equipement.countDocuments(filter),
    ]);

    return res.json({ data, pagination: { page: +page, limit: +limit, total } });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

// GET /api/equipements/:id  — fiche complète
exports.getById = async (req, res) => {
  try {
    const eq = await Equipement.findById(req.params.id)
      .populate('historique.technicien', 'nom prenom');
    if (!eq) return res.status(404).json({ error: 'Équipement introuvable' });

    // Calcul VNC à la volée
    const vnc = eq.calculerVNC();
    return res.json({ ...eq.toObject(), valeurNetteComptable: vnc });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

// POST /api/equipements
exports.create = async (req, res) => {
  try {
    const eq = await Equipement.create({ ...req.body });
    logger.info('Équipement créé', { code: eq.code, userId: req.user?.id });
    return res.status(201).json(eq);
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ error: 'Code déjà utilisé' });
    return res.status(400).json({ error: err.message });
  }
};

// PUT /api/equipements/:id
exports.update = async (req, res) => {
  try {
    const eq = await Equipement.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
    if (!eq) return res.status(404).json({ error: 'Équipement introuvable' });
    return res.json(eq);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
};

// PATCH /api/equipements/:id/statut
exports.updateStatut = async (req, res) => {
  try {
    const { statut, commentaire } = req.body;
    const eq = await Equipement.findByIdAndUpdate(
      req.params.id,
      { statut, $push: { historique: { type: 'curative', description: commentaire, date: new Date() } } },
      { new: true }
    );
    if (!eq) return res.status(404).json({ error: 'Équipement introuvable' });
    logger.info('Statut équipement mis à jour', { code: eq.code, statut });
    return res.json(eq);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

// GET /api/equipements/:id/indicateurs — MTBF, MTTR, Disponibilité (CDC §3.4)
exports.getIndicateurs = async (req, res) => {
  try {
    const OrdreTravail = require('../models/OrdreTravail');
    const { dateDebut, dateFin } = req.query;
    const filter = {
      equipement: req.params.id,
      type: 'curative',
      statut: 'cloture',
    };
    if (dateDebut) filter.dateDebut = { $gte: new Date(dateDebut) };
    if (dateFin)   filter.dateFin   = { ...(filter.dateFin||{}), $lte: new Date(dateFin) };

    const pannes = await OrdreTravail.find(filter).select('dateDebut dateFin techniciens');

    const nbPannes = pannes.length;
    if (nbPannes === 0) return res.json({ mtbf: null, mttr: null, disponibilite: 100, nbPannes: 0 });

    // MTTR = durée moyenne réparation (heures)
    const durees = pannes
      .filter(p => p.dateDebut && p.dateFin)
      .map(p => (p.dateFin - p.dateDebut) / 3600000);
    const mttr = durees.length ? durees.reduce((a, b) => a + b, 0) / durees.length : 0;

    // MTBF = (période totale - temps total réparation) / nb pannes
    const periodHeures = dateDebut && dateFin
      ? (new Date(dateFin) - new Date(dateDebut)) / 3600000
      : 720; // 30 jours par défaut
    const tempsArret = durees.reduce((a, b) => a + b, 0);
    const mtbf       = nbPannes > 0 ? (periodHeures - tempsArret) / nbPannes : periodHeures;

    // Disponibilité = (période - temps arrêt) / période * 100
    const disponibilite = ((periodHeures - tempsArret) / periodHeures * 100).toFixed(1);

    // Sauvegarder indicateurs dans l'équipement
    await Equipement.findByIdAndUpdate(req.params.id, {
      'indicateurs.mtbf': Math.round(mtbf),
      'indicateurs.mttr': Math.round(mttr * 10) / 10,
      'indicateurs.disponibilite': parseFloat(disponibilite),
      'indicateurs.nbPannes': nbPannes,
    });

    return res.json({ mtbf: Math.round(mtbf), mttr: Math.round(mttr * 10) / 10, disponibilite: parseFloat(disponibilite), nbPannes });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

// POST /api/equipements/:id/documents
exports.addDocument = async (req, res) => {
  try {
    const { nom, type, url } = req.body;
    const eq = await Equipement.findByIdAndUpdate(
      req.params.id,
      { $push: { documents: { nom, type, url } } },
      { new: true }
    );
    return res.json(eq);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};
