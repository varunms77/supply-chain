import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  FileText,
  ArrowRight,
  Radio,
  ShieldCheck,
  AlertTriangle,
  Truck,
  CheckCircle2,
  Activity,
  Layers,
  Lock,
  Navigation,
  Sparkles,
  Bot,
  Boxes,
  TrendingUp,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export const HomePage: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [activePreview, setActivePreview] = useState<'tracking' | 'inventory'>('tracking');

  const capabilities = [
    {
      icon: Navigation,
      title: 'Interactive Fleet Command Map',
      desc: 'Leaflet & OpenStreetMap corridor visualization with live truck pins, origin/destination markers, and completed vs. remaining route geometry.',
      badge: 'Checkpoint 1',
    },
    {
      icon: Radio,
      title: 'Dual-Mode Live GPS Telemetry',
      desc: 'Real driver browser Geolocation (Mode A) alongside a corridor route simulator (Mode B) with pause, resume, and speed controls.',
      badge: 'Mode A & B',
    },
    {
      icon: TrendingUp,
      title: 'ML Demand Forecasting',
      desc: 'Python FastAPI + Scikit-learn Random Forest Regressor compared against Exponential Smoothing baseline with held-out MAE & RMSE metrics.',
      badge: 'Checkpoint 2',
    },
    {
      icon: Bot,
      title: 'Controlled Inventory Agent',
      desc: '7-tool Agentic AI workflow that detects stockout risks, evaluates suppliers, explains reasoning, and requests human approval.',
      badge: 'Agentic AI',
    },
    {
      icon: AlertTriangle,
      title: 'Shipment-Aware Stockout Engine',
      desc: 'Delays in Checkpoint 1 automatically recalculate warehouse stock coverage, trigger alerts, and propose updated reorder quantities.',
      badge: 'Live Sync',
    },
    {
      icon: Lock,
      title: '4-Tier Role-Based Access',
      desc: 'Strict backend & Socket.IO room isolation across Admin, Dispatcher, Warehouse Operator, and Driver workspaces.',
      badge: 'Zero-Trust RBAC',
    },
  ];

  const roles = [
    {
      title: 'Executive Admin',
      tag: 'Full Control',
      tagColor: 'bg-navy-900 text-white',
      desc: 'System-wide shipment & inventory KPIs, SLA analytics, ML forecast governance, and exclusive approval authority for reorder requests.',
    },
    {
      title: 'Dispatch Operations',
      tag: 'Fleet Ops',
      tagColor: 'bg-sky-100 text-sky-900',
      desc: 'Create shipments, assign trucks and drivers, manage Mode B simulations, trigger delay alerts, and run What-If supply simulations.',
    },
    {
      title: 'Warehouse Operator',
      tag: 'Assigned Hub',
      tagColor: 'bg-amber-100 text-amber-900',
      desc: 'Scoped strictly to assigned warehouses—record stock consumption, adjustments, and idempotent receiving confirmations.',
    },
    {
      title: 'Driver Console',
      tag: 'Mode A GPS',
      tagColor: 'bg-emerald-100 text-emerald-900',
      desc: 'Assigned deliveries only with one-tap live device GPS streaming and delivery milestone updates—vendor/inventory data isolated.',
    },
  ];

  return (
    <div className="min-h-screen bg-white text-slate-900 flex flex-col">
      {/* Glassmorphic Top Navigation */}
      <header className="sticky top-0 z-40 bg-navy-950/95 backdrop-blur-md border-b border-white/10 text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-white text-navy-900 flex items-center justify-center shadow-sm">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <div className="font-extrabold text-base tracking-tight leading-none">
                PaperFlow AI
              </div>
              <div className="text-[11px] text-navy-300 mt-0.5">
                Intelligent Supply Chain Control Tower
              </div>
            </div>
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-xs font-semibold text-navy-200">
            <a href="#platform" className="hover:text-white transition-colors">
              Platform
            </a>
            <a href="#capabilities" className="hover:text-white transition-colors">
              Capabilities
            </a>
            <a href="#portals" className="hover:text-white transition-colors">
              Role Workspaces
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            <Link
              to={user ? '/' : '/login'}
              onClick={(e) => {
                if (user) {
                  e.preventDefault();
                  navigate('/');
                }
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white text-navy-950 text-xs font-bold hover:bg-sky-50 transition-colors shadow-sm"
            >
              {user ? 'Open Control Tower' : 'Sign In'}
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section
        id="platform"
        className="relative overflow-hidden bg-navy-950 text-white border-b border-navy-800"
      >
        <div className="absolute inset-0 bg-grid-navy opacity-70 pointer-events-none" />
        <div className="absolute -top-32 -left-24 w-96 h-96 rounded-full bg-sky-500/20 blur-3xl pointer-events-none" />
        <div className="absolute -bottom-32 right-0 w-[28rem] h-[28rem] rounded-full bg-navy-500/25 blur-3xl pointer-events-none" />

        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20 lg:py-24 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          {/* Hero Left Column */}
          <div className="lg:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/10 border border-white/15 backdrop-blur-xs text-xs font-semibold text-sky-300">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Dunder Mifflin Supply Chain Control Tower • Checkpoints 1 & 2</span>
            </div>

            <h1 className="text-4xl sm:text-5xl lg:text-[3.4rem] font-extrabold tracking-tight leading-[1.08]">
              Real-Time Freight &{' '}
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-sky-300 via-white to-sky-200">
                Predictive Inventory AI
              </span>
            </h1>

            <p className="text-base sm:text-lg text-navy-200 max-w-2xl leading-relaxed">
              Unify live GPS shipment visibility with Scikit-learn demand forecasting,
              shipment-aware stockout prediction, What-If stress simulations, and human-approved
              Agentic AI replenishment.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                to={user ? '/' : '/login'}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-white text-navy-950 text-sm font-bold hover:bg-sky-50 transition-colors shadow-lg"
              >
                {user ? 'Open Control Tower' : 'Sign In to Control Tower'}
                <ArrowRight className="w-4 h-4" />
              </Link>
              <a
                href="#capabilities"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl border border-white/20 bg-white/5 hover:bg-white/10 text-white text-sm font-semibold transition-colors"
              >
                Explore Architecture
              </a>
            </div>
          </div>

          {/* Hero Right Column: Interactive Control Tower & AI Showcase */}
          <div className="lg:col-span-5">
            <div className="rounded-2xl bg-white text-slate-900 border border-slate-200/90 shadow-2xl overflow-hidden">
              <div className="px-4 py-3 bg-navy-900 text-white flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Activity className="w-4 h-4 text-sky-300" />
                  <span className="text-xs font-bold tracking-wide">
                    Live Control Tower Preview
                  </span>
                </div>
                <div className="flex rounded-lg bg-navy-800 p-0.5 text-[11px] font-bold">
                  <button
                    type="button"
                    onClick={() => setActivePreview('tracking')}
                    className={`px-2.5 py-1 rounded-md transition-colors ${
                      activePreview === 'tracking'
                        ? 'bg-white text-navy-950'
                        : 'text-navy-200 hover:text-white'
                    }`}
                  >
                    Fleet GPS
                  </button>
                  <button
                    type="button"
                    onClick={() => setActivePreview('inventory')}
                    className={`px-2.5 py-1 rounded-md transition-colors ${
                      activePreview === 'inventory'
                        ? 'bg-white text-navy-950'
                        : 'text-navy-200 hover:text-white'
                    }`}
                  >
                    Inventory AI
                  </button>
                </div>
              </div>

              {activePreview === 'tracking' ? (
                <div className="p-5 space-y-4 text-xs">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Truck className="w-4 h-4 text-navy-800" />
                      <span className="font-mono font-bold text-navy-900">
                        DM-SHP-1001 • A4 Copy Paper
                      </span>
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-navy-50 text-navy-800 font-bold text-[11px]">
                      In Transit
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                      <div className="text-[10px] font-bold uppercase text-slate-400">
                        Origin Hub
                      </div>
                      <div className="font-bold text-navy-900 mt-0.5">Scranton, PA</div>
                      <div className="text-[11px] text-slate-500">WH-SCR-01</div>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                      <div className="text-[10px] font-bold uppercase text-slate-400">
                        Destination
                      </div>
                      <div className="font-bold text-navy-900 mt-0.5">New York, NY</div>
                      <div className="text-[11px] text-slate-500">WH-NYC-01</div>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex justify-between font-semibold text-slate-600">
                      <span>9-Stage Lifecycle & Socket.IO Sync</span>
                      <span className="font-mono text-navy-900">Real-Time</span>
                    </div>
                    <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div className="h-full w-3/4 bg-navy-800 rounded-full" />
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-sky-50 border border-sky-200 text-sky-950 leading-relaxed">
                    <strong>Checkpoint 1 → 2 Bridge:</strong> Every dispatch, delay, and
                    warehouse confirmation automatically updates projected supply in Inventory
                    Predictor.
                  </div>
                </div>
              ) : (
                <div className="p-5 space-y-4 text-xs">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Boxes className="w-4 h-4 text-navy-800" />
                      <span className="font-bold text-navy-900">
                        A4 Copy Paper @ WH-SCR-01
                      </span>
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 font-bold text-[11px]">
                      Critical Risk
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                      <div className="text-[10px] text-slate-500">Available</div>
                      <div className="font-mono font-extrabold text-navy-900 text-base">90</div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                      <div className="text-[10px] text-slate-500">ML Forecast</div>
                      <div className="font-mono font-extrabold text-sky-700 text-base">40/d</div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                      <div className="text-[10px] text-slate-500">Incoming</div>
                      <div className="font-mono font-extrabold text-emerald-700 text-base">+50</div>
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 space-y-1">
                    <div className="font-bold flex items-center gap-1.5">
                      <Bot className="w-3.5 h-3.5" /> Inventory Agent Reasoning
                    </div>
                    <p className="leading-snug">
                      Coverage (2.3d) falls short of 5-day supplier lead time. Proposing
                      replenishment order — awaiting Administrator approval.
                    </p>
                  </div>
                </div>
              )}

              <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs">
                <span className="text-slate-500 font-medium">Authenticated Workspace</span>
                <Link
                  to="/login"
                  className="font-bold text-navy-900 hover:text-navy-700 inline-flex items-center gap-1"
                >
                  Sign In Now <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Metrics Strip */}
      <section className="bg-slate-50 border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 grid grid-cols-2 lg:grid-cols-4 gap-6">
          {[
            { value: 'Checkpoints 1 & 2', label: 'Tracking + Inventory Predictor' },
            { value: 'Random Forest', label: 'Scikit-learn Demand Forecasting' },
            { value: '7-Tool Agent', label: 'Human-Approved Procurement' },
            { value: 'PostgreSQL', label: 'Relational + JSONB Source of Truth' },
          ].map((stat) => (
            <div key={stat.label} className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-navy-900 text-white flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-5 h-5 text-sky-300" />
              </div>
              <div>
                <div className="text-lg font-extrabold text-navy-900 leading-tight">
                  {stat.value}
                </div>
                <div className="text-xs text-slate-500">{stat.label}</div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Capabilities Grid */}
      <section id="capabilities" className="py-16 sm:py-20 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
          <div className="max-w-2xl space-y-3">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-navy-50 text-navy-800 text-xs font-bold uppercase tracking-wider">
              Unified Platform Capabilities
            </span>
            <h2 className="text-3xl sm:text-4xl font-extrabold text-navy-900 tracking-tight">
              From Live Dispatch to Predictive Restocking
            </h2>
            <p className="text-sm sm:text-base text-slate-600">
              Every shipment milestone, ML demand forecast, stockout alert, and approved purchase
              request runs on one unified real-time architecture.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {capabilities.map((cap) => {
              const Icon = cap.icon;
              return (
                <div
                  key={cap.title}
                  className="group rounded-2xl border border-slate-200 bg-white p-6 hover:border-navy-300 hover:shadow-xl transition-all duration-200"
                >
                  <div className="flex items-center justify-between mb-4">
                    <div className="w-11 h-11 rounded-xl bg-navy-900 text-white flex items-center justify-center group-hover:bg-navy-800 transition-colors">
                      <Icon className="w-5 h-5 text-sky-300" />
                    </div>
                    <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 text-[11px] font-bold">
                      {cap.badge}
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-navy-900 mb-2">{cap.title}</h3>
                  <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                    {cap.desc}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Role-Based Workspaces Section */}
      <section id="portals" className="py-16 sm:py-20 bg-slate-50 border-t border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="max-w-2xl space-y-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-navy-900 text-white text-xs font-bold uppercase tracking-wider">
                <ShieldCheck className="w-3.5 h-3.5 text-sky-300" />
                Role-Scoped Workspaces
              </span>
              <h2 className="text-3xl font-extrabold text-navy-900 tracking-tight">
                Tailored Visibility for Every Authorized Role
              </h2>
              <p className="text-sm text-slate-600">
                Server-enforced RBAC ensures sensitive inventory thresholds, supplier contacts,
                and fleet telemetry are isolated per role.
              </p>
            </div>
            <Link
              to="/login"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-navy-900 text-white text-xs font-bold hover:bg-navy-800 transition-colors self-start"
            >
              Sign In or Create Account <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {roles.map((r) => (
              <div
                key={r.title}
                className="rounded-2xl bg-white border border-slate-200 p-5 shadow-xs flex flex-col justify-between space-y-4"
              >
                <div className="space-y-2.5">
                  <span
                    className={`inline-block px-2.5 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider ${r.tagColor}`}
                  >
                    {r.tag}
                  </span>
                  <h3 className="text-base font-bold text-navy-900">{r.title}</h3>
                  <p className="text-xs text-slate-600 leading-relaxed">{r.desc}</p>
                </div>
                <Link
                  to="/login"
                  className="text-xs font-bold text-navy-800 hover:text-navy-600 inline-flex items-center gap-1"
                >
                  Access Workspace <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-navy-950 text-navy-300 border-t border-navy-900 py-8 mt-auto">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-2 font-semibold text-white">
            <FileText className="w-4 h-4 text-sky-400" />
            PaperFlow AI — Intelligent Supply Chain Control Tower
          </div>
          <div>Dunder Mifflin Supply Chain Disaster • Checkpoints 1 & 2</div>
        </div>
      </footer>
    </div>
  );
};
