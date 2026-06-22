const mongoose = require('mongoose');

// ── Sous-schéma : Document technique
const documentSchema = new mongoose.Schema({
  nom:  { type: String, required: true },
  type: { type: String, enum: ['plan','manuel','schema_electrique','certificat','autre'], default: 'autre' },
  url:  { type: String },              // stockage S3 ou local
  dateAjout: { type: Date, default: Date.now },
});

// ── Sous-schéma : Intervention historique
const interventionHistoriqueSchema = new mongoose.Schema({
  otId:        { type: mongoose.Schema.Types.ObjectId, ref: 'OrdreTravail' },
  type:        { type: String, enum: ['preventive','curative','conditionnelle','reglementaire'] },
  description: { type: String },
  duree:       { type: Number },   // minutes
  date:        { type: Date },
  technicien:  { type: mongoose.Schema.Types.ObjectId, ref: 'Utilisateur' },
});

// ── Schéma principal Equipement (CDC §3.2)
const equipementSchema = new mongoose.Schema({

  // Identification
  code:         { type: String, required: true, unique: true, uppercase: true, trim: true },
  nom:          { type: String, required: true },
  description:  { type: String },
  qrCode:       { type: String },      // QR Code / RFID (CDC §3.2)

  // Arborescence technique : Site > Bâtiment > Ligne > Machine > Sous-ensemble > Composant
  localisation: {
    site:         { type: String, required: true },
    batiment:     { type: String },
    ligne:        { type: String },
    poste:        { type: String },
  },

  // Fiche technique
  fournisseur:      { type: String },
  marque:           { type: String },
  modele:           { type: String },
  numeroSerie:      { type: String },
  dateMiseEnService:{ type: Date },
  coutAcquisition:  { type: Number, default: 0 },
  dureeVieAns:      { type: Number, default: 10 },

  // Calcul comptable automatique (CDC §3.2)
  valeurNetteComptable: { type: Number, default: 0 },
  tauxAmortissement:    { type: Number, default: 10 },  // %/an

  // Criticité pour FMEA
  criticite: {
    type: String,
    enum: ['critique','elevee','normale','faible'],
    default: 'normale'
  },

  statut: {
    type: String,
    enum: ['en_service','en_arret','en_maintenance','en_panne','hors_service'],
    default: 'en_service'
  },

  // Donnees GPAO affichees dans l'interface machines
  centreCharge:      { type: String },
  trs:               { type: Number, default: 0 },
  heuresParJour:     { type: Number, default: 8, min: 0 },
  heuresTravaillees: { type: Number, default: 0 },
  coutHoraire:       { type: Number, default: 0 },
  payeTotal:         { type: Number, default: 0 },
  operateurId:       { type: String },
  piecesProduites:   { type: Number, default: 0 },

  // Capteurs IoT associés (CDC §3 – Maintenance prédictive)
  capteursIoT: [{
    type:    { type: String, enum: ['temperature','vibration','courant','pression','compteur'] },
    topic:   { type: String },    // Topic MQTT ex: gmao/iot/capteurs/machine-01/temperature
    seuils:  {
      warning:  { type: Number },
      critique: { type: Number },
    },
  }],

  // Documents techniques (CDC §3.2)
  documents: [documentSchema],

  // Historique interventions
  historique: [interventionHistoriqueSchema],

  // Indicateurs fiabilité calculés (CDC §3.4)
  indicateurs: {
    mtbf: { type: Number, default: 0 },  // heures
    mttr: { type: Number, default: 0 },  // heures
    disponibilite: { type: Number, default: 100 }, // %
    nbPannes: { type: Number, default: 0 },
  },

  actif: { type: Boolean, default: true },
}, { timestamps: true });

// Index de recherche
equipementSchema.index({ 'localisation.site': 1, 'localisation.ligne': 1 });
equipementSchema.index({ criticite: 1, statut: 1 });

// Calcul VNC automatique
equipementSchema.methods.calculerVNC = function () {
  const annees = (Date.now() - this.dateMiseEnService) / (1000 * 60 * 60 * 24 * 365);
  const depreciation = (this.coutAcquisition * this.tauxAmortissement / 100) * annees;
  return Math.max(0, this.coutAcquisition - depreciation);
};

module.exports = mongoose.model('Equipement', equipementSchema);
