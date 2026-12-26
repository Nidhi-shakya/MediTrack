const mongoose = require('mongoose');
const Patient = require('../models/Patient');
const Prescription = require('../models/Prescription');
const { getDatabaseStatus } = require('../config/db');
const { memory, broadcastQueueUpdate } = require('./storeState');

const createPrescription = async (rxData) => {
  const payload = {
    patientId: rxData.patientId,
    patientName: rxData.patientName,
    tokenNumber: rxData.tokenNumber,
    doctorName: rxData.doctorName,
    diagnosis: rxData.diagnosis,
    medicines: rxData.medicines,
    notes: rxData.notes,
    doctorNotes: rxData.doctorNotes,
    followUpDate: rxData.followUpDate,
  };

  if (getDatabaseStatus().isConnected) {
    const saved = await new Prescription(payload).save();
    const savedRx = saved.toObject();
    await Patient.findByIdAndUpdate(payload.patientId, {
      status: 'Completed',
      prescription: savedRx._id,
      updatedAt: new Date(),
    });
    broadcastQueueUpdate('PRESCRIPTION_ISSUED', { tokenNumber: payload.tokenNumber, status: 'Completed' });
    return savedRx;
  }

  const savedRx = {
    _id: 'rx_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8),
    ...payload,
    createdAt: new Date().toISOString(),
  };
  memory.prescriptions.push(savedRx);
  const patIdx = memory.patients.findIndex((p) => String(p._id) === String(payload.patientId));
  if (patIdx !== -1) {
    memory.patients[patIdx].status = 'Completed';
    memory.patients[patIdx].prescription = savedRx;
    memory.patients[patIdx].updatedAt = new Date().toISOString();
  }
  broadcastQueueUpdate('PRESCRIPTION_ISSUED', { tokenNumber: payload.tokenNumber, status: 'Completed' });
  return savedRx;
};

const getPrescriptions = async () => {
  if (getDatabaseStatus().isConnected) {
    return Prescription.find().sort({ createdAt: -1 }).lean();
  }
  return [...memory.prescriptions].reverse();
};

const getPrescriptionsByPatientId = async (patientId) => {
  if (getDatabaseStatus().isConnected) {
    if (!mongoose.Types.ObjectId.isValid(patientId)) return [];
    return Prescription.find({ patientId }).sort({ createdAt: -1 }).lean();
  }
  return memory.prescriptions.filter((p) => String(p.patientId) === String(patientId)).reverse();
};

module.exports = {
  createPrescription,
  getPrescriptions,
  getPrescriptionsByPatientId,
};
