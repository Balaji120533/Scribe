/**
 * Equations typed as plain text ("linear" math), as Word users often write
 * them:  L(θ) = (1/N) Σ_(i=1)^N w_i · |P_i − P̂_i| + λ ||θ||₂²      (1)
 *
 * `isLinearEquation` spots such a line; `linearToLatex` turns its Unicode
 * symbols and `_(…)` / `^(…)` groups into LaTeX. The conversion is symbol for
 * symbol: nothing is added, removed or reordered, but the result is still a
 * guess about the author's intent, so these blocks are always flagged for
 * review (confidence 'low').
 */

const RELATION = /[=≤≥≈≠≡∝∈⩽⩾<>]/;
const MATH_CHAR = /[Σ∑∏∫√∞∂∇·⋅×±∓÷≤≥≈≠≡∝∈∉⊂⊆∪∩∀∃→⇒⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻ⁿ₀₁₂₃₄₅₆₇₈₉₊₋α-ωΓΔΘΛΞΠΣΦΨΩ‖∥^_|̂̃̄̇]/g;
const EQ_NUMBER = /\s\(\d{1,3}[a-z]?\)\s*$/;
const FUNCTIONS = new Set(['max', 'min', 'log', 'exp', 'sin', 'cos', 'tan', 'ln', 'lim', 'arg', 'argmax', 'argmin', 'det', 'sup', 'inf', 'subject']);

/** Words of four or more letters that are not math function names. */
function proseWords(line: string): number {
  const words = line.match(/(?:^|[\s(,;:[])([A-Za-z]{4,})(?=[\s),;:.\]]|$)/g) || [];
  return words.filter(w => !FUNCTIONS.has(w.replace(/^[\s(,;:[]/, '').toLowerCase())).length;
}

/** A single line that reads as a displayed equation rather than prose. */
export function isLinearEquation(line: string): boolean {
  const t = line.trim();
  if (!t || t.length > 400 || /\n/.test(t)) return false;
  if (/^\$|^\\\[|^\\begin/.test(t)) return false; // delimited: handled elsewhere
  const body = t.replace(EQ_NUMBER, '');
  if (!RELATION.test(body)) return false;
  const prose = proseWords(body);
  const mathChars = (body.match(MATH_CHAR) || []).length;
  if (EQ_NUMBER.test(t)) return prose <= 2 && mathChars >= 1;
  if (/[:.]$/.test(body)) return false;
  return (prose === 0 && mathChars >= 1) || (prose <= 1 && mathChars >= 3);
}

// ------------------------------------------------------------------ to LaTeX

const GREEK: Record<string, string> = {
  α: '\\alpha', β: '\\beta', γ: '\\gamma', δ: '\\delta', ε: '\\varepsilon', ϵ: '\\epsilon', ζ: '\\zeta',
  η: '\\eta', θ: '\\theta', ϑ: '\\vartheta', ι: '\\iota', κ: '\\kappa', λ: '\\lambda', μ: '\\mu', ν: '\\nu',
  ξ: '\\xi', π: '\\pi', ρ: '\\rho', σ: '\\sigma', ς: '\\varsigma', τ: '\\tau', υ: '\\upsilon', φ: '\\varphi',
  ϕ: '\\phi', χ: '\\chi', ψ: '\\psi', ω: '\\omega',
  Γ: '\\Gamma', Δ: '\\Delta', Θ: '\\Theta', Λ: '\\Lambda', Ξ: '\\Xi', Π: '\\Pi', Σ: '\\Sigma',
  Υ: '\\Upsilon', Φ: '\\Phi', Ψ: '\\Psi', Ω: '\\Omega',
};

const SYMBOLS: Record<string, string> = {
  '∑': '\\sum', '∏': '\\prod', '∫': '\\int', '∮': '\\oint', '√': '\\sqrt', '∞': '\\infty', '∂': '\\partial',
  '∇': '\\nabla', '≤': '\\le', '⩽': '\\le', '≥': '\\ge', '⩾': '\\ge', '≠': '\\ne', '≈': '\\approx',
  '≡': '\\equiv', '∝': '\\propto', '∈': '\\in', '∉': '\\notin', '⊂': '\\subset', '⊆': '\\subseteq',
  '∪': '\\cup', '∩': '\\cap', '∀': '\\forall', '∃': '\\exists', '→': '\\to', '←': '\\leftarrow',
  '⇒': '\\Rightarrow', '⇔': '\\Leftrightarrow', '×': '\\times', '·': '\\cdot', '⋅': '\\cdot',
  '±': '\\pm', '∓': '\\mp', '÷': '\\div', '…': '\\ldots', '⋯': '\\cdots', '‖': '\\|', '∥': '\\|',
  '°': '^\\circ', '∗': '*',
};

const SUPER: Record<string, string> = {
  '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9',
  '⁺': '+', '⁻': '-', '⁼': '=', '⁽': '(', '⁾': ')', 'ⁿ': 'n', 'ⁱ': 'i', 'ᵀ': 'T',
};
const SUB: Record<string, string> = {
  '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9',
  '₊': '+', '₋': '-', '₌': '=', '₍': '(', '₎': ')', 'ₐ': 'a', 'ₑ': 'e', 'ᵢ': 'i', 'ⱼ': 'j', 'ₖ': 'k', 'ₙ': 'n', 'ₜ': 't',
};
const ACCENT: Record<string, string> = {
  '̂': '\\hat', '̃': '\\tilde', '̄': '\\bar', '̅': '\\bar', '̇': '\\dot',
  '̈': '\\ddot', '⃗': '\\vec',
};

/** Index of the bracket closing the one at `open`, or -1. */
function matching(s: string, open: number): number {
  const o = s[open];
  const c = o === '(' ? ')' : o === '[' ? ']' : '}';
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    if (s[i] === o) depth++;
    else if (s[i] === c && --depth === 0) return i;
  }
  return -1;
}

function convert(s: string): string {
  let out = '';
  // Emit a LaTeX command; a following letter needs a separating space.
  const cmd = (c: string, next: string | undefined) => {
    out += c + (next && /[A-Za-z]/.test(next) && /[A-Za-z]$/.test(c) ? ' ' : '');
  };

  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    const next = s[i + 1];

    // Combining accent on the previous character: P̂ → \hat{P}
    if (ACCENT[next ?? ''] && /[A-Za-z0-9α-ωΑ-Ω]/.test(ch)) {
      const base = GREEK[ch] ?? ch;
      out += `${ACCENT[next]}{${base}}`;
      i++;
      continue;
    }

    // Sub/superscript groups: _(i=1) → _{i=1};  _pred → _{pred}
    if ((ch === '_' || ch === '^') && next !== undefined) {
      if (next === '(' || next === '{') {
        const end = matching(s, i + 1);
        if (end > 0) {
          out += `${ch}{${convert(s.slice(i + 2, end))}}`;
          i = end;
          continue;
        }
      }
      const word = /^[A-Za-z0-9]+/.exec(s.slice(i + 1));
      if (word && word[0].length > 1) {
        out += `${ch}{${word[0]}}`;
        i += word[0].length;
        continue;
      }
      out += ch;
      continue;
    }

    // Unicode super/subscript runs: ₂² → _{2}^{2}
    if (SUPER[ch] || SUB[ch]) {
      const map = SUPER[ch] ? SUPER : SUB;
      let run = '';
      let j = i;
      while (j < s.length && map[s[j]]) { run += map[s[j]]; j++; }
      out += `${map === SUPER ? '^' : '_'}{${run}}`;
      i = j - 1;
      continue;
    }

    // "||x||" norm bars (ASCII)
    if (ch === '|' && next === '|') {
      out += '\\|';
      i++;
      continue;
    }

    if (ch === '−' || ch === '–') { out += '-'; continue; }

    // Σ / Π used as big operators (followed by a limit) vs as letters.
    if ((ch === 'Σ' || ch === 'Π') && (next === '_' || next === '^' || (SUB[next ?? ''] !== undefined))) {
      cmd(ch === 'Σ' ? '\\sum' : '\\prod', next);
      continue;
    }

    const mapped = GREEK[ch] ?? SYMBOLS[ch];
    if (mapped) {
      cmd(mapped, next);
      continue;
    }
    out += ch;
  }
  return out;
}

/** Plain-text equation → LaTeX. The trailing "(n)" must already be removed. */
export function linearToLatex(text: string): string {
  let s = text.replace(/[ \t ]+/g, ' ').trim();
  // Math function names, written as words (but not inside a subscript).
  s = s.replace(/(^|[^A-Za-z\\_^])(argmax|argmin|max|min|log|exp|sin|cos|tan|ln|lim|det)(?![A-Za-z])/g, '$1\\$2');
  s = s.replace(/\\(argmax|argmin)/g, '\\operatorname{$1}');
  return convert(s);
}

/** Text that is already LaTeX (has commands such as \frac) is left alone. */
export function looksLikeLatex(s: string): boolean {
  return /\\[A-Za-z]+/.test(s);
}
