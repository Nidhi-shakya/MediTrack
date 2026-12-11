const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const Patient = require('../models/Patient');
const Prescription = require('../models/Prescription');
const Staff = require('../models/Staff');
const PatientUser = require('../models/PatientUser');
const Medication = require('../models/Medication');
const { getDatabaseStatus } = require('../config/db');
const { escapeRegex } = require('../middleware/sanitize');

const MAX_FAILED_LOGIN_ATTEMPTS = 5;
const LOCK_DURATION_MS = 15 * 60 * 1000;

const buildInitialStaff = () => {
  const list = [];
  const recCred = process.env.RECEPTION_PASSWORD || process.env.RECEPTION_PIN || '1234';
  const docCred = process.env.DOCTOR_PASSWORD || process.env.DOCTOR_PIN || '1234';

  if (recCred) {
    list.push({
      _id: 'staff_rec_01',
      username: 'reception',
      name: 'Front Desk Receptionist (Counter 1)',
      role: 'reception',
      passwordHash: bcrypt.hashSync(String(recCred).trim(), 12),
      refreshTokens: [],
      failedLoginAttempts: 0,
      lockUntil: null,
      passwordChangedAt: null,
      isActive: true,
    });
  }

  if (docCred) {
    list.push({
      _id: 'staff_doc_01',
      username: 'doctor',
      name: 'Dr. A. Verma (MBBS, MD - General Medicine)',
      role: 'doctor',
      passwordHash: bcrypt.hashSync(String(docCred).trim(), 12),
      refreshTokens: [],
      failedLoginAttempts: 0,
      lockUntil: null,
      passwordChangedAt: null,
      isActive: true,
    });
  }

  return list;
};

const now = Date.now();

const initialPatients = [
  {
    _id: '65f1a101b1c2d3e4f5a00101',
    tokenNumber: 'T-101',
    name: 'Ramesh Sharma',
    age: 68,
    gender: 'Male',
    phone: '9876543210',
    symptoms: 'Chest discomfort and fatigue',
    temperature: 102.4,
    status: 'Waiting',
    prescription: null,
    createdAt: new Date(now - 45 * 60 * 1000).toISOString(),
    updatedAt: new Date(now - 45 * 60 * 1000).toISOString(),
  },
  {
    _id: '65f1a101b1c2d3e4f5a00102',
    tokenNumber: 'T-102',
    name: 'Sunita Patel',
    age: 54,
    gender: 'Female',
    phone: '9823456789',
    symptoms: 'Fever and body aches for 3 days',
    temperature: 100.8,
    status: 'Waiting',
    prescription: null,
    createdAt: new Date(now - 30 * 60 * 1000).toISOString(),
    updatedAt: new Date(now - 30 * 60 * 1000).toISOString(),
  },
  {
    _id: '65f1a101b1c2d3e4f5a00103',
    tokenNumber: 'T-103',
    name: 'Priya Kaur',
    age: 32,
    gender: 'Female',
    phone: '9899001122',
    symptoms: 'Routine blood pressure review',
    temperature: 98.6,
    status: 'In-Consultation',
    prescription: null,
    createdAt: new Date(now - 20 * 60 * 1000).toISOString(),
    updatedAt: new Date(now - 20 * 60 * 1000).toISOString(),
  },
];

let inMemoryPatients = [];
let inMemoryPrescriptions = [];
let inMemoryStaff = [];
let inMemoryPatientUsers = [];
let inMemoryMedications = [];

const resetInMemoryStores = () => {
  inMemoryPatients = JSON.parse(JSON.stringify(initialPatients));
  inMemoryPrescriptions = [];
  inMemoryStaff = buildInitialStaff();
  inMemoryPatientUsers = [];
  inMemoryMedications = [];
};

resetInMemoryStores();

let ioInstance = null;

const setSocketIO = (io) => {
  ioInstance = io;
};

const broadcastQueueUpdate = (action, data = null) => {
  if (ioInstance) {
    try {
      ioInstance.emit('queue:updated', {
        action,
        tokenNumber: data?.tokenNumber || null,
        status: data?.status || null,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      console.warn('Socket emit warning:', err.message);
    }
  }
};

const computeMedStatus = (med) => {
  if (med.status === 'completed') return 'completed';
  const today = new Date().toISOString().split('T')[0];
  const end = new Date(med.endDate).toISOString().split('T')[0];
  return today > end ? 'expired' : 'active';
};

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
  let tokens = [];
  if (getDatabaseStatus().isConnected) {
    const list = await Patient.find({}, 'tokenNumber').lean();
    tokens = list.map((p) => p.tokenNumber);
  } else {
    tokens = inMemoryPatients.map((p) => p.tokenNumber);
  }
  const nums = tokens
    .map((t) => {
      const match = (t || '').match(/\d+/);
      return match ? parseInt(match[0], 10) : 100;
    })
    .filter((n) => !isNaN(n));
  const max = nums.length > 0 ? Math.max(...nums) : 100;
  return `T-${max + 1}`;
};

const applyFailedAttempt = (record) => {
  const attempts = (record.failedLoginAttempts || 0) + 1;
  record.failedLoginAttempts = attempts;
  if (attempts >= MAX_FAILED_LOGIN_ATTEMPTS) {
    record.lockUntil = new Date(Date.now() + LOCK_DURATION_MS);
  }
  return { attempts, locked: attempts >= MAX_FAILED_LOGIN_ATTEMPTS };
};

module.exports = {
  setSocketIO,
  broadcastQueueUpdate,
  resetInMemoryStores,

  getPatients: async (options = {}) => {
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
      list = inMemoryPatients;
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
  },

  getPublicQueue: async () => {
    let list = [];
    if (getDatabaseStatus().isConnected) {
      list = await Patient.find(
        { status: { $in: ['Waiting', 'In-Consultation'] } },
        'tokenNumber status createdAt'
      ).lean();
    } else {
      list = inMemoryPatients
        .filter((p) => p.status === 'Waiting' || p.status === 'In-Consultation')
        .map((p) => ({
          tokenNumber: p.tokenNumber,
          status: p.status,
          createdAt: p.createdAt,
        }));
    }

    const sorted = sortQueue(list);
    let waitingIndex = 0;
    return sorted.map((p) => {
      const isWaiting = p.status === 'Waiting';
      const position = isWaiting ? ++waitingIndex : 0;
      return {
        tokenNumber: p.tokenNumber,
        status: p.status,
        queuePosition: position,
        estimatedWaitMinutes: isWaiting ? (position - 1) * 10 : 0,
      };
    });
  },

  getPatientById: async (id) => {
    if (getDatabaseStatus().isConnected) {
      if (!mongoose.Types.ObjectId.isValid(id)) return null;
      return Patient.findById(id).populate('prescription').lean();
    }
    const found = inMemoryPatients.find((p) => String(p._id) === String(id));
    if (!found) return null;
    const copy = { ...found };
    if (copy.prescription) {
      copy.prescription =
        inMemoryPrescriptions.find((rx) => String(rx._id) === String(copy.prescription)) ||
        copy.prescription;
    }
    return copy;
  },

  createPatient: async (patientData) => {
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
      const doc = new Patient(payload);
      const saved = await doc.save();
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
    inMemoryPatients.push(newPatient);
    broadcastQueueUpdate('PATIENT_REGISTERED', newPatient);
    return newPatient;
  },

  updatePatientStatus: async (id, newStatus) => {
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

    const idx = inMemoryPatients.findIndex((p) => String(p._id) === String(id));
    if (idx === -1) return null;
    inMemoryPatients[idx].status = newStatus;
    inMemoryPatients[idx].updatedAt = new Date().toISOString();
    broadcastQueueUpdate('PATIENT_UPDATED', inMemoryPatients[idx]);
    return inMemoryPatients[idx];
  },

  deletePatient: async (id) => {
    if (getDatabaseStatus().isConnected) {
      if (!mongoose.Types.ObjectId.isValid(id)) return false;
      const deleted = await Patient.findByIdAndDelete(id).lean();
      if (deleted) broadcastQueueUpdate('PATIENT_DELETED', deleted);
      return !!deleted;
    }

    const idx = inMemoryPatients.findIndex((p) => String(p._id) === String(id));
    if (idx === -1) return false;
    const [removed] = inMemoryPatients.splice(idx, 1);
    broadcastQueueUpdate('PATIENT_DELETED', removed);
    return true;
  },

  callNextPatient: async () => {
    let list = [];
    if (getDatabaseStatus().isConnected) {
      list = await Patient.find({ status: 'Waiting' }).lean();
    } else {
      list = inMemoryPatients.filter((p) => p.status === 'Waiting');
    }

    if (list.length === 0) return null;
    const sortedWaiting = sortQueue(list);
    const nextPatient = sortedWaiting[0];

    if (getDatabaseStatus().isConnected) {
      const updated = await Patient.findByIdAndUpdate(
        nextPatient._id,
        { status: 'In-Consultation', updatedAt: new Date() },
        { new: true }
      ).lean();
      broadcastQueueUpdate('PATIENT_CALLED', updated);
      return updated;
    }

    const idx = inMemoryPatients.findIndex((p) => String(p._id) === String(nextPatient._id));
    if (idx !== -1) {
      inMemoryPatients[idx].status = 'In-Consultation';
      inMemoryPatients[idx].updatedAt = new Date().toISOString();
      broadcastQueueUpdate('PATIENT_CALLED', inMemoryPatients[idx]);
      return inMemoryPatients[idx];
    }
    return null;
  },

  createPrescription: async (rxData) => {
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
      const doc = new Prescription(payload);
      const saved = await doc.save();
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
    inMemoryPrescriptions.push(savedRx);
    const patIdx = inMemoryPatients.findIndex((p) => String(p._id) === String(payload.patientId));
    if (patIdx !== -1) {
      inMemoryPatients[patIdx].status = 'Completed';
      inMemoryPatients[patIdx].prescription = savedRx;
      inMemoryPatients[patIdx].updatedAt = new Date().toISOString();
    }
    broadcastQueueUpdate('PRESCRIPTION_ISSUED', { tokenNumber: payload.tokenNumber, status: 'Completed' });
    return savedRx;
  },

  getPrescriptions: async () => {
    if (getDatabaseStatus().isConnected) {
      return Prescription.find().sort({ createdAt: -1 }).lean();
    }
    return [...inMemoryPrescriptions].reverse();
  },

  getPrescriptionsByPatientId: async (patientId) => {
    if (getDatabaseStatus().isConnected) {
      if (!mongoose.Types.ObjectId.isValid(patientId)) return [];
      return Prescription.find({ patientId }).sort({ createdAt: -1 }).lean();
    }
    return inMemoryPrescriptions
      .filter((p) => String(p.patientId) === String(patientId))
      .reverse();
  },

  findStaffByUsername: async (username) => {
    const cleanUser = String(username).toLowerCase().trim();
    if (getDatabaseStatus().isConnected) {
      return Staff.findOne({ username: cleanUser, isActive: true });
    }
    return inMemoryStaff.find((s) => s.username === cleanUser && s.isActive) || null;
  },

  findStaffByRole: async (role) => {
    const cleanRole = String(role).toLowerCase().trim();
    if (getDatabaseStatus().isConnected) {
      return Staff.findOne({ role: cleanRole, isActive: true });
    }
    return inMemoryStaff.find((s) => s.role === cleanRole && s.isActive) || null;
  },

  findStaffById: async (id) => {
    if (getDatabaseStatus().isConnected) {
      if (!mongoose.Types.ObjectId.isValid(id)) return null;
      return Staff.findOne({ _id: id, isActive: true });
    }
    return inMemoryStaff.find((s) => String(s._id) === String(id) && s.isActive) || null;
  },

  recordStaffFailedLogin: async (staffId) => {
    if (getDatabaseStatus().isConnected) {
      const staff = await Staff.findById(staffId);
      if (!staff) return { attempts: 0, locked: false };
      const result = applyFailedAttempt(staff);
      await staff.save();
      return result;
    }
    const staff = inMemoryStaff.find((s) => String(s._id) === String(staffId));
    if (!staff) return { attempts: 0, locked: false };
    return applyFailedAttempt(staff);
  },

  resetStaffFailedLogins: async (staffId) => {
    if (getDatabaseStatus().isConnected) {
      await Staff.findByIdAndUpdate(staffId, {
        failedLoginAttempts: 0,
        lockUntil: null,
        lastLogin: new Date(),
      });
      return;
    }
    const staff = inMemoryStaff.find((s) => String(s._id) === String(staffId));
    if (staff) {
      staff.failedLoginAttempts = 0;
      staff.lockUntil = null;
      staff.lastLogin = new Date().toISOString();
    }
  },

  saveRefreshToken: async (staffId, tokenHash, expiresAt) => {
    if (getDatabaseStatus().isConnected) {
      const staff = await Staff.findById(staffId);
      if (!staff) return false;
      const nowDate = new Date();
      const validTokens = (staff.refreshTokens || []).filter((t) => new Date(t.expiresAt) > nowDate);
      validTokens.push({ tokenHash, expiresAt, createdAt: nowDate });
      staff.refreshTokens = validTokens.slice(-5);
      staff.lastLogin = nowDate;
      await staff.save();
      return true;
    }
    const staff = inMemoryStaff.find((s) => String(s._id) === String(staffId));
    if (!staff) return false;
    const nowTime = Date.now();
    staff.refreshTokens = (staff.refreshTokens || []).filter((t) => new Date(t.expiresAt).getTime() > nowTime);
    staff.refreshTokens.push({ tokenHash, expiresAt, createdAt: new Date().toISOString() });
    staff.refreshTokens = staff.refreshTokens.slice(-5);
    return true;
  },

  hasRefreshToken: async (staffId, tokenHash) => {
    const nowTime = Date.now();
    if (getDatabaseStatus().isConnected) {
      if (!mongoose.Types.ObjectId.isValid(staffId)) return false;
      const staff = await Staff.findOne({ _id: staffId, isActive: true });
      if (!staff || !Array.isArray(staff.refreshTokens)) return false;
      return staff.refreshTokens.some(
        (t) => t.tokenHash === tokenHash && new Date(t.expiresAt).getTime() > nowTime
      );
    }
    const staff = inMemoryStaff.find((s) => String(s._id) === String(staffId) && s.isActive);
    if (!staff || !Array.isArray(staff.refreshTokens)) return false;
    return staff.refreshTokens.some(
      (t) => t.tokenHash === tokenHash && new Date(t.expiresAt).getTime() > nowTime
    );
  },

  rotateRefreshToken: async (staffId, oldTokenHash, newTokenHash, newExpiresAt) => {
    const nowDate = new Date();
    if (getDatabaseStatus().isConnected) {
      const staff = await Staff.findById(staffId);
      if (!staff) return false;
      const filtered = (staff.refreshTokens || []).filter(
        (t) => t.tokenHash !== oldTokenHash && new Date(t.expiresAt) > nowDate
      );
      filtered.push({ tokenHash: newTokenHash, expiresAt: newExpiresAt, createdAt: nowDate });
      staff.refreshTokens = filtered.slice(-5);
      await staff.save();
      return true;
    }
    const staff = inMemoryStaff.find((s) => String(s._id) === String(staffId));
    if (!staff) return false;
    const nowTime = Date.now();
    staff.refreshTokens = (staff.refreshTokens || []).filter(
      (t) => t.tokenHash !== oldTokenHash && new Date(t.expiresAt).getTime() > nowTime
    );
    staff.refreshTokens.push({ tokenHash: newTokenHash, expiresAt: newExpiresAt, createdAt: new Date().toISOString() });
    staff.refreshTokens = staff.refreshTokens.slice(-5);
    return true;
  },

  revokeRefreshToken: async (staffId, tokenHash = null) => {
    if (getDatabaseStatus().isConnected) {
      if (!mongoose.Types.ObjectId.isValid(staffId)) return false;
      const staff = await Staff.findById(staffId);
      if (!staff) return false;
      if (tokenHash) {
        staff.refreshTokens = (staff.refreshTokens || []).filter((t) => t.tokenHash !== tokenHash);
      } else {
        staff.refreshTokens = [];
      }
      await staff.save();
      return true;
    }
    const staff = inMemoryStaff.find((s) => String(s._id) === String(staffId));
    if (!staff) return false;
    if (tokenHash) {
      staff.refreshTokens = (staff.refreshTokens || []).filter((t) => t.tokenHash !== tokenHash);
    } else {
      staff.refreshTokens = [];
    }
    return true;
  },

  updateStaffPassword: async (staffId, newPassword) => {
    const newHash = await bcrypt.hash(String(newPassword).trim(), 12);
    const nowDate = new Date();
    if (getDatabaseStatus().isConnected) {
      if (!mongoose.Types.ObjectId.isValid(staffId)) return false;
      const staff = await Staff.findById(staffId);
      if (!staff) return false;
      staff.passwordHash = newHash;
      staff.passwordChangedAt = nowDate;
      staff.refreshTokens = [];
      await staff.save();
      return true;
    }
    const staff = inMemoryStaff.find((s) => String(s._id) === String(staffId));
    if (!staff) return false;
    staff.passwordHash = newHash;
    staff.passwordChangedAt = nowDate.toISOString();
    staff.refreshTokens = [];
    return true;
  },

  createPatientUser: async ({ name, identifier, password }) => {
    const cleanId = String(identifier).toLowerCase().trim();
    const passwordHash = await bcrypt.hash(String(password).trim(), 12);

    if (getDatabaseStatus().isConnected) {
      const existing = await PatientUser.findOne({ identifier: cleanId });
      if (existing) {
        const err = new Error('An account with this email or mobile number already exists.');
        err.statusCode = 409;
        throw err;
      }
      const created = await PatientUser.create({
        name: name.trim(),
        identifier: cleanId,
        passwordHash,
      });
      return created;
    }

    const exists = inMemoryPatientUsers.find((u) => u.identifier === cleanId);
    if (exists) {
      const err = new Error('An account with this email or mobile number already exists.');
      err.statusCode = 409;
      throw err;
    }

    const user = {
      _id: 'puser_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8),
      name: name.trim(),
      identifier: cleanId,
      passwordHash,
      refreshTokens: [],
      failedLoginAttempts: 0,
      lockUntil: null,
      isActive: true,
      createdAt: new Date().toISOString(),
    };
    inMemoryPatientUsers.push(user);
    return user;
  },

  findPatientUserByIdentifier: async (identifier) => {
    const cleanId = String(identifier).toLowerCase().trim();
    if (getDatabaseStatus().isConnected) {
      return PatientUser.findOne({ identifier: cleanId, isActive: true });
    }
    return inMemoryPatientUsers.find((u) => u.identifier === cleanId && u.isActive) || null;
  },

  findPatientUserById: async (id) => {
    if (getDatabaseStatus().isConnected) {
      if (!mongoose.Types.ObjectId.isValid(id)) return null;
      return PatientUser.findOne({ _id: id, isActive: true });
    }
    return inMemoryPatientUsers.find((u) => String(u._id) === String(id) && u.isActive) || null;
  },

  recordPatientFailedLogin: async (userId) => {
    if (getDatabaseStatus().isConnected) {
      const user = await PatientUser.findById(userId);
      if (!user) return { attempts: 0, locked: false };
      const result = applyFailedAttempt(user);
      await user.save();
      return result;
    }
    const user = inMemoryPatientUsers.find((u) => String(u._id) === String(userId));
    if (!user) return { attempts: 0, locked: false };
    return applyFailedAttempt(user);
  },

  resetPatientFailedLogins: async (userId) => {
    if (getDatabaseStatus().isConnected) {
      await PatientUser.findByIdAndUpdate(userId, {
        failedLoginAttempts: 0,
        lockUntil: null,
      });
      return;
    }
    const user = inMemoryPatientUsers.find((u) => String(u._id) === String(userId));
    if (user) {
      user.failedLoginAttempts = 0;
      user.lockUntil = null;
    }
  },

  savePatientRefreshToken: async (userId, tokenHash, expiresAt) => {
    if (getDatabaseStatus().isConnected) {
      const user = await PatientUser.findById(userId);
      if (!user) return false;
      const nowDate = new Date();
      const validTokens = (user.refreshTokens || []).filter((t) => new Date(t.expiresAt) > nowDate);
      validTokens.push({ tokenHash, expiresAt, createdAt: nowDate });
      user.refreshTokens = validTokens.slice(-5);
      await user.save();
      return true;
    }
    const user = inMemoryPatientUsers.find((u) => String(u._id) === String(userId));
    if (!user) return false;
    const nowTime = Date.now();
    user.refreshTokens = (user.refreshTokens || []).filter((t) => new Date(t.expiresAt).getTime() > nowTime);
    user.refreshTokens.push({ tokenHash, expiresAt, createdAt: new Date().toISOString() });
    user.refreshTokens = user.refreshTokens.slice(-5);
    return true;
  },

  hasPatientRefreshToken: async (userId, tokenHash) => {
    const nowTime = Date.now();
    if (getDatabaseStatus().isConnected) {
      if (!mongoose.Types.ObjectId.isValid(userId)) return false;
      const user = await PatientUser.findOne({ _id: userId, isActive: true });
      if (!user || !Array.isArray(user.refreshTokens)) return false;
      return user.refreshTokens.some(
        (t) => t.tokenHash === tokenHash && new Date(t.expiresAt).getTime() > nowTime
      );
    }
    const user = inMemoryPatientUsers.find((u) => String(u._id) === String(userId) && u.isActive);
    if (!user || !Array.isArray(user.refreshTokens)) return false;
    return user.refreshTokens.some(
      (t) => t.tokenHash === tokenHash && new Date(t.expiresAt).getTime() > nowTime
    );
  },

  rotatePatientRefreshToken: async (userId, oldTokenHash, newTokenHash, newExpiresAt) => {
    const nowDate = new Date();
    if (getDatabaseStatus().isConnected) {
      const user = await PatientUser.findById(userId);
      if (!user) return false;
      const filtered = (user.refreshTokens || []).filter(
        (t) => t.tokenHash !== oldTokenHash && new Date(t.expiresAt) > nowDate
      );
      filtered.push({ tokenHash: newTokenHash, expiresAt: newExpiresAt, createdAt: nowDate });
      user.refreshTokens = filtered.slice(-5);
      await user.save();
      return true;
    }
    const user = inMemoryPatientUsers.find((u) => String(u._id) === String(userId));
    if (!user) return false;
    const nowTime = Date.now();
    user.refreshTokens = (user.refreshTokens || []).filter(
      (t) => t.tokenHash !== oldTokenHash && new Date(t.expiresAt).getTime() > nowTime
    );
    user.refreshTokens.push({ tokenHash: newTokenHash, expiresAt: newExpiresAt, createdAt: new Date().toISOString() });
    user.refreshTokens = user.refreshTokens.slice(-5);
    return true;
  },

  revokePatientRefreshToken: async (userId, tokenHash = null) => {
    if (getDatabaseStatus().isConnected) {
      if (!mongoose.Types.ObjectId.isValid(userId)) return false;
      const user = await PatientUser.findById(userId);
      if (!user) return false;
      if (tokenHash) {
        user.refreshTokens = (user.refreshTokens || []).filter((t) => t.tokenHash !== tokenHash);
      } else {
        user.refreshTokens = [];
      }
      await user.save();
      return true;
    }
    const user = inMemoryPatientUsers.find((u) => String(u._id) === String(userId));
    if (!user) return false;
    if (tokenHash) {
      user.refreshTokens = (user.refreshTokens || []).filter((t) => t.tokenHash !== tokenHash);
    } else {
      user.refreshTokens = [];
    }
    return true;
  },

  getMedications: async (options = {}) => {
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
      list = inMemoryMedications.filter((m) => String(m.ownerId) === String(ownerId));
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
  },

  getMedicationById: async (id) => {
    if (getDatabaseStatus().isConnected) {
      if (!mongoose.Types.ObjectId.isValid(id)) return null;
      const med = await Medication.findById(id).lean();
      return med ? { ...med, status: computeMedStatus(med) } : null;
    }
    const found = inMemoryMedications.find((m) => String(m._id) === String(id));
    return found ? { ...found, status: computeMedStatus(found) } : null;
  },

  createMedication: async (data) => {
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
      const doc = new Medication(payload);
      const saved = await doc.save();
      const obj = saved.toObject();
      return { ...obj, status: computeMedStatus(obj) };
    }

    const newMed = {
      _id: 'med_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8),
      ...payload,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    inMemoryMedications.unshift(newMed);
    return newMed;
  },

  updateMedication: async (id, updateData) => {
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

    const idx = inMemoryMedications.findIndex((m) => String(m._id) === String(id));
    if (idx === -1) return null;
    inMemoryMedications[idx] = {
      ...inMemoryMedications[idx],
      ...safeUpdate,
      updatedAt: new Date().toISOString(),
    };
    inMemoryMedications[idx].status = computeMedStatus(inMemoryMedications[idx]);
    return inMemoryMedications[idx];
  },

  deleteMedication: async (id) => {
    if (getDatabaseStatus().isConnected) {
      if (!mongoose.Types.ObjectId.isValid(id)) return false;
      const deleted = await Medication.findByIdAndDelete(id).lean();
      return !!deleted;
    }
    const prevLen = inMemoryMedications.length;
    inMemoryMedications = inMemoryMedications.filter((m) => String(m._id) !== String(id));
    return inMemoryMedications.length < prevLen;
  },

  logMedicationDose: async (id, doseInfo) => {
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
      const saved = await med.save();
      const obj = saved.toObject();
      return { ...obj, status: computeMedStatus(obj) };
    }

    const med = inMemoryMedications.find((m) => String(m._id) === String(id));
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
  },

  seedDatabase: async () => {
    if (!getDatabaseStatus().isConnected) return;
    try {
      const staffSeeds = [
        {
          username: 'reception',
          name: 'Front Desk Receptionist (Counter 1)',
          role: 'reception',
          cred: process.env.RECEPTION_PASSWORD || process.env.RECEPTION_PIN || '1234',
        },
        {
          username: 'doctor',
          name: 'Dr. A. Verma (MBBS, MD - General Medicine)',
          role: 'doctor',
          cred: process.env.DOCTOR_PASSWORD || process.env.DOCTOR_PIN || '1234',
        },
      ];

      for (const item of staffSeeds) {
        if (!item.cred) continue;
        const cleanCred = String(item.cred).trim();
        const existing = await Staff.findOne({ username: item.username });
        if (!existing) {
          await Staff.create({
            username: item.username,
            name: item.name,
            role: item.role,
            passwordHash: bcrypt.hashSync(cleanCred, 12),
            isActive: true,
          });
        } else if (
          bcrypt.compareSync('1234', existing.passwordHash) ||
          (!existing.passwordChangedAt && !bcrypt.compareSync(cleanCred, existing.passwordHash))
        ) {
          existing.passwordHash = bcrypt.hashSync(cleanCred, 12);
          existing.failedLoginAttempts = 0;
          existing.lockUntil = null;
          await existing.save();
        }
      }

      if (process.env.NODE_ENV !== 'production') {
        const patientCount = await Patient.countDocuments();
        if (patientCount === 0) {
          const patientDocs = initialPatients.map((p) => ({
            ...p,
            _id: new mongoose.Types.ObjectId(p._id),
          }));
          await Patient.insertMany(patientDocs);
        }
      }
    } catch (err) {
      console.warn('Database seed warning:', err.message);
    }
  },
};
