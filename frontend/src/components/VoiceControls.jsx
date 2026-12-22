import React from 'react';
import { Volume2, Play, Pause, Square, Mic } from 'lucide-react';

/**
 * Reusable accessible VoiceControls toolbar for TTS playback and optional dictation status.
 * Communicates state with both icons and explicit text (never color alone).
 */
export default function VoiceControls({
  isSpeaking = false,
  isPaused = false,
  isListening = false,
  speechSupported = true,
  readLabel = 'Read Aloud',
  onReadAloud,
  onPause,
  onResume,
  onStop,
  statusText = '',
  className = '',
}) {
  return (
    <div
      role="group"
      aria-label="Voice and audio controls"
      className={`flex flex-wrap items-center gap-2 ${className}`}
    >
      {onReadAloud && (
        <button
          type="button"
          onClick={onReadAloud}
          disabled={!speechSupported}
          aria-label={readLabel}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-indigo-500 disabled:opacity-40"
        >
          <Volume2 className="w-3.5 h-3.5 text-indigo-400" aria-hidden="true" />
          <span>{readLabel}</span>
        </button>
      )}

      {(isSpeaking || isPaused) && (
        <>
          {isPaused && onResume ? (
            <button
              type="button"
              onClick={onResume}
              aria-label="Resume reading"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium transition-colors"
            >
              <Play className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
              <span>Resume</span>
            </button>
          ) : onPause ? (
            <button
              type="button"
              onClick={onPause}
              aria-label="Pause reading"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium transition-colors"
            >
              <Pause className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
              <span>Pause</span>
            </button>
          ) : null}

          {onStop && (
            <button
              type="button"
              onClick={onStop}
              aria-label="Stop reading"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30 text-xs font-medium transition-colors"
            >
              <Square className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Stop</span>
            </button>
          )}
        </>
      )}

      {isListening && (
        <span
          role="status"
          aria-live="polite"
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs font-semibold"
        >
          <Mic className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Listening</span>
        </span>
      )}

      {statusText && (
        <span role="status" aria-live="polite" className="text-xs text-slate-400">
          {statusText}
        </span>
      )}
    </div>
  );
}
