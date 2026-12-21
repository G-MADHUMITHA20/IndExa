import React, { useMemo } from 'react';
import { AlertCircle } from 'lucide-react';
import {
  renderLatexToHtml,
  parseMixedTextWithMath,
  latexToSpokenText,
  formatMathMixedForSpeech,
} from '../services/mathService';

/**
 * Safe Mathematical Expression Renderer using KaTeX (Prompt 8)
 *
 * - mode="mixed": renders ordinary text with inline ($...$, \(...\)) and block ($$...$$, \[...\]) math.
 * - mode="expression": renders a pure LaTeX expression (student math answer preview).
 */
export default function MathText({
  text = '',
  mode = 'mixed',
  className = '',
  showError = true,
}) {
  const renderedExpression = useMemo(() => {
    if (mode !== 'expression') return null;
    return renderLatexToHtml(text, { displayMode: true });
  }, [text, mode]);

  const mixedSegments = useMemo(() => {
    if (mode !== 'mixed') return [];
    return parseMixedTextWithMath(text);
  }, [text, mode]);

  const ariaLabel = useMemo(() => {
    if (!text || !text.trim()) return undefined;
    if (mode === 'expression') {
      return latexToSpokenText(text).text || text;
    }
    return formatMathMixedForSpeech(text).text || text;
  }, [text, mode]);

  if (!text || !text.trim()) {
    return null;
  }

  if (mode === 'expression') {
    if (!renderedExpression.isValid) {
      return showError ? (
        <div
          role="alert"
          className="flex items-start gap-2 p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" aria-hidden="true" />
          <div>
            <p className="font-semibold">Unable to render mathematical expression</p>
            <p className="text-[11px] text-amber-200/80 mt-0.5">
              {renderedExpression.error}
            </p>
          </div>
        </div>
      ) : (
        <span className={`font-mono text-xs text-slate-300 ${className}`}>{text}</span>
      );
    }

    return (
      <div
        aria-label={ariaLabel}
        className={`overflow-x-auto py-1 text-slate-100 ${className}`}
        dangerouslySetInnerHTML={{ __html: renderedExpression.html }}
      />
    );
  }

  return (
    <div aria-label={ariaLabel} className={`whitespace-pre-line leading-relaxed ${className}`}>
      {mixedSegments.map((seg, idx) => {
        if (seg.type === 'text') {
          return <React.Fragment key={idx}>{seg.content}</React.Fragment>;
        }
        const res = renderLatexToHtml(seg.content, { displayMode: seg.displayMode });
        if (!res.isValid) {
          return (
            <span
              key={idx}
              title={res.error}
              className="px-1.5 py-0.5 rounded bg-amber-500/10 border border-amber-500/30 font-mono text-xs text-amber-200"
            >
              {seg.raw}
            </span>
          );
        }
        return seg.displayMode ? (
          <div
            key={idx}
            className="my-2 overflow-x-auto"
            dangerouslySetInnerHTML={{ __html: res.html }}
          />
        ) : (
          <span
            key={idx}
            className="inline-block align-middle mx-0.5"
            dangerouslySetInnerHTML={{ __html: res.html }}
          />
        );
      })}
    </div>
  );
}
