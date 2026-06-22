const mongoose = require('mongoose');
const Equipement = require('../models/Equipement');
const OrdreTravail = require('../models/OrdreTravail');
const CentreCharge = require('../models/CentreCharge');
const DemandeAchatEquipement = require('../models/DemandeAchatEquipement');
const ProduitGpao = require('../models/ProduitGpao');
const UtilisateurGpao = require('../models/UtilisateurGpao');
const {
  BomGpao,
  PdpGpao,
  GammeGpao,
  PlanningGpao,
  PlanningMainDoeuvreGpao,
  PlanningMatieresGpao,
  SaisieProductionGpao,
  AnomalieAtelierGpao,
  OrdreFabricationGpao,
  ControleQualiteGpao,
  ControleQualiteCompletGpao,
  NonConformiteQualiteGpao,
  TracabiliteQualiteGpao,
  StockGpao,
} = require('../models/ProductionGpao');

const statusToFront = {
  en_service: 'En service',
  en_panne: 'En panne',
  en_maintenance: 'En maintenance',
  en_arret: 'Arret',
  hors_service: 'Arret',
};

const statusToBack = {
  'En service': 'en_service',
  'En panne': 'en_panne',
  'En maintenance': 'en_maintenance',
  Arret: 'en_arret',
  'Arrêt': 'en_arret',
};

const roleToFront = {
  administrateur_erp: 'admin',
  responsable_production: 'production',
  planificateur: 'planificateur',
  responsable_qualite: 'qualite',
  operateur_atelier: 'atelier',
};

function machineDto(eq) {
  return {
    mongoId: String(eq._id),
    idMachine: eq.code,
    nom: eq.nom,
    statut: statusToFront[eq.statut] || 'En service',
    centreCharge: eq.centreCharge || eq.localisation?.ligne || 'General',
    trs: eq.trs || eq.indicateurs?.disponibilite || 0,
    heuresParJour: eq.heuresParJour ?? 8,
    heuresTravaillees: eq.heuresTravaillees || 0,
    coutHoraire: eq.coutHoraire || 0,
    payeTotal: eq.payeTotal || 0,
    operateurId: eq.operateurId || '',
    piecesProduites: eq.piecesProduites || 0,
  };
}

function idFilter(id) {
  return mongoose.Types.ObjectId.isValid(id) ? { $or: [{ _id: id }, { code: id }] } : { code: id };
}

async function nextRequestId() {
  const last = await DemandeAchatEquipement.findOne({ id: /^REQ-/ }).sort({ createdAt: -1, id: -1 });
  const lastNumber = last?.id?.match(/\d+/g)?.at(-1);
  return `REQ-${String((lastNumber ? Number(lastNumber) : 0) + 1).padStart(3, '0')}`;
}

async function nextCode(model, field, prefix, digits = 3) {
  const docs = await model.find({ [field]: new RegExp(`^${prefix}`) }).select(field);
  const max = docs.reduce((value, doc) => {
    const number = String(doc[field] || '').match(/\d+/g)?.at(-1);
    return Math.max(value, number ? Number(number) : 0);
  }, 0);
  return `${prefix}${String(max + 1).padStart(digits, '0')}`;
}

async function nextUniqueCode(model, field, prefix, digits = 3) {
  let code = await nextCode(model, field, prefix, digits);
  while (await model.exists({ [field]: code })) {
    const number = String(code).match(/\d+/g)?.at(-1);
    code = `${prefix}${String((number ? Number(number) : 0) + 1).padStart(digits, '0')}`;
  }
  return code;
}

exports.getMachines = async (req, res) => {
  try {
    const data = await Equipement.find({ actif: true }).sort({ code: 1 });
    res.json({ data: data.map(machineDto) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.createMachine = async (req, res) => {
  try {
    const code = String(req.body.idMachine || req.body.code || await nextCode(Equipement, 'code', 'M', 3)).toUpperCase();
    const coutHoraire = Number(req.body.coutHoraire || 0);
    const heuresTravaillees = Number(req.body.heuresTravaillees || 0);
    const eq = await Equipement.create({
      code,
      nom: req.body.nom,
      description: req.body.description || 'Machine creee depuis GPAO',
      localisation: {
        site: req.body.site || 'Production',
        ligne: req.body.centreCharge || 'General',
        poste: code,
      },
      centreCharge: req.body.centreCharge || 'General',
      statut: statusToBack[req.body.statut] || 'en_service',
      criticite: req.body.criticite || 'normale',
      trs: Number(req.body.trs || 0),
      heuresParJour: Number(req.body.heuresParJour ?? 8),
      heuresTravaillees,
      coutHoraire,
      payeTotal: Number(req.body.payeTotal || heuresTravaillees * coutHoraire),
      operateurId: req.body.operateurId || '',
      piecesProduites: Number(req.body.piecesProduites || 0),
    });
    res.status(201).json(machineDto(eq));
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ error: 'Code machine deja utilise' });
    res.status(400).json({ error: err.message });
  }
};

exports.updateMachine = async (req, res) => {
  try {
    const eq = await Equipement.findOneAndUpdate(
      idFilter(req.params.id),
      {
        ...(req.body.nom ? { nom: req.body.nom } : {}),
        ...(req.body.centreCharge ? { centreCharge: req.body.centreCharge, 'localisation.ligne': req.body.centreCharge } : {}),
        ...(req.body.statut ? { statut: statusToBack[req.body.statut] || req.body.statut } : {}),
        ...(req.body.trs !== undefined ? { trs: Number(req.body.trs) } : {}),
        ...(req.body.heuresParJour !== undefined ? { heuresParJour: Number(req.body.heuresParJour) } : {}),
        ...(req.body.heuresTravaillees !== undefined ? { heuresTravaillees: Number(req.body.heuresTravaillees) } : {}),
        ...(req.body.piecesProduites !== undefined ? { piecesProduites: Number(req.body.piecesProduites) } : {}),
      },
      { new: true, runValidators: true }
    );
    if (!eq) return res.status(404).json({ error: 'Machine introuvable' });
    res.json(machineDto(eq));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
};

exports.deleteMachine = async (req, res) => {
  try {
    const eq = await Equipement.findOneAndUpdate(idFilter(req.params.id), { actif: false }, { new: true });
    if (!eq) return res.status(404).json({ error: 'Machine introuvable' });
    res.json({ message: 'Machine supprimee', machine: machineDto(eq) });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
};

exports.getCentres = async (req, res) => {
  try {
    const [centres, machines] = await Promise.all([
      CentreCharge.find({ actif: true }).sort({ idCentre: 1 }),
      Equipement.find({ actif: true }),
    ]);
    const machineDtos = machines.map(machineDto);
    const data = centres.map((c) => ({
      idCentre: c.idCentre,
      nom: c.nom,
      capacite: c.capacite,
      nbMachines: c.nbMachines || 0,
      machines: machineDtos.filter((m) => m.centreCharge === c.nom),
    }));
    res.json({ data });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.createCentre = async (req, res) => {
  try {
    const centre = await CentreCharge.create({
      idCentre: String(req.body.idCentre || await nextCode(CentreCharge, 'idCentre', 'CC', 3)).toUpperCase(),
      nom: req.body.nom,
      capacite: Number(req.body.capacite || 0),
      nbMachines: Number(req.body.nbMachines || 0),
    });
    res.status(201).json({ idCentre: centre.idCentre, nom: centre.nom, capacite: centre.capacite, nbMachines: centre.nbMachines || 0, machines: [] });
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ error: 'Code centre deja utilise' });
    res.status(400).json({ error: err.message });
  }
};

exports.updateCentre = async (req, res) => {
  try {
    const centre = await CentreCharge.findOneAndUpdate(
      { idCentre: String(req.params.id).toUpperCase() },
      { nom: req.body.nom, capacite: Number(req.body.capacite || 0), nbMachines: Number(req.body.nbMachines || 0) },
      { new: true, runValidators: true }
    );
    if (!centre) return res.status(404).json({ error: 'Centre introuvable' });
    res.json({ idCentre: centre.idCentre, nom: centre.nom, capacite: centre.capacite, nbMachines: centre.nbMachines || 0, machines: [] });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
};

exports.deleteCentre = async (req, res) => {
  try {
    const centre = await CentreCharge.findOneAndUpdate({ idCentre: String(req.params.id).toUpperCase() }, { actif: false }, { new: true });
    if (!centre) return res.status(404).json({ error: 'Centre introuvable' });
    res.json({ message: 'Centre supprime', centre });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
};

exports.createOt = async (req, res) => {
  try {
    let eq = await Equipement.findOne(idFilter(req.body.machineMongoId || req.body.idMachine));
    if (!eq) {
      eq = await Equipement.create({
        code: String(req.body.idMachine).toUpperCase(),
        nom: req.body.machineNom || req.body.idMachine,
        description: 'Machine creee automatiquement depuis un OT GPAO',
        localisation: {
          site: 'Production',
          ligne: req.body.centreCharge || 'General',
          poste: req.body.idMachine,
        },
        centreCharge: req.body.centreCharge || 'General',
        statut: 'en_panne',
        criticite: 'normale',
      });
    }
    const ot = await OrdreTravail.create({
      equipement: eq._id,
      type: req.body.type || 'curative',
      titre: req.body.titre || `Intervention ${eq.nom}`,
      description: req.body.description || 'OT cree depuis la page machines GPAO',
      priorite: req.body.priorite || 'urgente',
      machineArretee: eq.statut === 'en_panne',
      dateLimite: req.body.dateLimite || new Date(Date.now() + 24 * 3600000),
    });
    if (ot.priorite === 'urgente') {
      eq.statut = 'en_panne';
      await eq.save();
    }
    res.status(201).json(await ot.populate('equipement', 'code nom'));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
};

exports.getMachineDetails = async (req, res) => {
  try {
    const eq = await Equipement.findOne(idFilter(req.params.id));
    if (!eq) return res.status(404).json({ error: 'Machine introuvable' });
    const ordres = await OrdreTravail.find({ equipement: eq._id }).sort({ createdAt: -1 }).limit(10);
    res.json({ machine: machineDto(eq), historique: eq.historique || [], ordres });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.getDemandesEquipement = async (req, res) => {
  try {
    const { statut, priorite, demandeurEmail, search } = req.query;
    const filter = {};
    if (statut) filter.statut = statut;
    if (priorite) filter.priorite = priorite;
    if (demandeurEmail) filter.demandeurEmail = String(demandeurEmail).toLowerCase();
    if (search) {
      filter.$or = [
        { id: { $regex: search, $options: 'i' } },
        { demandeur: { $regex: search, $options: 'i' } },
        { equipement: { $regex: search, $options: 'i' } },
        { machineCible: { $regex: search, $options: 'i' } },
      ];
    }
    const data = await DemandeAchatEquipement.find(filter).sort({ createdAt: -1 });
    res.json({ data, total: data.length });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.createDemandeEquipement = async (req, res) => {
  try {
    const demande = await DemandeAchatEquipement.create({
      id: req.body.id || await nextRequestId(),
      demandeur: req.body.demandeur || 'Utilisateur GPAO',
      demandeurEmail: req.body.demandeurEmail,
      equipement: req.body.equipement,
      machineCible: req.body.machineCible || 'Non specifie',
      quantite: Number(req.body.quantite || 1),
      coutEstime: Number(req.body.coutEstime || 0),
      priorite: req.body.priorite || 'Moyenne',
      statut: req.body.statut || 'En attente',
      dateDemande: req.body.dateDemande || new Date(),
      justification: req.body.justification || '',
    });
    res.status(201).json(demande);
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ error: 'Code demande deja utilise' });
    res.status(400).json({ error: err.message });
  }
};

exports.updateDemandeEquipementStatus = async (req, res) => {
  try {
    const demande = await DemandeAchatEquipement.findOneAndUpdate(
      mongoose.Types.ObjectId.isValid(req.params.id) ? { $or: [{ _id: req.params.id }, { id: req.params.id }] } : { id: req.params.id },
      { statut: req.body.statut },
      { new: true, runValidators: true }
    );
    if (!demande) return res.status(404).json({ error: 'Demande achat introuvable' });
    res.json(demande);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
};

exports.getProduits = async (req, res) => {
  try {
    const data = await ProduitGpao.find({}).sort({ code: 1 });
    res.json({ data, total: data.length });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.createProduit = async (req, res) => {
  try {
    const quantite = Number(req.body.quantite || 0);
    const produit = await ProduitGpao.create({
      code: String(req.body.code || await nextCode(ProduitGpao, 'code', 'PRD-', 3)).toUpperCase(),
      codeProduit: req.body.codeProduit || '',
      nom: req.body.nom,
      designation: req.body.designation || '',
      famille: req.body.famille || '',
      unite: req.body.unite || 'pcs',
      statut: req.body.statut || 'Actif',
      qualite: req.body.qualite || 'Conforme',
      quantite,
      emplacement: req.body.emplacement || '',
      produitDispo: quantite > 0 ? 'Disponible' : 'Indisponible',
      description: req.body.description || '',
    });
    res.status(201).json(produit);
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ error: 'Code produit deja utilise' });
    res.status(400).json({ error: err.message });
  }
};

exports.updateProduit = async (req, res) => {
  try {
    const payload = { ...req.body };
    if (payload.quantite !== undefined) {
      payload.quantite = Number(payload.quantite || 0);
      payload.produitDispo = payload.quantite > 0 ? 'Disponible' : 'Indisponible';
    }
    const produit = await ProduitGpao.findOneAndUpdate(
      { code: String(req.params.code).toUpperCase() },
      payload,
      { new: true, runValidators: true }
    );
    if (!produit) return res.status(404).json({ error: 'Produit introuvable' });
    res.json(produit);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
};

exports.deleteProduit = async (req, res) => {
  try {
    const produit = await ProduitGpao.findOneAndDelete({ code: String(req.params.code).toUpperCase() });
    if (!produit) return res.status(404).json({ error: 'Produit introuvable' });
    res.json({ message: 'Produit supprime', produit });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
};

exports.getUtilisateursGpao = async (req, res) => {
  try {
    const data = await UtilisateurGpao.find({}).sort({ role: 1, nom: 1 });
    res.json({ data, total: data.length });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.createUtilisateurGpao = async (req, res) => {
  try {
    const user = await UtilisateurGpao.create(req.body);
    res.status(201).json(user);
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ error: 'Email deja utilise' });
    res.status(400).json({ error: err.message });
  }
};

exports.updateUtilisateurGpao = async (req, res) => {
  try {
    const user = await UtilisateurGpao.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
    if (!user) return res.status(404).json({ error: 'Utilisateur introuvable' });
    res.json(user);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
};

exports.deleteUtilisateurGpao = async (req, res) => {
  try {
    const user = await UtilisateurGpao.findByIdAndDelete(req.params.id);
    if (!user) return res.status(404).json({ error: 'Utilisateur introuvable' });
    res.json({ message: 'Utilisateur supprime', user });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
};

exports.loginGpao = async (req, res) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    if (!email || !password) return res.status(400).json({ error: 'Email et mot de passe requis' });

    const user = await UtilisateurGpao.findOne({ email }).select('+password');
    if (!user || !user.actif || user.password !== password) {
      return res.status(401).json({ error: 'Email ou mot de passe incorrect' });
    }

    res.json({
      email: user.email,
      name: `${user.prenom} ${user.nom}`.trim(),
      role: roleToFront[user.role] || 'atelier',
      dbRole: user.role,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

const productionResources = {
  pdp: { model: PdpGpao, codeField: 'code', prefix: 'PDP-', digits: 3, search: ['code', 'produit', 'scenario'] },
  boms: { model: BomGpao, codeField: 'code', prefix: 'BOM-', digits: 3, search: ['code', 'codeProduit', 'designation', 'composants'] },
  gammes: { model: GammeGpao, codeField: 'code', prefix: 'G-', digits: 3, search: ['code', 'designationOperation', 'machineAssociee', 'competenceRequise'] },
  planning: { model: PlanningGpao, codeField: 'code', prefix: 'PL-', digits: 3, search: ['code', 'machine', 'centreCharge', 'statut'] },
  'planning-main-doeuvre': { model: PlanningMainDoeuvreGpao, codeField: 'code', prefix: 'MO-', digits: 3, search: ['code', 'mainDoeuvre', 'competence', 'machine'] },
  'planning-matieres': { model: PlanningMatieresGpao, codeField: 'code', prefix: 'MAT-', digits: 3, search: ['code', 'produit', 'composant'] },
  'saisies-production': { model: SaisieProductionGpao, codeField: 'code', prefix: 'SAI-', digits: 3, search: ['code', 'of', 'produit', 'machine', 'commentaire'] },
  'anomalies-atelier': { model: AnomalieAtelierGpao, codeField: 'code', prefix: 'ANO-', digits: 3, search: ['code', 'of', 'machine', 'description', 'severite', 'statut'] },
  ofs: { model: OrdreFabricationGpao, codeField: 'numeroOF', prefix: 'OF-', digits: 4, search: ['numeroOF', 'produit', 'priorite', 'statut'] },
  qualite: { model: ControleQualiteGpao, codeField: 'code', prefix: 'CQ-', digits: 3, search: ['code', 'produit', 'critere', 'resultat', 'statut'] },
  'controles-qualite': { model: ControleQualiteCompletGpao, codeField: 'code', prefix: 'CQ-', digits: 3, search: ['code', 'produit', 'of', 'critereControle', 'resultat'] },
  'non-conformites-qualite': { model: NonConformiteQualiteGpao, codeField: 'numeroNC', prefix: 'NC-', digits: 3, search: ['numeroNC', 'controleCode', 'produit', 'of', 'typeDefaut', 'gravite', 'statut'] },
  'tracabilite-qualite': { model: TracabiliteQualiteGpao, codeField: 'code', prefix: 'TR-', digits: 3, search: ['code', 'numeroLot', 'produit', 'of', 'matieresConsommees', 'resultatsControles', 'ncAssociees'] },
  stocks: { model: StockGpao, codeField: 'reference', prefix: 'STK-', digits: 3, search: ['reference', 'codeProduit', 'produit', 'designation', 'qualite', 'emplacement'] },
};

function resourceConfig(req, res) {
  const config = productionResources[req.params.resource];
  if (!config) {
    res.status(404).json({ error: 'Module production introuvable' });
    return null;
  }
  return config;
}

function mongoOrCodeFilter(id, codeField) {
  return mongoose.Types.ObjectId.isValid(id) ? { $or: [{ _id: id }, { [codeField]: String(id).toUpperCase() }] } : { [codeField]: String(id).toUpperCase() };
}

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function syncProduitQuantites(produitNames) {
  const names = [...new Set(produitNames.map((name) => String(name || '').trim()).filter(Boolean))];
  for (const nom of names) {
    const produit = await ProduitGpao.findOne({ nom });
    if (!produit) continue;
    const saisies = await SaisieProductionGpao.find({ produit: nom });
    const quantite = saisies.reduce((sum, saisie) => {
      const bonnesPieces = Math.max(0, Number(saisie.quantiteProduite || 0) - Number(saisie.rebuts || 0));
      return sum + bonnesPieces;
    }, 0);
    produit.quantite = quantite;
    produit.produitDispo = quantite > 0 ? 'Disponible' : 'Indisponible';
    await produit.save();
  }
}

exports.getProductionResource = async (req, res) => {
  try {
    const config = resourceConfig(req, res);
    if (!config) return;
    const filter = {};
    if (req.query.search) {
      filter.$or = config.search.map((field) => ({ [field]: { $regex: req.query.search, $options: 'i' } }));
    }
    if (req.query.statut) filter.statut = req.query.statut;
    if (req.query.date) {
      const start = new Date(req.query.date);
      const end = new Date(start);
      end.setDate(end.getDate() + 1);
      filter.date = { $gte: start, $lt: end };
    }
    if (req.query.machine) filter.machine = { $regex: req.query.machine, $options: 'i' };
    if (req.query.centreCharge) filter.centreCharge = { $regex: req.query.centreCharge, $options: 'i' };
    const data = await config.model.find(filter).sort({ createdAt: -1 });
    res.json({ data, total: data.length });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.createProductionResource = async (req, res) => {
  try {
    const config = resourceConfig(req, res);
    if (!config) return;
    const payload = { ...req.body };
    if (req.params.resource === 'stocks') {
      const designation = String(payload.designation || payload.produit || '').trim();
      const produit = String(payload.produit || payload.designation || '').trim();
      const emplacement = String(payload.emplacement || '').trim();
      const existingStocks = await StockGpao.find({
        emplacement: { $regex: `^${escapeRegex(emplacement)}$`, $options: 'i' },
        $or: [
          { designation: { $regex: `^${escapeRegex(designation)}$`, $options: 'i' } },
          { produit: { $regex: `^${escapeRegex(produit)}$`, $options: 'i' } },
        ],
      }).sort({ createdAt: 1, reference: 1 });
      if (existingStocks.length) {
        const keep = existingStocks[0];
        const remove = existingStocks.slice(1);
        keep.quantiteDisponible = existingStocks.reduce((sum, stock) => sum + Number(stock.quantiteDisponible || 0), 0) + Number(payload.quantiteDisponible || 0);
        keep.seuilMinimum = Number(payload.seuilMinimum ?? keep.seuilMinimum ?? 0);
        keep.emplacement = payload.emplacement || keep.emplacement;
        keep.qualite = payload.qualite || keep.qualite;
        keep.produit = keep.produit || produit;
        keep.designation = keep.designation || designation;
        keep.historiqueMouvements = payload.historiqueMouvements || 'Entree matiere premiere';
        await keep.save();
        if (remove.length) await StockGpao.deleteMany({ _id: { $in: remove.map((stock) => stock._id) } });
        return res.status(200).json(keep);
      }
    }
    payload[config.codeField] = String(payload[config.codeField] || await nextUniqueCode(config.model, config.codeField, config.prefix, config.digits)).toUpperCase();
    if (req.params.resource === 'tracabilite-qualite' && !payload.numeroLot) {
      const count = await config.model.countDocuments();
      payload.numeroLot = `LOT-${String(count + 1).padStart(3, '0')}`;
    }
    const doc = await config.model.create(payload);
    if (req.params.resource === 'saisies-production') {
      await syncProduitQuantites([doc.produit]);
    }
    res.status(201).json(doc);
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ error: 'Code deja utilise' });
    res.status(400).json({ error: err.message });
  }
};

exports.updateProductionResource = async (req, res) => {
  try {
    const config = resourceConfig(req, res);
    if (!config) return;
    const filter = mongoOrCodeFilter(req.params.id, config.codeField);
    const previous = req.params.resource === 'saisies-production' ? await config.model.findOne(filter) : null;
    const doc = await config.model.findOneAndUpdate(
      filter,
      req.body,
      { new: true, runValidators: true }
    );
    if (!doc) return res.status(404).json({ error: 'Element introuvable' });
    if (req.params.resource === 'saisies-production') {
      await syncProduitQuantites([previous?.produit, doc.produit]);
    }
    res.json(doc);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
};

exports.deleteProductionResource = async (req, res) => {
  try {
    const config = resourceConfig(req, res);
    if (!config) return;
    const doc = await config.model.findOneAndDelete(mongoOrCodeFilter(req.params.id, config.codeField));
    if (!doc) return res.status(404).json({ error: 'Element introuvable' });
    if (req.params.resource === 'saisies-production') {
      await syncProduitQuantites([doc.produit]);
    }
    res.json({ message: 'Element supprime', data: doc });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
};

exports.productionDashboard = async (req, res) => {
  try {
    const [ofs, stocks, qualite, centres, machines] = await Promise.all([
      OrdreFabricationGpao.find({}),
      StockGpao.find({}),
      ControleQualiteGpao.find({}),
      CentreCharge.find({ actif: true }),
      Equipement.find({ actif: true }),
    ]);
    const trsValues = machines.map((m) => Number(m.trs || m.indicateurs?.disponibilite || 0)).filter(Boolean);
    const rebuts = qualite.filter((q) => q.statut === 'Non conforme').length;
    const chargeCentres = centres.map((centre) => {
      const centreMachines = machines.filter((m) => (m.centreCharge || m.localisation?.ligne) === centre.nom);
      const charge = centreMachines.length * 40;
      const capacite = centreMachines.reduce((sum, machine) => sum + (Number(machine.heuresParJour ?? 8) * 6), 0);
      return { centre: centre.nom, capacite, charge, taux: Math.round((charge / Math.max(1, capacite)) * 100) };
    });
    const alertes = [
      ...stocks.filter((s) => s.quantiteDisponible <= s.seuilMinimum).map((s) => ({ type: 'Stock', message: `${s.reference} sous seuil minimum` })),
      ...qualite.filter((q) => q.statut === 'Non conforme').map((q) => ({ type: 'Qualite', message: `${q.produit} non conforme: ${q.critere}` })),
      ...chargeCentres.filter((c) => c.taux > 100).map((c) => ({ type: 'Production', message: `${c.centre} en surcharge` })),
    ];
    res.json({
      kpis: {
        ofEnCours: ofs.filter((of) => of.statut === 'En cours').length,
        ofTermines: ofs.filter((of) => ['Termine', 'Cloture'].includes(of.statut)).length,
        trs: Math.round(trsValues.reduce((sum, value) => sum + value, 0) / Math.max(1, trsValues.length)),
        tauxRebuts: Math.round((rebuts / Math.max(1, qualite.length)) * 100),
      },
      chargeCentres,
      alertes,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};
