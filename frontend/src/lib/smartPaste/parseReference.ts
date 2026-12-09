import type { ReferenceFields } from './types';

export interface ParsedReference {
  ref: ReferenceFields;
  /** True when at least a title and a year were found. */
  ok: boolean;
  reason: string;
}

const LABEL_RE = /^\s*(?:\[\d{1,3}\]|\d{1,3}\.)\s*/;
const DOI_RE = /10\.\d{4,9}\/[^\s,;"”]+/;
const URL_RE = /https?:\/\/[^\s,;"”]+/;
// A 19xx/20xx year that is not part of a longer number or an id like 2010.11929.
const YEAR_RE = /(?<![\d.])(?:19|20)\d{2}(?![\d]|\.\d)/g;

const empty = (): ReferenceFields => ({ authors: '', title: '', venue: '', year: '', doi: '', url: '' });

export function stripReferenceLabel(s: string): string {
  return s.replace(LABEL_RE, '');
}

/** "A. Smith, B. Jones, and C. Wang" → "A. Smith, B. Jones, C. Wang" */
function normalizeAuthors(s: string): string {
  return s
    .trim()
    .replace(/,\s*$/, '')
    .replace(/,?\s+and\s+/g, ', ')
    .replace(/,\s*,/g, ',')
    .trim();
}

function trimTrailing(s: string, chars: RegExp): string {
  return s.replace(chars, '');
}

function extractIds(s: string): { doi: string; url: string } {
  const doi = s.match(DOI_RE)?.[0] ?? '';
  const url = s.match(URL_RE)?.[0] ?? '';
  return {
    doi: trimTrailing(doi, /[.)]+$/),
    url: trimTrailing(url, /[.)]+$/),
  };
}

/** Index of the last plausible publication year in `s`, or -1. */
function lastYear(s: string): { year: string; index: number } {
  let year = '';
  let index = -1;
  YEAR_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = YEAR_RE.exec(s)) !== null) {
    year = m[0];
    index = m.index;
  }
  return { year, index };
}

/** IEEE: `A. Author and B. Author, "Title," in Venue, vol. x, pp. y, 2020, doi: …` */
function parseIeee(s: string): ParsedReference | null {
  const open = s.search(/["“]/);
  if (open < 0) return null;
  const closeRel = s.slice(open + 1).search(/["”]/);
  if (closeRel < 0) return null;
  const close = open + 1 + closeRel;

  const ref = empty();
  ref.authors = normalizeAuthors(s.slice(0, open));
  ref.title = s.slice(open + 1, close).trim().replace(/[,.]\s*$/, '').trim();

  const rest = s.slice(close + 1);
  Object.assign(ref, extractIds(rest));

  // Year search ignores the DOI and URL so their digits never count.
  let masked = rest;
  for (const id of [ref.doi, ref.url]) if (id) masked = masked.split(id).join(' '.repeat(id.length));
  const { year, index: yearIdx } = lastYear(masked);
  ref.year = year;

  // Venue ends at the first of: vol./no./pp./doi/URL, or the year (with a
  // short "Jun. " style month before it).
  const cuts = [
    /,\s*vol\./i, /,\s*no\./i, /,\s*pp?\./i, /,\s*art\.\s*no\./i, /,?\s*doi\b/i,
    /,?\s*https?:\/\//i, /,\s*10\.\d{4,9}\//,
  ].map(re => rest.search(re)).filter(i => i >= 0);
  if (yearIdx >= 0) {
    const comma = rest.lastIndexOf(',', yearIdx);
    cuts.push(comma >= 0 && yearIdx - comma <= 14 ? comma : yearIdx);
  }
  const cut = cuts.length ? Math.min(...cuts) : -1;

  let venue = cut >= 0 ? rest.slice(0, cut) : rest;
  venue = venue.replace(/^[\s,.]+/, '').replace(/^in:?\s+/i, '').replace(/[\s,]+$/, '');
  if (cut < 0) venue = venue.replace(/\.$/, '');
  ref.venue = venue.trim();

  const ok = !!ref.title && !!ref.year;
  return {
    ref,
    ok,
    reason: ok ? 'Parsed as an IEEE-style reference' : 'IEEE-style reference without a year — check fields',
  };
}

/** APA-like: `Smith, J., & Jones, B. (2015). Title. Venue, 1(2), 3–4.` */
function parseApa(s: string): ParsedReference | null {
  const m = s.match(/^(.+?)\s*\(((?:19|20)\d{2})[a-z]?(?:,[^)]*)?\)\.?\s*(.+?)(?:\.|(?<=[?!]))\s+(.+)$/);
  if (!m) return null;
  const ref = empty();
  ref.authors = normalizeAuthors(m[1]);
  ref.year = m[2];
  ref.title = m[3].trim();
  const tail = m[4];
  Object.assign(ref, extractIds(tail));
  let venue = tail;
  for (const id of [ref.url, ref.doi]) if (id) venue = venue.split(id).join('');
  ref.venue = venue
    .replace(/\b(?:doi:\s*|https?:\/\/(?:dx\.)?doi\.org\/?)\s*$/i, '')
    .replace(/[\s.,]+$/, '')
    .trim();
  return { ref, ok: !!ref.title, reason: 'Parsed as an APA-style reference' };
}

/** Splits one reference string into ReferenceEntry fields. Never invents text. */
export function parseReference(input: string): ParsedReference {
  const s = stripReferenceLabel(input).trim();
  const ieee = parseIeee(s);
  if (ieee?.ok) return ieee;
  const apa = parseApa(s);
  if (apa?.ok) return apa;
  if (ieee) return ieee;
  const ref = empty();
  ref.title = s;
  const ids = extractIds(s);
  return {
    ref: { ...ref, doi: ids.doi, url: ids.url },
    ok: false,
    reason: 'Could not split reference — check fields',
  };
}
