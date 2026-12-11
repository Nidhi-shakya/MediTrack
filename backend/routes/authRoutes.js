const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');
const { authenticateToken } = require('../middleware/auth');
const { requireRole } = require('../middleware/rbac');
const { csrfProtection } = require('../middleware/csrf');
const { loginRateLimiter, refreshRateLimiter } = require('../middleware/rateLimiter');

router.get('/csrf-token', authController.getCsrfToken);

router.post('/login', loginRateLimiter, authController.login);
router.post('/refresh', refreshRateLimiter, csrfProtection, authController.refresh);
router.post('/logout', csrfProtection, authController.logout);
router.post('/change-password', authenticateToken, authController.changePassword);
router.get('/me', authenticateToken, authController.getMe);
router.get('/audit-logs', authenticateToken, requireRole(['reception', 'doctor']), authController.getAuditLogs);

router.post('/patient/register', loginRateLimiter, authController.patientRegister);
router.post('/patient/login', loginRateLimiter, authController.patientLogin);
router.post('/patient/refresh', refreshRateLimiter, csrfProtection, authController.patientRefresh);
router.post('/patient/logout', csrfProtection, authController.patientLogout);

module.exports = router;
