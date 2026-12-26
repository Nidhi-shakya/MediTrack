# 📚 MediTrack Project Documentation

Comprehensive technical documentation, folder architecture, visual walkthroughs, and CodeZero review evidence for **MediTrack — Outpatient Queue & Digital Prescription System**.

---

## 🗂️ Project Folder Structure

```text
MediTrack/
├── backend/
│   ├── config/             # MongoDB Atlas connection & fallback configuration (db.js)
│   ├── controllers/        # Route handlers (authController, patientController, prescriptionController, medicationController)
│   ├── middleware/         # JWT auth, RBAC, CSRF protection, Helmet/CORS/sanitization, rate limiting, validators
│   ├── models/             # Mongoose schemas (Patient, Prescription, Staff, PatientUser, Medication, AuditLog)
│   ├── routes/             # Express API routers (/api/auth, /api/patients, /api/prescriptions, /api/medications)
│   ├── scripts/            # Safe one-off maintenance scripts (migrateRemoveTriageFields.js)
│   ├── services/           # Modular storage layer (storeState, patientStorage, prescriptionStorage, authStorage, medicationStorage, auditService)
│   ├── tests/              # Automated Jest + Supertest security verification suite (security.test.js)
│   ├── Dockerfile
│   └── server.js
│
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   │   ├── doctor/         # PrescriptionPrintSlip modal
│   │   │   ├── medications/    # PatientAuthCard, DoseScheduleBoard, MedicationModal
│   │   │   └── ...             # BookingForm, LiveQueueBoard, Navbar, PatientCard, ProtectedRoute, StatCard
│   │   ├── config/             # API & Socket.IO endpoint resolution (api.js)
│   │   ├── constants/          # UI labels & copy constants (translations.js)
│   │   ├── context/            # ClinicProvider state, session refresh & Socket.IO sync (ClinicContext.jsx)
│   │   └── pages/              # Route views (BookingPage, LiveQueuePage, ReceptionDashboard, DoctorPortal, MedicineReminderPage, LoginPage)
│   ├── Dockerfile
│   ├── nginx.conf
│   └── vercel.json
│
├── documentation/
│   ├── README.md               # This technical guide & screenshot gallery
│   ├── CODE0_EVIDENCE.md       # CodeZero (Code0) AI review experience log & verification notes
│   ├── code0-evidence/         # CodeZero IDE review screenshots
│   └── screenshots/            # Application UI screenshots
│
├── docker-compose.yml          # Multi-container orchestration (frontend Nginx + backend API + optional local MongoDB)
├── render.yaml                 # Render production blueprint
└── README.md                   # Repository entry guide
```

---

## 🖼️ Application Screenshots

### 1. Outpatient Token & Appointment Desk
![Outpatient Appointment Booking](screenshots/booking-desk.png)

### 2. Clinic Staff Authentication (`1234` Demo PIN + Bcrypt + JWT)
![Staff Login](screenshots/login.png)

### 3. Receptionist Queue Console
![Receptionist Queue Console](screenshots/reception-dashboard.png)

### 4. Privacy-Preserving Public Live Queue Board
![Live Queue Board](screenshots/live-queue-board.png)

---

## 🔍 CodeZero (Code0) Review Evidence

See [CODE0_EVIDENCE.md](CODE0_EVIDENCE.md) for the full CodeZero workflow log and verification summary.

| Step | Evidence |
|---|---|
| Repository Review & Workspace Check | [01-code-review.png](code0-evidence/01-code-review.png) |
| Initial Codebase & Architecture Analysis | [02-code0-overview.png](code0-evidence/02-code0-overview.png) |
| File-by-File Security Inspection | [03-code0-file-analysis.png](code0-evidence/03-code0-file-analysis.png) |
| Security Fix Plan Generation | [04-code0-security-plan.png](code0-evidence/04-code0-security-plan.png) |
