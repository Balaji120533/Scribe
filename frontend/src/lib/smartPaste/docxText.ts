import { ommlToLatex, ommlToText } from './omml';
import { isKnownHeading } from './patterns';
import { childOf, contains, parseXml, type XmlNode } from './xml';

/**
 * word/document.xml → the plain text `parseDraft` understands. The document is
 * only flattened, never reworded:
 *
 *   heading styles          Markdown "#" marks
 *   list paragraphs         "- item" / "1. item" lines
 *   tables                  tab- or pipe-separated rows
 *   superscript digits      ¹²³ (the author-marker form `parseAuthors` reads)
 *   displayed equations     "$$ LaTeX $$ (n)" lines
 *   equations in a sentence plain text ("q_i(t)"): paragraphs hold only text
 */

export interface ReadResult {
  text: string;
  /** Things to check, or that could not be carried over (shown to the user). */
  notes: string[];
}

const SUPERSCRIPT: Record<string, string> = {
  '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹',
};

const val = (n: XmlNode | undefined) => n?.attrs['w:val'];

// ------------------------------------------------------- numbering and styles

/** numId → number format of its first level ("bullet", "decimal", …). */
function parseNumbering(xml: string | null): Record<string, string> {
  const fmts: Record<string, string> = {};
  const out: Record<string, string> = {};
  const root = xml ? childOf(parseXml(xml), 'w:numbering') : undefined;
  for (const n of root?.children ?? []) {
    if (n.tag === 'w:abstractNum') {
      const lvl = n.children.find(c => c.tag === 'w:lvl' && c.attrs['w:ilvl'] === '0');
      fmts[n.attrs['w:abstractNumId']] = val(childOf(lvl, 'w:numFmt')) ?? 'decimal';
    }
  }
  for (const n of root?.children ?? []) {
    if (n.tag === 'w:num') out[n.attrs['w:numId']] = fmts[val(childOf(n, 'w:abstractNumId')) ?? ''] ?? 'bullet';
  }
  return out;
}

/**
 * Styles that make a paragraph a list item with no numbering on the paragraph
 * itself (Word's "List Bullet" and "List Number"): styleId → numId.
 */
function parseListStyles(xml: string | null): Record<string, string> {
  const own: Record<string, string> = {};
  const parent: Record<string, string> = {};
  const root = xml ? childOf(parseXml(xml), 'w:styles') : undefined;
  for (const s of root?.children ?? []) {
    if (s.tag !== 'w:style' || s.attrs['w:type'] !== 'paragraph') continue;
    const id = s.attrs['w:styleId'];
    const num = val(childOf(childOf(childOf(s, 'w:pPr'), 'w:numPr'), 'w:numId'));
    if (num !== undefined) own[id] = num;
    parent[id] = val(childOf(s, 'w:basedOn')) ?? '';
  }
  const out: Record<string, string> = {};
  for (const id of Object.keys(parent)) {
    let at = id;
    for (let hops = 0; at && hops < 12; hops++) {
      if (own[at] !== undefined) { out[id] = own[at]; break; }
      at = parent[at] ?? '';
    }
  }
  return out;
}

// ----------------------------------------------------------------- paragraphs

type Token = string | { math: XmlNode; display: boolean };

interface Stats { displayed: number; inline: string[]; incomplete: number; images: number; footnotes: number }

const newStats = (): Stats => ({ displayed: 0, inline: [], incomplete: 0, images: 0, footnotes: 0 });

/** Wrappers whose content is part of the running text. */
const TRANSPARENT = new Set([
  'w:hyperlink', 'w:ins', 'w:moveTo', 'w:smartTag', 'w:sdt', 'w:sdtContent', 'w:fldSimple', 'w:customXml', 'w:dir', 'w:bdo',
  'mc:AlternateContent', 'mc:Choice',
]);

function readRun(r: XmlNode, stats: Stats, boxes: XmlNode[]): string {
  let text = '';
  for (const c of r.children) {
    switch (c.tag) {
      case 'w:t': text += c.text; break;
      case 'w:tab': text += '\t'; break;
      case 'w:br': case 'w:cr': text += '\n'; break;
      case 'w:noBreakHyphen': text += '-'; break;
      case 'w:footnoteReference': case 'w:endnoteReference': stats.footnotes++; break;
      case 'mc:AlternateContent': text += readRun(childOf(c, 'mc:Choice') ?? c, stats, boxes); break;
      case 'w:drawing': case 'w:pict':
        if (contains(c, 'w:txbxContent')) boxes.push(c);
        else stats.images++;
        break;
    }
  }
  if (val(childOf(childOf(r, 'w:rPr'), 'w:vertAlign')) === 'superscript' && /^[0-9,*†‡ ]+$/.test(text)) {
    text = text.replace(/[0-9]/g, d => SUPERSCRIPT[d]);
  }
  return text;
}

function readTokens(n: XmlNode, stats: Stats, boxes: XmlNode[]): Token[] {
  const out: Token[] = [];
  for (const c of n.children) {
    if (c.tag === 'w:r') out.push(readRun(c, stats, boxes));
    else if (c.tag === 'm:oMath') out.push({ math: c, display: false });
    else if (c.tag === 'm:oMathPara') {
      for (const m of c.children) if (m.tag === 'm:oMath') out.push({ math: m, display: true });
    } else if (TRANSPARENT.has(c.tag)) out.push(...readTokens(c, stats, boxes));
  }
  return out;
}

const tidy = (s: string) => s.replace(/[ \t]+$/gm, '').replace(/^\n+|\n+$/g, '');

/** Every equation written as plain text, for use in a sentence, heading or table cell. */
function inlineText(tokens: Token[], stats: Stats): string {
  return tidy(tokens.map(t => {
    if (typeof t === 'string') return t;
    const s = ommlToText(t.math);
    if (s) stats.inline.push(s);
    return s;
  }).join(''));
}

function displayed(math: XmlNode, stats: Stats, label = '', punctuation = ''): string {
  const { latex, complete } = ommlToLatex(math);
  if (!latex) return '';
  stats.displayed++;
  if (!complete) stats.incomplete++;
  return `$$ ${latex}${punctuation} $$${label ? ` ${label}` : ''}`;
}

/** What may stand beside a displayed equation: closing punctuation and its number, "(3)" or "(A.1)". */
const BESIDE_EQUATION = /^([,.;]?)\s*(\((?:[A-Z]\.)?\d{1,3}[a-z]?\))?$/;

/** An equation alone on its line, with its number → "$$ … $$ (3)"; null when it is part of a sentence. */
function equationLines(tokens: Token[], stats: Stats): string[] | null {
  const maths = tokens.filter((t): t is Exclude<Token, string> => typeof t !== 'string');
  if (!maths.length) return null;
  const beside = BESIDE_EQUATION.exec(tokens.filter(t => typeof t === 'string').join('').trim());
  if (!beside) return null;
  return maths
    .map((t, i) => (i === maths.length - 1 ? displayed(t.math, stats, beside[2], beside[1]) : displayed(t.math, stats)))
    .filter(Boolean);
}

// --------------------------------------------------------------------- blocks

interface Piece {
  kind: 'p' | 'list' | 'table';
  text: string;
  bullet?: boolean;
}

interface Context {
  stats: Stats;
  numbering: Record<string, string>;
  listStyles: Record<string, string>;
  hasTitleStyle: boolean;
  titleDone: boolean;
  counters: Record<string, number>;
  pieces: Piece[];
}

/** Paragraphs of a cell, including those of nested tables, in order. */
function cellParagraphs(n: XmlNode): XmlNode[] {
  return n.children.flatMap(c => (c.tag === 'w:p' ? [c] : /^w:(?:tbl|tr|tc|sdt|sdtContent)$/.test(c.tag) ? cellParagraphs(c) : []));
}

const elements = (n: XmlNode, tag: string): XmlNode[] =>
  n.children.flatMap(c => (c.tag === tag ? [c] : TRANSPARENT.has(c.tag) ? elements(c, tag) : []));

/** Rows as text: tabs, or "| a | b |" when a tab could not show an empty first or last cell. */
function rowsText(rows: string[][]): string {
  const pipes = rows.some(r => !r[0] || !r[r.length - 1] || r.some(c => c.includes('|')));
  return rows
    .map(r => (pipes ? `| ${r.map(c => c.replace(/\|/g, '\\|')).join(' | ')} |` : r.join('\t')))
    .join('\n');
}

/**
 * A table keeps its columns: a merged cell that spans three of them is followed
 * by two blanks, and one that continues from the row above is blank. Tables
 * that only position something are unwrapped — an equation beside its number,
 * a one-column box, a picture beside text.
 */
function readTable(tbl: XmlNode, ctx: Context): void {
  const { stats, pieces } = ctx;
  const trs = elements(tbl, 'w:tr').map(tr => ({ tr, tcs: elements(tr, 'w:tc') }));

  const rowTokens = trs.map(({ tcs }) => tcs.flatMap(cellParagraphs).flatMap(p => [...readTokens(p, newStats(), []), ' ']));
  const used = rowTokens.filter(t => t.some(x => typeof x !== 'string' || x.trim()));
  if (used.length && used.every(t => equationLines(t, newStats()))) {
    for (const t of used) for (const line of equationLines(t, stats) ?? []) pieces.push({ kind: 'p', text: line });
    return;
  }

  // Counted apart: an unwrapped table is read a second time, as paragraphs.
  const found = newStats();
  const rows: { cells: string[]; full: boolean }[] = trs.map(({ tr, tcs }) => {
    const before = Number(val(childOf(childOf(tr, 'w:trPr'), 'w:gridBefore')) ?? 0);
    const cells: string[] = Array(before).fill('');
    for (const tc of tcs) {
      const pr = childOf(tc, 'w:tcPr');
      const merge = childOf(pr, 'w:vMerge');
      const continued = !!merge && val(merge) !== 'restart';
      cells.push(continued ? '' : cellParagraphs(tc)
        .map(p => inlineText(readTokens(p, found, []), found).replace(/\s+/g, ' ').trim())
        .filter(Boolean).join(' '));
      for (let i = Number(val(childOf(pr, 'w:gridSpan')) ?? 1); i > 1; i--) cells.push('');
    }
    return { cells, full: tcs.length === 1 && cells.length > 1 };
  }).filter(r => r.cells.some(Boolean));
  const count = () => {
    stats.inline.push(...found.inline);
    stats.images += found.images;
    stats.footnotes += found.footnotes;
  };
  if (!rows.length) { count(); return; }

  const width = Math.max(...rows.map(r => r.cells.length));
  for (const r of rows) while (r.cells.length < width) r.cells.push('');
  // A column with nothing in it held pictures or spacing.
  const keep = Array.from({ length: width }, (_, c) => c).filter(c => rows.some(r => r.cells[c]));
  if (keep.length === 1) {
    for (const { tcs } of trs) for (const tc of tcs) readBlocks(tc, ctx);
    return;
  }

  count();

  // A note across the full width under the last row is not a row.
  const notes: string[] = [];
  while (rows.length > 1 && rows[rows.length - 1].full) notes.unshift(rows.pop()!.cells.find(Boolean) ?? '');

  pieces.push({ kind: 'table', text: rowsText(rows.map(r => keep.map(c => r.cells[c]))) });
  for (const n of notes) pieces.push({ kind: 'p', text: n });
}

function readParagraph(p: XmlNode, ctx: Context): void {
  const { stats, pieces, counters } = ctx;
  const boxes: XmlNode[] = [];
  const tokens = readTokens(p, stats, boxes);
  const pPr = childOf(p, 'w:pPr');
  const style = val(childOf(pPr, 'w:pStyle')) ?? '';
  const heading = /^heading\s*([1-6])$/i.exec(style);
  const isTitle = /^title$/i.test(style);
  const endList = () => { for (const k of Object.keys(counters)) delete counters[k]; };

  const add = () => {
    const ownNum = val(childOf(childOf(pPr, 'w:numPr'), 'w:numId'));
    const numId = ownNum ?? ctx.listStyles[style] ?? (/^list\s?(?:bullet|number)\s?\d?$/i.test(style) ? style : '0');
    const isList = numId !== '0' && !heading && !isTitle;

    if (!isList && !heading && !isTitle) {
      const eq = equationLines(tokens, stats);
      if (eq) {
        endList();
        for (const line of eq) pieces.push({ kind: 'p', text: line });
        return;
      }
      // "… is given by" + displayed equation + "where …" in one paragraph.
      if (tokens.some(t => typeof t !== 'string' && t.display)) {
        endList();
        let run: Token[] = [];
        const flush = () => {
          const s = inlineText(run, stats).trim();
          if (s) pieces.push({ kind: 'p', text: s });
          run = [];
        };
        for (const t of tokens) {
          if (typeof t === 'string' || !t.display) { run.push(t); continue; }
          flush();
          const line = displayed(t.math, stats);
          if (line) pieces.push({ kind: 'p', text: line });
        }
        flush();
        return;
      }
    }

    const line = inlineText(tokens, stats);
    if (!line.trim()) return;
    const flat = line.replace(/\n/g, ' ');

    // An affiliation set in a list style keeps its own "¹" label.
    if (isList && !/^\s*[⁰¹²³⁴-⁹]/.test(line)) {
      const fmt = ctx.numbering[numId] ?? (/number/i.test(numId) ? 'decimal' : 'bullet');
      const bullet = fmt === 'bullet' || fmt === 'none';
      if (!bullet) counters[numId] = (counters[numId] || 0) + 1;
      pieces.push({ kind: 'list', bullet, text: (bullet ? '- ' : `${counters[numId]}. `) + flat });
      return;
    }
    // Any non-list paragraph ends a numbered run.
    endList();

    if (isTitle && !ctx.titleDone) {
      ctx.titleDone = true;
      pieces.push({ kind: 'p', text: `# ${flat}` });
    } else if (heading) {
      const lvl = Number(heading[1]);
      if (lvl === 1 && !ctx.titleDone && !ctx.hasTitleStyle && pieces.length === 0 && !isKnownHeading(flat) && flat.length <= 250) {
        ctx.titleDone = true;
        pieces.push({ kind: 'p', text: `# ${flat}` });
      } else {
        pieces.push({ kind: 'p', text: (lvl === 1 ? '## ' : lvl === 2 ? '### ' : '#### ') + flat });
      }
    } else {
      pieces.push({ kind: 'p', text: line });
    }
  };
  add();

  // Text boxes anchored in this paragraph follow it.
  const readBoxes = (n: XmlNode) => {
    for (const c of n.children) {
      if (c.tag === 'w:txbxContent') readBlocks(c, ctx);
      else if (c.tag !== 'mc:Fallback') readBoxes(c);
    }
  };
  boxes.forEach(readBoxes);
}

function readBlocks(parent: XmlNode, ctx: Context): void {
  for (const n of parent.children) {
    if (n.tag === 'w:p') readParagraph(n, ctx);
    else if (n.tag === 'w:tbl') {
      for (const k of Object.keys(ctx.counters)) delete ctx.counters[k];
      readTable(n, ctx);
    } else if (TRANSPARENT.has(n.tag)) readBlocks(n, ctx);
  }
}

// --------------------------------------------------------------------- output

const TYPED_BULLET = /^\s*[•▪◦‣–]\s+\S/;

/**
 * Bullets typed as characters ("– first", "• second") count as list items when
 * they sit next to another list item.
 */
function adoptTypedBullets(pieces: Piece[]): void {
  const typed = (p?: Piece) => !!p && p.kind === 'p' && TYPED_BULLET.test(p.text) && !p.text.includes('\n');
  const mark = pieces.map((p, i) => typed(p)
    && [pieces[i - 1], pieces[i + 1]].some(q => typed(q) || q?.kind === 'list'));
  pieces.forEach((p, i) => { if (mark[i]) { p.kind = 'list'; p.bullet = true; } });
}

/** Where a numbered list is followed by a separate bulleted one (or the reverse). */
function listBreaks(pieces: Piece[]): Set<number> {
  const out = new Set<number>();
  for (let i = 0; i < pieces.length; i++) {
    if (pieces[i].kind !== 'list') continue;
    let end = i;
    while (pieces[end + 1]?.kind === 'list') end++;
    let turn = i;
    while (turn <= end && pieces[turn].bullet === pieces[i].bullet) turn++;
    const restSame = pieces.slice(turn, end + 1).every(p => p.bullet !== pieces[i].bullet);
    if (turn - i >= 2 && end - turn + 1 >= 2 && restSame) out.add(turn);
    i = end;
  }
  return out;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Exported for tests. `numberingXml` and `stylesXml` are the parts of the same name, when present. */
export function docxXmlToText(
  documentXml: string, numberingXml: string | null = null, stylesXml: string | null = null,
): ReadResult {
  const root = parseXml(documentXml);
  const doc = childOf(root, 'w:document') ?? root;
  const body = childOf(doc, 'w:body') ?? doc;
  const stats = newStats();
  const ctx: Context = {
    stats,
    numbering: parseNumbering(numberingXml),
    listStyles: parseListStyles(stylesXml),
    hasTitleStyle: /<w:pStyle\b[^>]*w:val="Title"/i.test(documentXml),
    titleDone: false,
    counters: {},
    pieces: [],
  };
  readBlocks(body, ctx);

  const { pieces } = ctx;
  adoptTypedBullets(pieces);
  const breaks = listBreaks(pieces);
  let text = '';
  pieces.forEach((piece, i) => {
    const prev = pieces[i - 1];
    if (prev) {
      const tight =
        (prev.kind === 'list' && piece.kind === 'list' && !breaks.has(i)) ||
        (piece.kind === 'table' && prev.kind === 'p' && /^\s*table\s+([IVXLC]+|\d+)\b/i.test(prev.text));
      text += tight ? '\n' : '\n\n';
    }
    text += piece.text;
  });

  const notes: string[] = [];
  if (stats.displayed) {
    notes.push(`${plural(stats.displayed, 'Word equation')} converted to equation blocks — compare ${stats.displayed === 1 ? 'it' : 'them'} with your document.`);
  }
  if (stats.incomplete) {
    notes.push(`${plural(stats.incomplete, 'Word equation')} ${stats.incomplete === 1 ? 'uses' : 'use'} a symbol or layout that could not be fully converted — correct ${stats.incomplete === 1 ? 'it' : 'them'} after importing.`);
  }
  if (stats.inline.length) {
    notes.push(`${plural(stats.inline.length, 'equation')} inside sentences or tables turned into plain text, such as “${stats.inline.find(s => s.length > 2) ?? stats.inline[0]}”, because text can't hold equations.`);
  }
  if (stats.images) {
    notes.push(`${plural(stats.images, 'image')} skipped — upload ${stats.images === 1 ? 'it' : 'them'} on the figure blocks after importing.`);
  }
  if (stats.footnotes) {
    notes.push(`${plural(stats.footnotes, 'footnote')} left out — the paper has no footnotes, so add anything you need to the text.`);
  }
  return { text, notes };
}
