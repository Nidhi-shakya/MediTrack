const express = require('express');
const router = express.Router();
const patientController = require('../controllers/patientController');
const { authenticateToken } = require('../middleware/auth');
const { requireRole } = require('../middleware/rbac');
const { bookingRateLimiter } = require('../middleware/rateLimiter');
const { validatePatientRegistration, validateObjectId } = require('../middleware/validator');

router.get('/public-queue', patientController.getPublicQueue);

router.post('/', bookingRateLimiter, validatePatientRegistration, patientController.registerPatient);

router.get('/', authenticateToken, requireRole(['reception', 'doctor']), patientController.getAllPatients);

router.post(
  '/call-next',
  authenticateToken,
  requireRole(['doctor', 'reception']),
  patientController.callNextPatient
);

router.put(
  '/:id',
  authenticateToken,
  requireRole(['doctor', 'reception']),
  validateObjectId('id'),
  patientController.updatePatientStatus
);

router.delete(
  '/:id',
  authenticateToken,
  requireRole('reception'),
  validateObjectId('id'),
  patientController.deletePatient
);

module.exports = router;
