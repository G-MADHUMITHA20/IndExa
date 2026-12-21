import React from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  Clock,
  FileText,
  ArrowLeft,
  Send,
  Edit3,
} from 'lucide-react';
import MathText from './MathText';

/**
 * Dedicated "Review Your Exam" screen before final submission (Prompt 9).
 * Clearly separates Confirmed answers from Unconfirmed drafts and allows
 * returning to any question while the attempt is active.
 */
export default function ExamReviewScreen({
  examTitle = 'Examination',
  questions = [],
  answers = {},
  answerMeta = {},
  isSubmitting = false,
  onReturnToQuestion,
  onBackToExam,
  onProceedToSubmitModal,
}) {
  const totalQuestions = questions.length;
  let answeredCount = 0;
  let confirmedCount = 0;
  let unconfirmedDraftCount = 0;

  questions.forEach((q) => {
    const draft = answers[q.id] || '';
    const hasAnswer = typeof draft === 'string' && draft.trim().length > 0;
    const isConfirmed = Boolean(answerMeta[q.id]?.is_confirmed);
    if (hasAnswer) {
      answeredCount += 1;
      if (isConfirmed) {
        confirmedCount += 1;
      } else {
        unconfirmedDraftCount += 1;
      }
    }
  });

  const unansweredCount = Math.max(0, totalQuestions - answeredCount);
  const needsReviewCount = unconfirmedDraftCount + unansweredCount;

  return (
    <main id="main-content" className="flex-1 max-w-5xl mx-auto w-full px-4 sm:px-6 py-8 space-y-6">
      <div className="rounded-3xl bg-slate-900/90 border border-slate-800 p-6 sm:p-8 shadow-xl space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-800">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-indigo-400">
              Pre-Submission Review
            </span>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white mt-1">
              Review Your Exam
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 mt-1">
              {examTitle} — Inspect your confirmed answers and unconfirmed drafts before final submission.
            </p>
          </div>

          <button
            type="button"
            onClick={onBackToExam}
            disabled={isSubmitting}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 transition-colors focus-visible:outline-2 focus-visible:outline-indigo-500"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Back to Exam</span>
          </button>
        </div>

        {/* Summary Counters */}
        <section aria-label="Exam review summary counts" className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="p-3.5 rounded-2xl bg-slate-950/70 border border-slate-800">
            <span className="text-[11px] text-slate-400 block">Total Questions</span>
            <span className="text-xl font-extrabold text-white">{totalQuestions}</span>
          </div>
          <div className="p-3.5 rounded-2xl bg-slate-950/70 border border-slate-800">
            <span className="text-[11px] text-slate-400 block">Answered</span>
            <span className="text-xl font-extrabold text-indigo-400">{answeredCount}</span>
          </div>
          <div className="p-3.5 rounded-2xl bg-slate-950/70 border border-slate-800">
            <span className="text-[11px] text-slate-400 block">Unanswered</span>
            <span className="text-xl font-extrabold text-slate-300">{unansweredCount}</span>
          </div>
          <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30">
            <span className="text-[11px] text-emerald-300 block">Confirmed</span>
            <span className="text-xl font-extrabold text-emerald-400">{confirmedCount}</span>
          </div>
          <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30">
            <span className="text-[11px] text-amber-300 block">Unconfirmed Drafts</span>
            <span className="text-xl font-extrabold text-amber-400">{unconfirmedDraftCount}</span>
          </div>
          <div className="p-3.5 rounded-2xl bg-slate-950/70 border border-slate-800">
            <span className="text-[11px] text-slate-400 block">Requires Review</span>
            <span className="text-xl font-extrabold text-amber-300">{needsReviewCount}</span>
          </div>
        </section>

        {/* Unconfirmed Drafts Warning */}
        {unconfirmedDraftCount > 0 && (
          <div
            role="alert"
            className="flex items-start gap-3 p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs sm:text-sm"
          >
            <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-bold">
                You have {unconfirmedDraftCount} unconfirmed draft{unconfirmedDraftCount > 1 ? 's' : ''}.
              </p>
              <p className="text-xs text-amber-200/85 leading-relaxed">
                Autosaved drafts have not completed the Read My Answer and Confirm Answer process.
                You may return to each question to confirm them, or proceed knowing they will remain marked as unconfirmed drafts.
              </p>
            </div>
          </div>
        )}

        {/* Per-Question Review List */}
        <section aria-label="Questions and saved answers" className="space-y-4">
          {questions.map((q, idx) => {
            const draft = answers[q.id] || '';
            const hasAnswer = typeof draft === 'string' && draft.trim().length > 0;
            const meta = answerMeta[q.id] || {};
            const isConfirmed = Boolean(meta.is_confirmed);

            let mcqDisplay = draft;
            if (q.question_type === 'mcq' && hasAnswer && Array.isArray(q.options)) {
              const optIdx = q.options.findIndex((o) => o === draft);
              const letters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
              if (optIdx >= 0) {
                mcqDisplay = `Option ${letters[optIdx] || optIdx + 1}: ${draft}`;
              }
            }

            return (
              <div
                key={q.id}
                className="rounded-2xl bg-slate-950/75 border border-slate-800 p-4 sm:p-5 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-lg bg-indigo-500/10 border border-indigo-500/20 text-indigo-300 font-bold text-xs">
                      Question {idx + 1}
                    </span>
                    <span className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
                      {q.question_type.replace('_', ' ')}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {isConfirmed ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[11px] font-semibold">
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Confirmed</span>
                      </span>
                    ) : hasAnswer ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[11px] font-semibold">
                        <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Draft Saved — Not Confirmed</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-800 border border-slate-700 text-slate-400 text-[11px] font-semibold">
                        <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Not Answered</span>
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={() => onReturnToQuestion(idx)}
                      disabled={isSubmitting}
                      className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-indigo-500"
                    >
                      <Edit3 className="w-3 h-3 text-indigo-400" aria-hidden="true" />
                      <span>{hasAnswer && !isConfirmed ? 'Return & Confirm' : 'Edit'}</span>
                    </button>
                  </div>
                </div>

                {/* Question Prompt */}
                <div className="text-sm text-slate-200 font-medium">
                  <MathText text={q.question_text} mode="mixed" />
                </div>

                {/* Saved Answer Preview */}
                <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-3 text-xs">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                    {isConfirmed ? 'Confirmed Answer' : 'Current Saved Draft'}
                  </span>
                  {!hasAnswer ? (
                    <span className="text-slate-500 italic">No answer entered.</span>
                  ) : q.question_type === 'mathematical' ? (
                    <div className="space-y-1.5">
                      <MathText text={draft} mode="expression" />
                      <p className="text-[11px] font-mono text-slate-400">Expression: {draft}</p>
                    </div>
                  ) : q.question_type === 'mcq' ? (
                    <span className="text-slate-100 font-medium">{mcqDisplay}</span>
                  ) : (
                    <p className="text-slate-100 whitespace-pre-wrap leading-relaxed">{draft}</p>
                  )}
                </div>
              </div>
            );
          })}
        </section>

        {/* Bottom Actions */}
        <div className="pt-4 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBackToExam}
            disabled={isSubmitting}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 transition-colors focus-visible:outline-2 focus-visible:outline-indigo-500"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Go Back to Questions</span>
          </button>

          <button
            type="button"
            onClick={onProceedToSubmitModal}
            disabled={isSubmitting}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-lg shadow-emerald-600/20 transition-all focus-visible:outline-2 focus-visible:outline-emerald-400"
          >
            <Send className="w-4 h-4" aria-hidden="true" />
            <span>Proceed to Final Submission</span>
          </button>
        </div>
      </div>
    </main>
  );
}
