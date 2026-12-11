const storage = require('../services/storageService');
const { recordAudit, getClientIp } = require('../services/auditService');

const MEDICATION_DISCLAIMER =
  'MediTrack Medication Reminder is a personal tracking tool. Follow only the dosage and schedule provided by a registered medical practitioner.';

const isOwner = (medication, authUser) => {
  return medication && authUser && String(medication.ownerId) === String(authUser.id);
};

const getAllMedications = async (req, res, next) => {
  try {
    const { status, search } = req.query;
    const medications = await storage.getMedications({
      ownerId: req.authUser.id,
      status,
      search,
    });

    res.status(200).json({
      success: true,
      count: medications.length,
      data: medications,
      disclaimer: MEDICATION_DISCLAIMER,
    });
  } catch (err) {
    next(err);
  }
};

const getMedicationById = async (req, res, next) => {
  const ip = getClientIp(req);
  try {
    const { id } = req.params;
    const medication = await storage.getMedicationById(id);

    if (!medication) {
      return res.status(404).json({
        success: false,
        error: 'Medication record not found.',
      });
    }

    if (!isOwner(medication, req.authUser)) {
      await recordAudit({
        event: 'MEDICATION_ACCESS_DENIED',
        actorId: req.authUser.id,
        actorRole: req.authUser.role,
        targetType: 'medication',
        targetId: String(id),
        ip,
        outcome: 'DENIED',
      });
      return res.status(403).json({
        success: false,
        error: 'Forbidden: You do not have permission to view this medication record.',
        code: 'FORBIDDEN_OWNERSHIP',
      });
    }

    res.status(200).json({
      success: true,
      data: medication,
      disclaimer: MEDICATION_DISCLAIMER,
    });
  } catch (err) {
    next(err);
  }
};

const createMedication = async (req, res, next) => {
  const ip = getClientIp(req);
  try {
    const { name, dosage, frequency, times, startDate, endDate, instructions } = req.body;

    const created = await storage.createMedication({
      ownerId: req.authUser.id,
      name,
      dosage,
      frequency,
      times,
      startDate,
      endDate,
      instructions: instructions || '',
    });

    await recordAudit({
      event: 'MEDICATION_CREATED',
      actorId: req.authUser.id,
      actorRole: req.authUser.role,
      targetType: 'medication',
      targetId: String(created._id),
      ip,
      outcome: 'SUCCESS',
    });

    res.status(201).json({
      success: true,
      message: 'Medication reminder scheduled successfully.',
      data: created,
      disclaimer: MEDICATION_DISCLAIMER,
    });
  } catch (err) {
    next(err);
  }
};

const updateMedication = async (req, res, next) => {
  const ip = getClientIp(req);
  try {
    const { id } = req.params;
    const existing = await storage.getMedicationById(id);

    if (!existing) {
      return res.status(404).json({
        success: false,
        error: 'Medication record not found.',
      });
    }

    if (!isOwner(existing, req.authUser)) {
      await recordAudit({
        event: 'MEDICATION_UPDATE_DENIED',
        actorId: req.authUser.id,
        actorRole: req.authUser.role,
        targetType: 'medication',
        targetId: String(id),
        ip,
        outcome: 'DENIED',
      });
      return res.status(403).json({
        success: false,
        error: 'Forbidden: You do not have permission to modify this medication record.',
        code: 'FORBIDDEN_OWNERSHIP',
      });
    }

    const effectiveStart = new Date(req.body.startDate || existing.startDate);
    const effectiveEnd = new Date(req.body.endDate || existing.endDate);
    if (effectiveEnd < effectiveStart) {
      return res.status(400).json({
        success: false,
        error: 'End date cannot be prior to start date.',
      });
    }

    const updated = await storage.updateMedication(id, req.body);

    await recordAudit({
      event: 'MEDICATION_UPDATED',
      actorId: req.authUser.id,
      actorRole: req.authUser.role,
      targetType: 'medication',
      targetId: String(id),
      ip,
      outcome: 'SUCCESS',
    });

    res.status(200).json({
      success: true,
      message: 'Medication updated successfully.',
      data: updated,
    });
  } catch (err) {
    next(err);
  }
};

const deleteMedication = async (req, res, next) => {
  const ip = getClientIp(req);
  try {
    const { id } = req.params;
    const existing = await storage.getMedicationById(id);

    if (!existing) {
      return res.status(404).json({
        success: false,
        error: 'Medication record not found.',
      });
    }

    if (!isOwner(existing, req.authUser)) {
      await recordAudit({
        event: 'MEDICATION_DELETE_DENIED',
        actorId: req.authUser.id,
        actorRole: req.authUser.role,
        targetType: 'medication',
        targetId: String(id),
        ip,
        outcome: 'DENIED',
      });
      return res.status(403).json({
        success: false,
        error: 'Forbidden: You do not have permission to delete this medication record.',
        code: 'FORBIDDEN_OWNERSHIP',
      });
    }

    await storage.deleteMedication(id);

    await recordAudit({
      event: 'MEDICATION_DELETED',
      actorId: req.authUser.id,
      actorRole: req.authUser.role,
      targetType: 'medication',
      targetId: String(id),
      ip,
      outcome: 'SUCCESS',
    });

    res.status(200).json({
      success: true,
      message: 'Medication record deleted successfully.',
    });
  } catch (err) {
    next(err);
  }
};

const logDose = async (req, res, next) => {
  const ip = getClientIp(req);
  try {
    const { id } = req.params;
    const { date, time, status } = req.body;

    const existing = await storage.getMedicationById(id);
    if (!existing) {
      return res.status(404).json({
        success: false,
        error: 'Medication record not found.',
      });
    }

    if (!isOwner(existing, req.authUser)) {
      await recordAudit({
        event: 'MEDICATION_DOSE_DENIED',
        actorId: req.authUser.id,
        actorRole: req.authUser.role,
        targetType: 'medication',
        targetId: String(id),
        ip,
        outcome: 'DENIED',
      });
      return res.status(403).json({
        success: false,
        error: 'Forbidden: You do not have permission to log doses for this medication.',
        code: 'FORBIDDEN_OWNERSHIP',
      });
    }

    const updated = await storage.logMedicationDose(id, { date, time, status });

    await recordAudit({
      event: 'MEDICATION_DOSE_LOGGED',
      actorId: req.authUser.id,
      actorRole: req.authUser.role,
      targetType: 'medication',
      targetId: String(id),
      ip,
      outcome: 'SUCCESS',
    });

    res.status(200).json({
      success: true,
      message: `Dose logged as ${status}.`,
      data: updated,
    });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  getAllMedications,
  getMedicationById,
  createMedication,
  updateMedication,
  deleteMedication,
  logDose,
};
