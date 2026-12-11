const express = require('express');
const router = express.Router();
const prescriptionController = require('../controllers/prescriptionController');
const { authenticateToken } = require('../middleware/auth');
const { requireRole } = require('../middleware/rbac');
const { validatePrescriptionInput, validateObjectId } = require('../middleware/validator');

router.post(
  '/',
  authenticateToken,
  requireRole('doctor'),
  validatePrescriptionInput,
  prescriptionController.createPrescription
);

router.get(
  '/',
  authenticateToken,
  requireRole(['reception', 'doctor']),
  prescriptionController.getAllPrescriptions
);

router.get(
  '/patient/:patientId',
  authenticateToken,
  requireRole('doctor'),
  validateObjectId('patientId'),
  prescriptionController.getPrescriptionByPatientId
);

module.exports = router;
