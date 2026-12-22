import { describe, it } from 'node:test';
import assert from 'node:assert';
import {
  renderLatexToHtml,
  parseMixedTextWithMath,
  latexToSpokenText,
  formatMathMixedForSpeech,
} from '../src/services/mathService.js';
import { formatAnswerForSpeech } from '../src/services/speechService.js';

describe('Mathematical Expression Rendering & Spoken Conversion (Prompt 8)', () => {
  it('1. Renders fractions, powers, roots, integrals, summations, and matrices with KaTeX', () => {
    const expressions = [
      '\\frac{a+b}{c}',
      'x^2 + y^2',
      '\\sqrt{x}',
      '\\int_0^1 x^2\\,dx',
      '\\sum_{i=1}^{n} i',
      '\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}',
    ];

    for (const expr of expressions) {
      const res = renderLatexToHtml(expr, { displayMode: true });
      assert.strictEqual(res.isValid, true, `Expected valid KaTeX for ${expr}, got ${res.error}`);
      assert.ok(res.html.includes('katex'));
      assert.ok(res.html.includes('<math'), 'Should include MathML for screen reader compatibility');
    }
  });

  it('2. Handles invalid mathematical expressions gracefully with an error message', () => {
    const res = renderLatexToHtml('\\frac{a+b}{', { displayMode: true });
    assert.strictEqual(res.isValid, false);
    assert.ok(res.error && res.error.length > 0);
    assert.strictEqual(res.html, '');
  });

  it('3. Parses mixed text and math without breaking ordinary text or single dollar signs', () => {
    const mixed = 'The item costs $5. Solve $\\frac{x}{2} = 4$ and $$\\sqrt{16} = 4$$.';
    const segments = parseMixedTextWithMath(mixed);

    assert.strictEqual(segments[0].type, 'text');
    assert.ok(segments[0].content.includes('$5'));
    assert.strictEqual(segments[1].type, 'math');
    assert.strictEqual(segments[1].displayMode, false);
    assert.strictEqual(segments[1].content, '\\frac{x}{2} = 4');
    assert.strictEqual(segments[3].type, 'math');
    assert.strictEqual(segments[3].displayMode, true);
    assert.strictEqual(segments[3].content, '\\sqrt{16} = 4');
  });

  it('4. Converts common LaTeX expressions into understandable spoken text', () => {
    const frac = latexToSpokenText('\\frac{a+b}{c}');
    assert.ok(frac.text.includes('a plus b over c'));
    assert.strictEqual(frac.hasUnconvertedCommands, false);

    const power = latexToSpokenText('x^2 + y^3');
    assert.ok(power.text.includes('x squared'));
    assert.ok(power.text.includes('y cubed'));

    const root = latexToSpokenText('\\sqrt{x}');
    assert.ok(root.text.includes('square root of x'));

    const spokenAnswer = formatAnswerForSpeech('\\frac{a+b}{c}', 'mathematical');
    assert.ok(spokenAnswer.includes('a plus b over c'));
    assert.ok(!spokenAnswer.includes('\\frac'));
  });

  it('5. Flags unconverted LaTeX commands and advises checking visual preview', () => {
    const spoken = formatAnswerForSpeech('\\customunknown{x}', 'mathematical');
    assert.ok(spoken.includes('inspect the visual preview'));
  });

  it('6. Formats mixed math in teacher questions for TTS', () => {
    const res = formatMathMixedForSpeech('Evaluate $x^2 + \\sqrt{9}$.');
    assert.ok(res.text.includes('x squared'));
    assert.ok(res.text.includes('square root of 9'));
  });

  it('7. Speaks equations, parentheses, multiplication, and division clearly', () => {
    const eq = latexToSpokenText('x^2 + 2x + 1 = 0');
    assert.strictEqual(eq.text, 'x squared plus 2x plus 1 equals 0');

    const expr = latexToSpokenText('(a + b) / c * d');
    assert.ok(expr.text.includes('open parenthesis a plus b close parenthesis'));
    assert.ok(expr.text.includes('divided by c'));
    assert.ok(expr.text.includes('times d'));
  });
});
