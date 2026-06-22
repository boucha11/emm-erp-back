const mongoose = require('mongoose');

const centreChargeSchema = new mongoose.Schema({
  idCentre: { type: String, required: true, unique: true, uppercase: true, trim: true },
  nom:      { type: String, required: true, trim: true },
  capacite: { type: Number, required: true, min: 0 },
  nbMachines: { type: Number, default: 0, min: 0 },
  actif:    { type: Boolean, default: true },
}, { timestamps: true });

centreChargeSchema.index({ nom: 1 });

module.exports = mongoose.model('CentreCharge', centreChargeSchema);
