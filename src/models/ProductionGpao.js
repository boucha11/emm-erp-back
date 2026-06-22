const mongoose = require('mongoose');

const bomSchema = new mongoose.Schema({
  code: { type: String, required: true, unique: true, uppercase: true, trim: true },
  codeProduit: { type: String, required: true, trim: true },
  designation: { type: String, required: true, trim: true },
  composants: { type: String, default: '', trim: true },
  quantite: { type: Number, default: 1, min: 0 },
  coutStandard: { type: Number, default: 0, min: 0 },
}, { timestamps: true });

const pdpSchema = new mongoose.Schema({
  code: { type: String, required: true, unique: true, uppercase: true, trim: true },
  produit: { type: String, required: true, trim: true },
  quantite: { type: Number, required: true, min: 1 },
  dateDebut: { type: Date, required: true },
  dateFin: { type: Date, required: true },
  scenario: { type: String, default: '', trim: true },
}, { timestamps: true });

pdpSchema.pre('validate', function validateDates(next) {
  if (this.dateDebut && this.dateFin && this.dateFin <= this.dateDebut) {
    this.invalidate('dateFin', 'Date fin doit etre apres date debut');
  }
  next();
});

function validateDateRange(next) {
  if (this.dateDebut && this.dateFin && this.dateFin <= this.dateDebut) {
    this.invalidate('dateFin', 'Date fin doit etre apres date debut');
  }
  next();
}

const gammeSchema = new mongoose.Schema({
  code: { type: String, required: true, unique: true, uppercase: true, trim: true },
  codeGamme: { type: String, default: '', uppercase: true, trim: true },
  numeroOperation: { type: Number, required: true, min: 1 },
  designationOperation: { type: String, required: true, trim: true },
  tempsOperatoire: { type: Number, default: 0, min: 0 },
  machineAssociee: { type: String, default: '', trim: true },
  competenceRequise: { type: String, default: '', trim: true },
  ordreOperations: { type: Number, default: 1, min: 1 },
}, { timestamps: true });

const planningSchema = new mongoose.Schema({
  code: { type: String, required: true, unique: true, uppercase: true, trim: true },
  date: { type: Date, required: true },
  machine: { type: String, required: true, trim: true },
  centreCharge: { type: String, required: true, trim: true },
  charge: { type: Number, default: 0, min: 0 },
  capacite: { type: Number, default: 0, min: 0 },
  statut: { type: String, enum: ['Planifie', 'En cours', 'Replanifie', 'Termine'], default: 'Planifie' },
}, { timestamps: true });

const planningMainDoeuvreSchema = new mongoose.Schema({
  code: { type: String, required: true, unique: true, uppercase: true, trim: true },
  mainDoeuvre: { type: String, required: true, trim: true },
  competence: { type: String, default: '', trim: true },
  machine: { type: String, required: true, trim: true },
  quantite: { type: Number, required: true, min: 1 },
  heuresSemaine: { type: Number, default: 40, min: 0 },
}, { timestamps: true });

const planningMatieresSchema = new mongoose.Schema({
  code: { type: String, required: true, unique: true, uppercase: true, trim: true },
  produit: { type: String, required: true, trim: true },
  composant: { type: String, required: true, trim: true },
  quantiteRequise: { type: Number, required: true, min: 0 },
}, { timestamps: true });

const saisieProductionSchema = new mongoose.Schema({
  code: { type: String, required: true, unique: true, uppercase: true, trim: true },
  of: { type: String, required: true, trim: true },
  produit: { type: String, default: '', trim: true },
  machine: { type: String, default: '', trim: true },
  quantiteProduite: { type: Number, required: true, min: 0 },
  rebuts: { type: Number, default: 0, min: 0 },
  commentaire: { type: String, default: '', trim: true },
}, { timestamps: true });

const anomalieAtelierSchema = new mongoose.Schema({
  code: { type: String, required: true, unique: true, uppercase: true, trim: true },
  of: { type: String, required: true, trim: true },
  machine: { type: String, required: true, trim: true },
  description: { type: String, required: true, trim: true },
  severite: { type: String, enum: ['Mineure', 'Majeure', 'Critique'], default: 'Mineure' },
  statut: { type: String, enum: ['Ouverte', 'En cours', 'Traitee'], default: 'Ouverte' },
}, { timestamps: true });

const ordreFabricationSchema = new mongoose.Schema({
  numeroOF: { type: String, required: true, unique: true, uppercase: true, trim: true },
  produit: { type: String, required: true, trim: true },
  quantite: { type: Number, required: true, min: 1 },
  dateDebut: { type: Date, required: true },
  dateFin: { type: Date, required: true },
  priorite: { type: String, enum: ['Basse', 'Moyenne', 'Haute', 'Critique'], default: 'Moyenne' },
  statut: { type: String, enum: ['En cours', 'Termine'], default: 'En cours' },
  avancement: { type: Number, default: 0, min: 0, max: 100 },
  tempsConsomme: { type: Number, default: 0, min: 0 },
  quantiteProduite: { type: Number, default: 0, min: 0 },
}, { timestamps: true });

ordreFabricationSchema.pre('validate', validateDateRange);

const controleQualiteSchema = new mongoose.Schema({
  code: { type: String, required: true, unique: true, uppercase: true, trim: true },
  produit: { type: String, required: true, trim: true },
  critere: { type: String, required: true, trim: true },
  resultat: { type: String, required: true, trim: true },
  commentaire: { type: String, default: '', trim: true },
  statut: { type: String, enum: ['Conforme', 'Non conforme'], default: 'Conforme' },
}, { timestamps: true });

const controleQualiteCompletSchema = new mongoose.Schema({
  code: { type: String, required: true, unique: true, uppercase: true, trim: true },
  produit: { type: String, required: true, trim: true },
  of: { type: String, required: true, trim: true },
  critereControle: { type: String, required: true, trim: true },
  valeurAttendue: { type: String, required: true, trim: true },
  valeurMesuree: { type: String, required: true, trim: true },
  tolerance: { type: String, default: '', trim: true },
  resultat: { type: String, enum: ['Conforme', 'Non conforme'], required: true },
  commentaire: { type: String, default: '', trim: true },
}, { timestamps: true });

const nonConformiteQualiteSchema = new mongoose.Schema({
  numeroNC: { type: String, required: true, unique: true, uppercase: true, trim: true },
  controleCode: { type: String, default: '', uppercase: true, trim: true },
  produit: { type: String, required: true, trim: true },
  of: { type: String, required: true, trim: true },
  typeDefaut: { type: String, required: true, trim: true },
  description: { type: String, required: true, trim: true },
  gravite: { type: String, enum: ['Faible', 'Moyenne', 'Critique'], required: true },
  cause: { type: String, default: '', trim: true },
  actionCorrective: { type: String, default: '', trim: true },
  responsable: { type: String, default: '', trim: true },
  statut: { type: String, enum: ['Ouverte', 'En traitement', 'Cloturee'], default: 'Ouverte' },
}, { timestamps: true });

const tracabiliteQualiteSchema = new mongoose.Schema({
  code: { type: String, required: true, unique: true, uppercase: true, trim: true },
  numeroLot: { type: String, default: '', uppercase: true, trim: true },
  produit: { type: String, required: true, trim: true },
  of: { type: String, required: true, trim: true },
  matieresConsommees: { type: String, default: '', trim: true },
  dateFabrication: { type: Date, required: true },
  resultatsControles: { type: String, default: '', trim: true },
  ncAssociees: { type: String, default: '', trim: true },
}, { timestamps: true });

const stockGpaoSchema = new mongoose.Schema({
  reference: { type: String, required: true, unique: true, uppercase: true, trim: true },
  codeProduit: { type: String, default: '', trim: true },
  produit: { type: String, default: '', trim: true },
  designation: { type: String, required: true, trim: true },
  qualite: { type: String, enum: ['Conforme', 'Non conforme'], default: 'Conforme' },
  quantiteDisponible: { type: Number, default: 0, min: 0 },
  seuilMinimum: { type: Number, default: 0, min: 0 },
  emplacement: { type: String, default: '', trim: true },
  historiqueMouvements: { type: String, default: '', trim: true },
}, { timestamps: true });

module.exports = {
  PdpGpao: mongoose.model('PdpGpao', pdpSchema),
  BomGpao: mongoose.model('BomGpao', bomSchema),
  GammeGpao: mongoose.model('GammeGpao', gammeSchema),
  PlanningGpao: mongoose.model('PlanningGpao', planningSchema),
  PlanningMainDoeuvreGpao: mongoose.model('PlanningMainDoeuvreGpao', planningMainDoeuvreSchema),
  PlanningMatieresGpao: mongoose.model('PlanningMatieresGpao', planningMatieresSchema),
  SaisieProductionGpao: mongoose.model('SaisieProductionGpao', saisieProductionSchema),
  AnomalieAtelierGpao: mongoose.model('AnomalieAtelierGpao', anomalieAtelierSchema),
  OrdreFabricationGpao: mongoose.model('OrdreFabricationGpao', ordreFabricationSchema),
  ControleQualiteGpao: mongoose.model('ControleQualiteGpao', controleQualiteSchema),
  ControleQualiteCompletGpao: mongoose.model('ControleQualiteCompletGpao', controleQualiteCompletSchema),
  NonConformiteQualiteGpao: mongoose.model('NonConformiteQualiteGpao', nonConformiteQualiteSchema),
  TracabiliteQualiteGpao: mongoose.model('TracabiliteQualiteGpao', tracabiliteQualiteSchema),
  StockGpao: mongoose.model('StockGpao', stockGpaoSchema),
};
