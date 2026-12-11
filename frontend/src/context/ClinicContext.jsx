import React, { createContext, useContext, useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { io } from 'socket.io-client';
import { API_BASE_URL, SOCKET_URL } from '../config/api';

export const ClinicContext = createContext();

const translations = {
  en: {
    brand: 'MediTrack',
    subBrand: 'Smart Outpatient Queue & Digital Prescription',
    navBook: 'Book Token',
    navQueue: 'Live Queue Board',
    navReception: 'Reception Desk',
    navDoctor: 'Doctor Portal',
    navReminders: 'Medicine Reminder',
    navLogin: 'Staff Login',
    navLogout: 'Sign Out',
    langName: 'English',
    badgeLive: 'LIVE QUEUE',
    totalWaiting: 'Patients Waiting',
    inConsult: 'In Consultation',
    completedToday: 'Consultations Done',
    avgWait: 'Est. Next Wait Time',
    mins: 'mins',
    token: 'Token',
    patient: 'Patient',
    age: 'Age',
    gender: 'Gender',
    phone: 'Phone',
    symptoms: 'Symptoms',
    temperature: 'Temp',
    status: 'Status',
    waiting: 'Waiting',
    inConsultation: 'In-Consultation',
    completed: 'Completed',
    actions: 'Actions',
    callPatient: 'Call for Consultation',
    markComplete: 'Mark Completed',
    prescribe: 'Write Prescription',
    deleteRecord: 'Delete Record',
    emptyQueue: 'No patients in waiting queue right now.',
    bookAppointment: 'Patient Appointment & Token Registration',
    fullName: 'Full Name',
    enterName: 'Enter patient full name',
    enterPhone: '10-digit Indian phone (e.g. 9876543210)',
    enterAge: 'Age (1 - 120)',
    enterTemp: 'Temperature (95°F - 108°F)',
    describeSymptoms: 'Describe primary symptoms (e.g., Fever, cold, body ache...)',
    generateToken: 'Generate Queue Token',
    bookingNote: 'Provide accurate patient details to receive your sequential outpatient queue token.',
    prescriptionPad: 'Digital Prescription Pad',
    diagnosis: 'Diagnosis / Assessment',
    medicine: 'Medicine Name',
    dosage: 'Dosage (e.g. 1-0-1)',
    duration: 'Duration',
    addMedicine: '+ Add Another Medicine',
    clinicalNotes: 'Special Advice / Doctor Notes',
    saveAndPrint: 'Save & Print Digital Prescription',
    staffLoginTitle: 'Clinic Staff Authentication',
    enterPin: 'Enter Staff PIN / Password',
    selectRole: 'Select Staff Role',
    receptionRole: 'Receptionist / Front Desk',
    doctorRole: 'Consulting Physician / Doctor',
    signIn: 'Verify & Sign In',
  },
};

const BASE_URL = API_BASE_URL;

export const ClinicProvider = ({ children }) => {
  const [language, setLanguage] = useState('en');
  const [patients, setPatients] = useState([]);
  const [publicQueue, setPublicQueue] = useState([]);
  const [prescriptions, setPrescriptions] = useState([]);
  const [medications, setMedications] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [successMessage, setSuccessMessage] = useState(null);
  const [systemStatus, setSystemStatus] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [staffUser, setStaffUser] = useState(null);
  const [patientUser, setPatientUser] = useState(null);
  const [sessionChecked, setSessionChecked] = useState(false);

  const [notificationPermission, setNotificationPermission] = useState(() => {
    return typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'default';
  });

  const t = translations[language] || translations.en;
  const staffRefreshPromiseRef = useRef(null);
  const patientRefreshPromiseRef = useRef(null);
  const csrfTokenRef = useRef(null);

  useEffect(() => {
    if (successMessage) {
      const timer = setTimeout(() => setSuccessMessage(null), 5000);
      return () => clearTimeout(timer);
    }
  }, [successMessage]);

  useEffect(() => {
    if (error) {
      const timer = setTimeout(() => setError(null), 6000);
      return () => clearTimeout(timer);
    }
  }, [error]);

  const ensureCsrfToken = useCallback(async () => {
    if (csrfTokenRef.current) return csrfTokenRef.current;
    try {
      const res = await fetch(`${BASE_URL}/auth/csrf-token`, {
        method: 'GET',
        credentials: 'include',
      });
      if (!res.ok) return null;
      const json = await res.json();
      if (json?.csrfToken) {
        csrfTokenRef.current = json.csrfToken;
        return json.csrfToken;
      }
    } catch {
    }
    return null;
  }, []);

  const handleStaffAuthExpiry = useCallback(() => {
    setStaffUser(null);
    setPatients([]);
    setPrescriptions([]);
    setError('Your staff session has expired. Please sign in again.');
  }, []);

  const handlePatientAuthExpiry = useCallback(() => {
    setPatientUser(null);
    setMedications([]);
    setError('Your medication reminder session has expired. Please sign in again.');
  }, []);

  const refreshStaffAccessToken = useCallback(async () => {
    if (staffRefreshPromiseRef.current) {
      return staffRefreshPromiseRef.current;
    }

    const doRefresh = async () => {
      const csrf = await ensureCsrfToken();
      const headers = { 'Content-Type': 'application/json' };
      if (csrf) headers['X-CSRF-Token'] = csrf;

      const res = await fetch(`${BASE_URL}/auth/refresh`, {
        method: 'POST',
        headers,
        credentials: 'include',
      });

      if (!res.ok) return null;
      const json = await res.json();
      if (!json.success || !json.token || !json.user) return null;

      if (json.csrfToken) {
        csrfTokenRef.current = json.csrfToken;
      }

      const restoredUser = {
        id: json.user.id,
        role: json.user.role,
        name: json.user.name,
        username: json.user.username,
        token: json.token,
      };
      setStaffUser(restoredUser);
      return restoredUser.token;
    };

    staffRefreshPromiseRef.current = doRefresh().finally(() => {
      staffRefreshPromiseRef.current = null;
    });

    return staffRefreshPromiseRef.current;
  }, [ensureCsrfToken]);

  const refreshPatientAccessToken = useCallback(async () => {
    if (patientRefreshPromiseRef.current) {
      return patientRefreshPromiseRef.current;
    }

    const doRefresh = async () => {
      const csrf = await ensureCsrfToken();
      const headers = { 'Content-Type': 'application/json' };
      if (csrf) headers['X-CSRF-Token'] = csrf;

      const res = await fetch(`${BASE_URL}/auth/patient/refresh`, {
        method: 'POST',
        headers,
        credentials: 'include',
      });

      if (!res.ok) return null;
      const json = await res.json();
      if (!json.success || !json.token || !json.patientUser) return null;

      if (json.csrfToken) {
        csrfTokenRef.current = json.csrfToken;
      }

      const restored = {
        ...json.patientUser,
        token: json.token,
      };
      setPatientUser(restored);
      return restored.token;
    };

    patientRefreshPromiseRef.current = doRefresh().finally(() => {
      patientRefreshPromiseRef.current = null;
    });

    return patientRefreshPromiseRef.current;
  }, [ensureCsrfToken]);

  useEffect(() => {
    let active = true;
    const bootstrapSessions = async () => {
      try {
        await ensureCsrfToken();
        await Promise.allSettled([
          refreshStaffAccessToken(),
          refreshPatientAccessToken(),
        ]);
      } finally {
        if (active) setSessionChecked(true);
      }
    };
    bootstrapSessions();
    return () => {
      active = false;
    };
  }, [ensureCsrfToken, refreshStaffAccessToken, refreshPatientAccessToken]);

  const request = useCallback(
    async (path, method = 'GET', body = null, authMode = false) => {
      const mode = authMode === true ? 'staff' : authMode === false ? 'none' : authMode;

      const getActiveToken = () => {
        if (mode === 'staff') return staffUser?.token || null;
        if (mode === 'medication') return patientUser?.token || staffUser?.token || null;
        return null;
      };

      const buildHeaders = (authToken) => {
        const headers = { 'Content-Type': 'application/json' };
        if (mode !== 'none' && authToken) {
          headers['Authorization'] = `Bearer ${authToken}`;
        }
        return headers;
      };

      let res = await fetch(`${BASE_URL}${path}`, {
        method,
        headers: buildHeaders(getActiveToken()),
        credentials: 'include',
        body: body ? JSON.stringify(body) : null,
      });

      if (res.status === 401 && mode !== 'none') {
        let newToken = null;
        if (mode === 'staff') {
          newToken = await refreshStaffAccessToken();
        } else if (mode === 'medication') {
          if (patientUser) {
            newToken = await refreshPatientAccessToken();
          } else if (staffUser) {
            newToken = await refreshStaffAccessToken();
          }
        }

        if (newToken) {
          res = await fetch(`${BASE_URL}${path}`, {
            method,
            headers: buildHeaders(newToken),
            credentials: 'include',
            body: body ? JSON.stringify(body) : null,
          });
        }

        if (res.status === 401) {
          if (mode === 'staff') handleStaffAuthExpiry();
          if (mode === 'medication' && patientUser) handlePatientAuthExpiry();
          throw new Error('Unauthorized');
        }
      }

      const json = await res.json();
      if (!res.ok || json.success === false) {
        throw new Error(json.message || json.error || 'Request failed');
      }
      return json;
    },
    [
      staffUser,
      patientUser,
      refreshStaffAccessToken,
      refreshPatientAccessToken,
      handleStaffAuthExpiry,
      handlePatientAuthExpiry,
    ]
  );

  const fetchPublicQueue = useCallback(async () => {
    try {
      const res = await fetch(`${BASE_URL}/patients/public-queue`);
      const json = await res.json();
      if (json.success) setPublicQueue(json.data);
    } catch {
    }
  }, []);

  const fetchPatients = useCallback(async () => {
    if (!staffUser?.token) return;
    try {
      const json = await request('/patients', 'GET', null, 'staff');
      if (json.success) setPatients(json.data);
    } catch (err) {
      if (err.message !== 'Unauthorized') setError(err.message);
    }
  }, [staffUser, request]);

  const fetchPrescriptions = useCallback(async () => {
    if (!staffUser?.token) return;
    try {
      const json = await request('/prescriptions', 'GET', null, 'staff');
      if (json.success) setPrescriptions(json.data);
    } catch {
    }
  }, [staffUser, request]);

  const fetchMedications = useCallback(
    async (filters = {}) => {
      if (!patientUser?.token && !staffUser?.token) {
        setMedications([]);
        return;
      }
      try {
        const params = new URLSearchParams();
        if (filters.status && filters.status !== 'all') params.append('status', filters.status);
        if (filters.search) params.append('search', filters.search);
        const q = params.toString() ? `?${params.toString()}` : '';
        const json = await request(`/medications${q}`, 'GET', null, 'medication');
        if (json.success) setMedications(json.data);
      } catch {
      }
    },
    [patientUser, staffUser, request]
  );

  const fetchStatus = useCallback(async () => {
    try {
      const res = await fetch(`${BASE_URL}/status`);
      const json = await res.json();
      setSystemStatus(json);
    } catch {
    }
  }, []);

  useEffect(() => {
    fetchPublicQueue();
    fetchStatus();

    if (staffUser?.token) {
      fetchPatients();
      fetchPrescriptions();
    }

    if (patientUser?.token || staffUser?.token) {
      fetchMedications();
    } else {
      setMedications([]);
    }

    let socket = null;
    try {
      socket = io(SOCKET_URL, {
        transports: ['websocket', 'polling'],
        reconnectionAttempts: 5,
        withCredentials: true,
      });

      socket.on('queue:updated', () => {
        fetchPublicQueue();
        if (staffUser?.token) {
          fetchPatients();
          fetchPrescriptions();
        }
      });
    } catch {
    }

    const interval = setInterval(() => {
      fetchPublicQueue();
      if (staffUser?.token) fetchPatients();
    }, 15000);

    return () => {
      clearInterval(interval);
      if (socket) socket.disconnect();
    };
  }, [staffUser, patientUser, fetchPublicQueue, fetchPatients, fetchPrescriptions, fetchMedications, fetchStatus]);

  useEffect(() => {
    const notified = new Set();
    const interval = setInterval(() => {
      if (!medications.length) return;
      const now = new Date();
      const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      const dateStr = now.toISOString().split('T')[0];

      medications.forEach((med) => {
        if (med.status !== 'active') return;
        if (!Array.isArray(med.times) || !med.times.includes(timeStr)) return;

        const key = `${med._id}_${dateStr}_${timeStr}`;
        if (notified.has(key)) return;

        const alreadyLogged = Array.isArray(med.logs) && med.logs.some((l) => l.date === dateStr && l.time === timeStr);
        if (alreadyLogged) return;

        notified.add(key);

        if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
          new Notification(`Medicine Reminder: ${med.name}`, {
            body: `Scheduled: ${med.dosage}${med.instructions ? ` (${med.instructions})` : ''}`,
            icon: '/favicon.ico',
          });
        }
        setSuccessMessage(`🔔 Reminder: Time to take ${med.name} (${med.dosage})`);
      });
    }, 20000);

    return () => clearInterval(interval);
  }, [medications]);

  const bookPatient = async (formData) => {
    setLoading(true);
    try {
      const res = await request('/patients', 'POST', formData, 'none');
      setSuccessMessage(res.message);
      await fetchPublicQueue();
      if (staffUser?.token) await fetchPatients();
      return { success: true, data: res.data };
    } catch (err) {
      setError(err.message);
      return { success: false, message: err.message };
    } finally {
      setLoading(false);
    }
  };

  const updatePatientStatus = async (id, status) => {
    try {
      const res = await request(`/patients/${id}`, 'PUT', { status }, 'staff');
      setSuccessMessage(res.message);
      await fetchPatients();
      await fetchPublicQueue();
      return true;
    } catch (err) {
      setError(err.message);
      return false;
    }
  };

  const deletePatient = async (id) => {
    if (!window.confirm('Are you sure you want to delete this patient record?')) return false;
    try {
      await request(`/patients/${id}`, 'DELETE', null, 'staff');
      setSuccessMessage('Patient record successfully removed.');
      await fetchPatients();
      await fetchPublicQueue();
      return true;
    } catch (err) {
      setError(err.message);
      return false;
    }
  };

  const callNextPatient = async () => {
    setLoading(true);
    try {
      const res = await request('/patients/call-next', 'POST', {}, 'staff');
      setSuccessMessage(res.message);
      await fetchPatients();
      await fetchPublicQueue();
      return { success: true, patient: res.data };
    } catch (err) {
      setError(err.message || 'No patients currently waiting.');
      return { success: false, message: err.message };
    } finally {
      setLoading(false);
    }
  };

  const savePrescription = async (data) => {
    setLoading(true);
    try {
      const res = await request('/prescriptions', 'POST', data, 'staff');
      setSuccessMessage(res.message);
      await fetchPatients();
      await fetchPublicQueue();
      await fetchPrescriptions();
      return { success: true, data: res.data };
    } catch (err) {
      setError(err.message);
      return { success: false, message: err.message };
    } finally {
      setLoading(false);
    }
  };

  const fetchPrescriptionHistory = async (patientId) => {
    if (!patientId || !staffUser?.token) return [];
    try {
      const res = await request(`/prescriptions/patient/${patientId}`, 'GET', null, 'staff');
      return res.data || [];
    } catch {
      return [];
    }
  };

  const loginStaff = async (password, role) => {
    setLoading(true);
    try {
      const res = await request('/auth/login', 'POST', { password, role }, 'none');
      if (res.csrfToken) {
        csrfTokenRef.current = res.csrfToken;
      }
      const user = {
        id: res.user.id,
        role: res.user.role,
        name: res.user.name,
        username: res.user.username,
        token: res.token,
      };
      setStaffUser(user);
      setSuccessMessage(`Welcome back, ${user.name}!`);
      return { success: true, user };
    } catch (err) {
      setError(err.message);
      return { success: false, message: err.message };
    } finally {
      setLoading(false);
    }
  };

  const logoutStaff = async () => {
    setStaffUser(null);
    setPatients([]);
    setPrescriptions([]);
    if (!patientUser) {
      setMedications([]);
    }
    try {
      const csrf = await ensureCsrfToken();
      const headers = { 'Content-Type': 'application/json' };
      if (csrf) headers['X-CSRF-Token'] = csrf;
      await fetch(`${BASE_URL}/auth/logout`, {
        method: 'POST',
        headers,
        credentials: 'include',
      });
    } catch {
    }
    setSuccessMessage('Signed out successfully.');
  };

  const registerPatientAccount = async (payload) => {
    setLoading(true);
    try {
      const res = await request('/auth/patient/register', 'POST', payload, 'none');
      if (res.csrfToken) {
        csrfTokenRef.current = res.csrfToken;
      }
      const user = { ...res.patientUser, token: res.token };
      setPatientUser(user);
      setSuccessMessage('Medication reminder account created.');
      return { success: true, user };
    } catch (err) {
      setError(err.message);
      return { success: false, message: err.message };
    } finally {
      setLoading(false);
    }
  };

  const loginPatientAccount = async (payload) => {
    setLoading(true);
    try {
      const res = await request('/auth/patient/login', 'POST', payload, 'none');
      if (res.csrfToken) {
        csrfTokenRef.current = res.csrfToken;
      }
      const user = { ...res.patientUser, token: res.token };
      setPatientUser(user);
      setSuccessMessage('Signed in to medication reminders.');
      return { success: true, user };
    } catch (err) {
      setError(err.message);
      return { success: false, message: err.message };
    } finally {
      setLoading(false);
    }
  };

  const logoutPatientAccount = async () => {
    setPatientUser(null);
    if (!staffUser) {
      setMedications([]);
    }
    try {
      const csrf = await ensureCsrfToken();
      const headers = { 'Content-Type': 'application/json' };
      if (csrf) headers['X-CSRF-Token'] = csrf;
      await fetch(`${BASE_URL}/auth/patient/logout`, {
        method: 'POST',
        headers,
        credentials: 'include',
      });
    } catch {
    }
    setSuccessMessage('Signed out of medication reminders.');
  };

  const addMedication = async (data) => {
    try {
      const res = await request('/medications', 'POST', data, 'medication');
      setSuccessMessage('Medication schedule added successfully.');
      await fetchMedications();
      return { success: true, data: res.data };
    } catch (err) {
      setError(err.message);
      return { success: false, error: err.message };
    }
  };

  const updateMedication = async (id, data) => {
    try {
      const res = await request(`/medications/${id}`, 'PUT', data, 'medication');
      setSuccessMessage('Medication updated successfully.');
      await fetchMedications();
      return { success: true, data: res.data };
    } catch (err) {
      setError(err.message);
      return { success: false, error: err.message };
    }
  };

  const deleteMedication = async (id) => {
    try {
      await request(`/medications/${id}`, 'DELETE', null, 'medication');
      setSuccessMessage('Medication removed from reminder schedule.');
      await fetchMedications();
      return { success: true };
    } catch (err) {
      setError(err.message);
      return { success: false, error: err.message };
    }
  };

  const logMedicationDose = async (id, doseInfo) => {
    try {
      const res = await request(`/medications/${id}/dose`, 'POST', doseInfo, 'medication');
      setSuccessMessage(`Dose marked as ${doseInfo.status}.`);
      await fetchMedications();
      return { success: true, data: res.data };
    } catch (err) {
      setError(err.message);
      return { success: false, error: err.message };
    }
  };

  const requestNotificationPermission = async () => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      const perm = await Notification.requestPermission();
      setNotificationPermission(perm);
      if (perm === 'granted') {
        setSuccessMessage('Browser notifications enabled.');
      }
      return perm;
    }
    return 'denied';
  };

  const stats = useMemo(() => {
    const list = staffUser ? patients : publicQueue;
    const waiting = list.filter((p) => p.status === 'Waiting');
    const inConsult = list.filter((p) => p.status === 'In-Consultation');
    const completed = list.filter((p) => p.status === 'Completed');

    return {
      totalWaiting: waiting.length,
      waitingCount: waiting.length,
      inConsultationCount: inConsult.length,
      completedToday: completed.length,
      estimatedWaitTimeMinutes: waiting.length * 10,
    };
  }, [staffUser, patients, publicQueue]);

  const filteredPatients = useMemo(() => {
    const list = staffUser ? patients : publicQueue;
    if (!searchQuery.trim()) return list;
    const q = searchQuery.toLowerCase().trim();
    return list.filter(
      (p) =>
        (p.name && p.name.toLowerCase().includes(q)) ||
        (p.tokenNumber && p.tokenNumber.toLowerCase().includes(q)) ||
        (p.phone && p.phone.includes(q))
    );
  }, [staffUser, patients, publicQueue, searchQuery]);

  return (
    <ClinicContext.Provider
      value={{
        patients: staffUser ? patients : publicQueue,
        filteredPatients,
        publicQueue,
        prescriptions,
        medications,
        loading,
        error,
        setError,
        successMessage,
        setSuccessMessage,
        systemStatus,
        staffUser,
        patientUser,
        sessionChecked,
        language,
        setLanguage,
        searchQuery,
        setSearchQuery,
        t,
        stats,
        fetchPatients,
        fetchPublicQueue,
        fetchMedications,
        bookPatient,
        updatePatientStatus,
        deletePatient,
        callNextPatient,
        savePrescription,
        fetchPrescriptionHistory,
        loginStaff,
        logoutStaff,
        registerPatientAccount,
        loginPatientAccount,
        logoutPatientAccount,
        addMedication,
        updateMedication,
        deleteMedication,
        logMedicationDose,
        notificationPermission,
        requestNotificationPermission,
      }}
    >
      {children}
    </ClinicContext.Provider>
  );
};

export const useClinic = () => {
  const context = useContext(ClinicContext);
  if (!context) {
    throw new Error('useClinic must be used within a ClinicProvider');
  }
  return context;
};
