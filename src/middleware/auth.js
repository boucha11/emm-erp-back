const jwt    = require('jsonwebtoken');
const logger = require('../config/logger');
const { AuditTrail } = require('../models/gmaoModels');

// ── Permissions GMAO par rôle (CDC §7.2 RBAC)
const PERMISSIONS = {
  responsable_maintenance: [
    'equipements:read','equipements:write',
    'ordres_travail:read','ordres_travail:write','ordres_travail:valider','ordres_travail:cloture',
    'plans_maintenance:read','plans_maintenance:write',
    'pieces_detachees:read','pieces_detachees:write',
    'iot:read',
    'kpi:read','kpi:export',
    'techniciens:read','techniciens:write',
    'fmea:read','fmea:write',
    'dashboard:read',
  ],
  technicien_maintenance: [
    'equipements:read',
    'ordres_travail:read','ordres_travail:execute','ordres_travail:cloture',
    'pieces_detachees:read',
    'iot:read',
    'dashboard:read',
  ],
  responsable_production: [
    'equipements:read',
    'ordres_travail:read','ordres_travail:create',  // signaler anomalie
    'iot:read',
    'kpi:read',
    'dashboard:read',
  ],
  planificateur: [
    'equipements:read',
    'ordres_travail:read',
    'iot:read',
    'kpi:read',
    'dashboard:read',
  ],
  administrateur_erp: [
    'equipements:read','equipements:write','equipements:delete',
    'ordres_travail:read','ordres_travail:write','ordres_travail:valider','ordres_travail:cloture',
    'plans_maintenance:read','plans_maintenance:write',
    'pieces_detachees:read','pieces_detachees:write',
    'utilisateurs:read','utilisateurs:write','utilisateurs:admin',
    'iot:read','iot:write',
    'kpi:read','kpi:export',
    'fmea:read','fmea:write',
    'audit:read',
    'parametrage:admin',
    'dashboard:read',
  ],
};

// ── Vérification JWT
const authenticate = (req, res, next) => {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Token manquant', code: 'MISSING_TOKEN' });
  }
  try {
    const token   = header.split(' ')[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user      = decoded;
    next();
  } catch (err) {
    const code = err.name === 'TokenExpiredError' ? 'TOKEN_EXPIRED' : 'INVALID_TOKEN';
    return res.status(401).json({ error: err.message, code });
  }
};

// ── Vérification permission
const authorize = (...permissions) => (req, res, next) => {
  const userPerms = PERMISSIONS[req.user?.role] || [];
  const ok = permissions.every(p => userPerms.includes(p));
  if (!ok) {
    logger.warn('Accès refusé', { userId: req.user?.id, role: req.user?.role, required: permissions });
    return res.status(403).json({ error: 'Accès refusé', code: 'FORBIDDEN', required: permissions });
  }
  next();
};

// ── Audit trail automatique (CDC §7.2)
const auditLog = (action, resource) => async (req, res, next) => {
  const originalJson = res.json.bind(res);
  res.json = async (data) => {
    if (res.statusCode < 400) {
      try {
        await AuditTrail.create({
          userId: req.user?._id || req.user?.id,
          action,
          resource,
          resourceId: req.params?.id,
          avant:     req.method !== 'POST' ? undefined : undefined,
          apres:     data,
          ip:        req.ip,
          userAgent: req.headers['user-agent'],
        });
      } catch (e) { logger.error('AuditTrail error', { e: e.message }); }
    }
    return originalJson(data);
  };
  next();
};

module.exports = { authenticate, authorize, auditLog, PERMISSIONS };
