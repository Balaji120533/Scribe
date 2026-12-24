/**
 * The preview draws equations with KaTeX, the engine with matplotlib, which
 * knows fewer commands: `\le` alone was enough for an equation to end up in
 * the paper as raw LaTeX. This rewrites such commands to ones matplotlib has,
 * on the way into the document model. The form keeps what the user wrote.
 */

/** Same symbol, different name. */
const SAME: Record<string, string> = {
  le: '\\leq', ge: '\\geq', gets: '\\leftarrow', iff: '\\Leftrightarrow', implies: '\\Rightarrow',
  land: '\\wedge', lor: '\\vee', lnot: '\\neg', bm: '\\boldsymbol', tfrac: '\\frac', surd: '\\sqrt{}',
  lvert: '|', rvert: '|', lVert: '\\|', rVert: '\\|', coloneqq: ':=', omicron: 'o', middle: '',
  mod: '\\ \\mathrm{mod}\\ ', bmod: '\\ \\mathrm{mod}\\ ',
  // Layout hints matplotlib has no word for; it draws the symbol without them.
  displaystyle: '', textstyle: '', scriptstyle: '', limits: '', nolimits: '',
  big: '', Big: '', bigg: '', Bigg: '', bigl: '', bigr: '', Bigl: '', Bigr: '',
  biggl: '', biggr: '', Biggl: '', Biggr: '', bigm: '', Bigm: '',
};

/** End of the `{…}` group opening at `open`, or -1. */
function groupEnd(s: string, open: number): number {
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    if (s[i] === '\\') { i++; continue; }
    if (s[i] === '{') depth++;
    else if (s[i] === '}' && --depth === 0) return i;
  }
  return -1;
}

/**
 * `\underbrace{X}_{label}` → `\underset{label}{X}`: matplotlib cannot draw the
 * brace, so the label is set under the term without it.
 */
function flattenBraces(s: string): string {
  const m = /\\(under|over)brace\s*\{/.exec(s);
  if (!m) return s;
  const open = m.index + m[0].length - 1;
  const end = groupEnd(s, open);
  if (end < 0) return s;
  const body = flattenBraces(s.slice(open + 1, end));
  const script = /^\s*([_^])\s*\{/.exec(s.slice(end + 1));
  const wanted = m[1] === 'under' ? '_' : '^';
  if (script && script[1] === wanted) {
    const from = end + script[0].length;
    const to = groupEnd(s, from);
    if (to > 0) {
      const label = s.slice(from + 1, to);
      return `${s.slice(0, m.index)}\\${m[1]}set{${label}}{${body}}${flattenBraces(s.slice(to + 1))}`;
    }
  }
  return `${s.slice(0, m.index)}{${body}}${flattenBraces(s.slice(end + 1))}`;
}

export function latexForEngine(latex: string): string {
  return flattenBraces(latex)
    .replace(/\\operatorname\*/g, '\\operatorname')
    .replace(/\\([A-Za-z]+)(?![A-Za-z])(\s*)/g, (whole, name: string, space: string) => {
      if (!Object.prototype.hasOwnProperty.call(SAME, name)) return whole;
      const to = SAME[name];
      return to + (/[A-Za-z]$/.test(to) && !space ? ' ' : space);
    })
    .trim();
}
