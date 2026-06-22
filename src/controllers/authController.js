const jwt          = require('jsonwebtoken');
const Utilisateur  = require('../models/Utilisateur');
const logger       = require('../config/logger');

const genTokens = (user) => {
  const payload = { id: user._id, email: user.email, role: user.role, nom: user.nom, prenom: user.prenom };
  const accessToken  = jwt.sign(payload, process.env.JWT_SECRET,         { expiresIn: process.env.JWT_EXPIRES_IN  || '8h' });
  const refreshToken = jwt.sign({ id: user._id }, process.env.JWT_REFRESH_SECRET, { expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d' });
  return { accessToken, refreshToken };
};

// POST /api/auth/login
exports.login = async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ error: 'Email et mot de passe requis' });

    const user = await Utilisateur.findOne({ email: email.toLowerCase(), actif: true }).select('+password');
    if (!user) return res.status(401).json({ error: 'Identifiants incorrects', code: 'INVALID_CREDENTIALS' });

    const valid = await user.verifierPassword(password);
    if (!valid) {
      user.tentativesConnexion++;
      await user.save();
      return res.status(401).json({ error: 'Identifiants incorrects', code: 'INVALID_CREDENTIALS' });
    }

    const { accessToken, refreshToken } = genTokens(user);
    const safeUser = user.toObject();
    delete safeUser.password;

    Utilisateur.updateOne(
      { _id: user._id },
      { $set: { tentativesConnexion: 0, derniereConnexion: new Date() } }
    ).catch((err) => logger.warn('MAJ derniere connexion ignoree', { err: err.message }));

    logger.info('Login', { userId: user._id, email: user.email, role: user.role });
    return res.json({ accessToken, refreshToken, user: safeUser });
  } catch (err) {
    logger.error('Login error', { err: err.message });
    return res.status(500).json({ error: 'Erreur serveur' });
  }
};

// POST /api/auth/refresh
exports.refresh = async (req, res) => {
  try {
    const { refreshToken } = req.body;
    if (!refreshToken) return res.status(400).json({ error: 'Refresh token manquant' });
    const decoded = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET);
    const user    = await Utilisateur.findById(decoded.id);
    if (!user || !user.actif) return res.status(401).json({ error: 'Utilisateur introuvable' });
    const tokens = genTokens(user);
    return res.json(tokens);
  } catch (err) {
    return res.status(401).json({ error: 'Token invalide' });
  }
};

// GET /api/auth/me
exports.me = async (req, res) => {
  try {
    const user = await Utilisateur.findById(req.user.id);
    return res.json(user);
  } catch (err) {
    return res.status(500).json({ error: 'Erreur serveur' });
  }
};
