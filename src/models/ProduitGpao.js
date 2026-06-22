const mongoose = require('mongoose');

const produitGpaoSchema = new mongoose.Schema({
  code: { type: String, required: true, unique: true, uppercase: true, trim: true },
  codeProduit: { type: String, default: '', trim: true },
  nom: { type: String, required: true, trim: true },
  designation: { type: String, default: '', trim: true },
  famille: { type: String, default: '', trim: true },
  unite: { type: String, default: 'pcs', trim: true },
  statut: { type: String, enum: ['Actif', 'Inactif'], default: 'Actif' },
  qualite: { type: String, enum: ['Conforme', 'Non conforme', 'A controler'], default: 'Conforme' },
  quantite: { type: Number, default: 0, min: 0 },
  emplacement: { type: String, default: '', trim: true },
  produitDispo: { type: String, enum: ['Disponible', 'Indisponible'], default: 'Disponible' },
  description: { type: String, default: '' },
}, { timestamps: true });

produitGpaoSchema.index({ nom: 1, famille: 1, codeProduit: 1 });

module.exports = mongoose.model('ProduitGpao', produitGpaoSchema);
