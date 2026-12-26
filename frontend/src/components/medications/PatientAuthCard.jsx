import React, { useState } from 'react';
import { Lock, UserPlus, AlertCircle } from 'lucide-react';

export const PatientAuthCard = ({ loading, onRegister, onLogin }) => {
  const [authMode, setAuthMode] = useState('login');
  const [authForm, setAuthForm] = useState({ name: '', identifier: '', password: '' });
  const [authError, setAuthError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setAuthError('');
    if (authMode === 'register' && (!authForm.name || authForm.name.trim().length < 2)) {
      setAuthError('Full name must be at least 2 characters.');
      return;
    }
    if (!authForm.identifier.trim() || !authForm.password) {
      setAuthError('Please enter your email or mobile number and password.');
      return;
    }

    const res =
      authMode === 'register'
        ? await onRegister(authForm)
        : await onLogin({ identifier: authForm.identifier, password: authForm.password });

    if (res.success) {
      setAuthForm({ name: '', identifier: '', password: '' });
    } else if (res.message) {
      setAuthError(res.message);
    }
  };

  return (
    <div className="max-w-md mx-auto px-4 py-12">
      <div className="bg-white rounded-3xl border border-slate-200 shadow-xl p-7 space-y-5">
        <div className="text-center">
          <div className="w-12 h-12 rounded-2xl bg-teal-50 border border-teal-200 text-teal-700 flex items-center justify-center mx-auto mb-3">
            {authMode === 'register' ? <UserPlus className="w-6 h-6" /> : <Lock className="w-6 h-6" />}
          </div>
          <h1 className="text-xl font-black text-slate-900">
            {authMode === 'register' ? 'Create Private Reminder Account' : 'Sign In to Medicine Reminders'}
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Your medication schedules and dose logs are private and accessible only to your account.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-1 bg-slate-100 p-1 rounded-xl text-xs font-bold">
          {['login', 'register'].map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => {
                setAuthMode(mode);
                setAuthError('');
              }}
              className={`py-2 rounded-lg transition ${
                authMode === mode ? 'bg-white text-teal-700 shadow-sm' : 'text-slate-600'
              }`}
            >
              {mode === 'login' ? 'Sign In' : 'Register'}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          {authMode === 'register' && (
            <div>
              <label className="block font-bold text-slate-700 mb-1">Full Name *</label>
              <input
                type="text"
                required
                value={authForm.name}
                onChange={(e) => setAuthForm({ ...authForm, name: e.target.value })}
                placeholder="Enter your full name"
                className="w-full px-3 py-2.5 border border-slate-300 rounded-xl focus:ring-2 focus:ring-teal-500 focus:outline-none"
              />
            </div>
          )}

          <div>
            <label className="block font-bold text-slate-700 mb-1">Email or 10-Digit Mobile *</label>
            <input
              type="text"
              required
              value={authForm.identifier}
              onChange={(e) => setAuthForm({ ...authForm, identifier: e.target.value })}
              placeholder="e.g. name@example.com or 9876543210"
              className="w-full px-3 py-2.5 border border-slate-300 rounded-xl focus:ring-2 focus:ring-teal-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">Password *</label>
            <input
              type="password"
              required
              value={authForm.password}
              onChange={(e) => setAuthForm({ ...authForm, password: e.target.value })}
              placeholder={
                authMode === 'register' ? 'Min 8 chars: upper, lower, number & symbol' : 'Enter your password'
              }
              className="w-full px-3 py-2.5 border border-slate-300 rounded-xl focus:ring-2 focus:ring-teal-500 focus:outline-none"
            />
          </div>

          {authError && (
            <p className="text-rose-600 font-semibold flex items-center gap-1">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              {authError}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white font-bold rounded-xl shadow-md transition"
          >
            {authMode === 'register' ? 'Create Account & Continue' : 'Sign In'}
          </button>
        </form>
      </div>
    </div>
  );
};
