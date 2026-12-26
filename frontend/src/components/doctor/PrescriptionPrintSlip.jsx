import React from 'react';
import { Printer, CheckCircle } from 'lucide-react';

export const PrescriptionPrintSlip = ({ prescription, onClose }) => {
  if (!prescription) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="bg-white rounded-3xl max-w-2xl w-full p-8 shadow-2xl relative">
        <div className="flex items-center justify-between pb-4 border-b border-slate-100 mb-6 print:hidden">
          <span className="text-xs font-extrabold text-teal-700 uppercase tracking-wider flex items-center gap-1.5">
            <CheckCircle className="w-4 h-4 text-emerald-500" />
            Prescription Generated Successfully
          </span>
          <div className="flex gap-2">
            <button
              onClick={() => window.print()}
              className="px-4 py-1.5 bg-teal-600 text-white rounded-xl text-xs font-bold hover:bg-teal-700 flex items-center gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" />
              Print Now
            </button>
            <button
              onClick={onClose}
              className="px-3 py-1.5 bg-slate-100 text-slate-700 rounded-xl text-xs font-bold hover:bg-slate-200"
            >
              Close
            </button>
          </div>
        </div>

        <div id="printable-prescription" className="space-y-6 text-slate-800">
          <div className="flex items-start justify-between border-b-2 border-slate-900 pb-4">
            <div>
              <h2 className="text-2xl font-black text-teal-800 tracking-tight">MediTrack PolyClinic</h2>
              <p className="text-xs text-slate-500 font-semibold">
                Civil Lines Hospital Enclave, New Delhi - 110001
              </p>
              <p className="text-xs text-slate-500">OPD Helpdesk: +91 11-23456789</p>
            </div>
            <div className="text-right">
              <h3 className="text-sm font-black text-slate-900">{prescription.doctorName}</h3>
              <p className="text-xs text-slate-500">Regn. No: MCI-2018-98421</p>
              <p className="text-xs text-slate-400">Date: {new Date().toLocaleDateString()}</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 p-3 rounded-xl border border-slate-200">
            <div>
              <span className="text-slate-500 font-semibold">Patient Name:</span>{' '}
              <span className="font-bold">{prescription.patientName}</span>
            </div>
            <div className="text-right">
              <span className="text-slate-500 font-semibold">Token No:</span>{' '}
              <span className="font-bold font-mono text-teal-700">{prescription.tokenNumber}</span>
            </div>
            <div>
              <span className="text-slate-500 font-semibold">Diagnosis:</span>{' '}
              <span className="font-bold text-rose-700">{prescription.diagnosis}</span>
            </div>
            <div className="text-right">
              <span className="text-slate-500 font-semibold">Consultation Mode:</span> Regular OPD
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex items-center gap-1.5 text-lg font-black text-teal-800">
              <span>℞</span>
              <span className="text-xs uppercase tracking-widest text-slate-400 font-bold">
                Prescribed Medicines
              </span>
            </div>

            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 uppercase tracking-wider text-[10px]">
                  <th className="py-2">#</th>
                  <th className="py-2">Medicine Name</th>
                  <th className="py-2">Dosage Frequency</th>
                  <th className="py-2">Duration</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {prescription.medicines.map((m, idx) => (
                  <tr key={idx} className="font-medium">
                    <td className="py-2.5 text-slate-400">{idx + 1}</td>
                    <td className="py-2.5 font-bold text-slate-900">{m.medicineName}</td>
                    <td className="py-2.5 font-mono text-teal-800">{m.dosage}</td>
                    <td className="py-2.5 text-slate-600">{m.duration}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="text-xs bg-teal-50/50 p-3 rounded-xl border border-teal-100">
            <p className="font-bold text-teal-900 uppercase text-[10px] tracking-wider mb-1">
              General Instructions &amp; Advice:
            </p>
            <p className="text-slate-700 italic">{prescription.notes}</p>
          </div>

          {prescription.followUpDate && (
            <div className="flex items-center justify-between text-xs bg-slate-50 p-2.5 rounded-xl border border-slate-200">
              <span className="font-semibold text-slate-600">Review &amp; Follow-up Schedule:</span>
              <span className="font-bold text-teal-800">{prescription.followUpDate}</span>
            </div>
          )}

          <div className="pt-12 flex justify-between items-end border-t border-slate-200">
            <div className="text-[10px] text-slate-400">
              * Valid for 14 days from issue date. Computer generated prescription.
            </div>
            <div className="text-center">
              <div className="font-serif italic font-bold text-slate-800 text-sm">Dr. A. Verma</div>
              <div className="w-36 border-t border-slate-800 mt-1 pt-0.5 text-[10px] uppercase font-bold text-slate-600">
                Authorized Signatory
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
