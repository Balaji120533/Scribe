import { mdHeadingLevel, plain } from './markdown';

// Line-level patterns shared by segmentation and classification. Each one
// recognises a structural marker; none of them is ever used to change text
// other than removing that marker. The helper functions below look through
// Markdown markup ("## ", "**…**"); the raw RE patterns expect plain(line).

export const RE = {
  /** "References", "REFERENCES", "VII. References", "Bibliography:" */
  referencesHeading: /^\s*(?:[IVXLC]+\.\s*|\d{1,2}\.?\s*)?(?:references|bibliography)\s*:?\s*$/i,
  /** "Abstract—…", "Abstract: …", "Abstract" alone */
  abstract: /^\s*abstract\b\s*[—–:.\-]?\s*/i,
  /** "Index Terms—…", "Keywords: …", "Keywords" alone */
  keywords: /^\s*(?:index\s+terms|key\s*words?)\b\s*(?:[—–:.\-]\s*|$)/i,
  /** "Fig. 1: …", "Figure 2. …" — a separator after the number is required,
   *  so prose like "Fig. 1 shows …" is not a caption. */
  // "Fig. 1:" / "Figure 2." — or "Fig. 1 (overview):", where only "Fig. 1 "
  // is stripped so the parenthetical stays in the caption.
  figure: /^\s*(?:figure|fig\.?)\s*\d+(?:\s*[.:—–\-]\s*|\s*(?=\([^)]{1,80}\)\s*[.:—–\-]))/i,
  /** "Table I", "TABLE 2: …"; group 2 is the optional separator. */
  tableCaption: /^\s*table\s+([IVXLC]+|\d+)\b\s*([.:—–\-]?)\s*/i,

  sub3: /^\s*\d+\.\d+\.\d+\.?\s+\S/,
  sub2num: /^\s*\d+\.\d+\.?\s+\S/,
  sub2alpha: /^\s*[A-H]\.\s+[A-Z]/,
  romanHeading: /^\s*[IVXLC]+\.\s+\S/,
  arabicHeading: /^\s*\d{1,2}\.?\s+[A-Z]/,

  bullet: /^\s*[-•*▪◦‣–]\s+/,
  /** "1.", "2)", "(3)", "a)" — and "4:", as algorithm steps are numbered */
  numbered: /^\s*(?:\d{1,3}[.):]|\(\d{1,3}\)|[a-z][.)])\s+/,

  pageNumber: /^\s*\d{1,4}\s*$/,
  /** Leading heading numbering: "IV.", "iv.", "2.", "2.1", "2.1.3.", "B.", "1)", "a)" */
  headingNumber: /^\s*(?:[IVXLC]+\.|[ivxlc]+\.|\d+(?:\.\d+)*[.)]?|[A-H]\.|[a-h]\))\s+/,
  /** "a) Thermal Model", "2) Queueing Dynamics" — IEEE's run-in heading labels */
  sub3paren: /^\s*(?:[a-h]|\d{1,2})\)\s+[A-Z]/,
  /** A reference entry label at the start of a line: "[12]" or "12. " */
  referenceLabel: /^\s*(?:\[\d{1,3}\]|\d{1,3}\.\s)/,
};

const KNOWN_HEADINGS = new Set([
  'introduction', 'related work', 'related works', 'background', 'literature review',
  'method', 'methods', 'methodology', 'proposed method', 'proposed approach',
  'system model', 'system design', 'problem formulation', 'implementation',
  'experiments', 'experimental setup', 'experimental results', 'evaluation',
  'performance evaluation', 'results', 'results and discussion', 'discussion',
  'conclusion', 'conclusions', 'conclusion and future work', 'conclusions and future work',
  'future work', 'acknowledgment', 'acknowledgments', 'acknowledgement', 'acknowledgements',
]);

/** "Introduction", "2 Related Work", "CONCLUSION" — numbering is ignored. */
export function isKnownHeading(line: string): boolean {
  const t = plain(line).trim().replace(RE.headingNumber, '').trim().toLowerCase();
  return KNOWN_HEADINGS.has(t);
}

export function isAllCapsHeading(line: string): boolean {
  const t = plain(line).trim();
  if (t.length < 2 || t.length > 60) return false;
  if (/[|\t=$\\]/.test(t) || /\.$/.test(t)) return false;
  const letters = t.match(/[A-Za-zÀ-ɏ]/g) ?? [];
  if (letters.length < 2) return false;
  return t === t.toUpperCase() && t !== t.toLowerCase();
}

const SMALL_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'nor', 'but', 'for', 'of', 'in', 'on', 'at',
  'to', 'by', 'via', 'with', 'from', 'as', 'vs', 'vs.', 'into', 'over',
]);

/** Short line in Title Case with no trailing punctuation: "Data Collection". */
export function isTitleCaseHeading(line: string): boolean {
  const t = line.trim();
  if (!t || t.length > 80 || /[.,;:!?]$/.test(t)) return false;
  // "Algorithm 1: …", "Theorem 2 (…)" label a block; they do not open a section.
  if (/^(?:algorithm|listing|theorem|lemma|definition|proposition|corollary|remark|example|assumption|proof)\b\s*(?:\d|[.:(])/i.test(t)) return false;
  const words = t.split(/\s+/);
  if (words.length > 8) return false;
  if (!/^[A-ZÀ-Þ\d]/.test(words[0])) return false;
  return words.every(w => /^[A-ZÀ-Þ\d(“"']/.test(w) || SMALL_WORDS.has(w.toLowerCase()));
}

export function isBulletLine(line: string | undefined): boolean {
  return !!line && RE.bullet.test(line);
}

export function isNumberedLine(line: string | undefined): boolean {
  return !!line && RE.numbered.test(line);
}

export function isListLine(line: string | undefined): boolean {
  return isBulletLine(line) || isNumberedLine(line);
}

/** A table row: pipe- or tab-separated. */
export function isRowLine(line: string | undefined): boolean {
  return !!line && (line.includes('|') || line.includes('\t'));
}

/**
 * "TABLE I" / "Table 2: Results" is a caption; "Table 2 shows …" is prose.
 * A caption has a separator, nothing after the number, or is upper-case "TABLE"
 * not followed by a lower-case word ("TABLE 1 summarizes …" is a sentence).
 */
export function isTableCaption(input: string): boolean {
  const line = plain(input);
  const m = RE.tableCaption.exec(line);
  if (!m) return false;
  const rest = line.slice(m[0].length);
  return m[2] !== '' || rest.trim() === '' || (/^\s*TABLE\b/.test(line) && !/^[a-z]/.test(rest));
}

/** Lines that always stand alone as their own segment (headings). */
export function isStandaloneHeadingLine(line: string, prev?: string, next?: string): boolean {
  if (mdHeadingLevel(line)) return true;
  const t = plain(line).trim();
  if (!t || t.length > 100 || /\.$/.test(t)) return false;
  // Sub-headings need a capital after the number so a wrapped line starting
  // with a decimal ("3.5 times faster …") is not split off as a heading.
  if (/^\d+\.\d+(?:\.\d+)?\.?\s+[A-ZÀ-Þ]/.test(t)) return true;
  if (t.length > 80) return false;
  if (RE.sub2alpha.test(t)) return true;
  if (RE.romanHeading.test(t)) return true;
  if (RE.arabicHeading.test(t)) return !(isNumberedLine(prev) || isNumberedLine(next));
  if (isKnownHeading(t)) return true;
  return isAllCapsHeading(t);
}

/** Lines that start a new segment but keep their continuation lines. */
export function isStartMarkerLine(input: string): boolean {
  const line = plain(input);
  return RE.abstract.test(line) || RE.keywords.test(line) || RE.figure.test(line) || isTableCaption(line);
}
