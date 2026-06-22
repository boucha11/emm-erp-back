const mongoose = require('mongoose');
const logger   = require('./logger');

const connectDB = async () => {
  try {
    const conn = await mongoose.connect(process.env.MONGO_URI, {
      // Mongoose 8 — options minimales
      serverSelectionTimeoutMS: 5000,
      socketTimeoutMS: 45000,
    });

    logger.info(`MongoDB connecté : ${conn.connection.host} / ${conn.connection.name}`);

    // Events
    mongoose.connection.on('disconnected', () => logger.warn('MongoDB déconnecté'));
    mongoose.connection.on('reconnected',  () => logger.info('MongoDB reconnecté'));
    mongoose.connection.on('error', (err)  => logger.error('MongoDB error', { err: err.message }));

  } catch (err) {
    logger.error('Echec connexion MongoDB', { err: err.message });
    process.exit(1);
  }
};

const disconnectDB = async () => {
  await mongoose.connection.close();
  logger.info('MongoDB fermé proprement');
};

module.exports = { connectDB, disconnectDB };
