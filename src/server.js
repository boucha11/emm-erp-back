require('dotenv').config();
const express     = require('express');
const cors        = require('cors');
const helmet      = require('helmet');
const morgan      = require('morgan');
const compression = require('compression');
const rateLimit   = require('express-rate-limit');
const { connectDB, disconnectDB } = require('./config/database');
const logger      = require('./config/logger');
const routes      = require('./routes');

const app  = express();
const PORT = process.env.PORT || 5001;

// ── Sécurité (CDC §7.2 – TLS / HSTS / CSP)
app.use(helmet({
  contentSecurityPolicy: { directives: { defaultSrc: ["'self'"], scriptSrc: ["'self'"] } },
  hsts: { maxAge: 31536000, includeSubDomains: true },
}));

// ── CORS
app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:3000',
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));

// Rate limiting active uniquement en production pour ne pas bloquer le PFE en local.
if (process.env.NODE_ENV === 'production') {
  const limiter = rateLimit({
    windowMs: +process.env.RATE_LIMIT_WINDOW_MS || 900000,
    max:      +process.env.RATE_LIMIT_MAX        || 200,
    standardHeaders: true,
    message: { error: 'Trop de requêtes, réessayez dans 15 minutes', code: 'RATE_LIMITED' },
  });
  app.use('/api', limiter);
}

// Rate limit strict pour login
app.use('/api/auth/login', rateLimit({
  windowMs: 900000, max: 20,
  message: { error: 'Trop de tentatives de connexion', code: 'AUTH_RATE_LIMITED' },
}));

// ── Body + compression
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(compression());

// ── Logs HTTP
app.use(morgan('combined', { stream: { write: (msg) => logger.http(msg.trim()) } }));

// ── Accueil API
app.get('/', (req, res) => res.json({
  status: 'ok',
  message: 'GMAO Backend API',
  health: '/api/health',
  login: '/api/auth/login',
}));

// ── Routes API
app.use('/api', routes);

// ── 404
app.use((req, res) =>
  res.status(404).json({ error: 'Route introuvable', path: req.path, code: 'NOT_FOUND' })
);

// ── Gestionnaire d'erreurs global
app.use((err, req, res, next) => {
  logger.error('Erreur non gérée', { message: err.message, path: req.path, userId: req.user?.id });
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'JSON invalide', code: 'INVALID_JSON' });
  }
  return res.status(err.status || 500).json({
    error: process.env.NODE_ENV === 'production' ? 'Erreur interne du serveur' : err.message,
    code: 'SERVER_ERROR',
  });
});

// ── Démarrage serveur
const start = async () => {
  await connectDB();

  const server = app.listen(PORT, () => {
    logger.info('🚀 GMAO Backend démarré', {
      port: PORT,
      env:  process.env.NODE_ENV,
      module: 'GMAO & Maintenance Prédictive IoT v3.0',
    });
  });

  server.on('error', async (err) => {
    if (err.code === 'EADDRINUSE') {
      logger.error(`Port ${PORT} deja utilise. Fermez l'ancien backend ou changez PORT dans .env.`);
      await disconnectDB();
      process.exit(1);
    }
    logger.error('Erreur serveur HTTP', { message: err.message });
    await disconnectDB();
    process.exit(1);
  });

  // ── Connexion MQTT IoT (hors mode test)
  if (process.env.NODE_ENV !== 'test' && process.env.MQTT_ENABLED === 'true') {
    try {
      const { connectMQTT, simulerCapteurs } = require('./services/mqttService');
      connectMQTT();
      if (process.env.NODE_ENV === 'development') {
        setTimeout(simulerCapteurs, 5000); // Simuler capteurs en dev après 5s
      }
    } catch (err) {
      logger.warn('MQTT non disponible (optionnel)', { err: err.message });
    }
  }
};

start();

// ── Graceful shutdown
const shutdown = async (signal) => {
  logger.info(`${signal} reçu — arrêt gracieux...`);
  await disconnectDB();
  process.exit(0);
};
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT',  () => shutdown('SIGINT'));

module.exports = app; // export pour tests Jest
