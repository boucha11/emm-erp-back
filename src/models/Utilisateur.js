const mongoose = require('mongoose');
const bcrypt   = require('bcryptjs');

// ── Rôles GMAO (CDC §7.2 RBAC)
const ROLES_GMAO = [
  'responsable_maintenance',
  'technicien_maintenance',
  'responsable_production',   // accès lecture GMAO
  'planificateur',            // accès lecture GMAO
  'administrateur_erp',
];

const utilisateurSchema = new mongoose.Schema({
  email:    { type: String, required: true, unique: true, lowercase: true, trim: true },
  nom:      { type: String, required: true, trim: true },
  prenom:   { type: String, required: true, trim: true },
  role:     { type: String, required: true, enum: ROLES_GMAO },
  password: { type: String, required: true, minlength: 8, select: false },

  actif:                { type: Boolean, default: true },
  tentativesConnexion:  { type: Number,  default: 0 },
  derniereConnexion:    { type: Date },

  // Profil technicien (CDC §3 – Compétences)
  competences:    [{ type: String }],            // ex: ['soudure','electricite','hydraulique']
  certifications: [{ nom: String, expiration: Date }],
  disponible:     { type: Boolean, default: true },
}, { timestamps: true });

// Hash password avant save
utilisateurSchema.pre('save', async function (next) {
  if (!this.isModified('password')) return next();
  this.password = await bcrypt.hash(this.password, 12);
  next();
});

// Méthode vérification password
utilisateurSchema.methods.verifierPassword = async function (mdp) {
  return bcrypt.compare(mdp, this.password);
};

// Masquer password dans les réponses JSON
utilisateurSchema.methods.toJSON = function () {
  const obj = this.toObject();
  delete obj.password;
  return obj;
};

module.exports = mongoose.model('Utilisateur', utilisateurSchema);
