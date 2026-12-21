import React, { useRef } from 'react';
import { Trash2, Eye } from 'lucide-react';
import MathText from './MathText';

const MATH_TOOLBAR_ITEMS = [
  { label: 'a/b', snippet: '\\frac{a}{b}', title: 'Insert fraction (\\frac{a}{b})' },
  { label: 'x²', snippet: '^{2}', title: 'Insert squared power (^{2})' },
  { label: 'xⁿ', snippet: '^{n}', title: 'Insert power (^{n})' },
  { label: 'xᵢ', snippet: '_{i}', title: 'Insert subscript (_{i})' },
  { label: '√x', snippet: '\\sqrt{x}', title: 'Insert square root (\\sqrt{x})' },
  { label: '( )', snippet: '\\left(  \\right)', title: 'Insert parentheses' },
  { label: '[ ]', snippet: '\\left[  \\right]', title: 'Insert brackets' },
  { label: '+', snippet: ' + ', title: 'Insert addition (+)' },
  { label: '−', snippet: ' - ', title: 'Insert subtraction (-)' },
  { label: '×', snippet: ' \\times ', title: 'Insert multiplication (\\times)' },
  { label: '÷', snippet: ' \\div ', title: 'Insert division (\\div)' },
  { label: '±', snippet: ' \\pm ', title: 'Insert plus-minus (\\pm)' },
  { label: '=', snippet: ' = ', title: 'Insert equals (=)' },
  { label: '≠', snippet: ' \\neq ', title: 'Insert not equal (\\neq)' },
  { label: '≤', snippet: ' \\leq ', title: 'Insert less than or equal (\\leq)' },
  { label: '≥', snippet: ' \\geq ', title: 'Insert greater than or equal (\\geq)' },
  { label: '∑', snippet: '\\sum_{i=1}^{n} ', title: 'Insert summation (\\sum)' },
  { label: '∫', snippet: '\\int_{a}^{b} ', title: 'Insert integral (\\int)' },
  { label: '∞', snippet: '\\infty', title: 'Insert infinity (\\infty)' },
  { label: 'α', snippet: '\\alpha', title: 'Insert alpha (\\alpha)' },
  { label: 'β', snippet: '\\beta', title: 'Insert beta (\\beta)' },
  { label: 'θ', snippet: '\\theta', title: 'Insert theta (\\theta)' },
  { label: 'π', snippet: '\\pi', title: 'Insert pi (\\pi)' },
  { label: 'Δ', snippet: '\\Delta', title: 'Insert Delta (\\Delta)' },
  {
    label: 'Matrix',
    snippet: '\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}',
    title: 'Insert 2x2 matrix',
  },
];

/**
 * Accessible Mathematical Expression Answer Editor (Prompt 8)
 *
 * Stores exact LaTeX notation as plain text without auto-evaluating or modifying it.
 */
export default function MathAnswerEditor({
  questionId,
  value = '',
  onChange,
  disabled = false,
}) {
  const textareaRef = useRef(null);

  const insertSnippet = (snippet) => {
    if (disabled) return;
    const el = textareaRef.current;
    if (!el) {
      onChange(`${value}${snippet}`);
      return;
    }
    const start = typeof el.selectionStart === 'number' ? el.selectionStart : value.length;
    const end = typeof el.selectionEnd === 'number' ? el.selectionEnd : value.length;
    const nextValue = value.slice(0, start) + snippet + value.slice(end);
    onChange(nextValue);

    requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        const cursorPos = start + snippet.length;
        textareaRef.current.setSelectionRange(cursorPos, cursorPos);
      }
    });
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor={`answer-${questionId}`}
          className="block text-xs font-semibold text-slate-400 uppercase tracking-wider"
        >
          Mathematical Answer (Expression Notation):
        </label>
        {value && (
          <button
            type="button"
            onClick={() => onChange('')}
            disabled={disabled}
            aria-label="Clear mathematical expression"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 text-[11px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-indigo-500 disabled:opacity-40"
          >
            <Trash2 className="w-3 h-3 text-slate-400" aria-hidden="true" />
            <span>Clear</span>
          </button>
        )}
      </div>

      {/* Responsive Symbol & Structure Toolbar */}
      <div
        role="toolbar"
        aria-label="Mathematical symbols and structures"
        className="flex flex-wrap gap-1.5 p-2.5 rounded-2xl bg-slate-950/90 border border-slate-800"
      >
        {MATH_TOOLBAR_ITEMS.map((item) => (
          <button
            key={item.label}
            type="button"
            onClick={() => insertSnippet(item.snippet)}
            disabled={disabled}
            title={item.title}
            aria-label={item.title}
            className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-indigo-600/25 hover:border-indigo-500/50 text-slate-200 border border-slate-700/80 text-xs font-mono font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-indigo-400 disabled:opacity-40"
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Raw LaTeX Textarea */}
      <textarea
        ref={textareaRef}
        id={`answer-${questionId}`}
        rows={4}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Enter mathematical notation (e.g., \frac{a+b}{c}, \sqrt{x}, x^2 + y^2, \sum_{i=1}^{n} i)..."
        aria-describedby={`math-help-${questionId}`}
        className="w-full p-4 rounded-2xl bg-slate-950/80 border border-slate-800 text-slate-200 font-mono text-sm placeholder-slate-500 leading-relaxed focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 resize-y disabled:opacity-50"
      />
      <div id={`math-help-${questionId}`} className="flex justify-between text-xs text-slate-500 px-1">
        <span>Exact mathematical notation is preserved as draft. Alt + E to focus, Alt + A to hear readback.</span>
        <span>{value.length} chars</span>
      </div>

      {/* Visually Distinct Live Mathematical Preview */}
      <div
        aria-label="Live mathematical preview"
        className="rounded-2xl border border-indigo-500/30 bg-slate-900/95 p-4 space-y-2"
      >
        <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-indigo-300">
          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Live Mathematical Preview</span>
        </div>
        {value && value.trim() ? (
          <MathText text={value} mode="expression" />
        ) : (
          <p className="text-xs text-slate-500 italic">
            Your rendered mathematical expression will appear here as you type.
          </p>
        )}
      </div>
    </div>
  );
}
