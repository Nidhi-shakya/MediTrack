import React from 'react';
import { Clock, Pill, CheckCircle2, XCircle } from 'lucide-react';

export const DoseScheduleBoard = ({ todayDoses, todayStr, onLogDose }) => (
  <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
    <div className="p-4 sm:p-5 border-b border-slate-200 flex items-center justify-between">
      <div className="flex items-center gap-2">
        <Clock className="w-5 h-5 text-teal-600" />
        <h2 className="text-base sm:text-lg font-bold text-slate-900">Today&apos;s Dose Schedule</h2>
      </div>
      <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-slate-100 text-slate-700">
        {todayStr}
      </span>
    </div>

    <div className="p-4 sm:p-6">
      {todayDoses.length === 0 ? (
        <div className="text-center py-8 text-slate-500 space-y-2">
          <Pill className="w-10 h-10 mx-auto text-slate-300" />
          <p className="text-sm font-semibold">No doses scheduled for today.</p>
          <p className="text-xs text-slate-400">Click &quot;Add New Medicine&quot; above to create a schedule.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {todayDoses.map((dose, idx) => (
            <div
              key={idx}
              className={`p-4 rounded-2xl border transition shadow-sm flex flex-col justify-between ${
                dose.status === 'Taken'
                  ? 'bg-emerald-50/50 border-emerald-200'
                  : dose.status === 'Skipped'
                  ? 'bg-slate-50 border-slate-300 opacity-75'
                  : 'bg-white border-slate-200 hover:border-teal-300'
              }`}
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-teal-100 text-teal-800">
                    <Clock className="w-3.5 h-3.5" />
                    {dose.time}
                  </span>

                  <span
                    className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                      dose.status === 'Taken'
                        ? 'bg-emerald-100 text-emerald-800'
                        : dose.status === 'Skipped'
                        ? 'bg-slate-200 text-slate-700'
                        : 'bg-blue-100 text-blue-800'
                    }`}
                  >
                    {dose.status}
                  </span>
                </div>

                <div>
                  <h3 className="text-sm font-bold text-slate-900">{dose.medName}</h3>
                  <p className="text-xs text-slate-600 font-semibold">{dose.dosage}</p>
                </div>

                {dose.instructions && (
                  <p className="text-[11px] text-slate-500 italic bg-slate-100/60 p-2 rounded-lg">
                    {dose.instructions}
                  </p>
                )}
              </div>

              <div className="pt-4 mt-3 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  onClick={() => onLogDose(dose.medId, { date: todayStr, time: dose.time, status: 'Taken' })}
                  className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold rounded-lg transition ${
                    dose.status === 'Taken'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-300'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Taken
                </button>

                <button
                  onClick={() => onLogDose(dose.medId, { date: todayStr, time: dose.time, status: 'Skipped' })}
                  className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold rounded-lg transition ${
                    dose.status === 'Skipped'
                      ? 'bg-slate-700 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-300'
                  }`}
                >
                  <XCircle className="w-3.5 h-3.5" />
                  Skip
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  </div>
);
