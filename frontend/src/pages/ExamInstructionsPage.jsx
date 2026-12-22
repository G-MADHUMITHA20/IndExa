import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
  ArrowLeft,
  Clock,
  Award,
  FileQuestion,
  BookOpen,
  Keyboard,
  Mic,
  Calculator,
  CheckCircle2,
  ShieldAlert,
  Sliders,
  PlayCircle,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import { getStudentExam, startOrResumeAttempt, extractApiErrorMessage } from '../services/api';
import { formatInstructionsForSpeech } from '../services/speechService';
import { useAccessibility } from '../context/AccessibilityContext';
import useSpeechSynthesis from '../hooks/useSpeechSynthesis';
import VoiceControls from '../components/VoiceControls';
import StudentLayout from '../components/StudentLayout';

export default function ExamInstructionsPage() {
  const { examId } = useParams();
  const navigate = useNavigate();
  const { openSettings, openHelp } = useAccessibility();
  const {
    isSpeaking,
    isPaused,
    supported: speechSupported,
    speechEnabled,
    speak,
    pause,
    resume,
    stop,
  } = useSpeechSynthesis({ stopOnUnmount: true });

  const [exam, setExam] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [isStarting, setIsStarting] = useState(false);
  const [speechNotice, setSpeechNotice] = useState('');

  const loadExam = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getStudentExam(examId);
      setExam(data);
    } catch (err) {
      setError(
        extractApiErrorMessage(err, 'Unable to load examination instructions. Please try again.')
      );
    } finally {
      setLoading(false);
    }
  }, [examId]);

  useEffect(() => {
    loadExam();
  }, [loadExam]);

  const handleHearInstructions = () => {
    if (!exam) return;
    if (!speechSupported) {
      setSpeechNotice('Text-to-speech is not supported in this browser.');
      return;
    }
    if (!speechEnabled) {
      setSpeechNotice('Text-to-speech is currently disabled in Accessibility Settings.');
      return;
    }
    setSpeechNotice('Reading examination instructions aloud.');
    const narrative = formatInstructionsForSpeech(exam, exam.questions_count || 0);
    speak(narrative);
  };

  const handleStartExam = async () => {
    if (!exam || isStarting) return;
    stop();
    setIsStarting(true);
    setError(null);
    try {
      const attempt = await startOrResumeAttempt(exam.id);
      navigate(`/student/exams/${exam.id}/take`, { state: { attempt } });
    } catch (err) {
      setError(
        extractApiErrorMessage(err, 'Unable to start the examination session. Please try again.')
      );
      setIsStarting(false);
    }
  };

  if (loading) {
    return (
      <StudentLayout>
        <main id="main-content" className="flex items-center justify-center py-24">
          <Loader2 className="w-8 h-8 text-indigo-500 animate-spin" aria-label="Loading examination instructions" />
        </main>
      </StudentLayout>
    );
  }

  if (error && !exam) {
    return (
      <StudentLayout>
        <main id="main-content" className="max-w-2xl mx-auto py-12 space-y-4">
          <div role="alert" className="p-5 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-200 text-sm flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="font-bold">Unable to open examination</p>
              <p className="text-xs mt-1">{error}</p>
            </div>
          </div>
          <Link
            to="/student/dashboard"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Back to Student Dashboard</span>
          </Link>
        </main>
      </StudentLayout>
    );
  }

  return (
    <StudentLayout>
      <main id="main-content" className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to="/student/dashboard"
            className="inline-flex items-center gap-2 text-xs font-semibold text-slate-400 hover:text-white transition-colors"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Back to My Examinations</span>
          </Link>

          <VoiceControls
            isSpeaking={isSpeaking}
            isPaused={isPaused}
            speechSupported={speechSupported}
            readLabel="Hear Instructions"
            onReadAloud={handleHearInstructions}
            onPause={pause}
            onResume={resume}
            onStop={() => {
              stop();
              setSpeechNotice('Speech stopped.');
            }}
            statusText={speechNotice}
          />
        </div>

        {/* Examination Header Card */}
        <section className="rounded-3xl bg-slate-900/90 border border-slate-800 p-6 sm:p-8 shadow-xl space-y-6">
          <div className="space-y-2 border-b border-slate-800 pb-5">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/20 text-indigo-300 text-xs font-semibold">
              <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{exam.subject}</span>
            </span>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
              {exam.title}
            </h1>
            {exam.description && (
              <p className="text-sm text-slate-300 leading-relaxed max-w-3xl">
                {exam.description}
              </p>
            )}
          </div>

          {/* Key Metadata */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-4 rounded-2xl bg-slate-950/60 border border-slate-800 flex items-center gap-3">
              <Clock className="w-5 h-5 text-indigo-400 shrink-0" aria-hidden="true" />
              <div>
                <span className="text-xs text-slate-400 block">Duration</span>
                <span className="text-base font-bold text-white">{exam.duration_minutes} minutes</span>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-slate-950/60 border border-slate-800 flex items-center gap-3">
              <FileQuestion className="w-5 h-5 text-cyan-400 shrink-0" aria-hidden="true" />
              <div>
                <span className="text-xs text-slate-400 block">Questions</span>
                <span className="text-base font-bold text-white">{exam.questions_count} questions</span>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-slate-950/60 border border-slate-800 flex items-center gap-3">
              <Award className="w-5 h-5 text-amber-400 shrink-0" aria-hidden="true" />
              <div>
                <span className="text-xs text-slate-400 block">Total Marks</span>
                <span className="text-base font-bold text-white">{exam.total_marks} marks</span>
              </div>
            </div>
          </div>

          {/* General Instructions & Input Methods */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section aria-labelledby="general-instructions-title" className="p-5 rounded-2xl bg-slate-950/60 border border-slate-800 space-y-3">
              <h2 id="general-instructions-title" className="text-sm font-bold text-white uppercase tracking-wider">
                General Examination Instructions
              </h2>
              <ul className="space-y-2.5 text-xs sm:text-sm text-slate-300 leading-relaxed list-disc pl-5">
                <li>Your answers are automatically saved as drafts while you work and when switching questions.</li>
                <li>The examination timer is tracked by the server and continues if you refresh the page.</li>
                <li>You may flag questions to revisit them before final submission.</li>
                <li>Listen to your answer using <strong>Read My Answer</strong> (<kbd className="font-mono">Alt+A</kbd>) and explicitly confirm it before submitting.</li>
                <li>Final submission locks your attempt and cannot be undone.</li>
              </ul>
            </section>

            <section aria-labelledby="input-methods-title" className="p-5 rounded-2xl bg-slate-950/60 border border-slate-800 space-y-4">
              <h2 id="input-methods-title" className="text-sm font-bold text-white uppercase tracking-wider">
                Available Answer Methods &amp; Accessibility
              </h2>
              <div className="space-y-3 text-xs text-slate-300">
                <div className="flex items-start gap-2.5">
                  <Keyboard className="w-4 h-4 text-indigo-400 shrink-0 mt-0.5" aria-hidden="true" />
                  <span><strong>Keyboard Navigation:</strong> Full hotkey support (<kbd className="font-mono">Alt+R</kbd> read question, <kbd className="font-mono">Alt+E</kbd> focus editor, <kbd className="font-mono">Alt+Left/Right</kbd> switch questions).</span>
                </div>
                <div className="flex items-start gap-2.5">
                  <Mic className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" aria-hidden="true" />
                  <span><strong>Voice Answer Input:</strong> Dictate responses into the draft editor (<kbd className="font-mono">Alt+V</kbd>) where supported, then edit or confirm.</span>
                </div>
                <div className="flex items-start gap-2.5">
                  <Calculator className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                  <span><strong>Mathematical Expressions:</strong> Symbol toolbar and live preview for equations, fractions, roots, and integrals.</span>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 pt-2">
                <button
                  type="button"
                  onClick={openSettings}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 transition-colors"
                >
                  <Sliders className="w-3.5 h-3.5 text-indigo-400" aria-hidden="true" />
                  <span>Accessibility Settings</span>
                </button>
                <button
                  type="button"
                  onClick={openHelp}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 transition-colors"
                >
                  <Keyboard className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" />
                  <span>Keyboard Shortcuts</span>
                </button>
              </div>
            </section>
          </div>

          {/* Submission Rules Notice */}
          <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
            <p className="leading-relaxed">
              <strong>Important Submission Rule:</strong> Speech recognition and autosave only update your draft. Only your explicit confirmation marks an answer as confirmed, and final submission is a separate explicit step.
            </p>
          </div>

          {error && (
            <div role="alert" className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-200 text-xs">
              {error}
            </div>
          )}

          {/* Start Action */}
          <div className="pt-2 flex flex-wrap items-center justify-between gap-4">
            <Link
              to="/student/dashboard"
              className="px-5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 transition-colors"
            >
              Return to Dashboard
            </Link>

            {exam.can_start || exam.can_resume ? (
              <button
                type="button"
                onClick={handleStartExam}
                disabled={isStarting}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-sm shadow-lg shadow-indigo-600/20 transition-colors focus-visible:outline-2 focus-visible:outline-indigo-400 disabled:opacity-50"
              >
                <PlayCircle className="w-4 h-4" aria-hidden="true" />
                <span>
                  {isStarting
                    ? 'Starting Session...'
                    : exam.can_resume
                    ? 'Continue Examination'
                    : 'Start Examination'}
                </span>
              </button>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-800 text-slate-300 text-xs font-semibold">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                <span>This examination is not currently open for starting</span>
              </span>
            )}
          </div>
        </section>
      </main>
    </StudentLayout>
  );
}
