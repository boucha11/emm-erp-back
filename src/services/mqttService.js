/**
 * Service MQTT IoT — CDC §4.4
 * Collecte données capteurs, détection anomalies, création OT automatique
 * Broker : Mosquitto (CDC §7.1)
 */
const mqtt   = require('mqtt');
const logger = require('../config/logger');

let client = null;

const connectMQTT = () => {
  const broker = process.env.MQTT_BROKER || 'mqtt://localhost:1883';
  client = mqtt.connect(broker, {
    clientId: `gmao_backend_${Date.now()}`,
    clean: true,
    reconnectPeriod: 5000,
    connectTimeout: 10000,
  });

  client.on('connect', () => {
    logger.info('MQTT connecté', { broker });

    // S'abonner à tous les capteurs  (CDC §4.4 – Topics MQTT)
    const topics = [
      'gmao/iot/capteurs/#',         // température, vibration, courant, pression
      'gmao/iot/alertes',            // alertes IoT
      'gmao/iot/compteurs/#',        // compteurs cycles / heures
    ];
    topics.forEach(t => client.subscribe(t, err => {
      if (err) logger.error('MQTT subscribe error', { topic: t, err: err.message });
      else     logger.info('MQTT abonné', { topic: t });
    }));
  });

  // ── Réception message capteur
  client.on('message', async (topic, payload) => {
    try {
      const data = JSON.parse(payload.toString());

      // Déduire le type de capteur depuis le topic
      // ex: gmao/iot/capteurs/PRES-01/temperature  → machineCode=PRES-01 type=temperature
      const parts = topic.split('/');
      if (parts[2] === 'capteurs' && parts.length >= 5) {
        const machineCode  = parts[3];
        const typeCapteur  = parts[4];

        // Appel au contrôleur IoT (réutilisation de la logique)
        const { CapteurIoT } = require('../models/gmaoModels');
        const Equipement      = require('../models/Equipement');
        const OrdreTravail    = require('../models/OrdreTravail');

        const equip = await Equipement.findOne({ code: machineCode, actif: true });
        if (!equip) return;

        const capCfg       = equip.capteursIoT?.find(c => c.type === typeCapteur);
        const valeur        = parseFloat(data.valeur ?? data.value ?? 0);
        let   niveauAlerte  = 0;

        if (capCfg?.seuils) {
          if (valeur >= capCfg.seuils.critique) niveauAlerte = 3;
          else if (valeur >= capCfg.seuils.warning)  niveauAlerte = 2;
          else if (valeur >= capCfg.seuils.warning * 0.9) niveauAlerte = 1;
        }

        // Sauvegarder mesure MongoDB
        await CapteurIoT.create({
          equipement:      equip._id,
          machineCode,
          typeCapteur,
          valeur,
          unite:           data.unite || data.unit || '',
          timestamp:       data.timestamp ? new Date(data.timestamp) : new Date(),
          niveauAlerte,
          anomalieDetectee: niveauAlerte >= 2,
          scorAnomalie:    data.anomaly_score || 0,
          predictedFailure:data.predicted_failure_hours || null,
        });

        // ── Niveau 3 : OT urgent automatique (CDC §4.4)
        if (niveauAlerte === 3) {
          const existe = await OrdreTravail.findOne({
            equipement: equip._id,
            priorite: 'urgente',
            statut: { $nin: ['cloture','annule'] },
            createdAt: { $gte: new Date(Date.now() - 3600000) },
          });
          if (!existe) {
            await OrdreTravail.create({
              equipement: equip._id,
              type: 'curative',
              titre: `[IOT URGENCE] ${typeCapteur} critique — ${machineCode}`,
              description: `Valeur: ${valeur} (seuil critique: ${capCfg?.seuils?.critique}). OT créé automatiquement par IoT.`,
              priorite: 'urgente',
              statut: 'nouveau',
              machineArretee: true,
            });
            await Equipement.findByIdAndUpdate(equip._id, { statut: 'en_panne' });

            // Publier alerte sur le topic alertes
            publishAlerte({
              niveau: 3,
              machine: machineCode,
              type: typeCapteur,
              valeur,
              message: `URGENCE: ${typeCapteur} critique sur ${machineCode}`,
            });

            logger.warn('[MQTT] OT urgent créé', { machineCode, typeCapteur, valeur });
          }
        }

        // ── Niveau 2 : OT conditionnel (CDC §4.4)
        if (niveauAlerte === 2) {
          const existe = await OrdreTravail.findOne({
            equipement: equip._id,
            type: 'conditionnelle',
            statut: { $nin: ['cloture','annule'] },
            createdAt: { $gte: new Date(Date.now() - 86400000) },
          });
          if (!existe) {
            await OrdreTravail.create({
              equipement: equip._id,
              type: 'conditionnelle',
              titre: `[IOT ATTENTION] ${typeCapteur} élevé — ${machineCode}`,
              description: `Valeur: ${valeur}. Inspection recommandée dans 48h.`,
              priorite: 'haute',
              statut: 'nouveau',
              datePrevisionnelle: new Date(Date.now() + 48 * 3600000),
            });
            logger.info('[MQTT] OT conditionnel créé', { machineCode, typeCapteur, valeur });
          }
        }
      }
    } catch (err) {
      logger.error('MQTT message error', { topic, err: err.message });
    }
  });

  client.on('error',      err  => logger.error('MQTT error',       { err: err.message }));
  client.on('offline',    ()   => logger.warn ('MQTT hors ligne'));
  client.on('reconnect',  ()   => logger.info ('MQTT reconnexion...'));
  client.on('disconnect', ()   => logger.info ('MQTT déconnecté'));
};

// ── Publier une alerte IoT
const publishAlerte = (data) => {
  if (!client?.connected) return;
  const topic = process.env.MQTT_TOPIC_ALERTS || 'gmao/iot/alertes';
  client.publish(topic, JSON.stringify({ ...data, timestamp: new Date().toISOString() }), { qos: 1 });
};

// ── Simuler données IoT (développement uniquement)
const simulerCapteurs = () => {
  if (process.env.NODE_ENV !== 'development') return;
  const machines = ['PRES-01', 'CN-01', 'COMP-01'];
  const capteurs = ['temperature', 'vibration', 'pression', 'courant'];

  setInterval(() => {
    const machine = machines[Math.floor(Math.random() * machines.length)];
    const capteur = capteurs[Math.floor(Math.random() * capteurs.length)];
    const valeur  = +(Math.random() * 100).toFixed(2);
    const topic   = `gmao/iot/capteurs/${machine}/${capteur}`;
    if (client?.connected) {
      client.publish(topic, JSON.stringify({ valeur, unite: capteur === 'temperature' ? '°C' : capteur === 'pression' ? 'bar' : capteur === 'courant' ? 'A' : 'mm/s', timestamp: new Date().toISOString() }));
    }
  }, 5000);
  logger.info('[MQTT] Simulation capteurs activée (dev mode)');
};

module.exports = { connectMQTT, publishAlerte, simulerCapteurs, getClient: () => client };
