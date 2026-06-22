const mongoose = require('mongoose');

// ══════════════════════════════════════════════════
//  PIÈCES DÉTACHÉES  (CDC §3.1 – Gestion PDR)
// ══════════════════════════════════════════════════
const pieceDetacheeSchema = new mongoose.Schema({
  reference:    { type: String, required: true, unique: true, uppercase: true },
  nom:          { type: String, required: true },
  description:  { type: String },
  categorie:    { type: String, enum: ['mecanique','electrique','hydraulique','pneumatique','consommable','autre'], default: 'autre' },

  // Stock (CDC §3.1)
  stockActuel:   { type: Number, default: 0 },
  stockMinimum:  { type: Number, default: 0 },  // seuil alerte
  stockSecurite: { type: Number, default: 0 },
  emplacement:   { type: String },              // ex: "Rayon A3-Étagère 2"
  unite:         { type: String, default: 'u' },

  // Fournisseur
  fournisseur:   { type: String },
  referenceConstructeur: { type: String },
  prixUnitaire:  { type: Number, default: 0 },
  delaiLivraison:{ type: Number, default: 7 },   // jours

  // Équipements compatibles
  equipementsCompatibles: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Equipement' }],

  actif: { type: Boolean, default: true },
}, { timestamps: true });

pieceDetacheeSchema.index({ stockActuel: 1, stockMinimum: 1 });
pieceDetacheeSchema.virtual('enAlerte').get(function () {
  return this.stockActuel <= this.stockMinimum;
});

// ══════════════════════════════════════════════════
//  PLAN DE MAINTENANCE PRÉVENTIVE  (CDC §3.1)
// ══════════════════════════════════════════════════
const planMaintenanceSchema = new mongoose.Schema({
  equipement: { type: mongoose.Schema.Types.ObjectId, ref: 'Equipement', required: true },
  nom:        { type: String, required: true },
  type:       { type: String, enum: ['systematique','conditionnelle','reglementaire'], default: 'systematique' },

  // Fréquence
  frequence: {
    valeur: { type: Number, required: true },
    unite:  { type: String, enum: ['heures','jours','semaines','mois','cycles'], default: 'jours' },
  },

  // Gamme préventive (opérations à réaliser)
  operations: [{
    ordre:       { type: Number },
    description: { type: String, required: true },
    dureeMin:    { type: Number, default: 30 },   // minutes
    competences: [String],
    piecesNecessaires: [{
      piece:    { type: mongoose.Schema.Types.ObjectId, ref: 'PieceDetachee' },
      quantite: { type: Number, default: 1 },
    }],
  }],

  actif:              { type: Boolean, default: true },
  dateDernierOT:      { type: Date },
  dateProchainOT:     { type: Date },
  compliancePercent:  { type: Number, default: 100 },  // KPI (CDC §6.2)
}, { timestamps: true });

// ══════════════════════════════════════════════════
//  DONNÉES CAPTEURS IOT  (CDC §4.4 + TimescaleDB-like)
// ══════════════════════════════════════════════════
const capteurIoTSchema = new mongoose.Schema({
  equipement:   { type: mongoose.Schema.Types.ObjectId, ref: 'Equipement', required: true },
  machineCode:  { type: String, required: true },
  typeCapteur:  {
    type: String,
    enum: ['temperature','vibration','courant','pression','compteur_cycles','debit'],
    required: true
  },

  // Mesure (CDC §4.4 – données capteurs)
  valeur:       { type: Number, required: true },
  unite:        { type: String },         // °C, mm/s, A, bar…
  timestamp:    { type: Date, default: Date.now },

  // Niveau d'alerte calculé (CDC §4.4)
  niveauAlerte: {
    type: Number,
    enum: [0, 1, 2, 3],      // 0=OK 1=Surveillance 2=Attention 3=Urgence
    default: 0
  },

  // Résultat modèle IA (CDC §4.4 – LSTM / Isolation Forest)
  anomalieDetectee: { type: Boolean, default: false },
  scorAnomalie:     { type: Number, default: 0 },        // 0-1
  predictedFailure: { type: Number },                    // heures avant panne estimée

}, { timestamps: false });

// TTL automatique : garder 3 ans de données (CDC §7.2)
capteurIoTSchema.index({ timestamp: 1 }, { expireAfterSeconds: 94608000 }); // 3 ans
capteurIoTSchema.index({ equipement: 1, typeCapteur: 1, timestamp: -1 });

// ══════════════════════════════════════════════════
//  AUDIT TRAIL  (CDC §7.2 – traçabilité complète)
// ══════════════════════════════════════════════════
const auditTrailSchema = new mongoose.Schema({
  userId:     { type: mongoose.Schema.Types.ObjectId, ref: 'Utilisateur' },
  action:     { type: String, required: true },   // CREATE, UPDATE, DELETE, LOGIN…
  resource:   { type: String, required: true },   // 'ordre_travail', 'equipement'…
  resourceId: { type: String },
  avant:      { type: mongoose.Schema.Types.Mixed },
  apres:      { type: mongoose.Schema.Types.Mixed },
  ip:         { type: String },
  userAgent:  { type: String },
  timestamp:  { type: Date, default: Date.now },
});
auditTrailSchema.index({ userId: 1, timestamp: -1 });
auditTrailSchema.index({ resource: 1, resourceId: 1 });

module.exports = {
  PieceDetachee:   mongoose.model('PieceDetachee',   pieceDetacheeSchema),
  PlanMaintenance: mongoose.model('PlanMaintenance', planMaintenanceSchema),
  CapteurIoT:      mongoose.model('CapteurIoT',      capteurIoTSchema),
  AuditTrail:      mongoose.model('AuditTrail',      auditTrailSchema),
};
