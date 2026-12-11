const express = require('express');
const {
  getAllMedications,
  getMedicationById,
  createMedication,
  updateMedication,
  deleteMedication,
  logDose,
} = require('../controllers/medicationController');
const { authenticateMedicationUser } = require('../middleware/auth');
const {
  validateObjectId,
  validateMedicationInput,
  validateDoseLogInput,
} = require('../middleware/validator');

const router = express.Router();

router.use(authenticateMedicationUser);

router.get('/', getAllMedications);
router.post('/', validateMedicationInput(false), createMedication);
router.get('/:id', validateObjectId('id'), getMedicationById);
router.put('/:id', validateObjectId('id'), validateMedicationInput(true), updateMedication);
router.delete('/:id', validateObjectId('id'), deleteMedication);
router.post('/:id/dose', validateObjectId('id'), validateDoseLogInput, logDose);

module.exports = router;
