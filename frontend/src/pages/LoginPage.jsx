import React, { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useClinic } from '../context/ClinicContext';
import {
  ShieldCheck,
  Stethoscope,
  ClipboardList,
  AlertCircle,
  KeyRound,
  ArrowRight,
} from 'lucide-react';

export const LoginPage = () => {
  const { loginStaff, loading, t } = useClinic();
  const navigate = useNavigate();
  const location = useLocation();

  const [password, setPassword] = useState('1234');
  const [role, setRole] = useState('reception');
  const [passwordError, setPasswordError] = useState('');

  const from = location.state?.from?.pathname || (role === 'doctor' ? '/doctor' : '/reception');

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!password || !password.trim()) {
      setPasswordError('Please enter your staff PIN or password.');
      return;
    }

    setPasswordError('');
    const res = await loginStaff(password, role);
    if (res.success) {
      setPassword('');
      navigate(from, { replace: true });
    }
  };

  return (
    <div className="min-h-[80vh] flex items-center justify-center px-4 py-12">
      <div className="max-w-md w-full bg-white rounded-3xl border border-slate-200 shadow-2xl p-8 space-y-6">
        <div className="text-center">
          <div className="w-14 h-14 rounded-2xl bg-teal-50 border border-teal-200 text-teal-700 flex items-center justify-center mx-auto mb-3 shadow-inner">
            <ShieldCheck className="w-7 h-7 stroke-[2.5]" />
          </div>
          <h2 className="text-2xl font-black text-slate-900 tracking-tight">
            {t.staffLoginTitle}
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Access protected clinical terminals (Reception Desk & Doctor Cabin).
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
              {t.selectRole}
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label
                className={`flex items-center justify-center gap-1.5 p-2.5 rounded-xl border text-xs font-bold cursor-pointer transition ${
                  role === 'reception'
                    ? 'bg-teal-600 text-white border-teal-600 shadow-sm'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <input
                  type="radio"
                  name="role"
                  value="reception"
                  checked={role === 'reception'}
                  onChange={() => setRole('reception')}
                  className="hidden"
                />
                <ClipboardList className="w-4 h-4" />
                Receptionist
              </label>

              <label
                className={`flex items-center justify-center gap-1.5 p-2.5 rounded-xl border text-xs font-bold cursor-pointer transition ${
                  role === 'doctor'
                    ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <input
                  type="radio"
                  name="role"
                  value="doctor"
                  checked={role === 'doctor'}
                  onChange={() => setRole('doctor')}
                  className="hidden"
                />
                <Stethoscope className="w-4 h-4" />
                Doctor (MD)
              </label>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
              {t.enterPin} <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                <KeyRound className="w-4 h-4" />
              </div>
              <input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (passwordError) setPasswordError('');
                }}
                placeholder="Enter staff PIN or password (default: 1234)"
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-teal-200 focus:border-teal-500"
              />
            </div>
            {passwordError && (
              <p className="text-rose-600 text-xs mt-1 font-medium flex items-center gap-1">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                {passwordError}
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-700 hover:to-emerald-700 text-white font-bold text-sm rounded-xl shadow-lg shadow-teal-500/20 flex items-center justify-center gap-2 transition"
          >
            <span>{t.signIn}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        <div className="text-center pt-2 border-t border-slate-100 text-[11px] text-slate-400">
          Default demo PIN: 1234 &bull; Protected by Bcrypt, JWT &amp; Rate Limiting
        </div>
      </div>
    </div>
  );
};
