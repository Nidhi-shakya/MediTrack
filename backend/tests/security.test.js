process.env.NODE_ENV = 'test';
delete process.env.MONGODB_URI;
process.env.RECEPTION_PASSWORD = 'RecTest@2026!Secure';
process.env.DOCTOR_PASSWORD = 'DocTest@2026!Secure';
process.env.CLIENT_URL = 'https://meditrack-mauve.vercel.app';

const request = require('supertest');
const jwt = require('jsonwebtoken');
const app = require('../server');
const storage = require('../services/storageService');
const { JWT_SECRET } = require('../middleware/auth');

const extractCookiesMap = (setCookieHeaders = []) => {
  const map = {};
  const list = Array.isArray(setCookieHeaders) ? setCookieHeaders : [setCookieHeaders];
  list.forEach((raw) => {
    if (!raw) return;
    const [pair] = raw.split(';');
    const idx = pair.indexOf('=');
    if (idx > 0) {
      map[pair.slice(0, idx).trim()] = pair.slice(idx + 1).trim();
    }
  });
  return map;
};

describe('MediTrack Comprehensive Security Audit Test Suite', () => {
  beforeEach(() => {
    storage.resetInMemoryStores();
  });

  afterAll((done) => {
    if (app.io) app.io.close();
    if (app.server && app.server.listening) {
      app.server.close(done);
    } else {
      done();
    }
  });

  describe('1. Authentication, HttpOnly Refresh Cookies, Rotation & Lockout', () => {
    test('should authenticate staff with strong password, set HttpOnly refresh cookie, and omit refreshToken from JSON', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ role: 'reception', password: process.env.RECEPTION_PASSWORD });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.token).toBeDefined();
      expect(res.body.csrfToken).toBeDefined();
      expect(res.body.refreshToken).toBeUndefined();

      const setCookies = res.headers['set-cookie'] || [];
      const refreshCookieHeader = setCookies.find((c) => c.startsWith('meditrack_refresh_token='));
      expect(refreshCookieHeader).toBeDefined();
      expect(refreshCookieHeader.toLowerCase()).toContain('httponly');

      const staff = await storage.findStaffByUsername('reception');
      expect(staff.passwordHash).toMatch(/^\$2[aby]\$12\$/);
    });

    test('should reject short PINs under 4 chars on change-password and accept valid PIN or password', async () => {
      const loginRes = await request(app)
        .post('/api/auth/login')
        .send({ role: 'reception', password: process.env.RECEPTION_PASSWORD });

      const weakRes = await request(app)
        .post('/api/auth/change-password')
        .set('Authorization', `Bearer ${loginRes.body.token}`)
        .send({ currentPassword: process.env.RECEPTION_PASSWORD, newPassword: '12' });

      expect(weakRes.status).toBe(400);
      expect(weakRes.body.code).toBe('WEAK_PASSWORD');

      const pinRes = await request(app)
        .post('/api/auth/change-password')
        .set('Authorization', `Bearer ${loginRes.body.token}`)
        .send({ currentPassword: process.env.RECEPTION_PASSWORD, newPassword: '1234' });

      expect(pinRes.status).toBe(200);

      const reloginRes = await request(app)
        .post('/api/auth/login')
        .send({ role: 'reception', password: '1234' });

      expect(reloginRes.status).toBe(200);

      const strongRes = await request(app)
        .post('/api/auth/change-password')
        .set('Authorization', `Bearer ${reloginRes.body.token}`)
        .send({
          currentPassword: '1234',
          newPassword: 'NewRec@2026!Updated',
        });

      expect(strongRes.status).toBe(200);

      const oldTokenRes = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${loginRes.body.token}`);
      expect(oldTokenRes.status).toBe(401);
    });

    test('should lock account after 5 consecutive failed login attempts', async () => {
      for (let i = 0; i < 4; i++) {
        const res = await request(app)
          .post('/api/auth/login')
          .send({ role: 'doctor', password: 'WrongPassword!1' });
        expect(res.status).toBe(401);
      }

      const lockRes = await request(app)
        .post('/api/auth/login')
        .send({ role: 'doctor', password: 'WrongPassword!1' });
      expect(lockRes.status).toBe(423);
      expect(lockRes.body.code).toBe('ACCOUNT_LOCKED');

      const blockedValidRes = await request(app)
        .post('/api/auth/login')
        .send({ role: 'doctor', password: process.env.DOCTOR_PASSWORD });
      expect(blockedValidRes.status).toBe(423);
    });

    test('should enforce CSRF check on refresh, rotate refresh token, and reject reused tokens', async () => {
      const loginRes = await request(app)
        .post('/api/auth/login')
        .send({ role: 'doctor', password: process.env.DOCTOR_PASSWORD });

      const cookies1 = extractCookiesMap(loginRes.headers['set-cookie']);

      const noCsrfRes = await request(app)
        .post('/api/auth/refresh')
        .set('Cookie', [`meditrack_refresh_token=${cookies1.meditrack_refresh_token}`]);
      expect(noCsrfRes.status).toBe(403);
      expect(noCsrfRes.body.code).toBe('CSRF_TOKEN_INVALID');

      const refreshRes = await request(app)
        .post('/api/auth/refresh')
        .set('Cookie', [
          `meditrack_refresh_token=${cookies1.meditrack_refresh_token}`,
          `meditrack_csrf_token=${cookies1.meditrack_csrf_token}`,
        ])
        .set('X-CSRF-Token', cookies1.meditrack_csrf_token);

      expect(refreshRes.status).toBe(200);
      expect(refreshRes.body.token).toBeDefined();
      expect(refreshRes.body.refreshToken).toBeUndefined();

      const cookies2 = extractCookiesMap(refreshRes.headers['set-cookie']);
      expect(cookies2.meditrack_refresh_token).not.toBe(cookies1.meditrack_refresh_token);

      const reuseRes = await request(app)
        .post('/api/auth/refresh')
        .set('Cookie', [
          `meditrack_refresh_token=${cookies1.meditrack_refresh_token}`,
          `meditrack_csrf_token=${cookies2.meditrack_csrf_token}`,
        ])
        .set('X-CSRF-Token', cookies2.meditrack_csrf_token);

      expect(reuseRes.status).toBe(401);
      expect(reuseRes.body.code).toBe('REVOKED_REFRESH_TOKEN');
    });

    test('should reject expired access tokens and invalid token types', async () => {
      const expiredToken = jwt.sign(
        { id: 'staff_rec_01', username: 'reception', role: 'reception', type: 'access' },
        JWT_SECRET,
        { expiresIn: -10, issuer: 'meditrack-api' }
      );

      const expRes = await request(app)
        .get('/api/patients')
        .set('Authorization', `Bearer ${expiredToken}`);
      expect(expRes.status).toBe(401);
      expect(expRes.body.code).toBe('TOKEN_EXPIRED');

      const wrongTypeToken = jwt.sign(
        { id: 'staff_rec_01', username: 'reception', role: 'reception', type: 'refresh' },
        JWT_SECRET,
        { expiresIn: '15m', issuer: 'meditrack-api' }
      );

      const typeRes = await request(app)
        .get('/api/patients')
        .set('Authorization', `Bearer ${wrongTypeToken}`);
      expect(typeRes.status).toBe(401);
      expect(typeRes.body.code).toBe('INVALID_TOKEN_TYPE');
    });

    test('should revoke refresh token on logout', async () => {
      const loginRes = await request(app)
        .post('/api/auth/login')
        .send({ role: 'reception', password: process.env.RECEPTION_PASSWORD });

      const cookies = extractCookiesMap(loginRes.headers['set-cookie']);

      const logoutRes = await request(app)
        .post('/api/auth/logout')
        .set('Cookie', [
          `meditrack_refresh_token=${cookies.meditrack_refresh_token}`,
          `meditrack_csrf_token=${cookies.meditrack_csrf_token}`,
        ])
        .set('X-CSRF-Token', cookies.meditrack_csrf_token);
      expect(logoutRes.status).toBe(200);

      const postLogoutRefresh = await request(app)
        .post('/api/auth/refresh')
        .set('Cookie', [
          `meditrack_refresh_token=${cookies.meditrack_refresh_token}`,
          `meditrack_csrf_token=${cookies.meditrack_csrf_token}`,
        ])
        .set('X-CSRF-Token', cookies.meditrack_csrf_token);
      expect(postLogoutRefresh.status).toBe(401);
    });
  });

  describe('2. Role-Based Access Control (RBAC)', () => {
    test('should enforce least-privilege across reception, doctor, and unauthenticated users', async () => {
      const unauthPatients = await request(app).get('/api/patients');
      expect(unauthPatients.status).toBe(401);

      const recLogin = await request(app)
        .post('/api/auth/login')
        .send({ role: 'reception', password: process.env.RECEPTION_PASSWORD });
      const docLogin = await request(app)
        .post('/api/auth/login')
        .send({ role: 'doctor', password: process.env.DOCTOR_PASSWORD });

      const recRxAttempt = await request(app)
        .post('/api/prescriptions')
        .set('Authorization', `Bearer ${recLogin.body.token}`)
        .send({
          patientId: '65f1a101b1c2d3e4f5a00101',
          diagnosis: 'Viral fever',
          medicines: [{ medicineName: 'Paracetamol', dosage: '1-0-1', duration: '3 Days' }],
        });
      expect(recRxAttempt.status).toBe(403);

      const recHistoryAttempt = await request(app)
        .get('/api/prescriptions/patient/65f1a101b1c2d3e4f5a00101')
        .set('Authorization', `Bearer ${recLogin.body.token}`);
      expect(recHistoryAttempt.status).toBe(403);

      const docDeleteAttempt = await request(app)
        .delete('/api/patients/65f1a101b1c2d3e4f5a00101')
        .set('Authorization', `Bearer ${docLogin.body.token}`);
      expect(docDeleteAttempt.status).toBe(403);

      const docRx = await request(app)
        .post('/api/prescriptions')
        .set('Authorization', `Bearer ${docLogin.body.token}`)
        .send({
          patientId: '65f1a101b1c2d3e4f5a00101',
          diagnosis: 'Seasonal influenza',
          medicines: [{ medicineName: 'Paracetamol 500mg', dosage: '1-0-1', duration: '3 Days' }],
        });
      expect(docRx.status).toBe(201);
    });
  });

  describe('3. Patient Privacy & Public Queue Minimization', () => {
    test('should return only tokenNumber, status, queuePosition, and estimatedWaitMinutes in public queue', async () => {
      const res = await request(app).get('/api/patients/public-queue');
      expect(res.status).toBe(200);
      expect(res.body.data.length).toBeGreaterThan(0);

      for (const item of res.body.data) {
        expect(Object.keys(item).sort()).toEqual([
          'estimatedWaitMinutes',
          'queuePosition',
          'status',
          'tokenNumber',
        ]);
        expect(item.name).toBeUndefined();
        expect(item.phone).toBeUndefined();
        expect(item.age).toBeUndefined();
        expect(item.gender).toBeUndefined();
        expect(item.symptoms).toBeUndefined();
        expect(item.priority).toBeUndefined();
        expect(item.riskScore).toBeUndefined();
      }
    });
  });

  describe('4. Medication Reminder Authentication, Ownership & Validation', () => {
    test('should require auth and block cross-user read, update, dose log, and delete', async () => {
      const unauthMeds = await request(app).get('/api/medications');
      expect(unauthMeds.status).toBe(401);

      const regA = await request(app).post('/api/auth/patient/register').send({
        name: 'Patient Alpha',
        identifier: 'alpha@example.com',
        password: 'Alpha@2026!Password',
      });
      expect(regA.status).toBe(201);

      const regB = await request(app).post('/api/auth/patient/register').send({
        name: 'Patient Beta',
        identifier: 'beta@example.com',
        password: 'Beta@2026!Password',
      });
      expect(regB.status).toBe(201);

      const staffDenied = await request(app)
        .get('/api/patients')
        .set('Authorization', `Bearer ${regA.body.token}`);
      expect(staffDenied.status).toBe(401);

      const createdMed = await request(app)
        .post('/api/medications')
        .set('Authorization', `Bearer ${regA.body.token}`)
        .send({
          name: 'Metformin',
          dosage: '500mg',
          frequency: 'Once Daily',
          times: ['08:00'],
          startDate: '2026-12-01',
          endDate: '2026-12-30',
        });

      expect(createdMed.status).toBe(201);
      expect(createdMed.body.data.instructions).toBe('');
      const medId = createdMed.body.data._id;

      const listB = await request(app)
        .get('/api/medications')
        .set('Authorization', `Bearer ${regB.body.token}`);
      expect(listB.status).toBe(200);
      expect(listB.body.count).toBe(0);

      const readB = await request(app)
        .get(`/api/medications/${medId}`)
        .set('Authorization', `Bearer ${regB.body.token}`);
      expect(readB.status).toBe(403);

      const updateB = await request(app)
        .put(`/api/medications/${medId}`)
        .set('Authorization', `Bearer ${regB.body.token}`)
        .send({ dosage: '1000mg' });
      expect(updateB.status).toBe(403);

      const doseB = await request(app)
        .post(`/api/medications/${medId}/dose`)
        .set('Authorization', `Bearer ${regB.body.token}`)
        .send({ date: '2026-12-10', time: '08:00', status: 'Taken' });
      expect(doseB.status).toBe(403);

      const deleteB = await request(app)
        .delete(`/api/medications/${medId}`)
        .set('Authorization', `Bearer ${regB.body.token}`);
      expect(deleteB.status).toBe(403);

      const invalidMed = await request(app)
        .post('/api/medications')
        .set('Authorization', `Bearer ${regA.body.token}`)
        .send({
          name: 'X',
          dosage: '500mg',
          frequency: 'InvalidFreq',
          times: ['99:99'],
          startDate: '2026-12-15',
          endDate: '2026-12-10',
        });
      expect(invalidMed.status).toBe(400);
    });
  });

  describe('5. API Hardening: Headers, CORS, Sanitization & Body Limits', () => {
    test('should attach Helmet security headers and reject untrusted CORS origins', async () => {
      const res = await request(app)
        .get('/api/status')
        .set('Origin', 'https://meditrack-mauve.vercel.app');

      expect(res.status).toBe(200);
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['x-powered-by']).toBeUndefined();
      expect(res.headers['access-control-allow-origin']).toBe('https://meditrack-mauve.vercel.app');

      const blockedCors = await request(app)
        .get('/api/status')
        .set('Origin', 'https://evil-attacker.vercel.app');
      expect(blockedCors.status).toBe(403);
    });

    test('should sanitize NoSQL operators and XSS scripts and enforce 16kb body limit', async () => {
      const xssBooking = await request(app)
        .post('/api/patients')
        .send({
          name: '<script>alert(1)</script>Rahul Verma',
          age: 29,
          gender: 'Male',
          phone: '9876543211',
          temperature: 98.6,
          symptoms: 'Cough and mild sore throat',
          $set: { status: 'Completed' },
        });

      expect(xssBooking.status).toBe(201);
      expect(xssBooking.body.data.name).toBe('Rahul Verma');
      expect(xssBooking.body.data.status).toBe('Waiting');

      const hugePayload = { symptoms: 'A'.repeat(20000) };
      const largeRes = await request(app).post('/api/patients').send(hugePayload);
      expect(largeRes.status).toBe(413);
    });
  });
});
