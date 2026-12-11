const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const helmet = require('helmet');
const dotenv = require('dotenv');
const path = require('path');
const fs = require('fs');

dotenv.config({ path: path.resolve(__dirname, '.env') });
dotenv.config();

const { connectDB, getDatabaseStatus } = require('./config/db');
const storage = require('./services/storageService');
const authRoutes = require('./routes/authRoutes');
const patientRoutes = require('./routes/patientRoutes');
const prescriptionRoutes = require('./routes/prescriptionRoutes');
const medicationRoutes = require('./routes/medicationRoutes');
const { apiRateLimiter } = require('./middleware/rateLimiter');
const { sanitizeRequest } = require('./middleware/sanitize');
const { isOriginAllowed, getAllowedOrigins } = require('./middleware/csrf');
const errorHandler = require('./middleware/errorHandler');

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');

const server = http.createServer(app);
const PORT = process.env.PORT || 5000;

if (process.env.NODE_ENV === 'production' && process.env.ENFORCE_HTTPS === 'true') {
  app.use((req, res, next) => {
    const proto = req.headers['x-forwarded-proto'];
    if (proto && proto !== 'https') {
      return res.redirect(301, `https://${req.headers.host}${req.originalUrl}`);
    }
    next();
  });
}

const allowedOriginList = getAllowedOrigins();

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        imgSrc: ["'self'", 'data:'],
        connectSrc: ["'self'", ...allowedOriginList, 'ws:', 'wss:'],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
        upgradeInsecureRequests: process.env.ENFORCE_HTTPS === 'true' ? [] : null,
      },
    },
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    hsts: process.env.NODE_ENV === 'production' ? { maxAge: 31536000, includeSubDomains: true } : false,
  })
);

const corsOptions = {
  origin: function (origin, callback) {
    if (isOriginAllowed(origin)) {
      callback(null, true);
    } else {
      callback(new Error('CORS access blocked by security policy.'));
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token'],
};

app.use(cors(corsOptions));
app.use(express.json({ limit: '16kb' }));
app.use(express.urlencoded({ extended: false, limit: '16kb' }));
app.use(sanitizeRequest);
app.use('/api', apiRateLimiter);

const io = new Server(server, {
  cors: {
    origin: function (origin, callback) {
      if (isOriginAllowed(origin)) {
        callback(null, true);
      } else {
        callback(new Error('Socket CORS access blocked.'));
      }
    },
    credentials: true,
    methods: ['GET', 'POST'],
  },
});

storage.setSocketIO(io);
app.set('io', io);

io.on('connection', (socket) => {
  socket.on('disconnect', () => {});
});

if (process.env.NODE_ENV !== 'test') {
  connectDB()
    .then(() => storage.seedDatabase())
    .catch((err) => {
      console.error('Database startup failure:', err.message);
      if (process.env.NODE_ENV === 'production') {
        process.exit(1);
      }
    });
}

app.get('/api/status', (req, res) => {
  const dbStatus = getDatabaseStatus();
  res.status(200).json({
    status: 'online',
    service: 'MediTrack Outpatient Queue & Digital Prescription API',
    version: '3.0.0-hardened',
    serverTime: new Date().toISOString(),
    database: {
      connected: dbStatus.isConnected,
      fallbackMode: dbStatus.fallbackMode,
      description: dbStatus.mode,
    },
    security: {
      headers: 'Helmet.js + CSP + HSTS (Active)',
      authentication: 'JWT Access (15m) + HttpOnly Rotating Refresh Cookies (7d)',
      passwordHashing: 'Bcrypt (12 salt rounds) + Strong Password Policy',
      csrfProtection: 'Double-Submit CSRF Token + Strict Origin Check',
      rateLimiting: 'Active (Login Lockout + Refresh + Booking + Global API)',
      privacyMasking: 'Token-Only Public Queue + Sanitized Socket Events',
      roleAuthorization: 'RBAC (reception / doctor / patient ownership)',
    },
  });
});

app.get('/api', (req, res) => {
  res.status(200).json({
    service: 'MediTrack REST API',
    documentation: {
      csrfToken: 'GET /api/auth/csrf-token',
      publicQueue: 'GET /api/patients/public-queue',
      bookAppointment: 'POST /api/patients',
      staffLogin: 'POST /api/auth/login',
      refreshToken: 'POST /api/auth/refresh (HttpOnly Cookie + X-CSRF-Token)',
      staffLogout: 'POST /api/auth/logout (HttpOnly Cookie + X-CSRF-Token)',
      changePassword: 'POST /api/auth/change-password (Staff JWT required)',
      auditLogs: 'GET /api/auth/audit-logs (Staff JWT required)',
      patientAuth: 'POST /api/auth/patient/register, /login, /refresh, /logout',
      privatePatients: 'GET /api/patients (Staff JWT required)',
      updateStatus: 'PUT /api/patients/:id (Staff JWT required)',
      deletePatient: 'DELETE /api/patients/:id (Reception JWT required)',
      issuePrescription: 'POST /api/prescriptions (Doctor JWT required)',
      listPrescriptions: 'GET /api/prescriptions (Staff JWT required)',
      medications: 'GET, POST, PUT, DELETE /api/medications (Authenticated Owner JWT)',
      medicationDose: 'POST /api/medications/:id/dose (Authenticated Owner JWT)',
    },
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/patients', patientRoutes);
app.use('/api/prescriptions', prescriptionRoutes);
app.use('/api/medications', medicationRoutes);

const frontendDistPath = path.join(__dirname, '../frontend/dist');
if (fs.existsSync(frontendDistPath)) {
  app.use(express.static(frontendDistPath));

  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) {
      return next();
    }
    res.sendFile(path.join(frontendDistPath, 'index.html'));
  });
}

app.use(errorHandler);

if (require.main === module) {
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`================================================================`);
    console.log(`🏥 MediTrack Clinic Hardened API Server Running on port: ${PORT}`);
    console.log(`🔒 Security: Helmet + Strict CORS + HttpOnly Refresh + CSRF + RBAC`);
    console.log(`🛡️ Privacy:  Token-Only Public Queue + Sanitized Socket Events`);
    console.log(`================================================================`);
  });
}

app.server = server;
app.io = io;
module.exports = app;
