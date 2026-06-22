const Joi = require('joi');

// ── Helper générique
const validate = (schema) => (req, res, next) => {
  const { error } = schema.validate(req.body, { abortEarly: false });
  if (error) {
    const messages = error.details.map(d => d.message.replace(/"/g, ''));
    return res.status(400).json({ error: 'Données invalides', details: messages });
  }
  next();
};

// ══════ SCHÉMAS DE VALIDATION ══════

// Auth
exports.validateLogin = validate(Joi.object({
  email:    Joi.string().email({ tlds: { allow: false } }).required().messages({ 'string.email': 'Email invalide' }),
  password: Joi.string().min(6).required(),
}));

// Utilisateur
exports.validateUtilisateur = validate(Joi.object({
  email:       Joi.string().email({ tlds: { allow: false } }).required(),
  nom:         Joi.string().min(2).max(100).required(),
  prenom:      Joi.string().min(2).max(100).required(),
  role:        Joi.string().valid('responsable_maintenance','technicien_maintenance','responsable_production','planificateur','administrateur_erp').required(),
  password:    Joi.string().min(8).pattern(/^(?=.*[A-Z])(?=.*[0-9])(?=.*[!@#$%^&*])/).required()
               .messages({ 'string.pattern.base': 'Le mot de passe doit contenir 1 majuscule, 1 chiffre et 1 caractère spécial' }),
  competences: Joi.array().items(Joi.string()).optional(),
}));

// Équipement
exports.validateEquipement = validate(Joi.object({
  code:         Joi.string().min(2).max(20).uppercase().required(),
  nom:          Joi.string().min(3).max(200).required(),
  description:  Joi.string().max(1000).optional(),
  localisation: Joi.object({
    site:     Joi.string().required(),
    batiment: Joi.string().optional(),
    ligne:    Joi.string().optional(),
    poste:    Joi.string().optional(),
  }).required(),
  criticite:    Joi.string().valid('critique','elevee','normale','faible').default('normale'),
  fournisseur:  Joi.string().optional(),
  marque:       Joi.string().optional(),
  modele:       Joi.string().optional(),
  coutAcquisition:    Joi.number().min(0).optional(),
  dateMiseEnService:  Joi.date().optional(),
  dureeVieAns:        Joi.number().min(1).max(50).optional(),
}));

// Ordre de Travail
exports.validateOrdreTravail = validate(Joi.object({
  equipement:  Joi.string().hex().length(24).required().messages({ 'string.length': 'ID équipement invalide' }),
  type:        Joi.string().valid('curative','preventive','conditionnelle','reglementaire').required(),
  titre:       Joi.string().min(5).max(300).required(),
  description: Joi.string().max(2000).optional(),
  priorite:    Joi.string().valid('faible','normale','haute','urgente').default('normale'),
  techniciens: Joi.array().items(Joi.object({
    technicien:     Joi.string().hex().length(24).required(),
    heuresEstimees: Joi.number().min(0).optional(),
  })).optional(),
  datePrevisionnelle: Joi.date().optional(),
  dateLimite:         Joi.date().optional(),
}));

// Clôture OT
exports.validateCloture = validate(Joi.object({
  compteRendu: Joi.object({
    symptomes:        Joi.string().required(),
    actionsRealisees: Joi.string().required(),
    causesRacines:    Joi.array().items(Joi.object({ question: Joi.string(), reponse: Joi.string() })).optional(),
    recommandations:  Joi.string().optional(),
  }).required(),
  piecesConsommees: Joi.array().items(Joi.object({
    pieceId:  Joi.string().hex().length(24).required(),
    quantite: Joi.number().min(0.01).required(),
  })).optional(),
  heuresReelles:    Joi.array().items(Joi.number().min(0)).optional(),
  coutMainOeuvre:   Joi.number().min(0).optional(),
}));

// Plan de maintenance
exports.validatePlanMaintenance = validate(Joi.object({
  equipement: Joi.string().hex().length(24).required(),
  nom:        Joi.string().min(3).max(200).required(),
  type:       Joi.string().valid('systematique','conditionnelle','reglementaire').default('systematique'),
  frequence:  Joi.object({
    valeur: Joi.number().min(1).required(),
    unite:  Joi.string().valid('heures','jours','semaines','mois','cycles').required(),
  }).required(),
  operations: Joi.array().items(Joi.object({
    ordre:       Joi.number().required(),
    description: Joi.string().required(),
    dureeMin:    Joi.number().min(5).optional(),
    competences: Joi.array().items(Joi.string()).optional(),
  })).min(1).required(),
}));

// Pièce détachée
exports.validatePiece = validate(Joi.object({
  reference:     Joi.string().min(2).max(50).uppercase().required(),
  nom:           Joi.string().min(2).max(200).required(),
  categorie:     Joi.string().valid('mecanique','electrique','hydraulique','pneumatique','consommable','autre').optional(),
  stockActuel:   Joi.number().min(0).default(0),
  stockMinimum:  Joi.number().min(0).default(0),
  stockSecurite: Joi.number().min(0).optional(),
  prixUnitaire:  Joi.number().min(0).optional(),
  fournisseur:   Joi.string().optional(),
  unite:         Joi.string().optional(),
}));

// Mesure IoT
exports.validateMesureIoT = validate(Joi.object({
  machineCode:  Joi.string().required(),
  typeCapteur:  Joi.string().valid('temperature','vibration','courant','pression','compteur_cycles','debit').required(),
  valeur:       Joi.number().required(),
  unite:        Joi.string().optional(),
  timestamp:    Joi.date().optional(),
}));
