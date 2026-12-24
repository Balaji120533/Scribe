import { ACCENT, GREEK, SUB, SUPER, SYMBOLS, mathLetter } from './mathSymbols';
import { childOf, parseXml, type XmlNode } from './xml';

/**
 * Equations from Word's equation editor (OMML, `<m:oMath>` in document.xml).
 *
 *   ommlToLatex  a displayed equation → LaTeX for an equation block
 *   ommlToText   an equation inside a sentence → plain text ("q_i(t)", "ℋ∞"),
 *                because paragraphs in the paper hold text only
 *
 * Both walk the same tree and only change notation: every symbol the author
 * typed comes out once, in the same order. Pure functions, no DOM.
 */

// ------------------------------------------------------------ tree helpers

const child = (n: XmlNode | undefined, tag: string) => childOf(n, `m:${tag}`);

/** `<m:naryPr><m:chr m:val="∑"/>` → prop(nary, 'nary', 'chr') = "∑"; undefined when absent. */
function prop(n: XmlNode, owner: string, name: string): string | undefined {
  const p = child(child(n, `${owner}Pr`), name);
  return p ? p.attrs['m:val'] ?? '' : undefined;
}
/** An on/off property: `<m:supHide m:val="1"/>` or `<m:supHide/>`. */
function flag(n: XmlNode, owner: string, name: string): boolean {
  const v = prop(n, owner, name);
  return v !== undefined && !/^(0|off|false)$/.test(v);
}

const runText = (r: XmlNode) => r.children.filter(c => c.tag === 'm:t').map(c => c.text).join('');

/** Property containers and deleted text carry no visible math. */
const isSkipped = (tag: string) => /Pr$/.test(tag) || tag === 'w:del' || tag === 'w:moveFrom';

/** All visible text under a node, in order. */
function flatText(n: XmlNode | undefined): string {
  if (!n || isSkipped(n.tag)) return '';
  if (n.tag === 'm:r') return runText(n);
  return n.children.map(flatText).join('');
}

const isEmpty = (n: XmlNode | undefined) => !flatText(n).trim();

// ------------------------------------------------------------------ LaTeX

const FUNCTION_NAMES = new Set([
  'sin', 'cos', 'tan', 'cot', 'sec', 'csc', 'sinh', 'cosh', 'tanh', 'arcsin', 'arccos', 'arctan',
  'log', 'ln', 'lg', 'exp', 'max', 'min', 'sup', 'inf', 'lim', 'det', 'arg', 'dim', 'ker', 'deg', 'gcd',
]);

const ESCAPED: Record<string, string> = { '{': '\\{', '}': '\\}', '%': '\\%', '#': '\\#', $: '\\$', '&': '\\&', '\\': '\\backslash' };

/** Concatenates LaTeX pieces, keeping "\alpha" and a following "x" apart. */
function join(parts: string[]): string {
  let out = '';
  for (const p of parts) {
    if (!p) continue;
    if (/\\[A-Za-z]+$/.test(out) && /^[A-Za-z]/.test(p)) out += ' ';
    out += p;
  }
  return out;
}

type Font = '' | 'rm' | 'bf';

/** Letters and digits set in the run's font: "W" bold → \mathbf{W}, "cpu" upright → \mathrm{cpu}. */
function word(w: string, font: Font): string {
  if (font === '') return FUNCTION_NAMES.has(w) ? `\\${w}` : w;
  if (font === 'bf') return `\\mathbf{${w}}`;
  if (/^[\d.]+$/.test(w)) return w;
  return FUNCTION_NAMES.has(w) ? `\\${w}` : `\\mathrm{${w}}`;
}

/** One stretch of characters, symbol by symbol. */
function chars(s: string, font: Font): string {
  const cps = Array.from(s.normalize('NFC'));
  const parts: string[] = [];
  for (let i = 0; i < cps.length; i++) {
    const ch = cps[i];
    if (/\s/.test(ch)) {
      // One space only separates symbols; a wider gap was put there on purpose.
      let n = 1;
      while (/\s/.test(cps[i + 1] ?? '')) { n++; i++; }
      parts.push(n > 1 ? '\\quad ' : ' ');
      continue;
    }
    if (/[A-Za-z0-9]/.test(ch) && !ACCENT[cps[i + 1] ?? '']) {
      let w = ch;
      while (/[A-Za-z0-9.]/.test(cps[i + 1] ?? '') && !ACCENT[cps[i + 2] ?? '']) {
        // "0.962" is one number; a full stop after a letter is punctuation.
        if (cps[i + 1] === '.' && !(/\d$/.test(w) && /\d/.test(cps[i + 2] ?? ''))) break;
        w += cps[++i];
      }
      parts.push(word(w, font));
      continue;
    }
    // "ē" (one character) or "e" + combining bar → \bar{e}
    const nfd = Array.from(ch.normalize('NFD'));
    const accent = nfd.length === 2 ? ACCENT[nfd[1]] : ACCENT[cps[i + 1] ?? ''];
    if (accent && !SYMBOLS[ch]) {
      if (nfd.length !== 2) i++;
      const base = GREEK[nfd[0]] ?? mathLetter(nfd[0]) ?? nfd[0];
      parts.push(`${accent}{${font === 'bf' ? `\\mathbf{${base}}` : base}}`);
      continue;
    }
    // "_" and "^" typed inside a run: ‖z_t‖
    if ((ch === '_' || ch === '^') && /[A-Za-z0-9]/.test(cps[i + 1] ?? '')) {
      let w = '';
      while (/[A-Za-z0-9]/.test(cps[i + 1] ?? '')) w += cps[++i];
      parts.push(`${ch}{${w}}`);
      continue;
    }
    if (ch === '_') { parts.push('\\_'); continue; }
    if (SUPER[ch] || SUB[ch]) {
      const map = SUPER[ch] ? SUPER : SUB;
      let run = map[ch];
      while (map[cps[i + 1] ?? '']) run += map[cps[++i]];
      parts.push(`${map === SUPER ? '^' : '_'}{${run}}`);
      continue;
    }
    if (GREEK[ch]) { parts.push(font === 'bf' ? `\\boldsymbol{${GREEK[ch]}}` : GREEK[ch]); continue; }
    parts.push(SYMBOLS[ch] ?? mathLetter(ch) ?? ESCAPED[ch] ?? ch);
  }
  return join(parts);
}

function runLatex(r: XmlNode): string {
  const text = runText(r);
  const pr = child(r, 'rPr');
  const sty = child(pr, 'sty')?.attrs['m:val'];
  const scr = child(pr, 'scr')?.attrs['m:val'];
  const upright = !!child(pr, 'nor') || sty === 'p';
  const bold = sty === 'b' || sty === 'bi';

  const alphabet = scr === 'script' ? '\\mathcal' : scr === 'double-struck' ? '\\mathbb' : scr === 'fraktur' ? '\\mathfrak'
    : scr === 'sans-serif' ? '\\mathsf' : scr === 'monospace' ? '\\mathtt' : '';
  if (alphabet && /^[A-Za-z0-9]+$/.test(text.trim())) return `${alphabet}{${text.trim()}}`;

  // Words typed as normal text: "if ", "edge compute", "cloud compute + RTT".
  if (upright && !bold && /^[A-Za-z0-9 ,.()+/-]+$/.test(text) && /[A-Za-z]{2}.*\s|\s.*[A-Za-z]{2}/.test(text)) {
    return `\\text{${text}}`;
  }
  return chars(text, bold ? 'bf' : upright ? 'rm' : '');
}

/** Needs braces before a script can be attached to it? */
function isAtom(latex: string): boolean {
  return /^(?:[A-Za-z0-9]|\\[A-Za-z]+(?:\{[^{}]*\})?|\\[A-Za-z]+\{\\[A-Za-z]+(?:\{[^{}]*\})?\}|\\left[\s\S]*\\right\S+)$/.test(latex)
    || /^\([^()]*\)$/.test(latex) || /^\\\|[^|]*\\\|$/.test(latex);
}
const base = (latex: string) => {
  const s = latex.trim();
  return isAtom(s) ? s : `{${s}}`;
};

/** Content whose height needs growing brackets. */
const isTall = (latex: string) => /\\(?:frac|genfrac|sum|prod|coprod|int|iint|iiint|oint|big[a-z]+|begin|underbrace|overbrace|sqrt|binom|left)\b/.test(latex);

const DELIM: Record<string, string> = {
  '(': '(', ')': ')', '[': '[', ']': ']', '{': '\\{', '}': '\\}', '|': '|', '‖': '\\|', '∥': '\\|',
  '⟨': '\\langle', '⟩': '\\rangle', '〈': '\\langle', '〉': '\\rangle',
  '⌊': '\\lfloor', '⌋': '\\rfloor', '⌈': '\\lceil', '⌉': '\\rceil', '': '.',
};
const MATRIX: Record<string, string> = {
  '()': 'pmatrix', '[]': 'bmatrix', '{}': 'Bmatrix', '||': 'vmatrix', '‖‖': 'Vmatrix', '{': 'cases',
};

interface Out { incomplete: boolean }

function matrixRows(m: XmlNode, out: Out): string {
  return m.children
    .filter(c => c.tag === 'm:mr')
    .map(r => r.children.filter(c => c.tag === 'm:e').map(e => inner(e, out)).join(' & '))
    .join(' \\\\ ');
}

function delimited(n: XmlNode, out: Out): string {
  const beg = prop(n, 'd', 'begChr') ?? '(';
  const end = prop(n, 'd', 'endChr') ?? ')';
  const cells = n.children.filter(c => c.tag === 'm:e');

  // Brackets around nothing but a matrix (or a stack of cases).
  if (cells.length === 1) {
    const kids = cells[0].children.filter(c => !isSkipped(c.tag) && flatText(c).trim());
    const env = MATRIX[beg + end];
    if (kids.length === 1 && env && kids[0].tag === 'm:m') {
      return `\\begin{${env}} ${matrixRows(kids[0], out)} \\end{${env}}`;
    }
    if (kids.length === 1 && env === 'cases' && kids[0].tag === 'm:eqArr') {
      return `\\begin{cases} ${eqRows(kids[0], out)} \\end{cases}`;
    }
  }

  const sep = prop(n, 'd', 'sepChr') ?? '|';
  const body = join(cells.map((c, i) => (i ? join([DELIM[sep] ?? sep, inner(c, out)]) : inner(c, out))));
  const l = DELIM[beg] ?? beg;
  const r = DELIM[end] ?? end;
  if (l === '.' && r === '.') return body;
  if (l === '.' || r === '.' || isTall(body)) return `${join([`\\left${l}`, body])}\\right${r}`;
  return join([l, body, r]);
}

const eqRows = (n: XmlNode, out: Out) =>
  n.children.filter(c => c.tag === 'm:e').map(e => inner(e, out).replace(/\\&/g, '&')).join(' \\\\ ');

const LIMIT_NAMES = /^\\(?:lim|max|min|sup|inf|det|gcd|arg)$/;

function convert(n: XmlNode, out: Out): string {
  if (isSkipped(n.tag)) return '';
  const e = () => inner(child(n, 'e'), out);

  switch (n.tag) {
    case 'm:r': return runLatex(n);
    case 'm:sSub': return `${base(e())}_{${inner(child(n, 'sub'), out)}}`;
    case 'm:sSup': return `${base(e())}^{${inner(child(n, 'sup'), out)}}`;
    case 'm:sSubSup': return `${base(e())}_{${inner(child(n, 'sub'), out)}}^{${inner(child(n, 'sup'), out)}}`;
    case 'm:sPre': return `{}_{${inner(child(n, 'sub'), out)}}^{${inner(child(n, 'sup'), out)}}${base(e())}`;

    case 'm:f': {
      const num = inner(child(n, 'num'), out);
      const den = inner(child(n, 'den'), out);
      const type = prop(n, 'f', 'type');
      if (type === 'lin' || type === 'skw') return `${base(num)}/${base(den)}`;
      if (type === 'noBar') return `\\genfrac{}{}{0}{}{${num}}{${den}}`;
      return `\\frac{${num}}{${den}}`;
    }

    case 'm:nary': {
      const chr = prop(n, 'nary', 'chr') || '∫';
      const sub = child(n, 'sub');
      const sup = child(n, 'sup');
      let op = SYMBOLS[chr] ?? chr;
      if (!flag(n, 'nary', 'subHide') && !isEmpty(sub)) op += `_{${inner(sub, out)}}`;
      if (!flag(n, 'nary', 'supHide') && !isEmpty(sup)) op += `^{${inner(sup, out)}}`;
      return `${op} ${e()}`;
    }

    case 'm:d': return delimited(n, out);
    case 'm:m': return `\\begin{matrix} ${matrixRows(n, out)} \\end{matrix}`;
    case 'm:eqArr': return `\\begin{aligned} ${eqRows(n, out)} \\end{aligned}`;

    case 'm:rad': {
      const deg = child(n, 'deg');
      return flag(n, 'rad', 'degHide') || isEmpty(deg) ? `\\sqrt{${e()}}` : `\\sqrt[${inner(deg, out)}]{${e()}}`;
    }

    case 'm:func': {
      const name = inner(child(n, 'fName'), out);
      return join([name, /^[A-Za-z0-9\\]/.test(e()) ? ' ' : '', e()]);
    }

    case 'm:acc': {
      const chr = prop(n, 'acc', 'chr') || '\u0302';
      const body = e();
      const cmd = ACCENT[chr] ?? (chr === '\u0305' ? '\\overline' : undefined);
      if (!cmd) { out.incomplete = true; return body; }
      if (isAtom(body)) return `${cmd}{${body}}`;
      const wide = cmd === '\\hat' ? '\\widehat' : cmd === '\\tilde' ? '\\widetilde' : cmd === '\\bar' ? '\\overline' : cmd;
      return `${wide}{${body}}`;
    }

    case 'm:bar': return `${prop(n, 'bar', 'pos') === 'top' ? '\\overline' : '\\underline'}{${e()}}`;

    case 'm:groupChr': {
      const chr = prop(n, 'groupChr', 'chr') ?? '⏟';
      if (chr === '⏟') return `\\underbrace{${e()}}`;
      if (chr === '⏞') return `\\overbrace{${e()}}`;
      const mark = SYMBOLS[chr];
      if (!mark) { out.incomplete = true; return e(); }
      return prop(n, 'groupChr', 'pos') === 'top' ? `\\overset{${mark}}{${e()}}` : `\\underset{${mark}}{${e()}}`;
    }

    case 'm:limLow':
    case 'm:limUpp': {
      const body = e().trim();
      const lim = inner(child(n, 'lim'), out);
      const low = n.tag === 'm:limLow';
      if (/^\\(?:under|over)brace\{/.test(body) || LIMIT_NAMES.test(body)) return `${body}${low ? '_' : '^'}{${lim}}`;
      return low ? `\\underset{${lim}}{${body}}` : `\\overset{${lim}}{${body}}`;
    }

    case 'm:oMath': case 'm:oMathPara': case 'm:e': case 'm:box': case 'm:borderBox': case 'm:phant':
    case 'm:sub': case 'm:sup': case 'm:num': case 'm:den': case 'm:lim': case 'm:deg': case 'm:fName':
    case 'w:ins': case 'w:moveTo': case 'w:smartTag': case '':
      return inner(n, out);

    default:
      // Bookmarks and proofing marks are empty; anything else with text in it
      // is a construct this reader does not know.
      if (!isEmpty(n)) out.incomplete = true;
      return inner(n, out);
  }
}

function inner(n: XmlNode | undefined, out: Out): string {
  if (!n) return '';
  return join(n.children.map(c => convert(c, out))).replace(/ {2,}/g, ' ').trim();
}

const asNode = (math: string | XmlNode) => (typeof math === 'string' ? parseXml(math) : math);

/** One `<m:oMath>` → LaTeX. `complete` is false when a construct was not understood. */
export function ommlToLatex(math: string | XmlNode): { latex: string; complete: boolean } {
  const out: Out = { incomplete: false };
  const latex = inner(asNode(math), out);
  return { latex, complete: !out.incomplete };
}

// ------------------------------------------------------------- plain text

const TO_SUPER: Record<string, string> = {};
const TO_SUB: Record<string, string> = {};
for (const d of '0123456789+') {
  for (const k of Object.keys(SUPER)) if (SUPER[k] === d) TO_SUPER[d] = k;
  for (const k of Object.keys(SUB)) if (SUB[k] === d) TO_SUB[d] = k;
}
TO_SUPER['\u2212'] = '⁻';
TO_SUPER['-'] = '⁻';
TO_SUB['\u2212'] = '₋';
TO_SUB['-'] = '₋';

/**
 * A script in plain text. Numbers use real sub/superscript characters (p₉₉,
 * γ²); letters use the "E_t" / "f_i^{cpu}" form, because most text fonts have
 * no subscript letters. "ℋ∞" is written without a mark, as it is in prose.
 */
function script(s: string, up: boolean): string {
  const t = s.trim();
  if (!t) return '';
  const map = up ? TO_SUPER : TO_SUB;
  const cps = Array.from(t);
  if (cps.every(c => map[c])) return cps.map(c => map[c]).join('');
  if (!up && t === '∞') return t;
  return (up ? '^' : '_') + (cps.length === 1 ? t : `{${t}}`);
}

const group = (s: string) => (/^[^\s+\-−=·/]+$/.test(s) ? s : `(${s})`);

function text(n: XmlNode | undefined): string {
  if (!n || isSkipped(n.tag)) return '';
  const kids = () => n.children.map(text).join('');
  const part = (tag: string) => text(child(n, tag)).trim();

  switch (n.tag) {
    case 'm:r': return runText(n);
    case 'm:sSub': return part('e') + script(part('sub'), false);
    case 'm:sSup': return part('e') + script(part('sup'), true);
    case 'm:sSubSup': return part('e') + script(part('sub'), false) + script(part('sup'), true);
    case 'm:sPre': return script(part('sub'), false) + script(part('sup'), true) + part('e');
    case 'm:f': return `${group(part('num'))}/${group(part('den'))}`;
    case 'm:rad': return `${/^[234]$/.test(part('deg')) ? TO_SUPER[part('deg')] : ''}√${group(part('e'))}`;
    case 'm:nary': {
      const sub = flag(n, 'nary', 'subHide') ? '' : script(part('sub'), false);
      const sup = flag(n, 'nary', 'supHide') ? '' : script(part('sup'), true);
      return ` ${prop(n, 'nary', 'chr') || '∫'}${sub}${sup} ${part('e')}`;
    }
    case 'm:d': {
      const sep = prop(n, 'd', 'sepChr') ?? '|';
      const cells = n.children.filter(c => c.tag === 'm:e').map(c => text(c).trim());
      return (prop(n, 'd', 'begChr') ?? '(') + cells.join(sep) + (prop(n, 'd', 'endChr') ?? ')');
    }
    case 'm:m': return n.children.filter(c => c.tag === 'm:mr')
      .map(r => r.children.filter(c => c.tag === 'm:e').map(c => text(c).trim()).join(', ')).join('; ');
    case 'm:eqArr': return n.children.filter(c => c.tag === 'm:e').map(c => text(c).trim()).join('; ');
    case 'm:acc': {
      const body = part('e');
      return Array.from(body).length === 1 ? (body + (prop(n, 'acc', 'chr') || '\u0302')).normalize('NFC') : body;
    }
    case 'm:limLow': return part('e') + script(part('lim'), false);
    case 'm:limUpp': return part('e') + script(part('lim'), true);
    case 'm:func': {
      const arg = part('e');
      return `${part('fName')}${/^[([{|‖]/.test(arg) ? '' : ' '}${arg}`;
    }
    default: return kids();
  }
}

/** One `<m:oMath>` → plain text for use inside a sentence or a table cell. */
export function ommlToText(math: string | XmlNode): string {
  return text(asNode(math)).replace(/\s+/g, ' ').trim();
}
