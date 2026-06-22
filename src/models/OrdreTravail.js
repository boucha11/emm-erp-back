const mongoose = require('mongoose');

// ── Sous-schéma : Pièce consommée par OT
const pieceConsommeeSchema = new mongoose.Schema({
  pieceId:    { type: mongoose.Schema.Types.ObjectId, ref: 'PieceDetachee' },
  reference:  { type: String },
  nom:        { type: String },
  quantite:   { type: Number, required: true },
  coutUnitaire: { type: Number, default: 0 },
});

// ── Sous-schéma : Étape 8D / 5 Pourquoi
const causeSchema = new mongoose.Schema({
  question:  { type: String },  // "Pourquoi 1…5"
  reponse:   { type: String },
});

// ── Schéma principal Ordre de Travail (CDC §3.3)
const ordreTravailSchema = new mongoose.Schema({

  // Identifiant métier généré automatiquement
  numero: { type: String, unique: true },   // OT-2025-0001

  // Type (CDC §3.3)
  type: {
    type: String,
    required: true,
    enum: ['curative','preventive','conditionnelle','reglementaire'],
  },

  // Référence équipement
  equipement: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Equipement',
    required: true,
  },

  titre:       { type: String, required: true },
  description: { type: String },
  priorite:    { type: String, enum: ['faible','normale','haute','urgente'], default: 'normale' },

  // Workflow validation (CDC §3.3) : operateur > chef_equipe > responsable_maintenance
  statut: {
    type: String,
    enum: ['nouveau','en_attente_validation','planifie','en_cours','en_pause','cloture','annule'],
    default: 'nouveau',
  },
  etapeValidation: {
    type: String,
    enum: ['operateur','chef_equipe','responsable_maintenance','validé'],
    default: 'operateur',
  },

  // Affectation techniciens (CDC §3.3)
  techniciens: [{
    technicien: { type: mongoose.Schema.Types.ObjectId, ref: 'Utilisateur' },
    heuresEstimees: { type: Number, default: 0 },
    heuresReelles:  { type: Number, default: 0 },
  }],

  // Planification
  datePrevisionnelle: { type: Date },
  dateLimite:         { type: Date },
  dateDebut:          { type: Date },
  dateFin:            { type: Date },

  // Coûts
  coutMainOeuvre:  { type: Number, default: 0 },
  coutPieces:      { type: Number, default: 0 },
  coutTotal:       { type: Number, default: 0 },

  // Pièces détachées consommées
  piecesConsommees: [pieceConsommeeSchema],

  // Compte-rendu clôture (CDC §3.3)
  compteRendu: {
    symptomes:    { type: String },
    causesRacines: [causeSchema],     // 5 Pourquoi
    actionsRealisees: { type: String },
    recommandations:  { type: String },
    technicienSignature: { type: mongoose.Schema.Types.ObjectId, ref: 'Utilisateur' },
    dateSignature: { type: Date },
  },

  // Photo / pièces jointes
  photos: [{ url: String, caption: String }],

  // Lien OT GPAO (re-planification sur panne CDC §2.4)
  ofGPAOImpacte: { type: String },   // Numéro OF affecté
  machineArretee: { type: Boolean, default: false },

  // Escalade automatique (CDC §3.3)
  escaladeEnvoyee: { type: Boolean, default: false },
  escaladeDate:    { type: Date },

  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Utilisateur' },
}, { timestamps: true });

// ── Auto-générer le numéro OT
ordreTravailSchema.pre('save', async function (next) {
  if (this.isNew && !this.numero) {
    const year  = new Date().getFullYear();
    const count = await mongoose.model('OrdreTravail').countDocuments({ createdAt: { $gte: new Date(`${year}-01-01`) } });
    this.numero = `OT-${year}-${String(count + 1).padStart(4, '0')}`;
  }
  // Calcul coût total
  this.coutTotal = (this.coutMainOeuvre || 0) + (this.coutPieces || 0);
  next();
});

// ── Index
ordreTravailSchema.index({ statut: 1, priorite: 1 });
ordreTravailSchema.index({ equipement: 1 });
ordreTravailSchema.index({ dateLimite: 1 });

module.exports = mongoose.model('OrdreTravail', ordreTravailSchema);
