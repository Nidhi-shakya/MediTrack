# 🏥 MediTrack: Outpatient Queue & Digital Prescription System

[![Live Frontend](https://img.shields.io/badge/Vercel_Frontend-Live-000000?style=for-the-badge&logo=vercel&logoColor=white)](https://meditrack-mauve.vercel.app)
[![Live Backend](https://img.shields.io/badge/Render_Backend-Live-00D1B2?style=for-the-badge&logo=render&logoColor=white)](https://meditrack-clinic.onrender.com/api/status)
[![GitHub Repo](https://img.shields.io/badge/GitHub-Repository-181717?style=for-the-badge&logo=github&logoColor=white)](https://github.com/Nidhi-shakya/MediTrack)
[![Security](https://img.shields.io/badge/Security-Helmet%20%2B%20JWT%20%2B%20HttpOnly%20%2B%20CSRF%20%2B%20RBAC-blue?style=for-the-badge&logo=auth0&logoColor=white)](https://jwt.io/)
[![Docker](https://img.shields.io/badge/Docker-Containerized-2496ED?style=for-the-badge&logo=docker&logoColor=white)](https://www.docker.com/)
[![RealTime](https://img.shields.io/badge/RealTime-Socket.IO-010101?style=for-the-badge&logo=socket.io&logoColor=white)](https://socket.io/)
[![Node.js](https://img.shields.io/badge/Node.js-20+-339933?style=for-the-badge&logo=node.js&logoColor=white)](https://nodejs.org/)
[![React](https://img.shields.io/badge/React-18-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev/)

> **Live Frontend (Vercel):** [https://meditrack-mauve.vercel.app](https://meditrack-mauve.vercel.app)  
> **Live Backend API (Render):** [https://meditrack-clinic.onrender.com/api/status](https://meditrack-clinic.onrender.com/api/status)

---

## 📌 Problem Statement & Objectives

### Problem Statement
In community outpatient clinics and primary health centers, manual paper-based token queues create overcrowding, arbitrary wait times, and exposed patient details. Physical paper prescriptions are prone to loss and lack digital audit history.

### Project Objectives
1. **Digital Outpatient Token Queue:** Automatically allocate sequential OPD queue tokens with live estimated waiting times.
2. **Patient Data Minimization:** Display only token numbers, queue positions, and consultation statuses on the public waiting room screen; omit patient names, phone numbers, ages, symptoms, and prescriptions.
3. **Real-Time Queue Streaming:** Deliver sub-second queue status signals across Reception, Doctor Cabin, and Public Display via **Socket.IO** without broadcasting confidential patient data.
4. **Hardened Security & RBAC:** Protect clinical operations using short-lived **JWT Access Tokens**, **HttpOnly rotating Refresh Cookies**, **Double-Submit CSRF Protection**, **Bcrypt (12 salt rounds)** password hashing, **Helmet.js**, strict **CORS**, and **Audit Logging**.
5. **Cloud & Container Reliability:** MongoDB Atlas persistence in production (in-memory store restricted strictly to development/test environments).

---

## 🏗️ System Architecture

```mermaid
flowchart TD
    subgraph Clients["Frontend Clients (React 18 + Tailwind CSS)"]
        A["Patient Walk-in Check-in (/)"]
        B["Public Live Queue Board (/queue)"]
        C["Reception Desk (/reception)"]
        D["Doctor Consultation Portal (/doctor)"]
        E["Private Medicine Reminders (/reminders)"]
    end

    subgraph SecurityLayer["Security & Gateway Layer"]
        F["Helmet.js Headers & CSP"]
        G["Strict Explicit CORS Allowlist"]
        H["Rate Limiter & Account Lockout"]
        I["NoSQL / XSS Sanitizer & 16kb Limit"]
        J["JWT Auth + CSRF + RBAC Middleware"]
    end

    subgraph BackendCore["Backend API & Real-time Server (Node.js + Express)"]
        K["Auth Controller (Staff + Patient)"]
        L["Patient & Queue Controller"]
        M["Prescription Controller"]
        N["Medication Reminder Controller (Owner-Scoped)"]
        O["Audit Logger & Socket.IO Signal Emitter"]
    end

    subgraph DataStore["Database Engine"]
        P["MongoDB Atlas Cloud Database (Production)"]
        Q["In-Memory Store (Dev / Test Only)"]
    end

    Clients --> SecurityLayer
    SecurityLayer --> BackendCore
    BackendCore --> DataStore
    BackendCore -- "Emit 'queue:updated' (token/status only)" --> Clients
```

---

## 🔒 Security Architecture & Role-Based Access Control (RBAC)

### 1. Authentication & Session Layer
- **Short-Lived Access + HttpOnly Refresh Cookies:** Access tokens expire in `15m` (`JWT_ACCESS_EXPIRES_IN`) and live only in React memory (never `localStorage`). Refresh tokens (`7d`, `JWT_REFRESH_EXPIRES_IN`) are stored exclusively in `HttpOnly`, `SameSite`, `Secure` (in production) cookies and hashed with SHA-256 in the database.
- **Token Type & Rotation:** Access tokens enforce `type: 'access'` (staff) or `type: 'patient'` (medication reminders). Refresh tokens rotate on every `/refresh` call, and reuse of a rotated token revokes active sessions.
- **Bcrypt & Credential Policy:** Staff credentials (`4–72` chars, default demo PIN `1234` synced cleanly from `.env`) and private patient reminder passwords (`8+` chars with upper/lowercase, digit, and symbol) are hashed with `bcryptjs` (12 salt rounds).
- **Brute-Force Protection:** Failed login rate limiting (`10` failed attempts / 15 min per IP) combined with per-account lockout (`5` consecutive failures -> 15 min lock).
- **Double-Submit CSRF Protection:** Cookie-authenticated endpoints (`/refresh`, `/logout`) validate `X-CSRF-Token` against `meditrack_csrf_token` using constant-time comparison alongside explicit `Origin` validation.

### 2. Authorization & Ownership Matrix

| Endpoint | Method | Public | Patient | Receptionist | Doctor | Purpose |
|---|:---:|:---:|:---:|:---:|:---:|---|
| `/api/patients/public-queue` | `GET` | ✅ Token/Status Only | ✅ | ✅ | ✅ | Minimal public queue board |
| `/api/patients` | `POST` | ✅ Rate-Limited | ✅ | ✅ | ✅ | Register walk-in token |
| `/api/auth/login` | `POST` | ✅ Rate-Limited | — | ✅ | ✅ | Staff login + HttpOnly refresh cookie |
| `/api/auth/patient/*` | `POST` | ✅ Rate-Limited | ✅ | — | — | Patient medication account & session |
| `/api/medications*` | `ALL` | ❌ 401 | ✅ Owner Only | ✅ Owner Only | ✅ Owner Only | Ownership-verified reminders (`403` otherwise) |
| `/api/patients` | `GET` | ❌ 401 | ❌ 401 | ✅ Allowed | ✅ Allowed | Full clinical patient roster |
| `/api/patients/call-next` | `POST` | ❌ 401 | ❌ 401 | ✅ Allowed | ✅ Allowed | Call next waiting token |
| `/api/patients/:id` | `PUT` | ❌ 401 | ❌ 401 | ✅ Allowed | ✅ Allowed | Update consultation status |
| `/api/patients/:id` | `DELETE`| ❌ 401 | ❌ 401 | ✅ Allowed | ❌ 403 | Delete patient record |
| `/api/prescriptions` | `POST` | ❌ 401 | ❌ 401 | ❌ 403 | ✅ Allowed | Issue official Rx and mark completed |
| `/api/prescriptions` | `GET` | ❌ 401 | ❌ 401 | ✅ Allowed | ✅ Allowed | Review digital Rx archive |
| `/api/prescriptions/patient/:id` | `GET` | ❌ 401 | ❌ 401 | ❌ 403 | ✅ Allowed | View patient Rx history |
| `/api/auth/audit-logs` | `GET` | ❌ 401 | ❌ 401 | ✅ Allowed | ✅ Allowed | Non-PII security audit events |

---

## 🧪 Automated Security Test Suite (Jest + Supertest)

Run the security test suite in `backend/tests/security.test.js`:

```bash
npm --prefix backend test
```

Tests verify:
- Staff login with strong password, `HttpOnly` refresh cookie issuance, and `bcryptjs` (12-round) hashing
- Account lockout after 5 consecutive failed logins and weak password rejection
- CSRF validation, refresh token rotation, reuse detection, and logout revocation
- Expired token and wrong token type (`refresh` / `patient` used on staff endpoints) rejection
- Least-privilege RBAC across public, patient, receptionist, and doctor roles
- Public queue PII minimization (only `tokenNumber`, `status`, `queuePosition`, `estimatedWaitMinutes`)
- Medication reminder authentication, strict cross-user ownership checks (`403`), and validation
- Helmet security headers, strict CORS allowlist, NoSQL/XSS sanitization, and 16KB body limits

---

## ⚙️ Environment Variables (`backend/.env.example`)

Copy [backend/.env.example](backend/.env.example) to `backend/.env` and replace all placeholder values before running locally. Never commit `.env` files to Git.

```env
PORT=5000
NODE_ENV=development
ENFORCE_HTTPS=false

JWT_SECRET=replace_with_at_least_32_char_random_hex_secret
JWT_REFRESH_SECRET=replace_with_a_different_32_char_random_hex_secret
JWT_ACCESS_EXPIRES_IN=15m
JWT_REFRESH_EXPIRES_IN=7d

MONGODB_URI=mongodb+srv://<db_username>:<db_password>@<cluster_host>/meditrack_db?retryWrites=true&w=majority

RECEPTION_PASSWORD=replace_with_strong_reception_password
DOCTOR_PASSWORD=replace_with_strong_doctor_password

CLIENT_URL=http://localhost:5173
ALLOWED_ORIGINS=http://localhost:5173,http://localhost:3000
```

### Safe Database Migration (Legacy Smart Triage Cleanup)
To strip legacy `priority` and `riskScore` fields from existing MongoDB documents without deleting any patient or prescription records:

```bash
npm --prefix backend run migrate:triage
```

---

## 🐳 Containerization & Cloud Deployment

### 1. Docker & Docker Compose
```bash
docker compose up --build -d
```
- Frontend (Nginx): `http://localhost:3000`
- Backend API: `http://localhost:5000/api/status`

### 2. Backend Deployment on Render (`render.yaml`)
- Configured via [render.yaml](render.yaml).
- Set `MONGODB_URI`, `CLIENT_URL` (`https://meditrack-mauve.vercel.app`), `RECEPTION_PASSWORD`, and `DOCTOR_PASSWORD` in Render Environment Variables (`JWT_SECRET` and `JWT_REFRESH_SECRET` auto-generate securely).

### 3. Frontend Deployment on Vercel (`frontend/vercel.json`)
- Connect the repository to Vercel with **Root Directory** set to `frontend`, **Framework Preset** `Vite`, and **Build Command** `npm run build`.
- Set `VITE_API_URL` to your Render backend URL (`https://meditrack-clinic.onrender.com`).

---

## 🚀 Local Execution Commands

```bash
npm --prefix backend install
npm --prefix frontend install
npm --prefix frontend run build
npm --prefix backend test
npm --prefix backend start
```

---

## 📸 Documentation, Screenshots & CodeZero Evidence

Detailed technical docs, UI screenshots, and CodeZero verification logs live in [`documentation/`](documentation/README.md):

- **Technical Guide & Gallery:** [documentation/README.md](documentation/README.md)
- **CodeZero Review Experience Log:** [documentation/CODE0_EVIDENCE.md](documentation/CODE0_EVIDENCE.md)

| Screen / Evidence | Preview |
|---|---|
| Outpatient Booking Desk | ![Booking Desk](documentation/screenshots/booking-desk.png) |
| Staff Login | ![Staff Login](documentation/screenshots/login.png) |
| Receptionist Queue Console | ![Reception Console](documentation/screenshots/reception-dashboard.png) |
| Live Public Queue Board | ![Live Queue Board](documentation/screenshots/live-queue-board.png) |
| CodeZero VS Code Review | ![CodeZero Review](documentation/code0-evidence/01-code-review.png) |
