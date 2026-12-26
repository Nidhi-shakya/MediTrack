const mongoose = require('mongoose');
const Patient = require('../models/Patient');
const { getDatabaseStatus } = require('../config/db');
const { escapeRegex } = require('../middleware/sanitize');
const { memory, broadcastQueueUpdate } = require('./storeState');

const sortQueue = (patients) => {
  return [...patients].sort((a, b) => {
    if (a.status === 'In-Consultation' && b.status !== 'In-Consultation') return -1;
    if (b.status === 'In-Consultation' && a.status !== 'In-Consultation') return 1;
    if (a.status === 'Waiting' && b.status === 'Completed') return -1;
    if (b.status === 'Waiting' && a.status === 'Completed') return 1;
    if (a.status === 'Waiting' && b.status === 'Waiting') {
      return new Date(a.createdAt) - new Date(b.createdAt);
    }
    return new Date(b.createdAt) - new Date(a.createdAt);
  });
};

const generateNextToken = async () => {
  const list = getDatabaseStatus().isConnected
    ? await Patient.find({}, 'tokenNumber').lean()
    : memory.patients;

  const nums = list
    .map((p) => {
      const match = (p.tokenNumber || '').match(/\d+/);
      return match ? parseInt(match[0], 10) : 100;
    })
    .filter((n) => !isNaN(n));

  const max = nums.length > 0 ? Math.max(...nums) : 100;
  return `T-${max + 1}`;
};

const getPatients = async (options = {}) => {
  const { search, status, page, limit } = options;
  let list = [];

  if (getDatabaseStatus().isConnected) {
    const query = {};
    if (status && ['Waiting', 'In-Consultation', 'Completed'].includes(status)) {
      query.status = status;
    }
    if (search && typeof search === 'string' && search.trim()) {
      const regex = new RegExp(escapeRegex(search.trim()), 'i');
      query.$or = [{ name: regex }, { tokenNumber: regex }, { phone: regex }];
    }
    list = await Patient.find(query).populate('prescription').lean();
  } else {
    list = memory.patients;
    if (status) list = list.filter((p) => p.status === status);
    if (search && typeof search === 'string' && search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter(
        (p) =>
          (p.name && p.name.toLowerCase().includes(q)) ||
          (p.tokenNumber && p.tokenNumber.toLowerCase().includes(q)) ||
          (p.phone && p.phone.includes(q))
      );
    }
  }

  const sorted = sortQueue(list);

  if (page && limit) {
    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
    const start = (pageNum - 1) * limitNum;
    return {
      data: sorted.slice(start, start + limitNum),
      pagination: {
        total: sorted.length,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(sorted.length / limitNum),
      },
    };
  }
  return sorted;
};

const getPublicQueue = async () => {
  const list = getDatabaseStatus().isConnected
    ? await Patient.find({ status: { $in: ['Waiting', 'In-Consultation'] } }, 'tokenNumber status createdAt').lean()
    : memory.patients
        .filter((p) => p.status === 'Waiting' || p.status === 'In-Consultation')
        .map((p) => ({ tokenNumber: p.tokenNumber, status: p.status, createdAt: p.createdAt }));

  let waitingIndex = 0;
  return sortQueue(list).map((p) => {
    const isWaiting = p.status === 'Waiting';
    const position = isWaiting ? ++waitingIndex : 0;
    return {
      tokenNumber: p.tokenNumber,
      status: p.status,
      queuePosition: position,
      estimatedWaitMinutes: isWaiting ? (position - 1) * 10 : 0,
    };
  });
};

const getPatientById = async (id) => {
  if (getDatabaseStatus().isConnected) {
    if (!mongoose.Types.ObjectId.isValid(id)) return null;
    return Patient.findById(id).populate('prescription').lean();
  }
  const found = memory.patients.find((p) => String(p._id) === String(id));
  if (!found) return null;
  const copy = { ...found };
  if (copy.prescription) {
    copy.prescription =
      memory.prescriptions.find((rx) => String(rx._id) === String(copy.prescription)) || copy.prescription;
  }
  return copy;
};

const createPatient = async (patientData) => {
  const tokenNumber = await generateNextToken();
  const payload = {
    name: patientData.name,
    age: patientData.age,
    gender: patientData.gender,
    phone: patientData.phone,
    temperature: patientData.temperature,
    symptoms: patientData.symptoms,
    tokenNumber,
    status: 'Waiting',
    prescription: null,
  };

  if (getDatabaseStatus().isConnected) {
    const saved = await new Patient(payload).save();
    const obj = saved.toObject();
    broadcastQueueUpdate('PATIENT_REGISTERED', obj);
    return obj;
  }

  const newPatient = {
    _id: 'pat_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8),
    ...payload,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  memory.patients.push(newPatient);
  broadcastQueueUpdate('PATIENT_REGISTERED', newPatient);
  return newPatient;
};

const updatePatientStatus = async (id, newStatus) => {
  if (getDatabaseStatus().isConnected) {
    if (!mongoose.Types.ObjectId.isValid(id)) return null;
    const updated = await Patient.findByIdAndUpdate(
      id,
      { status: newStatus, updatedAt: new Date() },
      { new: true, runValidators: true }
    ).lean();
    if (updated) broadcastQueueUpdate('PATIENT_UPDATED', updated);
    return updated;
  }

  const idx = memory.patients.findIndex((p) => String(p._id) === String(id));
  if (idx === -1) return null;
  memory.patients[idx].status = newStatus;
  memory.patients[idx].updatedAt = new Date().toISOString();
  broadcastQueueUpdate('PATIENT_UPDATED', memory.patients[idx]);
  return memory.patients[idx];
};

const deletePatient = async (id) => {
  if (getDatabaseStatus().isConnected) {
    if (!mongoose.Types.ObjectId.isValid(id)) return false;
    const deleted = await Patient.findByIdAndDelete(id).lean();
    if (deleted) broadcastQueueUpdate('PATIENT_DELETED', deleted);
    return !!deleted;
  }

  const idx = memory.patients.findIndex((p) => String(p._id) === String(id));
  if (idx === -1) return false;
  const [removed] = memory.patients.splice(idx, 1);
  broadcastQueueUpdate('PATIENT_DELETED', removed);
  return true;
};

const callNextPatient = async () => {
  const list = getDatabaseStatus().isConnected
    ? await Patient.find({ status: 'Waiting' }).lean()
    : memory.patients.filter((p) => p.status === 'Waiting');

  if (list.length === 0) return null;
  const nextPatient = sortQueue(list)[0];
  return updatePatientStatus(nextPatient._id, 'In-Consultation').then((updated) => {
    if (updated) broadcastQueueUpdate('PATIENT_CALLED', updated);
    return updated;
  });
};

module.exports = {
  getPatients,
  getPublicQueue,
  getPatientById,
  createPatient,
  updatePatientStatus,
  deletePatient,
  callNextPatient,
};
