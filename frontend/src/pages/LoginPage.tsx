import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { FileText, Lock, Mail, Globe, Loader2, Shield, Truck, UserCog } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export const LoginPage: React.FC = () => {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('michael.scott@dundermifflin.com');
  const [password, setPassword] = useState('dundermifflin123');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(email.trim(), password);
      navigate('/');
    } catch (err: any) {
      setError(err.message || 'Sign in failed');
    } finally {
      setLoading(false);
    }
  };

  const quickLogin = async (demoEmail: string) => {
    setEmail(demoEmail);
    setPassword('dundermifflin123');
    setError('');
    setLoading(true);
    try {
      await login(demoEmail, 'dundermifflin123');
      navigate('/');
    } catch (err: any) {
      setError(err.message || 'Sign in failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-navy-950 flex flex-col lg:flex-row">
      {/* Left Brand Panel */}
      <div className="lg:w-1/2 p-8 sm:p-12 lg:p-16 flex flex-col justify-between bg-gradient-to-br from-navy-900 via-navy-950 to-slate-950 text-white border-b lg:border-b-0 lg:border-r border-navy-800">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-white text-navy-900 flex items-center justify-center shadow">
            <FileText className="w-5 h-5" />
          </div>
          <div>
            <div className="text-lg font-extrabold tracking-tight">PaperFlow AI</div>
            <div className="text-xs text-navy-300">Intelligent Supply Chain Control Tower</div>
          </div>
        </div>

        <div className="my-10 space-y-5 max-w-lg">
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-navy-800/90 border border-navy-700 text-xs font-semibold text-sky-300">
            Dunder Mifflin Supply Chain Disaster • Checkpoint 1
          </span>
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight leading-tight">
            Real-Time Shipment Tracking & Fleet Visibility
          </h1>
          <p className="text-sm sm:text-base text-navy-200 leading-relaxed">
            Monitor every paper shipment from Scranton dispatch to final customer dock with
            live Socket.IO telemetry, dual-mode GPS tracking, automated delay detection, and
            zero-refresh operational dashboards.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-6 border-t border-navy-800 text-xs text-navy-300">
          <span>PostgreSQL + Express + Socket.IO + Leaflet</span>
          <Link
            to="/track/DM-2026-0001"
            className="inline-flex items-center gap-1.5 text-sky-300 hover:text-white font-semibold"
          >
            <Globe className="w-4 h-4" />
            Customer Public Tracking Portal →
          </Link>
        </div>
      </div>

      {/* Right Sign-In Card */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-12 bg-slate-50">
        <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-xl p-7 sm:p-8 space-y-6">
          <div>
            <h2 className="text-xl font-extrabold text-navy-900">Control Tower Sign In</h2>
            <p className="text-xs text-slate-500 mt-1">
              Sign in with an authorized Admin, Dispatcher, or Driver account.
            </p>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Work Email
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-200 rounded-xl focus:ring-2 focus:ring-navy-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-200 rounded-xl focus:ring-2 focus:ring-navy-500 focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-xl bg-navy-900 text-white text-sm font-bold hover:bg-navy-800 transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              Sign In to Control Tower
            </button>
          </form>

          <div className="pt-4 border-t border-slate-200 space-y-2.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              1-Click Hackathon Demo Accounts
            </div>
            <div className="grid grid-cols-1 gap-2">
              <button
                type="button"
                disabled={loading}
                onClick={() => quickLogin('michael.scott@dundermifflin.com')}
                className="flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-slate-200 hover:bg-navy-50 hover:border-navy-200 text-left transition-colors"
              >
                <div className="flex items-center gap-2.5">
                  <Shield className="w-4 h-4 text-navy-700" />
                  <div>
                    <div className="text-xs font-bold text-slate-900">Michael Scott</div>
                    <div className="text-[11px] text-slate-500">
                      michael.scott@dundermifflin.com
                    </div>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded bg-navy-900 text-white text-[10px] font-bold uppercase">
                  Admin
                </span>
              </button>

              <button
                type="button"
                disabled={loading}
                onClick={() => quickLogin('dwight.schrute@dundermifflin.com')}
                className="flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-slate-200 hover:bg-navy-50 hover:border-navy-200 text-left transition-colors"
              >
                <div className="flex items-center gap-2.5">
                  <UserCog className="w-4 h-4 text-sky-700" />
                  <div>
                    <div className="text-xs font-bold text-slate-900">Dwight Schrute</div>
                    <div className="text-[11px] text-slate-500">
                      dwight.schrute@dundermifflin.com
                    </div>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded bg-sky-100 text-sky-900 text-[10px] font-bold uppercase">
                  Dispatcher
                </span>
              </button>

              <button
                type="button"
                disabled={loading}
                onClick={() => quickLogin('darryl.philbin@dundermifflin.com')}
                className="flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-slate-200 hover:bg-navy-50 hover:border-navy-200 text-left transition-colors"
              >
                <div className="flex items-center gap-2.5">
                  <Truck className="w-4 h-4 text-emerald-700" />
                  <div>
                    <div className="text-xs font-bold text-slate-900">Darryl Philbin</div>
                    <div className="text-[11px] text-slate-500">
                      darryl.philbin@dundermifflin.com
                    </div>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-900 text-[10px] font-bold uppercase">
                  Driver (Mode A)
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
