const mongoose = require('mongoose');
const { getDatabaseStatus } = require('../config/db');

const STRONG_PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,72}$/;
const TIME_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;
const VALID_FREQUENCIES = [
  'Once Daily',
  'Twice Daily',
  'Thrice Daily',
  'Four Times Daily',
  'Every 8 Hours',
  'Every 12 Hours',
  'Weekly',
  'As Needed',
];

const isStrongPassword = (password) => {
  return typeof password === 'string' && STRONG_PASSWORD_REGEX.test(password.trim());
};

const pickAllowedFields = (source, allowedKeys) => {
  const picked = {};
  if (!source || typeof source !== 'object') return picked;
  for (const key of allowedKeys) {
    if (Object.prototype.hasOwnProperty.call(source, key) && source[key] !== undefined) {
      picked[key] = source[key];
    }
  }
  return picked;
};

const validateObjectId = (paramName = 'id') => (req, res, next) => {
  const value = req.params[paramName];
  if (!value || typeof value !== 'string') {
    return res.status(400).json({
      success: false,
      message: `Missing required identifier '${paramName}'.`,
      code: 'INVALID_ID_FORMAT',
    });
  }

  if (getDatabaseStatus().isConnected) {
    if (!mongoose.Types.ObjectId.isValid(value)) {
      return res.status(400).json({
        success: false,
        message: `Invalid identifier format for '${paramName}'.`,
        code: 'INVALID_ID_FORMAT',
      });
    }
  } else if (!/^[a-zA-Z0-9_-]{4,64}$/.test(value)) {
    return res.status(400).json({
      success: false,
      message: `Invalid identifier format for '${paramName}'.`,
      code: 'INVALID_ID_FORMAT',
    });
  }

  next();
};

const validatePatientRegistration = (req, res, next) => {
  const { name, age, gender, phone, temperature, symptoms } = req.body;
  const errors = [];

  if (!name || typeof name !== 'string' || name.trim().length < 3 || name.trim().length > 100) {
    errors.push('Patient name must be between 3 and 100 characters.');
  }

  const numAge = Number(age);
  if (age === undefined || age === null || isNaN(numAge) || numAge < 1 || numAge > 120) {
    errors.push('Age must be a valid integer between 1 and 120 years.');
  }

  if (!gender || !['Male', 'Female', 'Other'].includes(gender)) {
    errors.push('Gender must be Male, Female, or Other.');
  }

  const phoneRegex = /^[6-9]\d{9}$/;
  if (!phone || !phoneRegex.test(String(phone).trim())) {
    errors.push('Phone must be a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.');
  }

  const numTemp = Number(temperature);
  if (temperature === undefined || temperature === null || isNaN(numTemp) || numTemp < 95 || numTemp > 108) {
    errors.push('Body temperature must be between 95.0°F and 108.0°F.');
  }

  if (!symptoms || typeof symptoms !== 'string' || symptoms.trim().length < 4 || symptoms.trim().length > 500) {
    errors.push('Symptoms description must be between 4 and 500 characters.');
  }

  if (errors.length > 0) {
    return res.status(400).json({
      success: false,
      message: 'Validation failed on patient registration data.',
      errors,
    });
  }

  req.body = {
    name: name.trim(),
    age: Math.floor(numAge),
    gender,
    phone: String(phone).trim(),
    temperature: Number(numTemp.toFixed(1)),
    symptoms: symptoms.trim(),
  };

  next();
};

const validatePrescriptionInput = (req, res, next) => {
  const { patientId, diagnosis, medicines, notes, doctorNotes, followUpDate } = req.body;
  const errors = [];

  if (!patientId || typeof patientId !== 'string') {
    errors.push('Patient ID is required to link the prescription.');
  }

  if (!diagnosis || typeof diagnosis !== 'string' || diagnosis.trim().length < 3 || diagnosis.trim().length > 500) {
    errors.push('Clinical diagnosis must be between 3 and 500 characters.');
  }

  if (!Array.isArray(medicines) || medicines.length === 0 || medicines.length > 20) {
    errors.push('Prescription must contain between 1 and 20 medication items.');
  } else {
    medicines.forEach((med, idx) => {
      if (!med.medicineName || typeof med.medicineName !== 'string' || med.medicineName.trim().length < 2 || med.medicineName.trim().length > 120) {
        errors.push(`Medicine #${idx + 1}: Name must be 2 to 120 characters.`);
      }
      const allowedDosages = ['1-0-0', '1-0-1', '0-0-1', '1-1-1', '0-1-0', 'As Needed'];
      if (!med.dosage || !allowedDosages.includes(med.dosage)) {
        errors.push(`Medicine #${idx + 1}: Dosage must be one of [${allowedDosages.join(', ')}].`);
      }
      if (!med.duration || typeof med.duration !== 'string' || med.duration.trim().length === 0 || med.duration.trim().length > 60) {
        errors.push(`Medicine #${idx + 1}: Duration is required (max 60 characters).`);
      }
    });
  }

  if (errors.length > 0) {
    return res.status(400).json({
      success: false,
      message: 'Validation failed on prescription data.',
      errors,
    });
  }

  req.body = {
    patientId: patientId.trim(),
    diagnosis: diagnosis.trim(),
    medicines: medicines.map((m) => ({
      medicineName: m.medicineName.trim(),
      dosage: m.dosage,
      duration: m.duration.trim(),
    })),
    notes: typeof notes === 'string' ? notes.trim().slice(0, 500) : '',
    doctorNotes: typeof doctorNotes === 'string' ? doctorNotes.trim().slice(0, 500) : '',
    followUpDate: typeof followUpDate === 'string' && followUpDate.trim() ? followUpDate.trim().slice(0, 60) : 'After 3 Days',
  };

  next();
};

const validateMedicationInput = (isUpdate = false) => (req, res, next) => {
  const allowed = pickAllowedFields(req.body, [
    'name',
    'dosage',
    'frequency',
    'times',
    'startDate',
    'endDate',
    'instructions',
    'status',
  ]);

  if (!isUpdate || allowed.name !== undefined) {
    if (!allowed.name || typeof allowed.name !== 'string' || allowed.name.trim().length < 2 || allowed.name.trim().length > 120) {
      return res.status(400).json({
        success: false,
        error: 'Medicine name must be between 2 and 120 characters.',
      });
    }
    allowed.name = allowed.name.trim();
  }

  if (!isUpdate || allowed.dosage !== undefined) {
    if (!allowed.dosage || typeof allowed.dosage !== 'string' || !allowed.dosage.trim() || allowed.dosage.trim().length > 80) {
      return res.status(400).json({
        success: false,
        error: 'Dosage must be between 1 and 80 characters (e.g., 500mg, 1 tablet).',
      });
    }
    allowed.dosage = allowed.dosage.trim();
  }

  if (!isUpdate || allowed.frequency !== undefined) {
    if (!allowed.frequency || !VALID_FREQUENCIES.includes(allowed.frequency)) {
      return res.status(400).json({
        success: false,
        error: `Invalid frequency. Accepted values: ${VALID_FREQUENCIES.join(', ')}`,
      });
    }
  }

  if (!isUpdate || allowed.times !== undefined) {
    if (!Array.isArray(allowed.times) || allowed.times.length === 0 || allowed.times.length > 12) {
      return res.status(400).json({
        success: false,
        error: 'Between 1 and 12 reminder times are required.',
      });
    }
    const invalidTime = allowed.times.find((t) => typeof t !== 'string' || !TIME_REGEX.test(t));
    if (invalidTime) {
      return res.status(400).json({
        success: false,
        error: `Invalid time format '${invalidTime}'. Use 24-hour HH:mm format (e.g., 08:00, 20:00).`,
      });
    }
  }

  if (!isUpdate || allowed.startDate !== undefined) {
    if (!allowed.startDate || isNaN(Date.parse(allowed.startDate))) {
      return res.status(400).json({
        success: false,
        error: 'Valid start date is required.',
      });
    }
    allowed.startDate = new Date(allowed.startDate).toISOString();
  }

  if (!isUpdate || allowed.endDate !== undefined) {
    if (!allowed.endDate || isNaN(Date.parse(allowed.endDate))) {
      return res.status(400).json({
        success: false,
        error: 'Valid end date is required.',
      });
    }
    allowed.endDate = new Date(allowed.endDate).toISOString();
  }

  if (allowed.startDate && allowed.endDate && new Date(allowed.endDate) < new Date(allowed.startDate)) {
    return res.status(400).json({
      success: false,
      error: 'End date cannot be prior to start date.',
    });
  }

  if (allowed.instructions !== undefined) {
    if (typeof allowed.instructions !== 'string' || allowed.instructions.trim().length > 250) {
      return res.status(400).json({
        success: false,
        error: 'Instructions must be a string up to 250 characters.',
      });
    }
    allowed.instructions = allowed.instructions.trim();
  }

  if (allowed.status !== undefined && !['active', 'completed', 'expired'].includes(allowed.status)) {
    return res.status(400).json({
      success: false,
      error: "Status must be 'active', 'completed', or 'expired'.",
    });
  }

  req.body = allowed;
  next();
};

const validateDoseLogInput = (req, res, next) => {
  const { date, time, status } = req.body;

  if (!date || typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || isNaN(Date.parse(date))) {
    return res.status(400).json({
      success: false,
      error: 'Valid date is required (YYYY-MM-DD).',
    });
  }

  if (!time || typeof time !== 'string' || !TIME_REGEX.test(time)) {
    return res.status(400).json({
      success: false,
      error: 'Valid 24-hour time is required (HH:mm).',
    });
  }

  if (!['Taken', 'Skipped'].includes(status)) {
    return res.status(400).json({
      success: false,
      error: "Status must be either 'Taken' or 'Skipped'.",
    });
  }

  req.body = { date, time, status };
  next();
};

module.exports = {
  STRONG_PASSWORD_REGEX,
  TIME_REGEX,
  VALID_FREQUENCIES,
  isStrongPassword,
  pickAllowedFields,
  validateObjectId,
  validatePatientRegistration,
  validatePrescriptionInput,
  validateMedicationInput,
  validateDoseLogInput,
};
