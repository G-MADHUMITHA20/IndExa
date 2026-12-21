import React from 'react';
import {
  Volume2,
  CheckCircle2,
  Edit3,
  RotateCcw,
  FileText,
  AlertCircle,
  Clock,
  Square,
  ShieldCheck,
} from 'lucide-react';
import MathText from './MathText';

/**
 * Accessible Answer Readback & Explicit Confirmation Panel (Prompt 7)
 *
 * - Never auto-confirms on typing, voice input, autosave, navigation, or TTS completion.
 * - Requires explicit Read My Answer followed by explicit Confirm Answer.
 */
export default function AnswerReviewPanel({
  question,
  draftText = '',
  saveStatus = 'saved',
  answerMeta = {},
  hasReadCurrentRevision = false,
  isReadingAnswer = false,
  isReviewOpen = false,
  isConfirming = false,
  confirmError = '',
  isDisabled = false,
  onReadMyAnswer,
  onStopReading,
  onConfirmAnswer,
  onEditAnswer,
  onKeepAsDraft,
}) {
  const hasDraft = Boolean((draftText || '').trim());
  const isConfirmed = Boolean(answerMeta.is_confirmed);
  const revision = Number(answerMeta.revision || 0);
  const wasEditedAfterConfirm = Boolean(answerMeta.was_confirmed_before_edit && !isConfirmed);

  // Determine exact status label per Prompt 7 Section 7
  let statusLabel = 'Not answered';
  let statusStyle = 'bg-slate-900 border-slate-700 text-slate-300';
  let StatusIcon = Clock;

  if (saveStatus === 'error') {
    statusLabel = 'Saving failed';
    statusStyle = 'bg-rose-500/15 border-rose-500/40 text-rose-200';
    StatusIcon = AlertCircle;
  } else if (isReadingAnswer) {
    statusLabel = 'Reading answer';
    statusStyle = 'bg-indigo-500/15 border-indigo-500/40 text-indigo-200';
    StatusIcon = Volume2;
  } else if (isConfirmed) {
    statusLabel = 'Confirmed';
    statusStyle = 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200';
    StatusIcon = CheckCircle2;
  } else if (!hasDraft) {
    statusLabel = 'Not answered';
    statusStyle = 'bg-slate-900 border-slate-700 text-slate-300';
    StatusIcon = Clock;
  } else if (wasEditedAfterConfirm) {
    statusLabel = 'Answer edited — Confirmation required';
    statusStyle = 'bg-amber-500/15 border-amber-500/40 text-amber-200';
    StatusIcon = AlertCircle;
  } else {
    statusLabel = 'Draft saved — Not confirmed';
    statusStyle = 'bg-slate-900 border-slate-700 text-slate-200';
    StatusIcon = FileText;
  }

  const canConfirm =
    hasDraft &&
    !isConfirmed &&
    !isConfirming &&
    !isDisabled &&
    saveStatus !== 'saving' &&
    saveStatus !== 'error' &&
    hasReadCurrentRevision &&
    revision >= 1;

  // Format MCQ display text if applicable
  let reviewDisplayText = draftText;
  if (question?.question_type === 'mcq' && hasDraft && Array.isArray(question.options)) {
    const idx = question.options.findIndex((opt) => opt === draftText);
    const letters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
    if (idx >= 0) {
      reviewDisplayText = `Option ${letters[idx] || idx + 1}: ${draftText}`;
    }
  }

  return (
    <section
      aria-label="Answer readback and explicit confirmation"
      className="mt-4 rounded-2xl border border-slate-800 bg-slate-950/75 p-4 space-y-3"
    >
      {/* Header: Title & Confirmation Status Badge */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-indigo-400 shrink-0" aria-hidden="true" />
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200">
              Answer Review & Confirmation
            </h3>
            <p className="text-[11px] text-slate-400">
              Listen to your answer and explicitly confirm it before moving on.
            </p>
          </div>
        </div>

        <span
          role="status"
          aria-live="polite"
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[11px] font-semibold ${statusStyle}`}
        >
          <StatusIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{statusLabel}</span>
          {revision > 0 && <span className="opacity-75 font-mono">• rev {revision}</span>}
        </span>
      </div>

      {/* Primary Action Row */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onReadMyAnswer}
          disabled={isDisabled}
          aria-label="Read my current answer aloud (Alt + A)"
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-400 disabled:opacity-40"
        >
          <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Read My Answer</span>
          <kbd className="hidden sm:inline-block px-1 py-0.2 bg-indigo-800/70 border border-indigo-400/40 text-[10px] rounded text-indigo-100 font-mono">
            Alt+A
          </kbd>
        </button>

        {isReadingAnswer && (
          <button
            type="button"
            onClick={onStopReading}
            aria-label="Stop reading answer"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 border border-rose-500/40 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-400"
          >
            <Square className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
            <span>Stop Reading</span>
          </button>
        )}

        {!isReviewOpen && !isConfirmed && hasDraft && (
          <button
            type="button"
            onClick={onConfirmAnswer}
            disabled={!canConfirm}
            aria-label="Confirm current answer (Alt + Enter)"
            title={
              !hasReadCurrentRevision
                ? 'Click Read My Answer first before confirming'
                : 'Explicitly confirm this answer (Alt + Enter)'
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{isConfirming ? 'Confirming...' : 'Confirm Answer'}</span>
          </button>
        )}
      </div>

      {/* Hint when draft exists but hasn't been read back yet */}
      {hasDraft && !isConfirmed && !hasReadCurrentRevision && (
        <p className="text-[11px] text-slate-400">
          Press <strong>Read My Answer</strong> (or <kbd className="font-mono">Alt + A</kbd>) to review this revision before confirming.
        </p>
      )}

      {/* Student Decision Panel (Shown after Read My Answer) */}
      {isReviewOpen && (
        <div
          role="region"
          aria-label="Student confirmation decision"
          className="rounded-xl border border-indigo-500/30 bg-slate-900/90 p-3.5 space-y-3"
        >
          <div className="space-y-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-300 block">
              Current Answer Draft for Review
            </span>
            {question?.question_type === 'mathematical' && hasDraft ? (
              <div className="space-y-2 bg-slate-950/70 p-3 rounded-lg border border-slate-800">
                <MathText text={draftText} mode="expression" />
                <p className="text-[11px] font-mono text-slate-400 border-t border-slate-800 pt-1.5">
                  Expression: {draftText}
                </p>
              </div>
            ) : (
              <p className="text-xs text-slate-100 whitespace-pre-wrap leading-relaxed bg-slate-950/70 p-2.5 rounded-lg border border-slate-800">
                {hasDraft ? reviewDisplayText : 'No answer entered yet.'}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onConfirmAnswer}
              disabled={!canConfirm}
              aria-label="Confirm Answer (Alt + Enter)"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isConfirming ? 'Confirming...' : 'Confirm Answer'}</span>
              <kbd className="hidden sm:inline-block px-1 py-0.2 bg-emerald-800/70 border border-emerald-400/40 text-[10px] rounded text-emerald-100 font-mono">
                Alt+Enter
              </kbd>
            </button>

            <button
              type="button"
              onClick={onEditAnswer}
              disabled={isDisabled}
              aria-label="Edit Answer in editor"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500"
            >
              <Edit3 className="w-3.5 h-3.5 text-indigo-400" aria-hidden="true" />
              <span>Edit Answer</span>
            </button>

            <button
              type="button"
              onClick={onReadMyAnswer}
              disabled={isDisabled}
              aria-label="Read Again"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500"
            >
              <RotateCcw className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
              <span>Read Again</span>
            </button>

            <button
              type="button"
              onClick={onKeepAsDraft}
              disabled={isDisabled}
              aria-label="Keep as Draft without confirming"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500"
            >
              <span>Keep as Draft</span>
            </button>
          </div>
        </div>
      )}

      {/* Confirmed Snapshot Banner */}
      {isConfirmed && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-200 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" aria-hidden="true" />
              <span>Answer Confirmed (Exact Snapshot Saved)</span>
            </span>
            {answerMeta.confirmed_at && (
              <span className="text-[11px] text-emerald-300/80">
                {new Date(answerMeta.confirmed_at).toLocaleTimeString()}
              </span>
            )}
          </div>
          <p className="text-[11px] text-emerald-200/80">
            Editing this answer or changing your option will mark it unconfirmed and require a fresh readback and confirmation.
          </p>
        </div>
      )}

      {/* Confirmation Error Banner */}
      {confirmError && (
        <div
          role="alert"
          className="flex items-start gap-2 p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-200 text-xs"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" aria-hidden="true" />
          <span>{confirmError}</span>
        </div>
      )}
    </section>
  );
}
