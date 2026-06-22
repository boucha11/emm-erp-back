const { CapteurIoT, PlanMaintenance } = require('../models/gmaoModels');
const Equipement   = require('../models/Equipement');
const OrdreTravail = require('../models/OrdreTravail');
const logger       = require('../config/logger');

// ──────────────────────────────────────────────
//  SERVICE IoT — Traitement des mesures capteurs
//  CDC §4.4 – MQTT + détection anomalies
// ──────────────────────────────────────────────

// Calcul niveau alerte selon seuils de l'équipement
const calculerNiveauAlerte = (valeur, seuils, equipement) => {
  const capCfg = equipement.capteursIoT?.find(c => c.type === typeCapteur);
  if (!capCfg) return 0;
  if (valeur >= capCfg.seuils?.critique) return 3;
  if (valeur >= capCfg.seuils?.warning)  return 2;
  return 0;
};

// POST /api/iot/mesure  — Reçoit une mesure capteur (depuis MQTT ou API)
exports.receiverMesure = async (req, res) => {
  try {
    const { machineCode, typeCapteur, valeur, unite, timestamp } = req.body;

    const equipement = await Equipement.findOne({ code: machineCode, actif: true });
    if (!equipement) return res.status(404).json({ error: `Machine ${machineCode} introuvable` });

    // Trouver la config capteur pour ce type
    const capCfg = equipement.capteursIoT?.find(c => c.type === typeCapteur);
    let niveauAlerte = 0;
    let anomalieDetectee = false;

    if (capCfg?.seuils) {
      if (valeur >= capCfg.seuils.critique) {
        niveauAlerte    = 3;
        anomalieDetectee = true;
      } else if (valeur >= capCfg.seuils.warning) {
        niveauAlerte    = 2;
        anomalieDetectee = true;
      }
    }

    const mesure = await CapteurIoT.create({
      equipement:      equipement._id,
      machineCode,
      typeCapteur,
      valeur,
      unite,
      timestamp:       timestamp ? new Date(timestamp) : new Date(),
      niveauAlerte,
      anomalieDetectee,
    });

    // ── Gérer les alertes (CDC §4.4 – Flux d'alerte)
    if (niveauAlerte === 3) {
      // Niveau 3 URGENCE → créer OT urgent automatiquement
      const otExistant = await OrdreTravail.findOne({
        equipement: equipement._id,
        statut: { $nin: ['cloture','annule'] },
        type: 'curative',
        priorite: 'urgente',
        createdAt: { $gte: new Date(Date.now() - 3600000) }, // Pas en doublon dans la dernière heure
      });

      if (!otExistant) {
        await OrdreTravail.create({
          equipement: equipement._id,
          type: 'curative',
          titre: `[ALERTE IOT] ${typeCapteur.toUpperCase()} anormal — ${machineCode}`,
          description: `Valeur mesurée: ${valeur} ${unite} (seuil critique dépassé). Créé automatiquement par le système IoT.`,
          priorite: 'urgente',
          statut: 'nouveau',
          machineArretee: true,
        });

        await Equipement.findByIdAndUpdate(equipement._id, { statut: 'en_panne' });
        logger.warn('OT urgent créé automatiquement', { machineCode, typeCapteur, valeur });
      }
    } else if (niveauAlerte === 2) {
      // Niveau 2 ATTENTION → créer OT préventif planifié
      const otExistant = await OrdreTravail.findOne({
        equipement: equipement._id,
        statut: { $nin: ['cloture','annule'] },
        type: 'conditionnelle',
        createdAt: { $gte: new Date(Date.now() - 86400000) }, // Pas en doublon dans les 24h
      });

      if (!otExistant) {
        await OrdreTravail.create({
          equipement: equipement._id,
          type: 'conditionnelle',
          titre: `[SURVEILLANCE] ${typeCapteur} élevé — ${machineCode}`,
          description: `Valeur: ${valeur} ${unite}. Inspection recommandée sous 48h.`,
          priorite: 'haute',
          statut: 'nouveau',
          datePrevisionnelle: new Date(Date.now() + 48 * 3600000),
        });
        logger.info('OT conditionnel créé', { machineCode, typeCapteur, valeur });
      }
    }

    return res.status(201).json({ mesure, niveauAlerte, anomalieDetectee });
  } catch (err) {
    logger.error('IoT mesure error', { err: err.message });
    return res.status(500).json({ error: err.message });
  }
};

// GET /api/iot/historique/:machineCode  — Historique capteurs
exports.getHistorique = async (req, res) => {
  try {
    const { machineCode } = req.params;
    const { typeCapteur, heures = 24, limit = 200 } = req.query;
    const filter = {
      machineCode,
      timestamp: { $gte: new Date(Date.now() - heures * 3600000) },
    };
    if (typeCapteur) filter.typeCapteur = typeCapteur;

    const data = await CapteurIoT.find(filter)
      .sort({ timestamp: -1 })
      .limit(+limit)
      .select('-_id machineCode typeCapteur valeur unite niveauAlerte timestamp anomalieDetectee');

    return res.json({ machineCode, data });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

// GET /api/iot/alertes  — Alertes actives
exports.getAlertes = async (req, res) => {
  try {
    const { niveau } = req.query;
    const filter = { niveauAlerte: { $gte: niveau ? +niveau : 1 }, timestamp: { $gte: new Date(Date.now() - 3600000) } };

    const alertes = await CapteurIoT.find(filter)
      .populate('equipement', 'code nom localisation criticite')
      .sort({ niveauAlerte: -1, timestamp: -1 })
      .limit(50);

    return res.json(alertes);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

// ──────────────────────────────────────────────
//  DASHBOARD GMAO  (CDC §6.2 + §6.3)
// ──────────────────────────────────────────────

exports.getDashboard = async (req, res) => {
  try {
    const now   = new Date();
    const month = new Date(now.getFullYear(), now.getMonth(), 1);

    const [
      totalEquipements,
      equipParStatut,
      otEnCours,
      otRetard,
      mttrAgg,
      dispoAgg,
      alertesIoT,
      compliancePrev,
    ] = await Promise.all([

      Equipement.countDocuments({ actif: true }),

      // Disponibilité par statut
      Equipement.aggregate([
        { $match: { actif: true } },
        { $group: { _id: '$statut', count: { $sum: 1 } } },
      ]),

      OrdreTravail.countDocuments({ statut: { $in: ['planifie','en_cours'] } }),

      // OT en retard (CDC §6.2 – objectif < 10%)
      OrdreTravail.countDocuments({ dateLimite: { $lt: now }, statut: { $nin: ['cloture','annule'] } }),

      // MTTR moyen du mois (CDC §6.2 – objectif < 4h)
      OrdreTravail.aggregate([
        { $match: { statut: 'cloture', type: 'curative', dateDebut: { $gte: month }, dateFin: { $exists: true } } },
        { $project: { dureeH: { $divide: [{ $subtract: ['$dateFin', '$dateDebut'] }, 3600000] } } },
        { $group: { _id: null, avg: { $avg: '$dureeH' } } },
      ]),

      // Disponibilité technique moyenne (CDC §6.2 – objectif > 95%)
      Equipement.aggregate([
        { $match: { actif: true } },
        { $group: { _id: null, avg: { $avg: '$indicateurs.disponibilite' } } },
      ]),

      // Alertes IoT actives
      CapteurIoT.countDocuments({ niveauAlerte: { $gte: 2 }, timestamp: { $gte: new Date(Date.now() - 3600000) } }),

      // Compliance maintenance préventive (CDC §6.2 – objectif > 90%)
      PlanMaintenance.aggregate([
        { $match: { actif: true } },
        { $group: { _id: null, avgCompliance: { $avg: '$compliancePercent' } } },
      ]),
    ]);

    const statuts = Object.fromEntries(equipParStatut.map(s => [s._id, s.count]));

    return res.json({
      // KPIs CDC §6.2
      kpis: {
        disponibilite: {
          valeur:   +(dispoAgg[0]?.avg || 0).toFixed(1),
          objectif: 95,                                          // CDC §6.2
          statut:   (dispoAgg[0]?.avg || 0) >= 95 ? 'ok' : 'nok',
        },
        mttr: {
          valeur:   +(mttrAgg[0]?.avg || 0).toFixed(1),
          objectif: 4,                                           // CDC §6.2
          statut:   (mttrAgg[0]?.avg || 4) <= 4 ? 'ok' : 'nok',
        },
        tauxRetard: {
          valeur:   otEnCours > 0 ? +((otRetard / otEnCours) * 100).toFixed(1) : 0,
          objectif: 10,                                          // CDC §6.2
          statut:   otEnCours > 0 && (otRetard / otEnCours) * 100 < 10 ? 'ok' : 'nok',
        },
        compliancePreventive: {
          valeur:   +(compliancePrev[0]?.avgCompliance || 0).toFixed(1),
          objectif: 90,                                          // CDC §6.2
          statut:   (compliancePrev[0]?.avgCompliance || 0) >= 90 ? 'ok' : 'nok',
        },
      },
      equipements: { total: totalEquipements, parStatut: statuts },
      ordresTravail: { enCours: otEnCours, enRetard: otRetard },
      alertesIoT,
      timestamp: now.toISOString(),
    });
  } catch (err) {
    logger.error('Dashboard GMAO error', { err: err.message });
    return res.status(500).json({ error: err.message });
  }
};
