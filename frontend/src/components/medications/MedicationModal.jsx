import React, { useState } from 'react';

const FREQUENCIES = [
  'Once Daily',
  'Twice Daily',
  'Thrice Daily',
  'Four Times Daily',
  'Every 8 Hours',
  'Every 12 Hours',
  'Weekly',
  'As Needed',
];

const COMMON_TIME_PRESETS = ['08:00', '13:00', '18:00', '21:00'];

export const MedicationModal = ({ isOpen, isEditing, formData, setFormData, onClose, onSubmit }) => {
  const [customTimeInput, setCustomTimeInput] = useState('12:00');

  if (!isOpen) return null;

  const handleAddTime = (timeToAdd) => {
    if (!timeToAdd || formData.times.includes(timeToAdd)) return;
    setFormData((prev) => ({ ...prev, times: [...prev.times, timeToAdd].sort() }));
  };

  const handleRemoveTime = (timeToRemove) => {
    if (formData.times.length <= 1) return;
    setFormData((prev) => ({ ...prev, times: prev.times.filter((t) => t !== timeToRemove) }));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
      <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-3 border-b border-slate-200">
          <h2 className="text-lg font-bold text-slate-900">
            {isEditing ? 'Edit Medication' : 'Add Medication Reminder'}
          </h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 p-1 rounded-lg">
            ✕
          </button>
        </div>

        <form onSubmit={onSubmit} className="space-y-4 text-xs">
          <div>
            <label className="block font-bold text-slate-700 mb-1">Medicine Name *</label>
            <input
              type="text"
              required
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              placeholder="e.g. Paracetamol, Metformin"
              className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-teal-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Dosage *</label>
              <input
                type="text"
                required
                value={formData.dosage}
                onChange={(e) => setFormData({ ...formData, dosage: e.target.value })}
                placeholder="e.g. 500 mg, 1 tablet"
                className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-teal-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Frequency *</label>
              <select
                value={formData.frequency}
                onChange={(e) => setFormData({ ...formData, frequency: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-teal-500 focus:outline-none"
              >
                {FREQUENCIES.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">Reminder Times (24-Hour HH:mm) *</label>
            <div className="flex flex-wrap items-center gap-1.5 mb-2">
              {formData.times.map((t) => (
                <span
                  key={t}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-teal-50 border border-teal-200 text-teal-800 font-mono font-bold text-xs"
                >
                  {t}
                  {formData.times.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveTime(t)}
                      className="hover:text-rose-600 ml-1 text-slate-400 font-bold"
                    >
                      ✕
                    </button>
                  )}
                </span>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <input
                type="time"
                value={customTimeInput}
                onChange={(e) => setCustomTimeInput(e.target.value)}
                className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs"
              />
              <button
                type="button"
                onClick={() => handleAddTime(customTimeInput)}
                className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 font-bold rounded-lg text-slate-700 transition"
              >
                + Add Time
              </button>
              <div className="hidden sm:flex items-center gap-1 ml-auto">
                {COMMON_TIME_PRESETS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => handleAddTime(p)}
                    className="px-2 py-1 bg-slate-50 border border-slate-200 rounded text-[10px] text-slate-600 hover:bg-teal-50"
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Start Date *</label>
              <input
                type="date"
                required
                value={formData.startDate}
                onChange={(e) => setFormData({ ...formData, startDate: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-teal-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">End Date *</label>
              <input
                type="date"
                required
                value={formData.endDate}
                onChange={(e) => setFormData({ ...formData, endDate: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-teal-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">Clinician Instructions (Optional)</label>
            <textarea
              rows={2}
              value={formData.instructions}
              onChange={(e) => setFormData({ ...formData, instructions: e.target.value })}
              placeholder="Enter only instructions provided by your healthcare professional"
              className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-teal-500 focus:outline-none"
            />
          </div>

          <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-slate-300 rounded-xl text-slate-700 font-semibold hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 bg-teal-600 hover:bg-teal-700 text-white font-bold rounded-xl shadow-md transition"
            >
              {isEditing ? 'Update Schedule' : 'Save Medication'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
