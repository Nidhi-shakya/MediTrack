# 🏥 MediTrack: Smart Outpatient Queue & Digital Prescription System

[![Live Frontend](https://img.shields.io/badge/Vercel_Frontend-Live-000000?style=for-the-badge&logo=vercel&logoColor=white)](https://meditrack-mauve.vercel.app)
[![Live Backend](https://img.shields.io/badge/Render_Backend-Live-00D1B2?style=for-the-badge&logo=render&logoColor=white)](https://meditrack-clinic.onrender.com/api/status)
[![GitHub Repo](https://img.shields.io/badge/GitHub-Repository-181717?style=for-the-badge&logo=github&logoColor=white)](https://github.com/Nidhi-shakya/MediTrack)
[![Security](https://img.shields.io/badge/Security-JWT%20%2B%20Refresh%20%2B%20Bcrypt%20%2B%20RateLimit-blue?style=for-the-badge&logo=auth0&logoColor=white)](https://jwt.io/)
[![Docker](https://img.shields.io/badge/Docker-Containerized-2496ED?style=for-the-badge&logo=docker&logoColor=white)](https://www.docker.com/)
[![RealTime](https://img.shields.io/badge/RealTime-Socket.IO-010101?style=for-the-badge&logo=socket.io&logoColor=white)](https://socket.io/)
[![Node.js](https://img.shields.io/badge/Node.js-20+-339933?style=for-the-badge&logo=node.js&logoColor=white)](https://nodejs.org/)
[![React](https://img.shields.io/badge/React-18-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev/)

> **Live Frontend (Vercel):** [https://meditrack-mauve.vercel.app](https://meditrack-mauve.vercel.app)  
> **Live Backend API (Render):** [https://meditrack-clinic.onrender.com/api/status](https://meditrack-clinic.onrender.com/api/status)  
> **Demo Staff Credentials:** PIN `1234` (Bcrypt verified) • Roles: Receptionist (`reception`) & Doctor (`doctor`)

---

## 📌 Problem Statement & Objectives

### Problem Statement
In community outpatient clinics and regional primary health centers (PHCs), manual paper-based token queues create overcrowding, arbitrary wait times, lack of emergency prioritization, and exposed patient medical confidentiality. Physical paper prescriptions are prone to loss, handwriting misinterpretations, and lack audit history.

### Project Objectives
1. **Algorithmic Outpatient Triage:** Automatically prioritize critical cases (e.g. chest pain, high fever in seniors) over routine checkups.
2. **Patient Data Privacy (HIPAA / DISHA Principles):** Mask names (e.g. `Ramesh S.`) and strictly omit phone numbers and clinical symptoms from public waiting room screens.
3. **Real-Time Queue Streaming:** Deliver sub-second queue status updates across Reception, Doctor Cabin, and Public Display via **Socket.IO** without page refreshes.
4. **Enterprise Role-Based Security:** Prevent unauthorized prescription issuance by receptionists or queue tampering through cryptographically signed **JSON Web Tokens (JWT)** and **Bcrypt** hashed credentials.
5. **Zero-Downtime Reliability:** Dual storage architecture seamlessly connecting to MongoDB Atlas with an automatic in-memory failover fallback.

---

## 🏗️ System Architecture

```mermaid
flowchart TD
    subgraph Clients["Frontend Clients (React 18 + Tailwind CSS)"]
        A["Patient Walk-in Check-in (/)"]
        B["Public Live Queue Board (/queue)"]
        C["Reception Desk (/reception)"]
        D["Doctor Consultation Portal (/doctor)"]
    end

    subgraph SecurityLayer["Security & Gateway Layer"]
        E["CORS Origin Filter"]
        F["Rate Limiter (Brute Force Guard)"]
        G["JWT Auth Middleware (verifyToken)"]
        H["RBAC Middleware (requireRole)"]
        I["Input Validator & Sanitizer"]
    end

    subgraph BackendCore["Backend API & Real-time Server (Node.js + Express)"]
        J["Auth Controller"]
        K["Patient & Queue Controller"]
        L["Prescription Controller"]
        M["Triage Evaluation Engine"]
        N["Socket.IO Real-Time Emitter"]
    end

    subgraph DataStore["Dual Storage Engine"]
        O["MongoDB Atlas Cloud Database"]
        P["In-Memory Resilient Fallback Engine"]
    end

    Clients --> SecurityLayer
    SecurityLayer --> BackendCore
    BackendCore --> DataStore
    BackendCore -- "Emit 'queue:updated'" --> Clients
```

---

## 🔒 Security Architecture & Role-Based Access Control (RBAC)

### 1. Authentication Layer
- **Cryptographic Signing & Refresh Tokens:** Short-lived JWT Access Tokens (`JWT_ACCESS_EXPIRES_IN=15m`) paired with 7-day JWT Refresh Tokens (`JWT_REFRESH_EXPIRES_IN=7d`) signed with `jsonwebtoken` (HMAC-SHA256). Refresh tokens are hashed with SHA-256 and rotated on `POST /api/auth/refresh` (with revocation on `POST /api/auth/logout`).
- **Credential Storage:** Staff PINs and passwords are never stored in plain text; all credentials are hashed using `bcryptjs` with 10 salt rounds (including Mongoose `pre('save')` enforcement and `POST /api/auth/change-password`).
- **Brute Force & API Rate Limiting:** Login endpoint `/api/auth/login` (15 requests / 15 min), refresh endpoint `/api/auth/refresh` (30 requests / 15 min), and the global `/api` router (300 requests / 15 min) are protected with `express-rate-limit`.
- **Automatic Session Renewal:** When a protected request receives HTTP `401`, the React client automatically calls `/api/auth/refresh` to rotate tokens and seamlessly retries the request without logging the user out until the refresh token expires or is revoked.

### 2. Authorization Permission Matrix

| Endpoint | Method | Public | Receptionist | Consulting Doctor | Purpose |
|---|:---:|:---:|:---:|:---:|---|
| `/api/patients/public-queue` | `GET` | ✅ Allowed (Masked) | ✅ Allowed | ✅ Allowed | Privacy-safe live queue board |
| `/api/patients` | `POST` | ✅ Allowed | ✅ Allowed | ✅ Allowed | Register appointment & triage |
| `/api/auth/login` | `POST` | ✅ Allowed | ✅ Allowed | ✅ Allowed | Bcrypt verify PIN & issue Access + Refresh JWT |
| `/api/auth/refresh` | `POST` | ✅ Allowed | ✅ Allowed | ✅ Allowed | Rotate Refresh Token & issue new Access JWT |
| `/api/auth/logout` | `POST` | ✅ Allowed | ✅ Allowed | ✅ Allowed | Revoke Refresh Token & clear session |
| `/api/auth/change-password` | `POST` | ❌ 401 Blocked | ✅ Allowed | ✅ Allowed | Update & bcrypt-hash staff PIN/password |
| `/api/patients` | `GET` | ❌ 401 Blocked | ✅ Allowed (Full Data) | ✅ Allowed (Full Data) | Full clinical patient roster |
| `/api/patients/call-next` | `POST` | ❌ 401 Blocked | ✅ Allowed | ✅ Allowed | Call next highest-urgency token |
| `/api/patients/:id` | `PUT` | ❌ 401 Blocked | ✅ Allowed | ✅ Allowed | Advance consultation status |
| `/api/patients/:id` | `DELETE`| ❌ 401 Blocked | ✅ Allowed | ❌ 403 Forbidden | Remove record from queue |
| `/api/prescriptions` | `POST` | ❌ 401 Blocked | ❌ 403 Forbidden | ✅ Allowed | Issue official Rx and complete |
| `/api/prescriptions` | `GET` | ❌ 401 Blocked | ✅ Allowed | ✅ Allowed | Review digital Rx archive |
| `/api/prescriptions/patient/:id` | `GET` | ❌ 401 Blocked | ❌ 403 Forbidden | ✅ Allowed | View patient Rx consultation history |

---

## 🗄️ Database Schemas & Optimization

### Mongoose Models & Compound Indexes
- **Patient Schema (`models/Patient.js`):**
  - Fields: `tokenNumber`, `name`, `age`, `gender`, `phone`, `temperature`, `symptoms`, `priority`, `riskScore`, `status`, `prescription`.
  - Indexes:
    - `{ status: 1, priority: 1, createdAt: 1 }` (Fast priority queue sorting).
    - `{ tokenNumber: 1 }` (Unique token retrieval).
    - `{ name: 1 }` (Search indexing).
- **Prescription Schema (`models/Prescription.js`):**
  - Fields: `patientId`, `patientName`, `tokenNumber`, `doctorName`, `diagnosis`, `medicines: [{ medicineName, dosage, duration }]`, `notes`, `doctorNotes`, `followUpDate`.
  - Indexes: `{ patientId: 1, createdAt: -1 }` (Fast patient history queries).
- **Staff Schema (`models/Staff.js`):**
  - Fields: `username`, `name`, `role`, `passwordHash`, `isActive`.

---

## 🧬 Automated Smart Triage & Clinical Decision-Support

### Priority Rules
- 🔴 **High Priority (Priority 1, 85% Estimated Risk Score):** Triggered if **Age $\ge 65$** OR **Temperature $\ge 102^\circ\text{F}$** OR **Acute Red-Flag Symptoms** (*chest pain, shortness of breath, acute numbness*). Sequenced to the head of the queue.
- 🟡 **Medium Priority (Priority 2, 50% Estimated Risk Score):** Triggered if **Age $\ge 50$** OR **Temperature $\ge 100^\circ\text{F}$**.
- 🟢 **Normal Priority (Priority 3, 15% Estimated Risk Score):** Standard routine outpatient checkup sequenced sequentially.

### ⚠️ Decision-Support Disclaimer
> *"MediTrack Automated Smart Triage is an algorithmic decision-support tool developed strictly for queue prioritization and educational demonstration. It is NOT a clinically validated diagnostic device or medical diagnosis. Attending physicians retain sole clinical responsibility for patient assessments. For acute emergency symptoms, call emergency services (112 / 102) immediately."*

---

## 🧪 Automated Test Suite (Jest + Supertest)

**41 automated test cases passed across 5 test suites (100% pass rate):**

```bash
# Execute the test suite
cd backend
npm test
```

```text
PASS tests/auth.test.js (6 tests)
  ✓ should authenticate reception staff with valid PIN and return JWT
  ✓ should authenticate doctor with valid PIN and return JWT
  ✓ should reject login with incorrect PIN (401 Unauthorized)
  ✓ should reject login request when PIN/password is missing (400 Bad Request)
  ✓ should return current verified user profile on GET /api/auth/me with valid JWT
  ✓ should reject GET /api/auth/me when token is omitted (401 Unauthorized)

PASS tests/authorization.test.js (8 tests)
  ✓ should allow receptionist to access GET /api/patients
  ✓ should allow doctor to access GET /api/patients
  ✓ should block unauthenticated requests to GET /api/patients with 401
  ✓ should block receptionist from creating prescriptions with 403 Forbidden
  ✓ should allow doctor to create a digital prescription (201 Created)
  ✓ should block receptionist from fetching digital prescriptions with 403 Forbidden
  ✓ should allow doctor to fetch digital prescriptions (200 OK)
  ✓ should block non-admin staff from deleting patient records with 403 Forbidden

PASS tests/privacy_and_patients.test.js (12 tests)
  ✓ should allow anyone to view public queue without authentication
  ✓ should mask patient names in the public queue
  ✓ should NOT expose phone numbers or symptoms in the public queue
  ✓ should reject patient registration when required fields are missing (400 Bad Request)
  ✓ should reject patient registration when phone number is invalid (400 Bad Request)
  ✓ should allow authenticated receptionist to register a patient with sequential token
  ✓ should return full unmasked patient details for authenticated staff
  ✓ should allow updating patient status
  ✓ should prioritize Emergency patients ahead of Normal patients
  ✓ should automatically call the next highest priority waiting patient (POST /call-next)
  ✓ should support search query parameter on GET /api/patients
  ✓ should support pagination on GET /api/patients

PASS tests/prescriptions.test.js (6 tests)
  ✓ should reject prescription creation when diagnosis or medicines are missing
  ✓ should allow a doctor to generate and store a digital prescription
  ✓ should retrieve the generated prescription for the patient
  ✓ should return 404 when querying prescription for non-existent patient
  ✓ should support followUpDate and doctorNotes in prescription issuance
  ✓ should retrieve prescription history for specific patient via GET /api/prescriptions/patient/:patientId

PASS tests/triage.test.js (7 tests)
  ✓ should classify chest pain as Emergency priority with red flag
  ✓ should classify high fever as Urgent priority
  ✓ should classify routine symptoms as Normal priority
  ✓ should include emergency medical advisory when red flags are present
  ✓ should include non-clinical decision support disclaimer
  ✓ should correctly calculate estimated wait times based on priority and queue position
  ✓ should calculate zero wait time for currently consulting patient

Test Suites: 5 passed, 5 total
Tests:       41 passed, 41 total
Snapshots:   0 total
Time:        22.698 s
```

---

## ⚙️ Environment Variables

```env
# Server Port & Mode
PORT=5000
NODE_ENV=production

# JWT Access & Refresh Token Configuration
JWT_SECRET=replace_with_a_secure_random_string_in_production
JWT_REFRESH_SECRET=replace_with_a_separate_refresh_secret
JWT_ACCESS_EXPIRES_IN=15m
JWT_REFRESH_EXPIRES_IN=7d

# MongoDB Cloud Connection (Optional - defaults to In-Memory Fallback)
MONGODB_URI=mongodb+srv://<username>:<password>@cluster0.mongodb.net/meditrack_db?retryWrites=true&w=majority

# Staff Credentials
RECEPTION_PIN=1234
DOCTOR_PIN=1234

# Allowed Client Origin (Vercel URL for split deployment)
CLIENT_URL=https://meditrack-mauve.vercel.app
```

---

## 🐳 Containerization & Cloud Deployment (CA-4)

### 1. Docker & Docker Compose
- **Multi-Container Stack (`docker-compose.yml`):** Orchestrates `backend` (`backend/Dockerfile`), `frontend` (`frontend/Dockerfile` using Nginx Alpine reverse proxy for `/api/` and `/socket.io/`), and optional `mongodb` (`mongo:7` with persistent `meditrack_mongo_data` volume via `--profile local-db`).

```bash
# Run full MERN stack with Docker Compose
docker compose up --build -d

# Access Frontend (Nginx): http://localhost:3000
# Access Backend API:       http://localhost:5000/api/status
```

### 2. Backend Deployment on Render (`render.yaml`)
- Configured via `render.yaml` Blueprint (`buildCommand`, `startCommand`, `healthCheckPath: /api/status`).
- Set `MONGODB_URI` and `CLIENT_URL` (your Vercel URL) in Render Environment Variables; `JWT_SECRET` and `JWT_REFRESH_SECRET` auto-generate securely.

### 3. Frontend Deployment on Vercel (`frontend/vercel.json`)
- Connect the repository to Vercel with **Root Directory** set to `frontend`, **Framework Preset** `Vite`, and **Build Command** `npm run build`.
- Add Environment Variable `VITE_API_URL` pointing to your Render backend URL (e.g., `https://meditrack-clinic.onrender.com`).
- SPA route rewrites in `frontend/vercel.json` prevent 404 errors on direct route refreshes.

---

## 🚀 Execution Commands

```bash
# Clone
git clone https://github.com/Nidhi-shakya/MediTrack.git
cd MediTrack

# Install Dependencies
npm --prefix backend install
npm --prefix frontend install

# Build Frontend Bundle
npm --prefix frontend run build

# Start Production Server (serves API & Frontend on http://localhost:5000)
npm --prefix backend start
```

---

## 🎓 MCA Project Viva Preparation & Key Workflows

### 1. Explain the Authentication & Authorization Flow
- **Authentication:** When a staff member inputs their PIN, the server looks up the staff profile and executes `bcrypt.compare()`. If valid, the server creates a short-lived signed JWT Access Token (`15m`) and a `7d` Refresh Token (stored hashed with SHA-256 and rotated on `POST /api/auth/refresh`).
- **Authorization:** On protected requests, `authenticateToken` parses `Authorization: Bearer <token>`, verifies the HMAC-SHA256 signature, and attaches `req.user`. Then `requireRole(['doctor'])` checks whether the user's role matches the required clearance. If not, it halts the request with `HTTP 403 Forbidden`.

### 2. How is Patient Privacy Protected?
- When the live queue board fetches data from `/api/patients/public-queue`, the backend passes all records through `storage.maskPatientName()` (`Ramesh Sharma` $\rightarrow$ `Ramesh S.`) and deletes the `phone` and `symptoms` keys from the JSON response before sending it to the client. Full details are only provided on `/api/patients` when accompanied by a valid staff JWT.

### 3. How do Real-time Updates Work without Page Refreshes?
- When a patient books an appointment, a receptionist advances queue status, or a doctor completes a consultation, the backend invokes `io.emit('queue:updated')`. The React client's Socket.IO listener intercepts this event and calls `fetchPublicQueue()` and `fetchPatients()`, updating the state smoothly in real time across all open tabs.
