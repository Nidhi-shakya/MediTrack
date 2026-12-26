# Development with Code0 (CodeZero)

I used **Code0 (CodeZero)**, Frigga Cloud's AI extension for VS Code, during the final review and security verification phase of **MediTrack**. Below are the five specific ways it helped, what I independently verified, and the outcome of each.

---

### 1. Understanding the Codebase Architecture
- **What I asked:** Explain how the React frontend, Express backend, and MongoDB database connect, and where authentication is handled.
- **What Code0 suggested:** It mapped the React client (`frontend/src/pages/`, `frontend/src/context/ClinicContext.jsx`, `frontend/src/config/api.js`) to the Express API (`backend/routes/`, `backend/controllers/`, `backend/services/`, `backend/models/`) and highlighted JWT + `HttpOnly` refresh cookie handling in `backend/middleware/auth.js` and `backend/controllers/authController.js`.
- **What I verified:** I opened those exact files in VS Code and traced a login request from `LoginPage.jsx` through `ClinicContext.jsx` to `/api/auth/login` and MongoDB `Staff` records.
- **Outcome:** Confirmed consistent separation between routes, validation middleware, controllers, and storage modules.

![CodeZero Review in VS Code](code0-evidence/01-code-review.png)

---

### 2. Reviewing the Appointment Booking Flow
- **What I asked:** Review the outpatient booking flow (`POST /api/patients`) for input validation and error handling.
- **What Code0 suggested:** It inspected `backend/middleware/validator.js` (`validatePatientRegistration`) and `backend/services/patientStorage.js`, flagging boundary checks on age, temperature, Indian mobile numbers, and payload size limits (`16kb`).
- **What I verified:** I inspected the validator and tested valid/invalid booking payloads directly via the live UI and API tests to confirm `400` validation responses rather than server crashes.
- **Outcome:** Verified strict input sanitization and error handling across booking and public queue endpoints.

![CodeZero Repository Overview](code0-evidence/02-code0-overview.png)

---

### 3. Inspecting Security Controls Across Frontend & Backend
- **What I asked:** Analyze authentication, CSRF, rate limiting, CORS allowlists, and `db.js` production requirements without reading `.env` secrets.
- **What Code0 suggested:** It inspected `backend/config/db.js`, `backend/middleware/rateLimiter.js`, `backend/middleware/auth.js`, `frontend/src/config/api.js`, and `frontend/src/context/ClinicContext.jsx` using workspace tools.
- **What I verified:** I reviewed each file and confirmed `CORS`, `Helmet`, `Double-Submit CSRF`, `JWT_SECRET` production checks, and token-only `public-queue` responses were wired cleanly.
- **Outcome:** Confirmed the security plan aligned with actual code behavior before deployment.

![CodeZero File Inspection](code0-evidence/03-code0-file-analysis.png)
![CodeZero Security Plan](code0-evidence/04-code0-security-plan.png)

---

### 4. Checking Automated Test Coverage
- **What I asked:** Inspect `backend/tests/security.test.js` and verify security endpoints are tested with Jest and Supertest.
- **What Code0 suggested:** It reviewed the route list (`authRoutes`, `patientRoutes`, `prescriptionRoutes`, `medicationRoutes`) against `security.test.js` to verify RBAC, token rotation, lockout, medication ownership, and sanitization coverage.
- **What I verified:** I ran `npm --prefix backend test` directly in the terminal and checked all 11 Jest + Supertest cases passed.
- **Outcome:** Verified end-to-end automated security coverage across all major endpoints.

---

### 5. Reviewing Documentation & Evidence Completeness
- **What I asked:** Check `README.md` against project deliverables — features, architecture, setup, API matrix, Docker/Render/Vercel instructions, and screenshots.
- **What Code0 suggested:** Confirmed technical sections were present and highlighted adding organized screenshots and CodeZero evidence under `documentation/`.
- **What I verified:** Organized screenshots into `documentation/screenshots/`, CodeZero evidence into `documentation/code0-evidence/`, and linked both from `README.md` and `documentation/README.md`.
- **Outcome:** Documentation is complete, accurate, and easy for faculty reviewers to navigate.

---

### Overall Reflection
Code0 helped accelerate codebase mapping and security auditing while keeping every edit grounded in direct file inspection and automated test verification (`npm --prefix backend test`, `npm --prefix frontend run build`, and live Docker/Vercel/Render checks).
