import React from 'react';
import {
  Mic,
  MicOff,
  Square,
  Trash2,
  Replace,
  AlertCircle,
  CheckCircle2,
  Radio,
  ShieldCheck,
  Globe,
  Info,
} from 'lucide-react';
import { SUPPORTED_LANGUAGES } from '../services/speechRecognitionService';

/**
 * Accessible Voice-Based Answer Input Panel (Prompt 6)
 *
 * - Never auto-confirms or submits answers.
 * - Never overwrites existing draft text without explicit user action.
 * - Never uses color alone to convey recording or permission status.
 */
export default function VoiceInputPanel({
  voiceState,
  selectedEngine,
  onSelectEngine,
  selectedLanguage,
  onSelectLanguage,
  recognizedPreview,
  interimText,
  hasExistingDraft,
  isDisabled = false,
  onStartSpeaking,
  onStopSpeaking,
  onClearRecognized,
  onReplaceDraftWithRecognized,
}) {
  const {
    isListening,
    isStarting,
    permissionStatus,
    statusMessage,
    errorDetail,
    capabilities,
  } = voiceState;

  const availableEngines = capabilities?.availableEngines || [];
  const hasAnyEngine = availableEngines.length > 0;
  const activeEngineMeta = availableEngines.find((e) => e.id === selectedEngine) || availableEngines[0] || null;

  const engineLanguages =
    activeEngineMeta?.id === 'vosk'
      ? (activeEngineMeta.languages || ['en-US']).map((code) => {
          const match = SUPPORTED_LANGUAGES.find((l) => l.code === code);
          return match || { code, label: code };
        })
      : SUPPORTED_LANGUAGES;

  const permissionLabelMap = {
    unknown: 'Permission: Will prompt on start',
    prompt: 'Permission: Prompt required',
    granted: 'Microphone: Permitted',
    denied: 'Microphone: Access denied',
    unavailable: 'Microphone: Unavailable',
  };

  const permissionLabel = permissionLabelMap[permissionStatus] || 'Permission: Unknown';
  const hasSessionSpeech = Boolean((recognizedPreview || '').trim());

  return (
    <section
      aria-label="Voice answer input controls"
      className="mt-4 rounded-2xl border border-slate-800 bg-slate-950/70 p-4 space-y-3"
    >
      {/* Header Row: Title, Recording Status, Permission Status */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div
            className={`p-1.5 rounded-lg border ${
              isListening
                ? 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                : 'bg-indigo-500/10 border-indigo-500/30 text-indigo-300'
            }`}
          >
            {isListening ? (
              <Radio className="w-4 h-4 animate-pulse" aria-hidden="true" />
            ) : (
              <Mic className="w-4 h-4" aria-hidden="true" />
            )}
          </div>
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200">
              Voice Answer Input
            </h3>
            <p className="text-[11px] text-slate-400">
              Speak naturally to draft your answer. You can edit with your keyboard anytime.
            </p>
          </div>
        </div>

        {/* Status Badges (Icon + Text, never color alone) */}
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span
            role="status"
            aria-live="polite"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border font-semibold ${
              isListening
                ? 'bg-rose-500/15 border-rose-500/40 text-rose-200'
                : errorDetail
                ? 'bg-amber-500/15 border-amber-500/40 text-amber-200'
                : 'bg-slate-900 border-slate-700 text-slate-300'
            }`}
          >
            {isListening ? (
              <Radio className="w-3 h-3 text-rose-400" aria-hidden="true" />
            ) : errorDetail ? (
              <AlertCircle className="w-3 h-3 text-amber-400" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="w-3 h-3 text-emerald-400" aria-hidden="true" />
            )}
            <span>Status: {statusMessage}</span>
          </span>

          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-slate-800 bg-slate-900 text-slate-300 font-medium">
            {permissionStatus === 'denied' || permissionStatus === 'unavailable' ? (
              <MicOff className="w-3 h-3 text-amber-400" aria-hidden="true" />
            ) : (
              <ShieldCheck className="w-3 h-3 text-indigo-400" aria-hidden="true" />
            )}
            <span>{permissionLabel}</span>
          </span>
        </div>
      </div>

      {/* Engine & Language Controls */}
      <div className="flex flex-wrap items-center gap-3 pt-1">
        {hasAnyEngine ? (
          <>
            {availableEngines.length > 1 ? (
              <div className="flex items-center gap-2">
                <label
                  htmlFor="voice-engine-select"
                  className="text-[11px] font-semibold text-slate-400"
                >
                  Engine:
                </label>
                <select
                  id="voice-engine-select"
                  value={selectedEngine || ''}
                  onChange={(e) => onSelectEngine(e.target.value)}
                  disabled={isListening || isStarting || isDisabled}
                  className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-50"
                >
                  {availableEngines.map((eng) => (
                    <option key={eng.id} value={eng.id}>
                      {eng.label}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="text-[11px] text-slate-300 bg-slate-900 border border-slate-800 px-2.5 py-1 rounded-lg">
                Engine: <span className="font-semibold text-indigo-300">{activeEngineMeta?.label}</span>
              </div>
            )}

            <div className="flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
              <label
                htmlFor="voice-language-select"
                className="text-[11px] font-semibold text-slate-400"
              >
                Language:
              </label>
              <select
                id="voice-language-select"
                value={selectedLanguage}
                onChange={(e) => onSelectLanguage(e.target.value)}
                disabled={isListening || isStarting || isDisabled}
                className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-50"
              >
                {engineLanguages.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.label} ({lang.code})
                  </option>
                ))}
              </select>
            </div>
          </>
        ) : (
          <div
            role="alert"
            className="w-full flex items-start gap-2 p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" aria-hidden="true" />
            <div>
              <p className="font-semibold">Recognition unavailable.</p>
              <p className="text-[11px] text-amber-200/80 mt-0.5">
                Neither local Vosk nor browser speech recognition is available in this environment. Please use keyboard input above.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Action Buttons */}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        {!isListening ? (
          <button
            type="button"
            onClick={onStartSpeaking}
            disabled={!hasAnyEngine || isStarting || isDisabled}
            aria-label={
              hasExistingDraft || hasSessionSpeech
                ? 'Continue speaking to append to answer (Alt + V)'
                : 'Start speaking to dictate answer (Alt + V)'
            }
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-400 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Mic className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              {isStarting
                ? 'Starting Microphone...'
                : hasExistingDraft || hasSessionSpeech
                ? 'Continue Speaking'
                : 'Start Speaking'}
            </span>
            <kbd className="hidden sm:inline-block px-1 py-0.2 bg-indigo-800/70 border border-indigo-400/40 text-[10px] rounded text-indigo-100 font-mono">
              Alt+V
            </kbd>
          </button>
        ) : (
          <button
            type="button"
            onClick={onStopSpeaking}
            aria-label="Stop speaking immediately (Alt + V)"
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-semibold text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-400"
          >
            <Square className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
            <span>Stop Speaking</span>
            <kbd className="hidden sm:inline-block px-1 py-0.2 bg-rose-800/70 border border-rose-400/40 text-[10px] rounded text-rose-100 font-mono">
              Alt+V
            </kbd>
          </button>
        )}

        {hasSessionSpeech && (
          <>
            <button
              type="button"
              onClick={onClearRecognized}
              disabled={isDisabled}
              aria-label="Clear recognized text preview"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 disabled:opacity-40"
            >
              <Trash2 className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
              <span>Clear Recognized</span>
            </button>

            {hasExistingDraft && (
              <button
                type="button"
                onClick={onReplaceDraftWithRecognized}
                disabled={isDisabled || isListening}
                aria-label="Replace current answer draft with recognized speech only"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 text-amber-200 border border-amber-500/30 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 disabled:opacity-40"
              >
                <Replace className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                <span>Replace Draft</span>
              </button>
            )}
          </>
        )}
      </div>

      {/* Error Message Banner */}
      {errorDetail && (
        <div
          role="alert"
          className="flex items-start gap-2 p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-200 text-xs"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" aria-hidden="true" />
          <span>{errorDetail} You can continue typing your answer using the keyboard.</span>
        </div>
      )}

      {/* Recognized Text Preview */}
      {(hasSessionSpeech || interimText) && (
        <div
          aria-label="Recognized speech preview"
          className="rounded-xl bg-slate-900/90 border border-slate-800 p-3 space-y-1"
        >
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span className="font-semibold uppercase tracking-wider">Recognized Speech Preview</span>
            <span>Appended as unconfirmed draft</span>
          </div>
          <p className="text-xs text-slate-200 leading-relaxed whitespace-pre-wrap">
            {recognizedPreview}
            {interimText ? (
              <span className="text-indigo-300 italic">
                {recognizedPreview ? ' ' : ''}
                {interimText}
              </span>
            ) : null}
          </p>
        </div>
      )}

      {/* Privacy & Engine Status Note */}
      {activeEngineMeta && (
        <div className="flex items-start gap-1.5 text-[11px] text-slate-400 pt-0.5">
          <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-slate-500" aria-hidden="true" />
          <div>
            <span>{activeEngineMeta.processingNote}</span>
            {capabilities?.voskStatus && !capabilities.voskStatus.vosk_available && (
              <span className="block text-slate-500 mt-0.5">
                Local Vosk status: {capabilities.voskStatus.status_reason}
              </span>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
