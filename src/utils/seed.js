require('dotenv').config();
const { connectDB, disconnectDB } = require('../config/database');
const Utilisateur  = require('../models/Utilisateur');
const Equipement   = require('../models/Equipement');
const OrdreTravail = require('../models/OrdreTravail');
const { PieceDetachee, PlanMaintenance } = require('../models/gmaoModels');

const seed = async () => {
  await connectDB();
  console.log('🌱 Seed GMAO démarré...');

  // ── Nettoyage
  await Promise.all([
    Utilisateur.deleteMany({}),
    Equipement.deleteMany({}),
    OrdreTravail.deleteMany({}),
    PieceDetachee.deleteMany({}),
    PlanMaintenance.deleteMany({}),
  ]);

  // ── Utilisateurs
  const [admin, respMaint, tech1, tech2] = await Utilisateur.create([
    { email: 'admin@erp.local',        nom: 'Admin',    prenom: 'ERP',     role: 'administrateur_erp',     password: 'Admin@2025!' },
    { email: 'resp.maint@erp.local',   nom: 'Ferhat',   prenom: 'Karim',   role: 'responsable_maintenance', password: 'Resp@2025!',
      competences: ['electrique','hydraulique','pneumatique'], disponible: true },
    { email: 'tech1@erp.local',        nom: 'Hamdi',    prenom: 'Mohamed', role: 'technicien_maintenance',  password: 'Tech@2025!',
      competences: ['mecanique','hydraulique'], certifications: [{ nom: 'Habilitation électrique B1', expiration: new Date('2026-12-31') }] },
    { email: 'tech2@erp.local',        nom: 'Saidi',    prenom: 'Bilel',   role: 'technicien_maintenance',  password: 'Tech@2025!',
      competences: ['electrique','automatisme'] },
  ]);
  console.log('✓ Utilisateurs créés');

  // ── Équipements
  const [presse, fraiseuse, compresseur, convoyeur] = await Equipement.create([
    {
      code: 'PRES-01', nom: 'Presse Hydraulique 200T',
      localisation: { site: 'Usine A', batiment: 'Atelier 1', ligne: 'Ligne-1', poste: 'P1' },
      fournisseur: 'Schuler AG', marque: 'Schuler', modele: 'PSH-200',
      dateMiseEnService: new Date('2019-03-15'), coutAcquisition: 280000, dureeVieAns: 20,
      criticite: 'critique', statut: 'en_service',
      capteursIoT: [
        { type: 'pression',    topic: 'gmao/iot/capteurs/PRES-01/pression',    seuils: { warning: 180, critique: 200 } },
        { type: 'temperature', topic: 'gmao/iot/capteurs/PRES-01/temperature', seuils: { warning: 70,  critique: 90  } },
        { type: 'vibration',   topic: 'gmao/iot/capteurs/PRES-01/vibration',   seuils: { warning: 5,   critique: 8   } },
      ],
      indicateurs: { mtbf: 720, mttr: 2.5, disponibilite: 97.2, nbPannes: 1 },
    },
    {
      code: 'CN-01', nom: 'Fraiseuse CNC 5 axes',
      localisation: { site: 'Usine A', batiment: 'Atelier 2', ligne: 'Ligne-2', poste: 'CN1' },
      fournisseur: 'DMG Mori', marque: 'DMG', modele: 'DMU 50',
      dateMiseEnService: new Date('2021-06-01'), coutAcquisition: 420000,
      criticite: 'critique', statut: 'en_service',
      capteursIoT: [
        { type: 'vibration',   topic: 'gmao/iot/capteurs/CN-01/vibration',   seuils: { warning: 3, critique: 6 } },
        { type: 'temperature', topic: 'gmao/iot/capteurs/CN-01/temperature', seuils: { warning: 65, critique: 85 } },
        { type: 'courant',     topic: 'gmao/iot/capteurs/CN-01/courant',     seuils: { warning: 40, critique: 55 } },
      ],
      indicateurs: { mtbf: 1440, mttr: 1.8, disponibilite: 99.1, nbPannes: 0 },
    },
    {
      code: 'COMP-01', nom: 'Compresseur à vis 110 kW',
      localisation: { site: 'Usine A', batiment: 'Local technique', ligne: 'Air comprimé', poste: 'C1' },
      fournisseur: 'Atlas Copco', marque: 'Atlas Copco', modele: 'GA110',
      dateMiseEnService: new Date('2018-01-10'), coutAcquisition: 85000,
      criticite: 'elevee', statut: 'en_maintenance',
      capteursIoT: [
        { type: 'temperature', topic: 'gmao/iot/capteurs/COMP-01/temperature', seuils: { warning: 80, critique: 100 } },
        { type: 'pression',    topic: 'gmao/iot/capteurs/COMP-01/pression',    seuils: { warning: 12, critique: 13  } },
      ],
    },
    {
      code: 'CONV-01', nom: 'Convoyeur à bande 40m',
      localisation: { site: 'Usine A', batiment: 'Atelier 3', ligne: 'Ligne-3', poste: 'CV1' },
      criticite: 'normale', statut: 'en_service',
      dateMiseEnService: new Date('2020-09-20'), coutAcquisition: 55000,
    },
  ]);
  console.log('✓ Équipements créés');

  // ── Pièces détachées
  const [filtre, joint, roulement, huile] = await PieceDetachee.create([
    { reference: 'PDR-001', nom: 'Filtre hydraulique 10µ',  categorie: 'hydraulique', stockActuel: 8,  stockMinimum: 3, prixUnitaire: 45,  fournisseur: 'Parker', equipementsCompatibles: [presse._id, compresseur._id] },
    { reference: 'PDR-002', nom: 'Joint torique NBR Ø80',   categorie: 'mecanique',   stockActuel: 2,  stockMinimum: 5, prixUnitaire: 8,   fournisseur: 'SKF'    },  // EN ALERTE
    { reference: 'PDR-003', nom: 'Roulement 6205-2RS',      categorie: 'mecanique',   stockActuel: 15, stockMinimum: 4, prixUnitaire: 22,  fournisseur: 'SKF',   equipementsCompatibles: [fraiseuse._id] },
    { reference: 'PDR-004', nom: 'Huile hydraulique VG46 5L',categorie: 'consommable', stockActuel: 6,  stockMinimum: 3, prixUnitaire: 35,  fournisseur: 'Total'  },
  ]);
  console.log('✓ Pièces détachées créées');

  // ── Plans de maintenance préventive
  await PlanMaintenance.create([
    {
      equipement: presse._id,
      nom: 'Maintenance mensuelle presse PRES-01',
      type: 'systematique',
      frequence: { valeur: 1, unite: 'mois' },
      operations: [
        { ordre: 1, description: 'Vérifier niveau huile hydraulique',  dureeMin: 15, competences: ['hydraulique'] },
        { ordre: 2, description: 'Contrôler pression circuit principal', dureeMin: 20, competences: ['hydraulique'] },
        { ordre: 3, description: 'Remplacer filtre retour', dureeMin: 30, competences: ['hydraulique'], piecesNecessaires: [{ piece: filtre._id, quantite: 1 }] },
        { ordre: 4, description: 'Graisser guidages colonne', dureeMin: 25 },
      ],
      dateProchainOT: new Date(Date.now() + 5 * 86400000),
      compliancePercent: 95,
    },
    {
      equipement: fraiseuse._id,
      nom: 'Maintenance trimestrielle CNC CN-01',
      type: 'systematique',
      frequence: { valeur: 3, unite: 'mois' },
      operations: [
        { ordre: 1, description: 'Nettoyage axe X Y Z + lubrification', dureeMin: 60, competences: ['mecanique'] },
        { ordre: 2, description: 'Vérifier jeu des roulements axes',     dureeMin: 45, competences: ['mecanique'], piecesNecessaires: [{ piece: roulement._id, quantite: 2 }] },
        { ordre: 3, description: 'Test précision laser',                  dureeMin: 30 },
      ],
      dateProchainOT: new Date(Date.now() + 22 * 86400000),
      compliancePercent: 100,
    },
  ]);
  console.log('✓ Plans maintenance créés');

  // ── Ordres de travail
  await OrdreTravail.create([
    {
      equipement: compresseur._id,
      type: 'curative',
      titre: 'Fuite huile joint d\'arbre compresseur',
      description: 'Fuite constatée sur le joint d\'arbre côté sortie. Perte estimée : 0.5 L/h.',
      priorite: 'haute',
      statut: 'en_cours',
      etapeValidation: 'responsable_maintenance',
      techniciens: [{ technicien: tech1._id, heuresEstimees: 4 }],
      datePrevisionnelle: new Date(),
      dateLimite: new Date(Date.now() + 86400000),
      dateDebut: new Date(Date.now() - 7200000),
      coutMainOeuvre: 120,
      machineArretee: true,
      createdBy: respMaint._id,
    },
    {
      equipement: presse._id,
      type: 'preventive',
      titre: '[AUTO] Maintenance mensuelle presse PRES-01',
      description: 'Généré automatiquement — Plan maintenance mensuel',
      priorite: 'normale',
      statut: 'planifie',
      techniciens: [{ technicien: tech2._id, heuresEstimees: 2 }],
      datePrevisionnelle: new Date(Date.now() + 5 * 86400000),
      dateLimite: new Date(Date.now() + 7 * 86400000),
      createdBy: respMaint._id,
    },
    {
      equipement: convoyeur._id,
      type: 'curative',
      titre: 'Bruit anormal réducteur convoyeur CV1',
      description: 'Bruit de frottement signalé par l\'opérateur en fin de poste.',
      priorite: 'normale',
      statut: 'nouveau',
      createdBy: tech1._id,
    },
  ]);
  console.log('✓ Ordres de travail créés');

  console.log('\n✅ Seed GMAO terminé avec succès !');
  console.log('\n🔑 Comptes de test :');
  console.log('  admin@erp.local              → Admin@2025!  (administrateur_erp)');
  console.log('  resp.maint@erp.local         → Resp@2025!   (responsable_maintenance)');
  console.log('  tech1@erp.local              → Tech@2025!   (technicien_maintenance)');

  await disconnectDB();
};

seed().catch(err => { console.error('❌ Seed error:', err.message); process.exit(1); });
