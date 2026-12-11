const storage = require('../services/storageService');
const { recordAudit, getClientIp } = require('../services/auditService');

const getPublicQueue = async (req, res, next) => {
  try {
    const sanitizedQueue = await storage.getPublicQueue();

    return res.status(200).json({
      success: true,
      count: sanitizedQueue.length,
      data: sanitizedQueue,
      meta: {
        privacyNotice: 'Only token numbers, queue positions, and consultation statuses are displayed publicly.',
        lastUpdated: new Date().toISOString(),
      },
    });
  } catch (error) {
    next(error);
  }
};

const getAllPatients = async (req, res, next) => {
  try {
    const { search, status, page, limit } = req.query;
    const result = await storage.getPatients({ search, status, page, limit });

    if (page && limit && result.pagination) {
      return res.status(200).json({
        success: true,
        count: result.data.length,
        data: result.data,
        pagination: result.pagination,
        requestingStaff: {
          username: req.user.username,
          role: req.user.role,
        },
      });
    }

    const patients = Array.isArray(result) ? result : result.data;
    return res.status(200).json({
      success: true,
      count: patients.length,
      data: patients,
      requestingStaff: {
        username: req.user.username,
        role: req.user.role,
      },
    });
  } catch (error) {
    next(error);
  }
};

const callNextPatient = async (req, res, next) => {
  const ip = getClientIp(req);
  try {
    const nextPatient = await storage.callNextPatient();

    if (!nextPatient) {
      return res.status(200).json({
        success: false,
        message: 'No patients currently waiting in queue.',
        data: null,
      });
    }

    await recordAudit({
      event: 'PATIENT_CALLED_NEXT',
      actorId: req.user.id,
      actorRole: req.user.role,
      targetType: 'patient',
      targetId: String(nextPatient._id),
      ip,
      outcome: 'SUCCESS',
    });

    return res.status(200).json({
      success: true,
      message: `Token ${nextPatient.tokenNumber} (${nextPatient.name}) is now called for consultation.`,
      data: nextPatient,
    });
  } catch (error) {
    next(error);
  }
};

const registerPatient = async (req, res, next) => {
  const ip = getClientIp(req);
  try {
    const { name, age, gender, phone, temperature, symptoms } = req.body;

    const newPatient = await storage.createPatient({
      name,
      age,
      gender,
      phone,
      temperature,
      symptoms,
    });

    await recordAudit({
      event: 'PATIENT_REGISTERED',
      actorId: req.user ? req.user.id : 'walkin-patient',
      actorRole: req.user ? req.user.role : 'public',
      targetType: 'patient',
      targetId: String(newPatient._id),
      ip,
      outcome: 'SUCCESS',
    });

    return res.status(201).json({
      success: true,
      message: `Appointment registered successfully. Token ${newPatient.tokenNumber} allocated.`,
      data: {
        _id: newPatient._id,
        tokenNumber: newPatient.tokenNumber,
        name: newPatient.name,
        age: newPatient.age,
        gender: newPatient.gender,
        temperature: newPatient.temperature,
        phone: newPatient.phone,
        status: newPatient.status,
      },
    });
  } catch (error) {
    next(error);
  }
};

const updatePatientStatus = async (req, res, next) => {
  const ip = getClientIp(req);
  try {
    const { id } = req.params;
    const { status } = req.body;

    const allowedStatuses = ['Waiting', 'In-Consultation', 'Completed'];
    if (!status || !allowedStatuses.includes(status)) {
      return res.status(400).json({
        success: false,
        message: `Invalid status. Must be one of [${allowedStatuses.join(', ')}].`,
        code: 'INVALID_STATUS',
      });
    }

    const updatedPatient = await storage.updatePatientStatus(id, status);

    if (!updatedPatient) {
      return res.status(404).json({
        success: false,
        message: 'Patient record not found.',
        code: 'PATIENT_NOT_FOUND',
      });
    }

    await recordAudit({
      event: 'PATIENT_STATUS_UPDATED',
      actorId: req.user.id,
      actorRole: req.user.role,
      targetType: 'patient',
      targetId: String(updatedPatient._id),
      ip,
      outcome: 'SUCCESS',
    });

    return res.status(200).json({
      success: true,
      message: `Patient ${updatedPatient.tokenNumber} status updated to '${updatedPatient.status}'.`,
      data: updatedPatient,
    });
  } catch (error) {
    next(error);
  }
};

const deletePatient = async (req, res, next) => {
  const ip = getClientIp(req);
  try {
    const { id } = req.params;
    const deleted = await storage.deletePatient(id);

    if (!deleted) {
      return res.status(404).json({
        success: false,
        message: 'Patient record not found or already deleted.',
        code: 'PATIENT_NOT_FOUND',
      });
    }

    await recordAudit({
      event: 'PATIENT_DELETED',
      actorId: req.user.id,
      actorRole: req.user.role,
      targetType: 'patient',
      targetId: String(id),
      ip,
      outcome: 'SUCCESS',
    });

    return res.status(200).json({
      success: true,
      message: 'Patient record deleted successfully.',
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getPublicQueue,
  getAllPatients,
  registerPatient,
  updatePatientStatus,
  deletePatient,
  callNextPatient,
};
