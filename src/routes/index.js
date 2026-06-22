const router     = require('express').Router();
const { authenticate, authorize, auditLog } = require('../middleware/auth');
const {
  validateLogin, validateEquipement, validateOrdreTravail,
  validateCloture, validatePlanMaintenance, validatePiece,
  validateUtilisateur, validateMesureIoT,
} = require('../middleware/validation');

// Controllers
const auth      = require('../controllers/authController');
const equip     = require('../controllers/equipementController');
const ot        = require('../controllers/ordreTravailController');
const iotDash   = require('../controllers/iotDashboardController');
const resource  = require('../controllers/resourceController');
const gpao      = require('../controllers/gpaoController');

// ══════════════════════════════════════════════════════
//  AUTH  (public)
// ══════════════════════════════════════════════════════
router.post('/auth/login',   validateLogin, auth.login);
router.post('/auth/refresh', auth.refresh);
router.get ('/auth/me',      authenticate,  auth.me);

// ══════════════════════════════════════════════════════
//  HEALTH
// ══════════════════════════════════════════════════════
router.get('/health', (req, res) => res.json({
  status: 'ok', module: 'GMAO v3.0',
  timestamp: new Date().toISOString(),
  uptime: Math.round(process.uptime()),
}));

// GPAO Machines publiques pour l'interface Next.js
router.get ('/gpao/machines', gpao.getMachines);
router.post('/gpao/machines', gpao.createMachine);
router.get ('/gpao/machines/:id', gpao.getMachineDetails);
router.put ('/gpao/machines/:id', gpao.updateMachine);
router.delete('/gpao/machines/:id', gpao.deleteMachine);
router.get ('/gpao/centres-charge', gpao.getCentres);
router.post('/gpao/centres-charge', gpao.createCentre);
router.put ('/gpao/centres-charge/:id', gpao.updateCentre);
router.delete('/gpao/centres-charge/:id', gpao.deleteCentre);
router.post('/gpao/ordres-travail', gpao.createOt);
router.get ('/gpao/demandes-equipement', gpao.getDemandesEquipement);
router.post('/gpao/demandes-equipement', gpao.createDemandeEquipement);
router.patch('/gpao/demandes-equipement/:id/statut', gpao.updateDemandeEquipementStatus);
router.get ('/gpao/produits', gpao.getProduits);
router.post('/gpao/produits', gpao.createProduit);
router.put ('/gpao/produits/:code', gpao.updateProduit);
router.delete('/gpao/produits/:code', gpao.deleteProduit);
router.get ('/gpao/utilisateurs', gpao.getUtilisateursGpao);
router.post('/gpao/utilisateurs', gpao.createUtilisateurGpao);
router.put ('/gpao/utilisateurs/:id', gpao.updateUtilisateurGpao);
router.delete('/gpao/utilisateurs/:id', gpao.deleteUtilisateurGpao);
router.post('/gpao/login', gpao.loginGpao);
router.get ('/gpao/production/dashboard', gpao.productionDashboard);
router.get ('/gpao/production/:resource', gpao.getProductionResource);
router.post('/gpao/production/:resource', gpao.createProductionResource);
router.put ('/gpao/production/:resource/:id', gpao.updateProductionResource);
router.delete('/gpao/production/:resource/:id', gpao.deleteProductionResource);

// ══════════════════════════════════════════════════════
//  DASHBOARD GMAO  (CDC §6.2 + §6.3)
// ══════════════════════════════════════════════════════
router.get('/dashboard', authenticate, authorize('dashboard:read'), iotDash.getDashboard);

// ══════════════════════════════════════════════════════
//  ÉQUIPEMENTS  (CDC §3.2)
// ══════════════════════════════════════════════════════
router.get ('/equipements',
  authenticate, authorize('equipements:read'), equip.getAll);

router.get ('/equipements/:id',
  authenticate, authorize('equipements:read'), equip.getById);

router.get ('/equipements/:id/indicateurs',
  authenticate, authorize('equipements:read'), equip.getIndicateurs);

router.post('/equipements',
  equip.create);

router.put ('/equipements/:id',
  authenticate, authorize('equipements:write'),
  auditLog('UPDATE','equipement'), equip.update);

router.patch('/equipements/:id/statut',
  authenticate, authorize('equipements:write'),
  auditLog('UPDATE_STATUT','equipement'), equip.updateStatut);

router.post('/equipements/:id/documents',
  authenticate, authorize('equipements:write'), equip.addDocument);

// ══════════════════════════════════════════════════════
//  ORDRES DE TRAVAIL  (CDC §3.3)
// ══════════════════════════════════════════════════════
router.get ('/ordres-travail/kpis',
  authenticate, authorize('kpi:read'), ot.getKPIs);

router.get ('/ordres-travail/pareto',
  authenticate, authorize('kpi:read'), ot.getPareto);

router.get ('/ordres-travail',
  authenticate, authorize('ordres_travail:read'), ot.getAll);

router.get ('/ordres-travail/:id',
  authenticate, authorize('ordres_travail:read'), ot.getById);

router.post('/ordres-travail',
  authenticate, authorize('ordres_travail:create'), validateOrdreTravail,
  auditLog('CREATE','ordre_travail'), ot.create);

router.patch('/ordres-travail/:id/statut',
  authenticate, authorize('ordres_travail:valider'),
  auditLog('UPDATE_STATUT','ordre_travail'), ot.updateStatut);

router.post('/ordres-travail/:id/cloture',
  authenticate, authorize('ordres_travail:cloture'), validateCloture,
  auditLog('CLOTURE','ordre_travail'), ot.cloturer);

// ══════════════════════════════════════════════════════
//  PIÈCES DÉTACHÉES  (CDC §3.1)
// ══════════════════════════════════════════════════════
router.get ('/pieces-detachees/alertes-stock',
  authenticate, authorize('pieces_detachees:read'), resource.getAlertesStock);

router.get ('/pieces-detachees',
  authenticate, authorize('pieces_detachees:read'), resource.getAllPieces);

router.get ('/pieces-detachees/:id',
  authenticate, authorize('pieces_detachees:read'), resource.getPieceById);

router.post('/pieces-detachees',
  authenticate, authorize('pieces_detachees:write'), validatePiece,
  auditLog('CREATE','piece_detachee'), resource.createPiece);

router.put ('/pieces-detachees/:id',
  authenticate, authorize('pieces_detachees:write'),
  auditLog('UPDATE','piece_detachee'), resource.updatePiece);

router.patch('/pieces-detachees/:id/mouvement',
  authenticate, authorize('pieces_detachees:write'),
  auditLog('MOUVEMENT_STOCK','piece_detachee'), resource.mouvementStock);

// ══════════════════════════════════════════════════════
//  PLANS DE MAINTENANCE  (CDC §3.1)
// ══════════════════════════════════════════════════════
router.get ('/plans-maintenance/compliance',
  authenticate, authorize('plans_maintenance:read'), resource.getCompliance);

router.get ('/plans-maintenance',
  authenticate, authorize('plans_maintenance:read'), resource.getAllPlans);

router.get ('/plans-maintenance/:id',
  authenticate, authorize('plans_maintenance:read'), resource.getPlanById);

router.post('/plans-maintenance',
  authenticate, authorize('plans_maintenance:write'), validatePlanMaintenance,
  auditLog('CREATE','plan_maintenance'), resource.createPlan);

router.put ('/plans-maintenance/:id',
  authenticate, authorize('plans_maintenance:write'),
  auditLog('UPDATE','plan_maintenance'), resource.updatePlan);

router.post('/plans-maintenance/:id/generer-ot',
  authenticate, authorize('plans_maintenance:write'),
  auditLog('GENERER_OT','plan_maintenance'), resource.genererOT);

// ══════════════════════════════════════════════════════
//  FMEA & ANALYSE PANNES  (CDC §3.4)
// ══════════════════════════════════════════════════════
router.get ('/fmea/mtbf-mttr',
  authenticate, authorize('fmea:read'), resource.getMTBF);

router.get ('/fmea/pareto',
  authenticate, authorize('fmea:read'), resource.getPareto);

router.get ('/fmea/tendances',
  authenticate, authorize('fmea:read'), resource.getTendances);

// ══════════════════════════════════════════════════════
//  IoT CAPTEURS  (CDC §4.4)
// ══════════════════════════════════════════════════════
router.post('/iot/mesure',
  authenticate, authorize('iot:read'), validateMesureIoT, iotDash.receiverMesure);

router.get ('/iot/historique/:machineCode',
  authenticate, authorize('iot:read'), iotDash.getHistorique);

router.get ('/iot/alertes',
  authenticate, authorize('iot:read'), iotDash.getAlertes);

// ══════════════════════════════════════════════════════
//  UTILISATEURS & RBAC  (CDC §7.2)
// ══════════════════════════════════════════════════════
router.get ('/utilisateurs/techniciens-disponibles',
  authenticate, authorize('techniciens:read'), resource.getTechniciensDisponibles);

router.get ('/utilisateurs',
  authenticate, authorize('utilisateurs:read'), resource.getAllUtilisateurs);

router.get ('/utilisateurs/:id',
  authenticate, authorize('utilisateurs:read'), resource.getUtilisateurById);

router.post('/utilisateurs',
  authenticate, authorize('utilisateurs:admin'), validateUtilisateur,
  auditLog('CREATE','utilisateur'), resource.createUtilisateur);

router.put ('/utilisateurs/:id',
  authenticate, authorize('utilisateurs:write'),
  auditLog('UPDATE','utilisateur'), resource.updateUtilisateur);

router.patch('/utilisateurs/:id/toggle-actif',
  authenticate, authorize('utilisateurs:admin'),
  auditLog('TOGGLE_ACTIF','utilisateur'), resource.toggleActif);

router.patch('/utilisateurs/:id/reset-password',
  authenticate, authorize('utilisateurs:admin'),
  auditLog('RESET_PASSWORD','utilisateur'), resource.resetPassword);

// ══════════════════════════════════════════════════════
//  AUDIT TRAIL  (CDC §7.2)
// ══════════════════════════════════════════════════════
router.get ('/audit-trail',
  authenticate, authorize('audit:read'), resource.getAuditTrail);

module.exports = router;
