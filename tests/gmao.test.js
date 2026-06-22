/**
 * Tests GMAO Backend
 * npm test
 */
const request = require('supertest');
const mongoose = require('mongoose');

let app;
let token;
let equipId;
let otId;

// ── Setup
beforeAll(async () => {
  process.env.NODE_ENV     = 'test';
  process.env.MONGO_URI    = 'mongodb://localhost:27017/gmao_test';
  process.env.JWT_SECRET   = 'test_secret_gmao_jest';
  process.env.JWT_REFRESH_SECRET = 'test_refresh';
  process.env.JWT_EXPIRES_IN = '1h';
  process.env.PORT = '5999';

  app = require('../src/server');

  // Attendre connexion MongoDB
  await new Promise(resolve => setTimeout(resolve, 2000));

  // Créer admin de test
  const Utilisateur = require('../src/models/Utilisateur');
  await Utilisateur.deleteMany({});
  await Utilisateur.create({
    email: 'test.admin@gmao.local',
    nom: 'Test', prenom: 'Admin',
    role: 'administrateur_erp',
    password: 'TestAdmin@2025!',
  });
}, 15000);

afterAll(async () => {
  // Nettoyage
  const Utilisateur  = require('../src/models/Utilisateur');
  const Equipement   = require('../src/models/Equipement');
  const OrdreTravail = require('../src/models/OrdreTravail');
  await Promise.all([Utilisateur.deleteMany({}), Equipement.deleteMany({}), OrdreTravail.deleteMany({})]);
  await mongoose.connection.close();
});

// ══════════════════════════════════════
//  AUTH
// ══════════════════════════════════════
describe('Auth', () => {
  test('POST /api/auth/login — succès', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'test.admin@gmao.local', password: 'TestAdmin@2025!' });
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('accessToken');
    expect(res.body.user.role).toBe('administrateur_erp');
    token = res.body.accessToken;
  });

  test('POST /api/auth/login — mauvais mot de passe', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'test.admin@gmao.local', password: 'faux' });
    expect(res.status).toBe(401);
  });

  test('GET /api/auth/me — avec token', async () => {
    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.email).toBe('test.admin@gmao.local');
  });

  test('GET /api/auth/me — sans token → 401', async () => {
    const res = await request(app).get('/api/auth/me');
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('MISSING_TOKEN');
  });
});

// ══════════════════════════════════════
//  HEALTH
// ══════════════════════════════════════
describe('Health', () => {
  test('GET /api/health — OK', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.module).toBe('GMAO v3.0');
  });
});

// ══════════════════════════════════════
//  ÉQUIPEMENTS
// ══════════════════════════════════════
describe('Équipements', () => {
  const equipData = {
    code: 'TEST-EQ01',
    nom: 'Machine de test Jest',
    localisation: { site: 'Site Test', batiment: 'Bat A', ligne: 'Ligne 1' },
    criticite: 'normale',
    coutAcquisition: 50000,
    dateMiseEnService: '2022-01-01',
  };

  test('POST /api/equipements — créer', async () => {
    const res = await request(app)
      .post('/api/equipements')
      .set('Authorization', `Bearer ${token}`)
      .send(equipData);
    expect(res.status).toBe(201);
    expect(res.body.code).toBe('TEST-EQ01');
    equipId = res.body._id;
  });

  test('GET /api/equipements — liste', async () => {
    const res = await request(app)
      .get('/api/equipements')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.data.length).toBeGreaterThan(0);
    expect(res.body.pagination).toBeDefined();
  });

  test('GET /api/equipements/:id — détail', async () => {
    const res = await request(app)
      .get(`/api/equipements/${equipId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.code).toBe('TEST-EQ01');
  });

  test('PATCH /api/equipements/:id/statut', async () => {
    const res = await request(app)
      .patch(`/api/equipements/${equipId}/statut`)
      .set('Authorization', `Bearer ${token}`)
      .send({ statut: 'en_maintenance', commentaire: 'Test statut' });
    expect(res.status).toBe(200);
    expect(res.body.statut).toBe('en_maintenance');
  });

  test('POST /api/equipements — code dupliqué → 409', async () => {
    const res = await request(app)
      .post('/api/equipements')
      .set('Authorization', `Bearer ${token}`)
      .send(equipData);
    expect(res.status).toBe(409);
  });

  test('POST /api/equipements — données manquantes → 400', async () => {
    const res = await request(app)
      .post('/api/equipements')
      .set('Authorization', `Bearer ${token}`)
      .send({ nom: 'Sans code' });
    expect(res.status).toBe(400);
  });
});

// ══════════════════════════════════════
//  ORDRES DE TRAVAIL
// ══════════════════════════════════════
describe('Ordres de Travail', () => {
  test('POST /api/ordres-travail — créer', async () => {
    const res = await request(app)
      .post('/api/ordres-travail')
      .set('Authorization', `Bearer ${token}`)
      .send({
        equipement: equipId,
        type: 'curative',
        titre: 'Test panne Jest',
        description: 'Description test',
        priorite: 'normale',
      });
    expect(res.status).toBe(201);
    expect(res.body.numero).toMatch(/^OT-\d{4}-/);
    expect(res.body.statut).toBe('nouveau');
    otId = res.body._id;
  });

  test('GET /api/ordres-travail — liste', async () => {
    const res = await request(app)
      .get('/api/ordres-travail')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.data.length).toBeGreaterThan(0);
  });

  test('GET /api/ordres-travail/:id — détail', async () => {
    const res = await request(app)
      .get(`/api/ordres-travail/${otId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.type).toBe('curative');
  });

  test('PATCH /api/ordres-travail/:id/statut → en_cours', async () => {
    const res = await request(app)
      .patch(`/api/ordres-travail/${otId}/statut`)
      .set('Authorization', `Bearer ${token}`)
      .send({ statut: 'en_cours' });
    expect(res.status).toBe(200);
    expect(res.body.statut).toBe('en_cours');
  });

  test('POST /api/ordres-travail/:id/cloture', async () => {
    const res = await request(app)
      .post(`/api/ordres-travail/${otId}/cloture`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        compteRendu: { symptomes: 'Bruit anormal', actionsRealisees: 'Remplacement roulement' },
        coutMainOeuvre: 150,
      });
    expect(res.status).toBe(200);
    expect(res.body.statut).toBe('cloture');
    expect(res.body.coutTotal).toBeGreaterThanOrEqual(150);
  });

  test('GET /api/ordres-travail/kpis', async () => {
    const res = await request(app)
      .get('/api/ordres-travail/kpis')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('mttrMoyen');
    expect(res.body).toHaveProperty('tauxRetard');
  });
});

// ══════════════════════════════════════
//  SÉCURITÉ
// ══════════════════════════════════════
describe('Sécurité RBAC', () => {
  let tokenTech;

  beforeAll(async () => {
    const Utilisateur = require('../src/models/Utilisateur');
    await Utilisateur.create({ email: 'tech.test@gmao.local', nom: 'Tech', prenom: 'Test', role: 'technicien_maintenance', password: 'Tech@2025!' });
    const res = await request(app).post('/api/auth/login').send({ email: 'tech.test@gmao.local', password: 'Tech@2025!' });
    tokenTech = res.body.accessToken;
  });

  test('Technicien ne peut PAS créer un équipement → 403', async () => {
    const res = await request(app)
      .post('/api/equipements')
      .set('Authorization', `Bearer ${tokenTech}`)
      .send({ code: 'HACK', nom: 'Test', localisation: { site: 'x' } });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('FORBIDDEN');
  });

  test('Technicien peut lire les équipements → 200', async () => {
    const res = await request(app)
      .get('/api/equipements')
      .set('Authorization', `Bearer ${tokenTech}`);
    expect(res.status).toBe(200);
  });

  test('Route protégée sans token → 401', async () => {
    const res = await request(app).get('/api/equipements');
    expect(res.status).toBe(401);
  });
});
