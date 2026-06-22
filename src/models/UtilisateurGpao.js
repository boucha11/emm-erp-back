const mongoose = require('mongoose');

const utilisateurGpaoSchema = new mongoose.Schema({
  nom: { type: String, required: true, trim: true },
  prenom: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  password: { type: String, default: '', select: false },
  role: {
    type: String,
    enum: ['administrateur_erp', 'responsable_production', 'planificateur', 'responsable_qualite', 'operateur_atelier'],
    default: 'operateur_atelier',
  },
  actif: { type: Boolean, default: true },
}, { timestamps: true });

utilisateurGpaoSchema.methods.toJSON = function () {
  const obj = this.toObject();
  delete obj.password;
  return obj;
};

module.exports = mongoose.model('UtilisateurGpao', utilisateurGpaoSchema);
