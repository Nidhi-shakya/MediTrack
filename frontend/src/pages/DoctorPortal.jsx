import React, { useState } from 'react';
import { useClinic } from '../context/ClinicContext';
import { PrescriptionPrintSlip } from '../components/doctor/PrescriptionPrintSlip';
import { Stethoscope, Plus, Trash2, Printer, History, Activity } from 'lucide-react';

const DEFAULT_FORM = {
  diagnosis: '',
  medicines: [
    { medicineName: 'Paracetamol 650mg', dosage: '1-0-1', duration: '3 Days' },
    { medicineName: 'Cetirizine 10mg', dosage: '0-0-1', duration: '5 Days' },
  ],
  notes: 'Adequate hydration. Avoid strenuous activities. Review in OPD after 3 days if symptoms do not improve.',
  followUpDate: 'After 3 Days',
};

export const DoctorPortal = () => {
  const {
    patients,
    prescriptions,
    savePrescription,
    updatePatientStatus,
    callNextPatient,
    fetchPrescriptionHistory,
    staffUser,
    loading,
  } = useClinic();

  const [selectedPatient, setSelectedPatient] = useState(null);
  const [searchFilter, setSearchFilter] = useState('');
  const [patientHistory, setPatientHistory] = useState([]);
  const [prescriptionForm, setPrescriptionForm] = useState(DEFAULT_FORM);
  const [printedPrescription, setPrintedPrescription] = useState(null);
  const [viewTab, setViewTab] = useState('active');

  const waitingForDoctor = patients
    .filter((p) => p.status === 'In-Consultation' || p.status === 'Waiting')
    .filter((p) => {
      if (!searchFilter.trim()) return true;
      const term = searchFilter.toLowerCase();
      return (
        p.name.toLowerCase().includes(term) ||
        p.tokenNumber.toLowerCase().includes(term) ||
        (p.phone && p.phone.includes(term))
      );
    });

  const handleSelectPatient = async (patient) => {
    setSelectedPatient(patient);
    if (patient.status === 'Waiting') {
      await updatePatientStatus(patient._id, 'In-Consultation');
    }
    if (fetchPrescriptionHistory) {
      const history = await fetchPrescriptionHistory(patient._id);
      setPatientHistory(history);
    }
  };

  const handleAddMedicineRow = () => {
    setPrescriptionForm((prev) => ({
      ...prev,
      medicines: [...prev.medicines, { medicineName: '', dosage: '1-0-1', duration: '5 Days' }],
    }));
  };

  const handleRemoveMedicineRow = (index) => {
    if (prescriptionForm.medicines.length <= 1) {
      alert('Prescription must have at least one medicine.');
      return;
    }
    setPrescriptionForm((prev) => ({
      ...prev,
      medicines: prev.medicines.filter((_, i) => i !== index),
    }));
  };

  const handleMedicineChange = (index, field, value) => {
    setPrescriptionForm((prev) => {
      const updated = prev.medicines.map((item, i) => (i === index ? { ...item, [field]: value } : item));
      return { ...prev, medicines: updated };
    });
  };

  const handleSaveAndPrint = async (e) => {
    e.preventDefault();

    if (!selectedPatient) return alert('Please select a patient from the queue first.');
    if (!prescriptionForm.diagnosis.trim()) return alert('Please provide a clinical diagnosis.');
    if (prescriptionForm.medicines.some((med) => !med.medicineName.trim())) {
      return alert('Please fill out all medicine names or remove blank rows.');
    }

    const res = await savePrescription({
      patientId: selectedPatient._id,
      patientName: selectedPatient.name,
      tokenNumber: selectedPatient.tokenNumber,
      doctorName: staffUser ? staffUser.name : 'Dr. A. Verma (MBBS, MD - General Medicine)',
      diagnosis: prescriptionForm.diagnosis.trim(),
      medicines: prescriptionForm.medicines,
      notes: prescriptionForm.notes.trim(),
      doctorNotes: prescriptionForm.notes.trim(),
      followUpDate: prescriptionForm.followUpDate || 'After 3 Days',
    });

    if (res.success) {
      setPrintedPrescription(res.data);
      setPrescriptionForm({
        diagnosis: '',
        medicines: [{ medicineName: '', dosage: '1-0-1', duration: '3 Days' }],
        notes: 'Adequate rest and hydration. Return if symptoms worsen.',
        followUpDate: 'After 3 Days',
      });
      setSelectedPatient(null);
      setPatientHistory([]);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200/80 pb-6">
        <div>
          <span className="text-[11px] font-extrabold uppercase tracking-widest text-blue-700 bg-blue-100 px-2.5 py-0.5 rounded-full">
            PHYSICIAN CONSULTATION DESK
          </span>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight mt-1">
            Doctor Digital Prescription Pad
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Diagnose queued patients, prescribe medications, and issue print-ready OPD slips.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={async () => {
              const res = await callNextPatient();
              if (res.success && res.patient) handleSelectPatient(res.patient);
            }}
            disabled={loading}
            className="flex items-center gap-1.5 px-4 py-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white rounded-xl text-xs font-bold transition shadow-sm"
          >
            <Activity className="w-3.5 h-3.5" />
            Call Next Patient
          </button>

          <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-slate-200 text-xs font-bold shadow-sm">
            <button
              onClick={() => setViewTab('active')}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-lg transition ${
                viewTab === 'active' ? 'bg-teal-600 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Stethoscope className="w-4 h-4" />
              Active Queue ({waitingForDoctor.length})
            </button>
            <button
              onClick={() => setViewTab('history')}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-lg transition ${
                viewTab === 'history' ? 'bg-teal-600 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <History className="w-4 h-4" />
              Issued Prescriptions ({prescriptions.length})
            </button>
          </div>
        </div>
      </div>

      {viewTab === 'active' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                Patients for Consultation
              </h3>
              <span className="bg-slate-100 px-2 py-0.5 rounded text-slate-700 text-xs font-bold">
                {waitingForDoctor.length} in line
              </span>
            </div>

            <input
              type="text"
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              placeholder="Search patient or token..."
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-1 focus:ring-teal-500"
            />

            {waitingForDoctor.length === 0 ? (
              <div className="p-8 text-center bg-white rounded-2xl border border-dashed border-slate-200 text-slate-400 text-xs">
                No patients awaiting consultation.
              </div>
            ) : (
              waitingForDoctor.map((p) => {
                const isSelected = selectedPatient?._id === p._id;
                return (
                  <div
                    key={p._id}
                    onClick={() => handleSelectPatient(p)}
                    className={`p-4 rounded-2xl border cursor-pointer transition-all ${
                      isSelected
                        ? 'bg-teal-50 border-teal-500 shadow-md ring-2 ring-teal-500/20'
                        : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-1 bg-slate-900 text-teal-300 font-black rounded-lg text-xs font-mono">
                          {p.tokenNumber}
                        </span>
                        <h4 className="text-sm font-bold text-slate-900">{p.name}</h4>
                      </div>
                      <span
                        className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                          p.status === 'In-Consultation'
                            ? 'bg-blue-100 text-blue-700'
                            : 'bg-teal-100 text-teal-700'
                        }`}
                      >
                        {p.status}
                      </span>
                    </div>

                    <div className="mt-2 text-xs text-slate-500 flex items-center justify-between">
                      <span>
                        {p.age} yrs • {p.gender}
                      </span>
                      <span className="font-semibold text-slate-700">Temp: {p.temperature}°F</span>
                    </div>

                    <p className="mt-1 text-[11px] text-slate-600 line-clamp-1 italic bg-slate-50 p-1.5 rounded">
                      "{p.symptoms}"
                    </p>
                  </div>
                );
              })
            )}
          </div>

          <div className="lg:col-span-8">
            {selectedPatient ? (
              <form
                onSubmit={handleSaveAndPrint}
                className="bg-white rounded-3xl border border-slate-200/90 shadow-xl p-6 sm:p-8 space-y-6"
              >
                <div className="p-4 rounded-2xl bg-gradient-to-r from-teal-50 to-emerald-50 border border-teal-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <span className="text-[10px] font-extrabold uppercase tracking-widest text-teal-800">
                      CURRENT PATIENT IN CABIN
                    </span>
                    <h3 className="text-lg font-black text-slate-900">
                      {selectedPatient.tokenNumber} — {selectedPatient.name}
                    </h3>
                    <p className="text-xs text-slate-600 mt-0.5">
                      {selectedPatient.age} Y / {selectedPatient.gender} • Ph: {selectedPatient.phone}
                    </p>
                  </div>

                  <div className="text-right text-xs">
                    <div className="font-bold text-slate-700">
                      Recorded Temp: <span className="text-teal-700">{selectedPatient.temperature}°F</span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Symptoms: <span className="font-medium text-slate-800">{selectedPatient.symptoms}</span>
                    </div>
                    {patientHistory.length > 0 && (
                      <div className="text-[11px] text-blue-700 font-semibold mt-0.5">
                        Prior Rx Visits: {patientHistory.length}
                      </div>
                    )}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Clinical Diagnosis &amp; Findings <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={prescriptionForm.diagnosis}
                    onChange={(e) => setPrescriptionForm({ ...prescriptionForm, diagnosis: e.target.value })}
                    placeholder="e.g. Acute Upper Respiratory Tract Infection with Mild Pharyngitis"
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-teal-200 focus:border-teal-500"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                      Prescribed Medications (Rx)
                    </label>
                    <button
                      type="button"
                      onClick={handleAddMedicineRow}
                      className="text-xs font-bold text-teal-600 hover:text-teal-700 flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add Medicine
                    </button>
                  </div>

                  <div className="space-y-3">
                    {prescriptionForm.medicines.map((med, idx) => (
                      <div
                        key={idx}
                        className="grid grid-cols-12 gap-2.5 items-center p-3 rounded-xl bg-slate-50 border border-slate-200/80"
                      >
                        <div className="col-span-12 sm:col-span-6">
                          <input
                            type="text"
                            required
                            placeholder="Medicine Name & Strength (e.g. Amoxicillin 500mg)"
                            value={med.medicineName}
                            onChange={(e) => handleMedicineChange(idx, 'medicineName', e.target.value)}
                            className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs bg-white focus:outline-none focus:ring-1 focus:ring-teal-500"
                          />
                        </div>

                        <div className="col-span-6 sm:col-span-3">
                          <select
                            value={med.dosage}
                            onChange={(e) => handleMedicineChange(idx, 'dosage', e.target.value)}
                            className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs bg-white focus:outline-none focus:ring-1 focus:ring-teal-500"
                          >
                            <option value="1-0-1">1-0-1 (Morning &amp; Night)</option>
                            <option value="1-0-0">1-0-0 (Morning Only)</option>
                            <option value="0-0-1">0-0-1 (Night Only)</option>
                            <option value="1-1-1">1-1-1 (Thrice a Day)</option>
                            <option value="0-1-0">0-1-0 (Afternoon Only)</option>
                            <option value="As Needed">As Needed (SOS)</option>
                          </select>
                        </div>

                        <div className="col-span-5 sm:col-span-2">
                          <input
                            type="text"
                            required
                            placeholder="Duration (5 Days)"
                            value={med.duration}
                            onChange={(e) => handleMedicineChange(idx, 'duration', e.target.value)}
                            className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs bg-white focus:outline-none focus:ring-1 focus:ring-teal-500"
                          />
                        </div>

                        <div className="col-span-1 text-right">
                          <button
                            type="button"
                            onClick={() => handleRemoveMedicineRow(idx)}
                            className="p-1.5 text-rose-500 hover:bg-rose-100 rounded transition"
                            title="Remove medicine"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Special Advice &amp; Doctor&apos;s Instructions
                  </label>
                  <textarea
                    rows="2"
                    value={prescriptionForm.notes}
                    onChange={(e) => setPrescriptionForm({ ...prescriptionForm, notes: e.target.value })}
                    placeholder="Dietary instructions, precautions, rest..."
                    className="w-full px-4 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-teal-200 focus:border-teal-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Follow-up Consultation Timeline
                  </label>
                  <input
                    type="text"
                    value={prescriptionForm.followUpDate}
                    onChange={(e) => setPrescriptionForm({ ...prescriptionForm, followUpDate: e.target.value })}
                    placeholder="e.g. After 3 Days, After 1 Week, or SOS"
                    className="w-full px-4 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-teal-200 focus:border-teal-500"
                  />
                </div>

                <div className="pt-4 border-t border-slate-100 flex items-center justify-between gap-4">
                  <p className="text-xs text-slate-500 italic">
                    Saving prescription will automatically mark patient status as <strong>&apos;Completed&apos;</strong>.
                  </p>
                  <button
                    type="submit"
                    disabled={loading}
                    className="px-6 py-3 bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-700 hover:to-emerald-700 text-white font-bold text-xs rounded-xl shadow-lg shadow-teal-500/20 flex items-center gap-2 transition"
                  >
                    <Printer className="w-4 h-4" />
                    Save &amp; Generate Prescription Slip
                  </button>
                </div>
              </form>
            ) : (
              <div className="bg-white rounded-3xl border border-dashed border-slate-300 p-12 text-center text-slate-400">
                <Stethoscope className="w-12 h-12 mx-auto mb-3 text-slate-300" />
                <h4 className="text-base font-bold text-slate-700">No Patient Currently Selected</h4>
                <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                  Click on any patient from the waiting queue on the left to review vitals and write a digital prescription.
                </p>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <h3 className="text-sm font-bold text-slate-700">Issued Digital Prescriptions History</h3>
          {prescriptions.length === 0 ? (
            <div className="bg-white p-8 rounded-2xl border text-center text-xs text-slate-400">
              No prescriptions issued yet today.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {prescriptions.map((rx) => (
                <div key={rx._id} className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-3">
                  <div className="flex items-center justify-between border-b pb-2">
                    <div>
                      <span className="font-mono text-xs font-black text-teal-700 bg-teal-50 px-2 py-0.5 rounded">
                        {rx.tokenNumber}
                      </span>
                      <h4 className="text-sm font-bold text-slate-900 mt-1">{rx.patientName}</h4>
                    </div>
                    <span className="text-[11px] text-slate-400">
                      {new Date(rx.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>

                  <p className="text-xs text-slate-700">
                    <strong>Diagnosis:</strong> {rx.diagnosis}
                  </p>

                  <div className="text-xs text-slate-600 bg-slate-50 p-2.5 rounded-xl space-y-1">
                    <p className="font-bold text-slate-700">Medications:</p>
                    {rx.medicines.map((m, i) => (
                      <div key={i} className="flex justify-between text-[11px]">
                        <span>• {m.medicineName}</span>
                        <span className="font-mono text-teal-800">
                          {m.dosage} ({m.duration})
                        </span>
                      </div>
                    ))}
                  </div>

                  <button
                    onClick={() => setPrintedPrescription(rx)}
                    className="w-full py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold rounded-lg transition flex items-center justify-center gap-1.5"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    View &amp; Print Slip
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <PrescriptionPrintSlip prescription={printedPrescription} onClose={() => setPrintedPrescription(null)} />
    </div>
  );
};
