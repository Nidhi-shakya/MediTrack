import React, { useState, useMemo } from 'react';
import { useClinic } from '../context/ClinicContext';
import { PatientAuthCard } from '../components/medications/PatientAuthCard';
import { DoseScheduleBoard } from '../components/medications/DoseScheduleBoard';
import { MedicationModal } from '../components/medications/MedicationModal';
import {
  Bell,
  Plus,
  Pill,
  Clock,
  Calendar,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Trash2,
  Edit2,
  Search,
  ShieldAlert,
  Sparkles,
  Volume2,
  LogOut,
} from 'lucide-react';

export const MedicineReminderPage = () => {
  const {
    medications,
    patientUser,
    staffUser,
    sessionChecked,
    loading,
    registerPatientAccount,
    loginPatientAccount,
    logoutPatientAccount,
    addMedication,
    updateMedication,
    deleteMedication,
    logMedicationDose,
    notificationPermission,
    requestNotificationPermission,
  } = useClinic();

  const [filterStatus, setFilterStatus] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editingMedId, setEditingMedId] = useState(null);

  const todayStr = useMemo(() => new Date().toISOString().split('T')[0], []);
  const defaultEndStr = useMemo(
    () => new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
    []
  );

  const [formData, setFormData] = useState({
    name: '',
    dosage: '',
    frequency: 'Once Daily',
    times: ['08:00'],
    startDate: todayStr,
    endDate: defaultEndStr,
    instructions: '',
  });

  const filteredMeds = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return medications.filter((m) => {
      const matchStatus = filterStatus === 'all' || m.status === filterStatus;
      const matchSearch =
        !q || m.name.toLowerCase().includes(q) || (m.instructions && m.instructions.toLowerCase().includes(q));
      return matchStatus && matchSearch;
    });
  }, [medications, filterStatus, searchQuery]);

  const todayDoses = useMemo(() => {
    const list = [];
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    medications.forEach((med) => {
      const start = new Date(med.startDate);
      const startDay = new Date(start.getFullYear(), start.getMonth(), start.getDate());
      const end = new Date(med.endDate);
      const endDay = new Date(end.getFullYear(), end.getMonth(), end.getDate());

      if (today >= startDay && today <= endDay && med.status !== 'completed') {
        (Array.isArray(med.times) ? med.times : []).forEach((time) => {
          const log = (med.logs || []).find((l) => l.date === todayStr && l.time === time);
          list.push({
            medId: med._id,
            medName: med.name,
            dosage: med.dosage,
            instructions: med.instructions,
            time,
            status: log ? log.status : 'Upcoming',
          });
        });
      }
    });

    return list.sort((a, b) => a.time.localeCompare(b.time));
  }, [medications, todayStr]);

  const stats = useMemo(() => {
    const activeCount = medications.filter((m) => m.status === 'active').length;
    const totalToday = todayDoses.length;
    const takenToday = todayDoses.filter((d) => d.status === 'Taken').length;
    const pendingToday = todayDoses.filter((d) => d.status === 'Upcoming').length;
    const complianceRate = totalToday > 0 ? Math.round((takenToday / totalToday) * 100) : 100;

    return { activeCount, totalToday, takenToday, pendingToday, complianceRate };
  }, [medications, todayDoses]);

  const recentLogs = useMemo(() => {
    const logs = [];
    medications.forEach((med) => {
      (med.logs || []).forEach((log) => {
        logs.push({
          medName: med.name,
          dosage: med.dosage,
          date: log.date,
          time: log.time,
          status: log.status,
          recordedAt: log.recordedAt,
        });
      });
    });

    return logs
      .sort((a, b) => new Date(b.recordedAt || b.date) - new Date(a.recordedAt || a.date))
      .slice(0, 10);
  }, [medications]);

  const openCreateModal = () => {
    setEditingMedId(null);
    setFormData({
      name: '',
      dosage: '',
      frequency: 'Once Daily',
      times: ['08:00'],
      startDate: todayStr,
      endDate: defaultEndStr,
      instructions: '',
    });
    setShowModal(true);
  };

  const openEditModal = (med) => {
    setEditingMedId(med._id);
    setFormData({
      name: med.name,
      dosage: med.dosage,
      frequency: med.frequency,
      times: [...med.times],
      startDate: new Date(med.startDate).toISOString().split('T')[0],
      endDate: new Date(med.endDate).toISOString().split('T')[0],
      instructions: med.instructions || '',
    });
    setShowModal(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const res = editingMedId ? await updateMedication(editingMedId, formData) : await addMedication(formData);
    if (res.success) setShowModal(false);
  };

  const handleDelete = async (id, name) => {
    if (window.confirm(`Are you sure you want to delete ${name} from your reminders?`)) {
      await deleteMedication(id);
    }
  };

  if (sessionChecked && !patientUser && !staffUser) {
    return (
      <PatientAuthCard
        loading={loading}
        onRegister={registerPatientAccount}
        onLogin={loginPatientAccount}
      />
    );
  }

  const statTiles = [
    { label: 'Active Medicines', value: stats.activeCount, icon: Pill, boxClass: 'bg-teal-50 text-teal-700', valClass: 'text-slate-900' },
    { label: "Today's Doses", value: stats.totalToday, icon: Clock, boxClass: 'bg-blue-50 text-blue-700', valClass: 'text-slate-900' },
    { label: 'Doses Taken', value: stats.takenToday, icon: CheckCircle2, boxClass: 'bg-emerald-50 text-emerald-700', valClass: 'text-emerald-700' },
    { label: 'Pending Doses', value: stats.pendingToday, icon: AlertCircle, boxClass: 'bg-amber-50 text-amber-700', valClass: 'text-amber-700' },
    { label: 'Adherence Rate', value: `${stats.complianceRate}%`, icon: Sparkles, boxClass: 'bg-purple-50 text-purple-700', valClass: 'text-purple-700', spanClass: 'col-span-2 lg:col-span-1' },
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-teal-600 to-emerald-500 flex items-center justify-center text-white shadow-md shadow-teal-500/20 shrink-0">
            <Bell className="w-7 h-7" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
              Medicine Reminder &amp; Medication Schedule
            </h1>
            <p className="text-xs sm:text-sm text-slate-500">
              Manage prescription schedules, dosage alarms, and track daily adherence
              {(patientUser || staffUser) && ` • Signed in as ${(patientUser || staffUser).name}`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {patientUser && (
            <button
              onClick={logoutPatientAccount}
              className="inline-flex items-center gap-1.5 px-3 py-2.5 border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-bold rounded-xl transition"
            >
              <LogOut className="w-4 h-4" />
              Sign Out
            </button>
          )}
          <button
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-teal-600 hover:bg-teal-700 text-white text-xs sm:text-sm font-bold rounded-xl transition shadow-md shadow-teal-600/20"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            Add New Medicine
          </button>
        </div>
      </div>

      {notificationPermission !== 'granted' && (
        <div className="bg-gradient-to-r from-teal-50 to-emerald-50 border border-teal-200 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-teal-600 text-white flex items-center justify-center shrink-0">
              <Volume2 className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs sm:text-sm font-bold text-teal-950">
                Enable Browser Notifications for On-Time Dose Alerts
              </p>
              <p className="text-xs text-teal-800">
                Get real-time browser desktop alerts when it is time to take your scheduled dose.
              </p>
            </div>
          </div>
          <button
            onClick={requestNotificationPermission}
            className="px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold rounded-xl transition shrink-0 shadow-sm"
          >
            Enable Notifications
          </button>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
        {statTiles.map(({ label, value, icon: Icon, boxClass, valClass, spanClass = '' }) => (
          <div
            key={label}
            className={`${spanClass} bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex items-center gap-3`}
          >
            <div className={`w-10 h-10 rounded-xl ${boxClass} flex items-center justify-center shrink-0`}>
              <Icon className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs text-slate-500 font-medium">{label}</p>
              <p className={`text-xl sm:text-2xl font-extrabold ${valClass}`}>{value}</p>
            </div>
          </div>
        ))}
      </div>

      <DoseScheduleBoard todayDoses={todayDoses} todayStr={todayStr} onLogDose={logMedicationDose} />

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-col md:flex-row items-start md:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Pill className="w-5 h-5 text-teal-600" />
            <h2 className="text-base sm:text-lg font-bold text-slate-900">All Prescribed Medications</h2>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
            <div className="relative flex-1 sm:w-60">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search medicine or advice..."
                className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
            </div>

            <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg text-xs font-semibold">
              {['all', 'active', 'completed', 'expired'].map((st) => (
                <button
                  key={st}
                  onClick={() => setFilterStatus(st)}
                  className={`capitalize px-2.5 py-1 rounded-md transition ${
                    filterStatus === st ? 'bg-white text-teal-800 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="p-4 sm:p-6">
          {filteredMeds.length === 0 ? (
            <div className="text-center py-8 text-slate-500 text-xs">
              No medications matching your filter criteria.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredMeds.map((med) => (
                <div
                  key={med._id}
                  className="p-4 rounded-2xl border border-slate-200 bg-white hover:shadow-md transition space-y-3 flex flex-col justify-between"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900">{med.name}</h3>
                        <p className="text-xs font-semibold text-teal-700">{med.dosage}</p>
                      </div>
                      <span
                        className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full ${
                          med.status === 'active'
                            ? 'bg-emerald-100 text-emerald-800'
                            : med.status === 'completed'
                            ? 'bg-blue-100 text-blue-800'
                            : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {med.status}
                      </span>
                    </div>

                    <div className="text-xs text-slate-600 space-y-1">
                      <p>
                        <span className="font-semibold text-slate-700">Frequency:</span> {med.frequency}
                      </p>
                      <p className="flex items-center gap-1 flex-wrap">
                        <span className="font-semibold text-slate-700">Times:</span>
                        {(med.times || []).map((t, idx) => (
                          <span key={idx} className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-mono text-[11px]">
                            {t}
                          </span>
                        ))}
                      </p>
                      <p className="flex items-center gap-1 text-[11px] text-slate-500">
                        <Calendar className="w-3.5 h-3.5 text-slate-400" />
                        {new Date(med.startDate).toLocaleDateString()} — {new Date(med.endDate).toLocaleDateString()}
                      </p>
                    </div>

                    {med.instructions && (
                      <p className="text-[11px] text-slate-500 bg-slate-50 p-2 rounded-lg italic border border-slate-100">
                        {med.instructions}
                      </p>
                    )}
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                    <span className="text-[10px] text-slate-400">Logged doses: {(med.logs || []).length}</span>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => openEditModal(med)}
                        className="p-1.5 text-slate-600 hover:text-teal-700 hover:bg-teal-50 rounded-lg transition"
                        title="Edit Medicine"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleDelete(med._id, med.name)}
                        className="p-1.5 text-slate-600 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition"
                        title="Delete Medicine"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {recentLogs.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-5 space-y-3">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-teal-600" />
            Recent Medication Adherence History
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3">Medicine</th>
                  <th className="py-2.5 px-3">Dosage</th>
                  <th className="py-2.5 px-3">Scheduled Date</th>
                  <th className="py-2.5 px-3">Time</th>
                  <th className="py-2.5 px-3">Outcome</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {recentLogs.map((log, i) => (
                  <tr key={i} className="hover:bg-slate-50/60">
                    <td className="py-2.5 px-3 font-bold text-slate-900">{log.medName}</td>
                    <td className="py-2.5 px-3">{log.dosage}</td>
                    <td className="py-2.5 px-3">{log.date}</td>
                    <td className="py-2.5 px-3 font-mono">{log.time}</td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold ${
                          log.status === 'Taken'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {log.status === 'Taken' ? (
                          <CheckCircle2 className="w-3 h-3" />
                        ) : (
                          <XCircle className="w-3 h-3" />
                        )}
                        {log.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="bg-slate-100/80 border border-slate-200 rounded-2xl p-4 text-xs text-slate-600 flex items-start gap-2.5">
        <ShieldAlert className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
        <p>
          <strong className="text-slate-800">Medical Safety Precaution:</strong> MediTrack Medicine Reminder is
          an assistive personal schedule tracker. Dosages and medication frequencies must be followed strictly
          according to instructions given by your registered treating physician. MediTrack does not recommend
          changing dosage patterns autonomously.
        </p>
      </div>

      <MedicationModal
        isOpen={showModal}
        isEditing={Boolean(editingMedId)}
        formData={formData}
        setFormData={setFormData}
        onClose={() => setShowModal(false)}
        onSubmit={handleSubmit}
      />
    </div>
  );
};
