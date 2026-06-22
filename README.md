# 🔧 GMAO Backend — ERP Industriel Intelligent v3.0

> **Node.js · Express · MongoDB · JWT · RBAC · MQTT IoT**  
> Conforme au Cahier des Charges GMAO v3.0 — Industrie 4.0

---

## 📁 Structure du projet

```
GMAO_Backend/
├── src/
│   ├── server.js                      ← Point d'entrée principal
│   ├── config/
│   │   ├── database.js                ← Connexion MongoDB (Mongoose)
│   │   └── logger.js                  ← Winston (logs fichier + console)
│   ├── middleware/
│   │   ├── auth.js                    ← JWT verify + RBAC + Audit Trail
│   │   └── validation.js              ← Joi — validation des données
│   ├── models/
│   │   ├── Utilisateur.js             ← Modèle user + bcrypt + rôles
│   │   ├── Equipement.js              ← Référentiel équipements (CDC §3.2)
│   │   ├── OrdreTravail.js            ← OT workflow complet (CDC §3.3)
│   │   └── gmaoModels.js              ← PieceDetachee + PlanMaintenance + CapteurIoT + AuditTrail
│   ├── controllers/
│   │   ├── authController.js          ← Login / Refresh / Me
│   │   ├── equipementController.js    ← CRUD équipements + VNC + MTBF
│   │   ├── ordreTravailController.js  ← CRUD OT + clôture + KPIs + Pareto
│   │   ├── iotDashboardController.js  ← Mesures IoT + Dashboard KPI
│   │   └── resourceController.js     ← Pièces + Plans + FMEA + Users + Audit
│   ├── routes/
│   │   └── index.js                   ← Toutes les routes avec auth + validation
│   ├── services/
│   │   └── mqttService.js             ← Client MQTT IoT (CDC §4.4)
│   └── utils/
│       └── seed.js                    ← Données de test initiales
├── tests/
│   └── gmao.test.js                   ← Tests Jest + Supertest
├── logs/                              ← Générés automatiquement
├── .env.example                       ← Variables d'environnement
└── package.json
```

---

## ⚙️ Installation étape par étape

### 1. Prérequis

```bash
# Versions minimales
node --version   # >= 18.x
npm --version    # >= 9.x
mongod --version # >= 7.x
```

### 2. Installer MongoDB (si pas déjà fait)

```bash
# Ubuntu/Debian
wget -qO - https://www.mongodb.org/static/pgp/server-7.0.asc | sudo apt-key add -
echo "deb [ arch=amd64,arm64 ] https://repo.mongodb.org/apt/ubuntu jammy/mongodb-org/7.0 multiverse" | sudo tee /etc/apt/sources.list.d/mongodb-org-7.0.list
sudo apt-get update && sudo apt-get install -y mongodb-org
sudo systemctl start mongod && sudo systemctl enable mongod

# macOS (Homebrew)
brew tap mongodb/brew && brew install mongodb-community@7.0
brew services start mongodb-community@7.0

# Windows — télécharger l'installeur sur https://www.mongodb.com/try/download/community
```

### 3. Cloner et installer le projet

```bash
cd GMAO_Backend
npm install
```

### 4. Configurer l'environnement

```bash
cp .env.example .env
# Éditer .env avec vos valeurs :
nano .env
```

Variables **obligatoires** à modifier dans `.env` :
```env
MONGO_URI=mongodb://localhost:27017/gmao_erp
JWT_SECRET=votre_clé_secrète_de_256_bits_minimum
JWT_REFRESH_SECRET=votre_refresh_secret_différent
```

### 5. Initialiser les données de test

```bash
npm run seed
# Affiche les comptes créés :
# admin@erp.local         → Admin@2025!  (administrateur_erp)
# resp.maint@erp.local    → Resp@2025!   (responsable_maintenance)
# tech1@erp.local         → Tech@2025!   (technicien_maintenance)
```

### 6. Démarrer le serveur

```bash
# Développement (rechargement automatique)
npm run dev

# Production
npm start
```

Accéder à : `http://localhost:5001/api/health`

---

## 🔑 Authentification — Comment ça marche

### Se connecter (obtenir un token JWT)

```bash
curl -X POST http://localhost:5001/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"resp.maint@erp.local","password":"Resp@2025!"}'
```

R�ponse :
```json
{
  "accessToken": "eyJhbGci...",
  "refreshToken": "eyJhbGci...",
  "user": { "id":"...", "nom":"Ferhat", "role":"responsable_maintenance" }
}
```

### Utiliser le token dans les requêtes

```bash
# Ajouter le header Authorization à chaque requête protégée
curl http://localhost:5001/api/equipements \
  -H "Authorization: Bearer eyJhbGci..."
```

### Rafraîchir le token (avant expiration 8h)

```bash
curl -X POST http://localhost:5001/api/auth/refresh \
  -H "Content-Type: application/json" \
  -d '{"refreshToken":"eyJhbGci..."}'
```

---

## 📡 Endpoints API complets

### AUTH
| Méthode | Endpoint | Description |
|---------|----------|-------------|
| POST | `/api/auth/login` | Connexion — retourne JWT |
| POST | `/api/auth/refresh` | Rafraîchir le token |
| GET  | `/api/auth/me` | Profil utilisateur connecté |

### ÉQUIPEMENTS (CDC §3.2)
| Méthode | Endpoint | Permission | Description |
|---------|----------|------------|-------------|
| GET  | `/api/equipements` | `equipements:read` | Liste avec filtres (site, statut, criticite) |
| GET  | `/api/equipements/:id` | `equipements:read` | Fiche complète + historique |
| GET  | `/api/equipements/:id/indicateurs` | `equipements:read` | MTBF, MTTR, Disponibilité |
| POST | `/api/equipements` | `equipements:write` | Créer un équipement |
| PUT  | `/api/equipements/:id` | `equipements:write` | Modifier |
| PATCH| `/api/equipements/:id/statut` | `equipements:write` | Changer statut |
| POST | `/api/equipements/:id/documents` | `equipements:write` | Ajouter document |

### ORDRES DE TRAVAIL (CDC §3.3)
| Méthode | Endpoint | Permission | Description |
|---------|----------|------------|-------------|
| GET  | `/api/ordres-travail` | `ordres_travail:read` | Liste avec filtres |
| GET  | `/api/ordres-travail/:id` | `ordres_travail:read` | Détail complet |
| GET  | `/api/ordres-travail/kpis` | `kpi:read` | KPIs MTTR, retards, etc. |
| GET  | `/api/ordres-travail/pareto` | `kpi:read` | Pareto 80/20 pannes |
| POST | `/api/ordres-travail` | `ordres_travail:create` | Créer un OT |
| PATCH| `/api/ordres-travail/:id/statut` | `ordres_travail:valider` | Workflow validation |
| POST | `/api/ordres-travail/:id/cloture` | `ordres_travail:cloture` | Clôturer + compte-rendu |

### PIÈCES DÉTACHÉES (CDC §3.1)
| Méthode | Endpoint | Description |
|---------|----------|-------------|
| GET  | `/api/pieces-detachees` | Liste + filtre alerte stock |
| GET  | `/api/pieces-detachees/alertes-stock` | Pièces sous seuil minimum |
| POST | `/api/pieces-detachees` | Créer une pièce |
| PUT  | `/api/pieces-detachees/:id` | Modifier |
| PATCH| `/api/pieces-detachees/:id/mouvement` | Entrée/Sortie/Inventaire stock |

### PLANS DE MAINTENANCE (CDC §3.1)
| Méthode | Endpoint | Description |
|---------|----------|-------------|
| GET  | `/api/plans-maintenance` | Liste des plans actifs |
| GET  | `/api/plans-maintenance/compliance` | KPI compliance % |
| POST | `/api/plans-maintenance` | Créer un plan |
| PUT  | `/api/plans-maintenance/:id` | Modifier |
| POST | `/api/plans-maintenance/:id/generer-ot` | Générer OT automatiquement |

### FMEA & ANALYSE (CDC §3.4)
| Méthode | Endpoint | Description |
|---------|----------|-------------|
| GET | `/api/fmea/mtbf-mttr` | MTBF/MTTR par équipement |
| GET | `/api/fmea/pareto` | Pareto pannes 80/20 |
| GET | `/api/fmea/tendances` | Tendances pannes sur N mois |

### IoT CAPTEURS (CDC §4.4)
| Méthode | Endpoint | Description |
|---------|----------|-------------|
| POST | `/api/iot/mesure` | Injecter une mesure capteur |
| GET  | `/api/iot/historique/:machineCode` | Historique capteurs |
| GET  | `/api/iot/alertes` | Alertes actives (niveau >= 2) |

### ADMIN
| Méthode | Endpoint | Description |
|---------|----------|-------------|
| GET  | `/api/utilisateurs` | Liste utilisateurs |
| POST | `/api/utilisateurs` | Créer utilisateur |
| PATCH| `/api/utilisateurs/:id/toggle-actif` | Activer/désactiver |
| PATCH| `/api/utilisateurs/:id/reset-password` | Réinitialiser mot de passe |
| GET  | `/api/utilisateurs/techniciens-disponibles` | Techniciens libres |
| GET  | `/api/audit-trail` | Journal des actions (CDC §7.2) |
| GET  | `/api/dashboard` | KPIs GMAO temps réel |

---

## 🔐 RBAC — Matrice des permissions

| Permission | Resp. Maintenance | Technicien | Resp. Production | Planificateur | Admin |
|-----------|:-:|:-:|:-:|:-:|:-:|
| `equipements:read` | ✓ | ✓ | ✓ | ✓ | ✓ |
| `equipements:write` | ✓ | — | — | — | ✓ |
| `ordres_travail:create` | ✓ | ✓ | ✓ | — | ✓ |
| `ordres_travail:valider` | ✓ | — | — | — | ✓ |
| `ordres_travail:cloture` | ✓ | ✓ | — | — | ✓ |
| `plans_maintenance:write` | ✓ | — | — | — | ✓ |
| `pieces_detachees:write` | ✓ | — | — | — | ✓ |
| `fmea:read` | ✓ | — | — | — | ✓ |
| `utilisateurs:admin` | — | — | — | — | ✓ |
| `audit:read` | — | — | — | — | ✓ |

---

## 🧪 Tests

```bash
# Lancer tous les tests (nécessite MongoDB en local)
npm test

# Résultats attendus :
# Auth            ✓ 4 tests
# Health          ✓ 1 test
# Équipements     ✓ 6 tests
# Ordres Travail  ✓ 5 tests
# Sécurité RBAC   ✓ 3 tests
```

---

## 📡 MQTT IoT — Intégration capteurs

### Format message MQTT

Publier sur le topic : `gmao/iot/capteurs/{CODE_MACHINE}/{TYPE_CAPTEUR}`

```json
{
  "valeur": 72.4,
  "unite": "°C",
  "timestamp": "2025-05-19T10:30:00Z"
}
```

Exemples de topics :
- `gmao/iot/capteurs/PRES-01/temperature`
- `gmao/iot/capteurs/CN-01/vibration`
- `gmao/iot/capteurs/COMP-01/pression`

### Logique des alertes (CDC §4.4)

| Niveau | Déclencheur | Action automatique |
|--------|-------------|-------------------|
| 0 | Normal | Log seulement |
| 1 | > 90% seuil warning | Surveillance renforcée |
| 2 | >= seuil warning | Création OT Conditionnel |
| 3 | >= seuil critique | OT Urgent + machine → EN PANNE |

### Tester sans broker MQTT (mode dev)

Le service simule automatiquement des capteurs en mode `development` :

```bash
NODE_ENV=development npm run dev
# Des mesures aléatoires sont envoyées toutes les 5 secondes
```

---

## 🗄️ MongoDB — Collections créées

| Collection | Rôle | Index clés |
|------------|------|-----------|
| `utilisateurs` | Comptes + rôles RBAC | `email` (unique) |
| `equipements` | Référentiel technique | `code`, `criticite+statut` |
| `ordretravails` | OTs avec workflow | `statut`, `equipement`, `dateLimite` |
| `piecedetachees` | Catalogue PDR | `reference` (unique), `stockActuel` |
| `planmaintenances` | Plans préventifs | `equipement`, `dateProchainOT` |
| `capteuriot`s | Données IoT (TTL 3 ans) | `equipement+type+timestamp` |
| `audittrails` | Journal actions (CDC §7.2) | `userId+timestamp`, `resource` |

---

## 🚀 Déploiement Production

```bash
# 1. Variables d'environnement production
NODE_ENV=production
MONGO_URI=mongodb://user:pass@host:27017/gmao_prod?authSource=admin
JWT_SECRET=<256-bit-random-key>

# 2. Générer une clé sécurisée
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"

# 3. Avec PM2 (process manager)
npm install -g pm2
pm2 start src/server.js --name gmao-backend --instances 2
pm2 save && pm2 startup

# 4. Avec Docker
# docker build -t gmao-backend .
# docker run -p 5001:5001 --env-file .env gmao-backend
```

---

**© 2025 ERP Industriel Intelligent — Module GMAO v3.0 | Confidentiel**
