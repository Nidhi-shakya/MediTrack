const storage = require('../services/storageService');
const { recordAudit, getClientIp } = require('../services/auditService');

const MEDICATION_DISCLAIMER =
  'MediTrack Medication Reminder is a personal tracking tool. Follow only the dosage and schedule provided by a registered medical practitioner.';

const getOwnedMedication = async (req, res, ip, deniedEvent, deniedMessage) => {
  const { id } = req.params;
  const medication = await storage.getMedicationById(id);

  if (!medication) {
    res.status(404).json({ success: false, error: 'Medication record not found.' });
    return null;
  }

  if (!req.authUser || String(medication.ownerId) !== String(req.authUser.id)) {
    await recordAudit({
      event: deniedEvent,
      actorId: req.authUser?.id || 'unknown',
      actorRole: req.authUser?.role || 'unknown',
      targetType: 'medication',
      targetId: String(id),
      ip,
      outcome: 'DENIED',
    });
    res.status(403).json({
      success: false,
      error: deniedMessage,
      code: 'FORBIDDEN_OWNERSHIP',
    });
    return null;
  }

  return medication;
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
    const medication = await getOwnedMedication(
      req,
      res,
      ip,
      'MEDICATION_ACCESS_DENIED',
      'Forbidden: You do not have permission to view this medication record.'
    );
    if (!medication) return;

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
    const existing = await getOwnedMedication(
      req,
      res,
      ip,
      'MEDICATION_UPDATE_DENIED',
      'Forbidden: You do not have permission to modify this medication record.'
    );
    if (!existing) return;

    const effectiveStart = new Date(req.body.startDate || existing.startDate);
    const effectiveEnd = new Date(req.body.endDate || existing.endDate);
    if (effectiveEnd < effectiveStart) {
      return res.status(400).json({ success: false, error: 'End date cannot be prior to start date.' });
    }

    const updated = await storage.updateMedication(req.params.id, req.body);

    await recordAudit({
      event: 'MEDICATION_UPDATED',
      actorId: req.authUser.id,
      actorRole: req.authUser.role,
      targetType: 'medication',
      targetId: String(req.params.id),
      ip,
      outcome: 'SUCCESS',
    });

    res.status(200).json({ success: true, message: 'Medication updated successfully.', data: updated });
  } catch (err) {
    next(err);
  }
};

const deleteMedication = async (req, res, next) => {
  const ip = getClientIp(req);
  try {
    const existing = await getOwnedMedication(
      req,
      res,
      ip,
      'MEDICATION_DELETE_DENIED',
      'Forbidden: You do not have permission to delete this medication record.'
    );
    if (!existing) return;

    await storage.deleteMedication(req.params.id);

    await recordAudit({
      event: 'MEDICATION_DELETED',
      actorId: req.authUser.id,
      actorRole: req.authUser.role,
      targetType: 'medication',
      targetId: String(req.params.id),
      ip,
      outcome: 'SUCCESS',
    });

    res.status(200).json({ success: true, message: 'Medication record deleted successfully.' });
  } catch (err) {
    next(err);
  }
};

const logDose = async (req, res, next) => {
  const ip = getClientIp(req);
  try {
    const existing = await getOwnedMedication(
      req,
      res,
      ip,
      'MEDICATION_DOSE_DENIED',
      'Forbidden: You do not have permission to log doses for this medication.'
    );
    if (!existing) return;

    const { date, time, status } = req.body;
    const updated = await storage.logMedicationDose(req.params.id, { date, time, status });

    await recordAudit({
      event: 'MEDICATION_DOSE_LOGGED',
      actorId: req.authUser.id,
      actorRole: req.authUser.role,
      targetType: 'medication',
      targetId: String(req.params.id),
      ip,
      outcome: 'SUCCESS',
    });

    res.status(200).json({ success: true, message: `Dose logged as ${status}.`, data: updated });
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
