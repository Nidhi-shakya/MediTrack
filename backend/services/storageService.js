const storeState = require('./storeState');
const patientStorage = require('./patientStorage');
const prescriptionStorage = require('./prescriptionStorage');
const authStorage = require('./authStorage');
const medicationStorage = require('./medicationStorage');

module.exports = {
  setSocketIO: storeState.setSocketIO,
  broadcastQueueUpdate: storeState.broadcastQueueUpdate,
  resetInMemoryStores: storeState.resetInMemoryStores,
  seedDatabase: storeState.seedDatabase,
  ...patientStorage,
  ...prescriptionStorage,
  ...authStorage,
  ...medicationStorage,
};
