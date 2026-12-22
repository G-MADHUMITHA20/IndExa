import React, { useState, useEffect, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  FileText,
  Clock,
  Award,
  User,
  AlertCircle,
  Save,
  Loader2,
} from 'lucide-react';
import {
  getTeacherSubmissionDetail,
  evaluateSubmissionAnswer,
  updateSubmissionReviewStatus,
  extractApiErrorMessage,
} from '../services/api';
import TeacherLayout from '../components/TeacherLayout';
import MathText from '../components/MathText';
import useSpeechSynthesis from '../hooks/useSpeechSynthesis';
import VoiceControls from '../components/VoiceControls';
import { formatAnswerForSpeech } from '../services/speechService';

const REVIEW_STATUS_OPTIONS = [
  { value: 'pending_review', label: 'Pending Review' },
  { value: 'in_review', label: 'In Review' },
  { value: 'reviewed', label: 'Reviewed' },
];

export default function TeacherSubmissionReviewPage() {
  const { attemptId } = useParams();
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
  const [readingQuestionId, setReadingQuestionId] = useState(null);

  const [submission, setSubmission] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Per-question draft evaluation state: { [question_id]: { marks: string, feedback: string } }
  const [evalInputs, setEvalInputs] = useState({});
  const [savingQuestionId, setSavingQuestionId] = useState(null);
  const [evalMessages, setEvalMessages] = useState({}); // { [question_id]: { type: 'success'|'error', text: string } }
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');

  const loadSubmission = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getTeacherSubmissionDetail(attemptId);
      setSubmission(data);
      const initialInputs = {};
      (data.questions || []).forEach((q) => {
        initialInputs[q.question_id] = {
          marks: q.awarded_marks !== null && q.awarded_marks !== undefined ? String(q.awarded_marks) : '',
          feedback: q.teacher_feedback || '',
        };
      });
      setEvalInputs(initialInputs);
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Unable to load student submission. Please try again.'));
    } finally {
      setLoading(false);
    }
  }, [attemptId]);

  useEffect(() => {
    loadSubmission();
  }, [loadSubmission]);

  const handleEvaluationChange = (questionId, field, value) => {
    setEvalInputs((prev) => ({
      ...prev,
      [questionId]: {
        ...(prev[questionId] || { marks: '', feedback: '' }),
        [field]: value,
      },
    }));
    setEvalMessages((prev) => {
      const next = { ...prev };
      delete next[questionId];
      return next;
    });
  };

  const handleSaveEvaluation = async (q) => {
    const qId = q.question_id;
    const entry = evalInputs[qId] || { marks: '', feedback: '' };
    const parsedMarks = Number(entry.marks);

    if (entry.marks === '' || Number.isNaN(parsedMarks)) {
      setEvalMessages((prev) => ({
        ...prev,
        [qId]: { type: 'error', text: 'Please enter a valid numeric mark.' },
      }));
      return;
    }

    if (parsedMarks < 0 || parsedMarks > q.marks) {
      setEvalMessages((prev) => ({
        ...prev,
        [qId]: {
          type: 'error',
          text: `Marks must be between 0 and ${q.marks}.`,
        },
      }));
      return;
    }

    setSavingQuestionId(qId);
    try {
      const updatedItem = await evaluateSubmissionAnswer(
        attemptId,
        qId,
        parsedMarks,
        entry.feedback || ''
      );
      setSubmission((prev) => {
        if (!prev) return prev;
        const updatedQuestions = prev.questions.map((item) =>
          item.question_id === qId ? updatedItem : item
        );
        const newAwardedTotal = updatedQuestions.reduce(
          (sum, item) => sum + (item.awarded_marks != null ? Number(item.awarded_marks) : 0),
          0
        );
        return {
          ...prev,
          review_status: prev.review_status === 'pending_review' ? 'in_review' : prev.review_status,
          awarded_total_marks: newAwardedTotal,
          questions: updatedQuestions,
        };
      });
      setEvalMessages((prev) => ({
        ...prev,
        [qId]: { type: 'success', text: 'Evaluation saved.' },
      }));
    } catch (err) {
      setEvalMessages((prev) => ({
        ...prev,
        [qId]: {
          type: 'error',
          text: extractApiErrorMessage(err, 'Unable to save evaluation. Please try again.'),
        },
      }));
    } finally {
      setSavingQuestionId(null);
    }
  };

  const handleReviewStatusChange = async (newStatus) => {
    setUpdatingStatus(true);
    setStatusMessage('');
    try {
      const updated = await updateSubmissionReviewStatus(attemptId, newStatus);
      setSubmission((prev) => (prev ? { ...prev, review_status: updated.review_status } : prev));
      setStatusMessage('Review status updated.');
    } catch (err) {
      setStatusMessage(
        extractApiErrorMessage(err, 'Unable to update review status. Please try again.')
      );
    } finally {
      setUpdatingStatus(false);
    }
  };

  if (loading) {
    return (
      <TeacherLayout>
        <main id="main-content" className="flex items-center justify-center py-24">
          <Loader2 className="w-8 h-8 text-indigo-500 animate-spin" aria-label="Loading submission" />
        </main>
      </TeacherLayout>
    );
  }

  if (error || !submission) {
    return (
      <TeacherLayout>
        <main id="main-content" className="max-w-3xl mx-auto py-12 space-y-4">
          <div role="alert" className="p-5 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-200 text-sm flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="font-bold">Unable to open submission</p>
              <p className="text-xs mt-1">{error}</p>
            </div>
          </div>
          <Link
            to="/teacher/dashboard"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Back to Teacher Dashboard</span>
          </Link>
        </main>
      </TeacherLayout>
    );
  }

  return (
    <TeacherLayout>
      <main id="main-content" className="space-y-6">
        {/* Back Link */}
        <div>
          <Link
            to="/teacher/dashboard"
            className="inline-flex items-center gap-2 text-xs font-semibold text-slate-400 hover:text-white transition-colors"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Back to Dashboard & Submissions</span>
          </Link>
        </div>

        {/* Submission Header Card */}
        <section className="rounded-3xl bg-slate-900/85 border border-slate-800 p-6 sm:p-8 shadow-xl space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <span className="text-xs font-bold uppercase tracking-wider text-purple-400">
                Manual Answer Evaluation
              </span>
              <h1 className="text-2xl font-extrabold text-white">{submission.exam_title}</h1>
              <p className="text-xs text-slate-400">{submission.exam_subject}</p>
            </div>

            {/* Review Status Selector */}
            <div className="flex flex-col items-end gap-1.5">
              <label htmlFor="review-status-select" className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Overall Review Status
              </label>
              <select
                id="review-status-select"
                value={submission.review_status}
                onChange={(e) => handleReviewStatusChange(e.target.value)}
                disabled={updatingStatus}
                className="px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs font-semibold text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                {REVIEW_STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              {statusMessage && (
                <span aria-live="polite" className="text-[11px] text-indigo-300">
                  {statusMessage}
                </span>
              )}
            </div>
          </div>

          {/* Student & Submission Metadata */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-slate-800 text-xs">
            <div className="flex items-center gap-2.5">
              <User className="w-4 h-4 text-indigo-400 shrink-0" aria-hidden="true" />
              <div>
                <span className="text-slate-400 block">Student</span>
                <span className="font-semibold text-white">{submission.student_name}</span>
                {submission.student_email && (
                  <span className="text-slate-400 block text-[11px]">{submission.student_email}</span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <Clock className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
              <div>
                <span className="text-slate-400 block">Submitted At</span>
                <span className="font-mono text-slate-200">
                  {submission.submitted_at
                    ? new Date(submission.submitted_at).toLocaleString()
                    : '—'}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <Award className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
              <div>
                <span className="text-slate-400 block">Awarded Marks Total</span>
                <span className="font-mono font-bold text-amber-300 text-sm">
                  {submission.awarded_total_marks} / {submission.total_marks}
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Questions & Manual Evaluation List */}
        <section aria-label="Submitted answers for evaluation" className="space-y-5">
          {submission.questions.map((q, idx) => {
            const hasAnswer = Boolean(q.draft_response && q.draft_response.trim());
            const entry = evalInputs[q.question_id] || { marks: '', feedback: '' };
            const msg = evalMessages[q.question_id];

            let mcqDisplay = q.draft_response;
            if (q.question_type === 'mcq' && hasAnswer && Array.isArray(q.options)) {
              const optIdx = q.options.findIndex((o) => o === q.draft_response);
              const letters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
              if (optIdx >= 0) {
                mcqDisplay = `Option ${letters[optIdx] || optIdx + 1}: ${q.draft_response}`;
              }
            }

            return (
              <article
                key={q.question_id}
                className="rounded-3xl bg-slate-900/80 border border-slate-800 p-6 space-y-4 shadow-lg"
              >
                {/* Question Header */}
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-1 rounded-lg bg-indigo-500/10 border border-indigo-500/20 text-indigo-300 font-bold text-xs">
                      Question {idx + 1}
                    </span>
                    <span className="text-xs uppercase tracking-wider text-slate-400 font-semibold">
                      {q.question_type.replace('_', ' ')}
                    </span>
                    <span className="text-xs font-mono text-amber-300 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20">
                      Max Marks: {q.marks}
                    </span>
                  </div>

                  {q.is_confirmed ? (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-semibold">
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Confirmed by Student</span>
                    </span>
                  ) : hasAnswer ? (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs font-semibold">
                      <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Unconfirmed Draft</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-800 border border-slate-700 text-slate-400 text-xs font-semibold">
                      <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Not Answered</span>
                    </span>
                  )}
                </div>

                {/* Question Prompt */}
                <div className="text-sm sm:text-base font-medium text-slate-100">
                  <MathText text={q.question_text} mode="mixed" />
                </div>

                {/* Student Submitted Answer */}
                <div className="rounded-2xl bg-slate-950/80 border border-slate-800 p-4 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span className="font-bold uppercase tracking-wider">
                      {q.is_confirmed ? 'Confirmed Student Answer' : 'Student Draft Response'}
                    </span>
                    <span className="font-mono">Input: {q.input_method}</span>
                  </div>

                  {!hasAnswer ? (
                    <p className="text-xs text-slate-500 italic">No answer submitted for this question.</p>
                  ) : q.question_type === 'mathematical' ? (
                    <div className="space-y-2">
                      <MathText
                        text={q.is_confirmed && q.confirmed_response ? q.confirmed_response : q.draft_response}
                        mode="expression"
                      />
                      <p className="text-[11px] font-mono text-slate-400 border-t border-slate-800 pt-1.5">
                        Expression: {q.is_confirmed && q.confirmed_response ? q.confirmed_response : q.draft_response}
                      </p>
                    </div>
                  ) : q.question_type === 'mcq' ? (
                    <p className="text-sm text-white font-medium">{mcqDisplay}</p>
                  ) : (
                    <p className="text-sm text-slate-100 whitespace-pre-wrap leading-relaxed">
                      {q.is_confirmed && q.confirmed_response ? q.confirmed_response : q.draft_response}
                    </p>
                  )}
                  {hasAnswer && speechSupported && speechEnabled && (
                    <div className="pt-2">
                      <VoiceControls
                        isSpeaking={isSpeaking && readingQuestionId === q.question_id}
                        isPaused={isPaused && readingQuestionId === q.question_id}
                        speechSupported={speechSupported}
                        readLabel="Listen to Response"
                        onReadAloud={() => {
                          const rawResp =
                            q.is_confirmed && q.confirmed_response
                              ? q.confirmed_response
                              : q.draft_response;
                          setReadingQuestionId(q.question_id);
                          speak(formatAnswerForSpeech(rawResp, q.question_type), {
                            onEnd: () => setReadingQuestionId(null),
                            onError: () => setReadingQuestionId(null),
                          });
                        }}
                        onPause={pause}
                        onResume={resume}
                        onStop={() => {
                          stop();
                          setReadingQuestionId(null);
                        }}
                      />
                    </div>
                  )}
                </div>

                {/* Manual Teacher Evaluation Form */}
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 pt-2 items-end">
                  <div>
                    <label
                      htmlFor={`marks-${q.question_id}`}
                      className="block text-xs font-semibold text-slate-300 mb-1.5"
                    >
                      Marks Awarded (0 – {q.marks})
                    </label>
                    <input
                      id={`marks-${q.question_id}`}
                      type="number"
                      min="0"
                      max={q.marks}
                      step="0.5"
                      value={entry.marks}
                      onChange={(e) => handleEvaluationChange(q.question_id, 'marks', e.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label
                      htmlFor={`feedback-${q.question_id}`}
                      className="block text-xs font-semibold text-slate-300 mb-1.5"
                    >
                      Teacher Feedback (Optional)
                    </label>
                    <input
                      id={`feedback-${q.question_id}`}
                      type="text"
                      value={entry.feedback}
                      onChange={(e) => handleEvaluationChange(q.question_id, 'feedback', e.target.value)}
                      placeholder="Add constructive feedback for the student..."
                      className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>

                  <div>
                    <button
                      type="button"
                      onClick={() => handleSaveEvaluation(q)}
                      disabled={savingQuestionId === q.question_id}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-indigo-400 disabled:opacity-50"
                    >
                      {savingQuestionId === q.question_id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Save className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>Save Evaluation</span>
                    </button>
                  </div>
                </div>

                {msg && (
                  <div
                    role="status"
                    aria-live="polite"
                    className={`text-xs font-medium px-3 py-2 rounded-xl border ${
                      msg.type === 'error'
                        ? 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                        : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                    }`}
                  >
                    {msg.text}
                  </div>
                )}
              </article>
            );
          })}
        </section>
      </main>
    </TeacherLayout>
  );
}
