import React from 'react';
import { Link } from 'react-router-dom';
import {
  Accessibility,
  Mic,
  CheckCircle2,
  ClipboardCheck,
  LogIn,
  UserPlus,
} from 'lucide-react';

const PLATFORM_FEATURES = [
  {
    id: 'accessible-experience',
    title: 'Accessible Examination Experience',
    description:
      'Support students with accessible navigation, readable content, and assistive features.',
    icon: Accessibility,
    accent: 'text-indigo-400 bg-indigo-500/10 border-indigo-500/20',
  },
  {
    id: 'flexible-answers',
    title: 'Flexible Answer Methods',
    description:
      'Allow students to answer questions using keyboard or voice input.',
    icon: Mic,
    accent: 'text-sky-400 bg-sky-500/10 border-sky-500/20',
  },
  {
    id: 'review-confirmation',
    title: 'Answer Review and Confirmation',
    description:
      'Enable students to review their answers and explicitly confirm them before submission.',
    icon: CheckCircle2,
    accent: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20',
  },
  {
    id: 'transparent-assessment',
    title: 'Transparent Assessment Process',
    description:
      'Provide teachers with tools to create examinations, review submissions, and record marks and feedback.',
    icon: ClipboardCheck,
    accent: 'text-violet-400 bg-violet-500/10 border-violet-500/20',
  },
];

export default function WelcomePage() {
  return (
    <main id="main-content" className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20">
      {/* Hero Section */}
      <section aria-labelledby="hero-heading" className="text-center max-w-3xl mx-auto mb-16 sm:mb-20">
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-slate-900 border border-slate-800 text-indigo-300 text-xs font-medium mb-6">
          <Accessibility className="w-4 h-4 text-indigo-400" aria-hidden="true" />
          <span>Inclusive Digital Assessment</span>
        </div>

        <h1
          id="hero-heading"
          className="text-3xl sm:text-4xl lg:text-5xl font-bold text-white tracking-tight leading-tight mb-5"
        >
          Accessible Digital Examinations for Everyone
        </h1>

        <p className="text-base sm:text-lg text-slate-300 leading-relaxed mb-9 max-w-2xl mx-auto">
          An inclusive examination platform designed to help students participate in assessments
          independently through accessible learning experiences and flexible answer methods.
        </p>

        <div className="flex flex-wrap items-center justify-center gap-4">
          <Link
            to="/login"
            className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-sm transition-colors shadow-md shadow-indigo-600/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500"
          >
            <LogIn className="w-4 h-4" aria-hidden="true" />
            <span>Sign In</span>
          </Link>

          <Link
            to="/register"
            className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 font-semibold text-sm border border-slate-700 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500"
          >
            <UserPlus className="w-4 h-4 text-indigo-400" aria-hidden="true" />
            <span>Register as Student</span>
          </Link>
        </div>
      </section>

      {/* Platform Features */}
      <section aria-labelledby="features-heading">
        <div className="text-center max-w-2xl mx-auto mb-10">
          <h2 id="features-heading" className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
            Platform Features
          </h2>
          <p className="text-sm text-slate-400 mt-2">
            Built to support independent student participation and clear faculty evaluation.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
          {PLATFORM_FEATURES.map((feature) => {
            const Icon = feature.icon;
            return (
              <article
                key={feature.id}
                className="p-6 rounded-2xl bg-slate-900/70 border border-slate-800 hover:border-slate-700 transition-colors"
              >
                <div
                  className={`w-11 h-11 rounded-xl border flex items-center justify-center mb-4 ${feature.accent}`}
                >
                  <Icon className="w-5 h-5" aria-hidden="true" />
                </div>
                <h3 className="text-base sm:text-lg font-semibold text-white mb-2">
                  {feature.title}
                </h3>
                <p className="text-sm text-slate-300 leading-relaxed">
                  {feature.description}
                </p>
              </article>
            );
          })}
        </div>
      </section>
    </main>
  );
}
