const mongoose = require('mongoose');

const demandeAchatEquipementSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true, uppercase: true, trim: true },
  demandeur: { type: String, required: true, trim: true },
  demandeurEmail: { type: String, trim: true, lowercase: true },
  equipement: { type: String, required: true, trim: true },
  machineCible: { type: String, default: 'Non specifie', trim: true },
  quantite: { type: Number, required: true, min: 1, default: 1 },
  coutEstime: { type: Number, min: 0, default: 0 },
  priorite: { type: String, enum: ['Critique', 'Élevée', 'Elevee', 'Moyenne'], default: 'Moyenne' },
  statut: { type: String, enum: ['En attente', 'En revue', 'Acceptée', 'Acceptee', 'Refusée', 'Refusee'], default: 'En attente' },
  dateDemande: { type: Date, default: Date.now },
  justification: { type: String, default: '', trim: true },
}, { timestamps: true });

demandeAchatEquipementSchema.index({ statut: 1, priorite: 1 });
demandeAchatEquipementSchema.index({ demandeurEmail: 1, createdAt: -1 });

module.exports = mongoose.model('DemandeAchatEquipement', demandeAchatEquipementSchema);
