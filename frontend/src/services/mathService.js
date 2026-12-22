import katex from 'katex';

/**
 * IndExa Mathematical Rendering & Accessible Speech Service (Prompt 8)
 *
 * Uses KaTeX with `trust: false` and `output: 'htmlAndMathml'` for safe,
 * accessible rendering of LaTeX mathematical expressions.
 * Never evaluates, simplifies, or modifies student expressions.
 */

export function stripOuterMathDelimiters(raw = '') {
  const trimmed = (raw || '').trim();
  if (trimmed.startsWith('$$') && trimmed.endsWith('$$') && trimmed.length >= 4) {
    return trimmed.slice(2, -2).trim();
  }
  if (trimmed.startsWith('\\[') && trimmed.endsWith('\\]') && trimmed.length >= 4) {
    return trimmed.slice(2, -2).trim();
  }
  if (trimmed.startsWith('\\(') && trimmed.endsWith('\\)') && trimmed.length >= 4) {
    return trimmed.slice(2, -2).trim();
  }
  if (
    trimmed.startsWith('$') &&
    trimmed.endsWith('$') &&
    trimmed.length >= 2 &&
    !trimmed.slice(1, -1).includes('$')
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

/**
 * Render a pure LaTeX mathematical expression to safe KaTeX HTML + MathML.
 */
export function renderLatexToHtml(expression, { displayMode = false } = {}) {
  const cleaned = stripOuterMathDelimiters(expression);
  if (!cleaned) {
    return { html: '', error: null, isValid: true };
  }

  try {
    const html = katex.renderToString(cleaned, {
      displayMode,
      throwOnError: true,
      strict: false,
      trust: false,
      output: 'htmlAndMathml',
    });
    return { html, error: null, isValid: true };
  } catch (err) {
    return {
      html: '',
      error: err?.message || 'Invalid mathematical expression.',
      isValid: false,
    };
  }
}

/**
 * Split mixed prose and LaTeX math ($...$, $$...$$, \(...\), \[...\]) into segments
 * without breaking ordinary text.
 */
export function parseMixedTextWithMath(text = '') {
  if (!text) return [];

  const pattern = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$(?!\s)[^$\n]+?(?<!\s)\$)/g;
  const segments = [];
  let lastIndex = 0;
  let match;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      segments.push({
        type: 'text',
        content: text.slice(lastIndex, match.index),
      });
    }

    const token = match[0];
    const isBlock = token.startsWith('$$') || token.startsWith('\\[');
    segments.push({
      type: 'math',
      displayMode: isBlock,
      raw: token,
      content: stripOuterMathDelimiters(token),
    });

    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    segments.push({
      type: 'text',
      content: text.slice(lastIndex),
    });
  }

  return segments;
}

/**
 * Extract a balanced `{...}` group starting at `startIdx`.
 */
function readBraceGroup(str, startIdx) {
  if (str[startIdx] !== '{') return null;
  let depth = 0;
  for (let i = startIdx; i < str.length; i += 1) {
    if (str[i] === '{') depth += 1;
    else if (str[i] === '}') {
      depth -= 1;
      if (depth === 0) {
        return {
          content: str.slice(startIdx + 1, i),
          nextIndex: i + 1,
        };
      }
    }
  }
  return null;
}

function replaceCommandWithTwoArgs(str, cmd, formatter) {
  let out = str;
  let guard = 0;
  while (out.includes(cmd) && guard < 30) {
    guard += 1;
    const idx = out.indexOf(cmd);
    let cursor = idx + cmd.length;
    while (cursor < out.length && /\s/.test(out[cursor])) cursor += 1;
    const g1 = readBraceGroup(out, cursor);
    if (!g1) break;
    cursor = g1.nextIndex;
    while (cursor < out.length && /\s/.test(out[cursor])) cursor += 1;
    const g2 = readBraceGroup(out, cursor);
    if (!g2) break;
    const replacement = formatter(g1.content, g2.content);
    out = out.slice(0, idx) + replacement + out.slice(g2.nextIndex);
  }
  return out;
}

function replaceSqrt(str) {
  let out = str;
  let guard = 0;
  while (out.includes('\\sqrt') && guard < 30) {
    guard += 1;
    const idx = out.indexOf('\\sqrt');
    let cursor = idx + 5;
    let degree = '';
    if (out[cursor] === '[') {
      const closeBracket = out.indexOf(']', cursor);
      if (closeBracket > cursor) {
        degree = out.slice(cursor + 1, closeBracket).trim();
        cursor = closeBracket + 1;
      }
    }
    while (cursor < out.length && /\s/.test(out[cursor])) cursor += 1;
    const group = readBraceGroup(out, cursor);
    if (!group) break;
    const spoken = degree
      ? ` ${degree}-th root of ${group.content} `
      : ` square root of ${group.content} `;
    out = out.slice(0, idx) + spoken + out.slice(group.nextIndex);
  }
  return out;
}

/**
 * Convert a LaTeX mathematical expression into an understandable spoken description.
 */
export function latexToSpokenText(expression = '') {
  let s = stripOuterMathDelimiters(expression);
  if (!s) return { text: '', hasUnconvertedCommands: false };

  // Matrices
  s = s.replace(/\\begin\{[pbvBV]?matrix\}([\s\S]*?)\\end\{[pbvBV]?matrix\}/g, (_, body) => {
    const rows = body
      .split('\\\\')
      .map((r, idx) => `row ${idx + 1}: ${r.replace(/&/g, ', ').trim()}`)
      .join('; ');
    return ` matrix with ${rows} `;
  });

  // Fractions (\frac, \dfrac, \tfrac)
  s = replaceCommandWithTwoArgs(s, '\\dfrac', (a, b) => ` ${a} over ${b} `);
  s = replaceCommandWithTwoArgs(s, '\\tfrac', (a, b) => ` ${a} over ${b} `);
  s = replaceCommandWithTwoArgs(s, '\\frac', (a, b) => ` ${a} over ${b} `);

  // Roots
  s = replaceSqrt(s);

  // Summations and integrals with limits
  s = s.replace(/\\sum_\{([^}]+)\}\^\{([^}]+)\}/g, ' summation from $1 to $2 of ');
  s = s.replace(/\\int_\{([^}]+)\}\^\{([^}]+)\}/g, ' integral from $1 to $2 of ');
  s = s.replace(/\\int_([A-Za-z0-9]+)\^([A-Za-z0-9]+)/g, ' integral from $1 to $2 of ');

  // Common LaTeX symbols & functions
  const symbolMap = [
    [/\\sum\b/g, ' summation '],
    [/\\int\b/g, ' integral '],
    [/\\infty\b/g, ' infinity '],
    [/\\times\b/g, ' times '],
    [/\\cdot\b/g, ' dot '],
    [/\\div\b/g, ' divided by '],
    [/\\pm\b/g, ' plus or minus '],
    [/\\leq?\b/g, ' less than or equal to '],
    [/\\geq?\b/g, ' greater than or equal to '],
    [/\\neq?\b/g, ' not equal to '],
    [/\\approx\b/g, ' approximately equal to '],
    [/\\alpha\b/g, ' alpha '],
    [/\\beta\b/g, ' beta '],
    [/\\gamma\b/g, ' gamma '],
    [/\\delta\b/g, ' delta '],
    [/\\Delta\b/g, ' delta '],
    [/\\theta\b/g, ' theta '],
    [/\\lambda\b/g, ' lambda '],
    [/\\mu\b/g, ' mu '],
    [/\\pi\b/g, ' pi '],
    [/\\sigma\b/g, ' sigma '],
    [/\\Sigma\b/g, ' sigma '],
    [/\\omega\b/g, ' omega '],
    [/\\Omega\b/g, ' omega '],
    [/\\sin\b/g, ' sine '],
    [/\\cos\b/g, ' cosine '],
    [/\\tan\b/g, ' tangent '],
    [/\\log\b/g, ' log '],
    [/\\ln\b/g, ' natural log '],
    [/\\left\b/g, ' '],
    [/\\right\b/g, ' '],
    [/\\,/g, ' '],
    [/\\;/g, ' '],
  ];

  for (const [regex, replacement] of symbolMap) {
    s = s.replace(regex, replacement);
  }

  // Exponents & subscripts
  s = s.replace(/\^2(?![0-9])/g, ' squared ');
  s = s.replace(/\^3(?![0-9])/g, ' cubed ');
  s = s.replace(/\^\{([^}]+)\}/g, ' to the power of $1 ');
  s = s.replace(/\^([A-Za-z0-9]+)/g, ' to the power of $1 ');
  s = s.replace(/_\{([^}]+)\}/g, ' sub $1 ');
  s = s.replace(/_([A-Za-z0-9]+)/g, ' sub $1 ');

  // Basic arithmetic symbols and parentheses
  s = s.replace(/\(/g, ' open parenthesis ');
  s = s.replace(/\)/g, ' close parenthesis ');
  s = s.replace(/\*/g, ' times ');
  s = s.replace(/\//g, ' divided by ');
  s = s.replace(/=/g, ' equals ');
  s = s.replace(/\+/g, ' plus ');
  s = s.replace(/-/g, ' minus ');
  s = s.replace(/</g, ' less than ');
  s = s.replace(/>/g, ' greater than ');

  // Clean remaining braces
  const hasUnconvertedCommands = /\\[A-Za-z]+/.test(s);
  s = s.replace(/[{}]/g, ' ').replace(/\s+/g, ' ').trim();

  return { text: s, hasUnconvertedCommands };
}

/**
 * Convert mixed text + math delimiters into spoken English for TTS.
 */
export function formatMathMixedForSpeech(text = '') {
  const segments = parseMixedTextWithMath(text);
  if (segments.length === 0) return { text: '', hasUnconvertedCommands: false };

  let anyUnconverted = false;
  const spokenParts = segments.map((seg) => {
    if (seg.type === 'text') return seg.content;
    const { text: spokenMath, hasUnconvertedCommands } = latexToSpokenText(seg.content);
    if (hasUnconvertedCommands) anyUnconverted = true;
    return ` ${spokenMath} `;
  });

  return {
    text: spokenParts.join('').replace(/\s+/g, ' ').trim(),
    hasUnconvertedCommands: anyUnconverted,
  };
}
