const mongoose = require('mongoose');
const Medication = require('../models/Medication');
const { getDatabaseStatus } = require('../config/db');
const { escapeRegex } = require('../middleware/sanitize');
const { memory } = require('./storeState');

const computeMedStatus = (med) => {
  if (med.status === 'completed') return 'completed';
  const today = new Date().toISOString().split('T')[0];
  const end = new Date(med.endDate).toISOString().split('T')[0];
  return today > end ? 'expired' : 'active';
};

const getMedications = async (options = {}) => {
  const { ownerId, status, search } = options;
  if (!ownerId) return [];
  let list = [];

  if (getDatabaseStatus().isConnected) {
    const query = { ownerId: String(ownerId) };
    if (status && status !== 'all' && ['active', 'completed', 'expired'].includes(status)) {
      query.status = status;
    }
    if (search && typeof search === 'string' && search.trim()) {
      const regex = new RegExp(escapeRegex(search.trim()), 'i');
      query.$or = [{ name: regex }, { instructions: regex }];
    }
    list = await Medication.find(query).sort({ createdAt: -1 }).lean();
  } else {
    list = memory.medications.filter((m) => String(m.ownerId) === String(ownerId));
    if (status && status !== 'all') list = list.filter((m) => m.status === status);
    if (search && typeof search === 'string' && search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter(
        (m) =>
          (m.name && m.name.toLowerCase().includes(q)) ||
          (m.instructions && m.instructions.toLowerCase().includes(q))
      );
    }
  }

  return list.map((m) => ({ ...m, status: computeMedStatus(m) }));
};

const getMedicationById = async (id) => {
  if (getDatabaseStatus().isConnected) {
    if (!mongoose.Types.ObjectId.isValid(id)) return null;
    const med = await Medication.findById(id).lean();
    return med ? { ...med, status: computeMedStatus(med) } : null;
  }
  const found = memory.medications.find((m) => String(m._id) === String(id));
  return found ? { ...found, status: computeMedStatus(found) } : null;
};

const createMedication = async (data) => {
  const status = data.status || computeMedStatus(data);
  const payload = {
    ownerId: String(data.ownerId),
    name: data.name,
    dosage: data.dosage,
    frequency: data.frequency,
    times: data.times,
    startDate: data.startDate,
    endDate: data.endDate,
    instructions: data.instructions || '',
    status,
    logs: [],
  };

  if (getDatabaseStatus().isConnected) {
    const saved = await new Medication(payload).save();
    const obj = saved.toObject();
    return { ...obj, status: computeMedStatus(obj) };
  }

  const newMed = {
    _id: 'med_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8),
    ...payload,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  memory.medications.unshift(newMed);
  return newMed;
};

const updateMedication = async (id, updateData) => {
  const safeUpdate = {};
  const allowedKeys = ['name', 'dosage', 'frequency', 'times', 'startDate', 'endDate', 'instructions', 'status'];
  for (const key of allowedKeys) {
    if (updateData[key] !== undefined) {
      safeUpdate[key] = updateData[key];
    }
  }

  if (getDatabaseStatus().isConnected) {
    if (!mongoose.Types.ObjectId.isValid(id)) return null;
    const updated = await Medication.findByIdAndUpdate(
      id,
      { ...safeUpdate, updatedAt: new Date() },
      { new: true, runValidators: true }
    ).lean();
    return updated ? { ...updated, status: computeMedStatus(updated) } : null;
  }

  const idx = memory.medications.findIndex((m) => String(m._id) === String(id));
  if (idx === -1) return null;
  memory.medications[idx] = {
    ...memory.medications[idx],
    ...safeUpdate,
    updatedAt: new Date().toISOString(),
  };
  memory.medications[idx].status = computeMedStatus(memory.medications[idx]);
  return memory.medications[idx];
};

const deleteMedication = async (id) => {
  if (getDatabaseStatus().isConnected) {
    if (!mongoose.Types.ObjectId.isValid(id)) return false;
    const deleted = await Medication.findByIdAndDelete(id).lean();
    return !!deleted;
  }
  const prevLen = memory.medications.length;
  memory.medications = memory.medications.filter((m) => String(m._id) !== String(id));
  return memory.medications.length < prevLen;
};

const logMedicationDose = async (id, doseInfo) => {
  const { date, time, status } = doseInfo;
  const logEntry = { date, time, status, recordedAt: new Date().toISOString() };

  if (getDatabaseStatus().isConnected) {
    if (!mongoose.Types.ObjectId.isValid(id)) return null;
    const med = await Medication.findById(id);
    if (!med) return null;
    if (!Array.isArray(med.logs)) med.logs = [];
    const idx = med.logs.findIndex((l) => l.date === date && l.time === time);
    if (idx >= 0) {
      med.logs[idx].status = status;
      med.logs[idx].recordedAt = new Date();
    } else {
      med.logs.push(logEntry);
    }
    const obj = (await med.save()).toObject();
    return { ...obj, status: computeMedStatus(obj) };
  }

  const med = memory.medications.find((m) => String(m._id) === String(id));
  if (!med) return null;
  if (!Array.isArray(med.logs)) med.logs = [];
  const idx = med.logs.findIndex((l) => l.date === date && l.time === time);
  if (idx >= 0) {
    med.logs[idx] = logEntry;
  } else {
    med.logs.push(logEntry);
  }
  med.updatedAt = new Date().toISOString();
  return { ...med, status: computeMedStatus(med) };
};

module.exports = {
  getMedications,
  getMedicationById,
  createMedication,
  updateMedication,
  deleteMedication,
  logMedicationDose,
};
