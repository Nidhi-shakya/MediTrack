const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const Patient = require('../models/Patient');
const Staff = require('../models/Staff');
const { getDatabaseStatus } = require('../config/db');

const MAX_FAILED_LOGIN_ATTEMPTS = 5;
const LOCK_DURATION_MS = 15 * 60 * 1000;

const buildInitialStaff = () => {
  const recCred = process.env.RECEPTION_PASSWORD || process.env.RECEPTION_PIN || '1234';
  const docCred = process.env.DOCTOR_PASSWORD || process.env.DOCTOR_PIN || '1234';

  return [
    {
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
    },
    {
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
    },
  ];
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
    temperature: 98.4,
    status: 'In-Consultation',
    prescription: null,
    createdAt: new Date(now - 60 * 60 * 1000).toISOString(),
    updatedAt: new Date(now - 10 * 60 * 1000).toISOString(),
  },
];

const memory = {
  patients: [],
  prescriptions: [],
  staff: [],
  patientUsers: [],
  medications: [],
};

const resetInMemoryStores = () => {
  memory.patients = JSON.parse(JSON.stringify(initialPatients));
  memory.prescriptions = [];
  memory.staff = buildInitialStaff();
  memory.patientUsers = [];
  memory.medications = [];
};

resetInMemoryStores();

let ioInstance = null;

const setSocketIO = (io) => {
  ioInstance = io;
};

const broadcastQueueUpdate = (action, data = null) => {
  if (!ioInstance) return;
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
};

const applyFailedAttempt = (record) => {
  const attempts = (record.failedLoginAttempts || 0) + 1;
  record.failedLoginAttempts = attempts;
  if (attempts >= MAX_FAILED_LOGIN_ATTEMPTS) {
    record.lockUntil = new Date(Date.now() + LOCK_DURATION_MS);
  }
  return { attempts, locked: attempts >= MAX_FAILED_LOGIN_ATTEMPTS };
};

const seedDatabase = async () => {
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
};

module.exports = {
  memory,
  resetInMemoryStores,
  setSocketIO,
  broadcastQueueUpdate,
  applyFailedAttempt,
  seedDatabase,
};
