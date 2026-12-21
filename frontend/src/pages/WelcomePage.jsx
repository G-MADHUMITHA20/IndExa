import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  Database,
  Server,
  RefreshCw,
  Cpu,
  Accessibility,
  ShieldCheck,
  LogIn,
  UserPlus,
  Layers,
} from 'lucide-react';
import { getHealthStatus } from '../services/api';
import { deriveDiagnosticsState, DIAGNOSTIC_TONES } from '../services/diagnosticsService';

function getToneClasses(tone) {
  switch (tone) {
    case DIAGNOSTIC_TONES.CONNECTED:
      return {
        dot: 'bg-emerald-400',
        badge: 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25',
      };
    case DIAGNOSTIC_TONES.UNAVAILABLE:
      return {
        dot: 'bg-amber-400',
        badge: 'bg-amber-500/10 text-amber-300 border-amber-500/25',
      };
    case DIAGNOSTIC_TONES.CHECKING:
    default:
      return {
        dot: 'bg-slate-400',
        badge: 'bg-slate-800/80 text-slate-300 border-slate-700',
      };
  }
}

export default function WelcomePage() {
  const [healthResult, setHealthResult] = useState(null);
  const [isChecking, setIsChecking] = useState(true);
  const [lastCheckedAt, setLastCheckedAt] = useState(null);

  const inFlightRef = useRef(false);
  const isMountedRef = useRef(true);

  const fetchHealth = useCallback(async () => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setIsChecking(true);

    try {
      const result = await getHealthStatus();
      if (!isMountedRef.current) return;
      setHealthResult(result);
      setLastCheckedAt(new Date());
    } finally {
      inFlightRef.current = false;
      if (isMountedRef.current) {
        setIsChecking(false);
      }
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    fetchHealth();
    return () => {
      isMountedRef.current = false;
    };
  }, [fetchHealth]);

  const diagnostics = deriveDiagnosticsState({ isChecking, healthResult });
  const overallStyles = getToneClasses(diagnostics.overallTone);

  const statusItems = [
    {
      id: 'backend-api',
      title: 'Backend API',
      icon: Server,
      ...diagnostics.backendApi,
    },
    {
      id: 'fastapi-service',
      title: 'FastAPI Service',
      icon: Layers,
      ...diagnostics.fastApiService,
    },
    {
      id: 'mongodb-storage',
      title: 'MongoDB Storage',
      icon: Database,
      ...diagnostics.mongoStorage,
    },
    {
      id: 'frontend-runtime',
      title: 'Frontend Runtime',
      icon: Cpu,
      ...diagnostics.frontendRuntime,
    },
  ];

  return (
    <main id="main-content" className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-16">
      {/* Hero Section */}
      <section aria-labelledby="hero-heading" className="text-center max-w-3xl mx-auto mb-16">
        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-indigo-950/70 border border-indigo-700/50 text-indigo-300 text-xs font-semibold mb-6 shadow-sm">
          <Accessibility className="w-4 h-4 text-indigo-400" aria-hidden="true" />
          <span>Inclusive Assessment Technology</span>
        </div>

        <h1 id="hero-heading" className="text-4xl sm:text-5xl lg:text-6xl font-extrabold text-white tracking-tight leading-tight mb-6">
          IndExa Platform
          <span className="block text-transparent bg-clip-text bg-gradient-to-r from-indigo-400 via-sky-400 to-cyan-300">
            Accessible Digital Examinations
          </span>
        </h1>

        <p className="text-base sm:text-lg text-slate-300 leading-relaxed mb-8">
          A modern digital examination environment engineered from the ground up for universal accessibility,
          transparent integrity, and seamless assistive technologies.
        </p>

        <div className="flex flex-wrap items-center justify-center gap-3.5">
          <Link
            to="/login"
            className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-sm transition-colors shadow-lg shadow-indigo-600/25"
          >
            <LogIn className="w-4 h-4" aria-hidden="true" />
            <span>Sign In</span>
          </Link>

          <Link
            to="/register"
            className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-sm border border-slate-700 transition-colors hover:text-white"
          >
            <UserPlus className="w-4 h-4 text-indigo-400" aria-hidden="true" />
            <span>Register as Student</span>
          </Link>
        </div>
      </section>

      {/* Platform Diagnostics & Health Check */}
      <section
        aria-labelledby="diagnostics-heading"
        className="mb-16 bg-slate-900/80 border border-slate-800 rounded-2xl p-6 sm:p-8 shadow-xl"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-800/80">
          <div>
            <h2 id="diagnostics-heading" className="text-lg sm:text-xl font-bold text-white flex items-center gap-2.5">
              <Activity className="w-5 h-5 text-indigo-400" aria-hidden="true" />
              <span>Platform Diagnostics &amp; Health Check</span>
            </h2>
            <p className="text-xs sm:text-sm text-slate-400 mt-1">
              Real-time service status across API, application runtime, and database storage.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div aria-live="polite" className="flex items-center">
              <span
                className={`inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold border ${overallStyles.badge}`}
              >
                <span className={`w-2 h-2 rounded-full ${overallStyles.dot}`} aria-hidden="true" />
                <span>{isChecking ? 'Checking Status' : diagnostics.overallLabel}</span>
              </span>
            </div>

            <button
              type="button"
              onClick={fetchHealth}
              disabled={isChecking}
              aria-label="Refresh platform service status"
              className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium text-xs border border-slate-700 transition-colors disabled:opacity-60 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isChecking ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>{isChecking ? 'Checking...' : 'Refresh Status'}</span>
            </button>
          </div>
        </div>

        {/* Minimal 4-Component Status Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-6">
          {statusItems.map((item) => {
            const Icon = item.icon;
            const toneClasses = getToneClasses(item.tone);
            return (
              <article
                key={item.id}
                className="p-4 rounded-xl bg-slate-950/60 border border-slate-800/80 flex flex-col justify-between gap-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-300 flex items-center gap-2">
                    <Icon className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                    <span>{item.title}</span>
                  </span>
                </div>

                <div className="space-y-1.5">
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-medium border ${toneClasses.badge}`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${toneClasses.dot}`} aria-hidden="true" />
                    <span>{item.label}</span>
                  </span>
                  <p className="text-xs text-slate-400 truncate" title={item.detail}>
                    {item.detail}
                  </p>
                </div>
              </article>
            );
          })}
        </div>

        {/* Calm Status Notice (shown only when backend or DB is unavailable) */}
        {diagnostics.noticeMessage && (
          <div
            role="status"
            aria-live="polite"
            className="mt-5 px-4 py-3 rounded-xl bg-slate-950/70 border border-slate-800 text-slate-300 text-xs sm:text-sm flex items-center justify-between gap-3"
          >
            <span>{diagnostics.noticeMessage}</span>
            {lastCheckedAt && (
              <span className="text-[11px] text-slate-500 font-mono shrink-0">
                Checked {lastCheckedAt.toLocaleTimeString()}
              </span>
            )}
          </div>
        )}

        {!diagnostics.noticeMessage && lastCheckedAt && (
          <div className="mt-4 text-right text-[11px] text-slate-500 font-mono">
            Last verified: {lastCheckedAt.toLocaleTimeString()}
          </div>
        )}
      </section>

      {/* Architecture Pillars */}
      <section aria-labelledby="pillars-heading" className="mb-16">
        <h2 id="pillars-heading" className="text-2xl font-bold text-white mb-8 text-center">
          Prototype Architectural Foundations
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          <div className="p-6 rounded-2xl bg-slate-900/60 border border-slate-800 hover:border-slate-700 transition-colors">
            <div className="w-12 h-12 rounded-xl bg-indigo-600/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400 mb-5">
              <Accessibility className="w-6 h-6" aria-hidden="true" />
            </div>
            <h3 className="text-lg font-semibold text-white mb-2">Universal Accessibility</h3>
            <p className="text-sm text-slate-300 leading-relaxed">
              Designed according to WCAG 2.1 guidelines. Features visible focus rings, semantic landmark structures, high-contrast typography, and full keyboard navigation.
            </p>
          </div>

          <div className="p-6 rounded-2xl bg-slate-900/60 border border-slate-800 hover:border-slate-700 transition-colors">
            <div className="w-12 h-12 rounded-xl bg-cyan-600/10 border border-cyan-500/20 flex items-center justify-center text-cyan-400 mb-5">
              <ShieldCheck className="w-6 h-6" aria-hidden="true" />
            </div>
            <h3 className="text-lg font-semibold text-white mb-2">Modular Asynchronous Backend</h3>
            <p className="text-sm text-slate-300 leading-relaxed">
              FastAPI backend built with asynchronous I/O and PyMongo/Motor driver integration, ensuring resilient non-blocking evaluation pipelines and secure credential management.
            </p>
          </div>

          <div className="p-6 rounded-2xl bg-slate-900/60 border border-slate-800 hover:border-slate-700 transition-colors">
            <div className="w-12 h-12 rounded-xl bg-violet-600/10 border border-violet-500/20 flex items-center justify-center text-violet-400 mb-5">
              <Database className="w-6 h-6" aria-hidden="true" />
            </div>
            <h3 className="text-lg font-semibold text-white mb-2">Flexible Document Schema</h3>
            <p className="text-sm text-slate-300 leading-relaxed">
              MongoDB architecture prepared for scalable storage of assessment configurations, candidate submissions, timing telemetry, and accessibility preferences.
            </p>
          </div>
        </div>
      </section>
    </main>
  );
}
