import { uid } from '@/types/paper-form';
import { deriveFields, parseTableRows, rawLines } from './derive';
import { isEditorialNote, isPlaceholderNote, mdHeadingLevel, plain } from './markdown';
import { isLinearEquation } from './linearMath';
import {
  RE, isAllCapsHeading, isBulletLine, isKnownHeading, isNumberedLine, isRowLine,
  isStartMarkerLine, isTableCaption, isTitleCaseHeading,
} from './patterns';
import { MAX_EQUATION_WIDTH, equationWidth } from './equationWidth';
import { flagNumberShifts } from './numberShifts';
import { parseReference } from './parseReference';
import { segmentRaw, type Segment } from './segment';
import type { Confidence, ImportBlock, ImportBlockType } from './types';

export function makeBlock(
  type: ImportBlockType,
  raw: string,
  confidence: Confidence,
  reason: string,
  opts: { level?: 2 | 3; listStyle?: 'bullet' | 'numbered' } = {},
): ImportBlock {
  return { id: uid(), type, raw, confidence, reason, ...deriveFields(type, raw, opts) };
}

const NL = '\n';

/** A bracketed placeholder note ending a caption (the space before it stays in the caption's raw). */
const TRAILING_NOTE = /\[\s*(?:figure|fig\.?|image|insert|placeholder|diagram)\b[^\]]*\]\s*$/i;

/** "*These authors contributed equally… supported by Grant …": a first-page footnote, not a name or address. */
const AUTHOR_NOTE = /\b(?:contributed equally|equal contribution|supported (?:in part )?by|funded by|under grant|corresponding authors)\b/i;

/** Several lines that read as program code or a config file rather than prose. */
function isCodeLike(lines: string[]): boolean {
  if (lines.length < 4) return false;
  const code = lines.filter(l => /[{};]\s*$|^\s*[{}\])]+,?\s*$|^\s*["'][\w.-]+["']\s*:|=>|<-|\)\s*:\s*$/.test(l)).length;
  return code / lines.length >= 0.5;
}

const PRE_HEADING_REASON = "Text before the first heading — will go into an 'Introduction' section";

/** Would this single line be read as a heading by rules 10–13? */
function matchesNumberedOrKnownHeading(t: string): boolean {
  if (t.length <= 100 && (RE.sub3.test(t) || RE.sub2num.test(t))) return true;
  if (t.length > 80 || /\.$/.test(t)) return false;
  return RE.sub2alpha.test(t) || RE.romanHeading.test(t) || RE.arabicHeading.test(t) || isKnownHeading(t);
}

/** Is the segment after `i` ordinary prose (so a short line before it is a heading)? */
function nextIsProse(segs: Segment[], i: number): boolean {
  const next = segs[i + 1];
  if (!next || next.kind !== 'body') return false;
  if (isStartMarkerLine(next.lines[0])) return false;
  return next.lines.length >= 2 || next.lines[0].trim().length > 80;
}

/**
 * The title block region: when the first segment before the abstract runs
 * straight into author lines (no blank line), split its first line off as
 * the title. Returns the adjusted segment list and whether a split happened.
 */
function splitTitle(segs: Segment[], abstractIdx: number): { segs: Segment[]; split: boolean } {
  const first = segs[0];
  if (abstractIdx < 1 || !first || first.kind !== 'body') return { segs, split: false };
  const tooLong = first.lines.length > 3;
  const glued = abstractIdx === 1 && first.lines.length >= 2;
  if (!tooLong && !glued) return { segs, split: false };
  return {
    segs: [
      { lines: [first.lines[0]], kind: 'body' },
      { lines: first.lines.slice(1), kind: 'body' },
      ...segs.slice(1),
    ],
    split: true,
  };
}

/**
 * Classifies segments with the ordered rule table in CLAUDE.md (first match
 * wins). Every rule records the `reason` it fired, and every block keeps its
 * exact `raw` slice.
 */
export function classify(all: Segment[]): ImportBlock[] {
  // Notes in brackets above the title ("[REVIEWER CHECK: …]") are set aside, so
  // the title is still the first thing the rules below see.
  let lead = 0;
  while (lead < all.length - 1 && all[lead].kind === 'body' && all[lead].lines.length === 1
    && /^\s*\[[^\]]*\s[^\]]*\]\s*$/.test(plain(all[lead].lines[0]))) lead++;
  const notes = all.slice(0, lead).map(s => makeBlock('ignore', segmentRaw(s), 'low', NOTE_REASON));
  return [...notes, ...classifySegments(all.slice(lead))];
}

const NOTE_REASON = 'Note in brackets — left out of the paper; change its type to keep it';

function classifySegments(input: Segment[]): ImportBlock[] {
  const firstAbstract = input.findIndex(s => s.kind === 'body' && RE.abstract.test(plain(s.lines[0])));
  const { segs, split } = splitTitle(input, firstAbstract);
  const abstractIdx = split ? firstAbstract + 1 : firstAbstract;

  const blocks: ImportBlock[] = [];
  let seenHeading = false;
  let authorsDone = false;

  segs.forEach((seg, i) => {
    const raw = segmentRaw(seg);
    const push = (
      type: ImportBlockType, confidence: Confidence, reason: string,
      opts?: { level?: 2 | 3; listStyle?: 'bullet' | 'numbered' },
    ) => {
      if (type === 'heading' || type === 'subheading') seenHeading = true;
      blocks.push(makeBlock(type, raw, confidence, reason, opts));
    };

    // Segment kinds decided during segmentation.
    if (seg.kind === 'noise') return push('ignore', 'low', 'Looks like a page number or running header');
    if (seg.kind === 'refsHeading') {
      return push('ignore', 'high', "'References' heading — the reference list is added automatically");
    }
    if (seg.kind === 'reference') {
      const parsed = parseReference(rawLines(raw).join(' '));
      if (/^[—–-]+$/.test(parsed.ref.authors)) {
        return push('reference', 'low', "'—' stands for the authors of the reference above — fill in their names");
      }
      return push('reference', parsed.ok && !parsed.check ? 'high' : 'low', parsed.reason);
    }
    if (seg.kind === 'math') {
      return equationWidth(deriveFields('equation', raw).latex ?? '') > MAX_EQUATION_WIDTH
        ? push('equation', 'low', 'Very long equation — it is shrunk to fit one column and may be hard to read; consider splitting it into two')
        : push('equation', 'high', 'Matched display-math delimiters');
    }
    if (seg.kind === 'afterRefs') {
      return push('ignore', 'low', 'Text after the reference list — left out of the paper; change its type to keep it');
    }

    // Patterns are tested on the line with Markdown markup removed.
    const first = plain(seg.lines[0]);
    const t = first.trim();
    const single = seg.lines.length === 1;
    const md = mdHeadingLevel(seg.lines[0]);

    // 3–4: abstract and keywords markers.
    if (RE.abstract.test(first)) return push('abstract', 'high', "Starts with 'Abstract'");
    if (RE.keywords.test(first)) return push('keywords', 'high', "Starts with 'Keywords' / 'Index Terms'");

    // 5: title — the first segment, short, before the abstract.
    if (i === 0 && abstractIdx !== 0) {
      if (md === 1 && single) {
        return push('title', 'high', "Markdown '#' title on the first line");
      }
      const lastLine = plain(seg.lines[seg.lines.length - 1]).trim();
      const titleish = seg.lines.length <= 3 && raw.length <= 250 && !/\.$/.test(lastLine)
        && !RE.figure.test(first) && !isTableCaption(first)
        && !(abstractIdx < 0 && single && matchesNumberedOrKnownHeading(t));
      if (titleish) {
        if (abstractIdx > 0 && split) {
          return push('title', 'low', 'Assumed the first line is the title — the lines below it look like author details');
        }
        if (abstractIdx > 0) return push('title', 'high', 'First line, before the abstract');
        return push('title', 'low', 'First line of the draft — no abstract found after it');
      }
    }

    // 6: between title and abstract — author / affiliation lines, read as
    // one block so names, affiliation markers and e-mails can be matched up.
    if (abstractIdx > 0 && i < abstractIdx) {
      if (authorsDone) return;
      authorsDone = true;
      let end = abstractIdx;
      while (end - 1 > i && AUTHOR_NOTE.test(segmentRaw(segs[end - 1]))
        && /^\s*[*†‡§]|[.]\s*$/.test(segmentRaw(segs[end - 1]))) end--;
      const regionRaw = segs.slice(i, end).map(segmentRaw).join(NL);
      const block = makeBlock('authors', regionRaw, 'low', '');
      const data = block.authorData!;
      const nA = data.authors.length;
      const nF = data.affiliations.length;
      const ok = nA > 0 && nF > 0;
      block.confidence = ok ? 'high' : 'low';
      block.reason = ok
        ? `Found ${nA} author${nA === 1 ? '' : 's'} and ${nF} affiliation${nF === 1 ? '' : 's'}`
        : nA > 0
          ? 'Found author names but no affiliation — check them, or add it in the Authors tab'
          : 'Text between the title and the abstract — could not find author names';
      blocks.push(block);
      for (const s of segs.slice(end, abstractIdx)) {
        blocks.push(makeBlock('ignore', segmentRaw(s), 'low', 'Author footnote (contribution, funding) — left out; put it in the Acknowledgment if you need it'));
      }
      return;
    }

    // 7: a single line wrapped in $…$
    if (single && /^\s*\$[^$]+\$\s*(?:\(\d{1,3}\))?\s*$/.test(first)) {
      return push('equation', 'high', 'Line wrapped in $…$');
    }

    // 7b: an equation typed as plain text ("L(θ) = Σ_(i=1)^N …   (1)").
    // Converted to LaTeX symbol for symbol, but always flagged for review.
    if (single && isLinearEquation(seg.lines[0])) {
      return push('equation', 'low', 'Equation typed as plain text — converted to LaTeX; check it renders as intended');
    }

    // 8: figure caption
    if (RE.figure.test(first)) {
      // A placeholder note at the end of the caption ("… [FIGURE OMITTED: insert
      // the diagram here.]") is split off and ignored, not printed in the caption.
      const note = TRAILING_NOTE.exec(raw);
      if (note && note.index > 0 && raw.slice(0, note.index).trim() && !RE.figure.test(note[0])) {
        blocks.push(makeBlock('figure', raw.slice(0, note.index), 'high', "Matched 'Fig. n:' caption"));
        blocks.push(makeBlock('ignore', raw.slice(note.index), 'low', 'Placeholder note — upload the image in the Figure block instead'));
        return;
      }
      return push('figure', 'high', "Matched 'Fig. n:' caption");
    }

    // 9: table caption, optionally followed by pipe/tab rows
    if (isTableCaption(first)) {
      const { rows, consistent } = parseTableRows(seg.lines.slice(1));
      if (!rows.length) return push('table', 'low', 'Table caption found but no rows — fill in the grid after applying');
      if (!consistent) return push('table', 'low', 'Table rows have different column counts — check the grid');
      return push('table', 'high', "Matched 'Table n' caption with rows");
    }
    if (seg.lines.length >= 2 && seg.lines.every(l => isRowLine(l))) {
      return push('table', 'low', 'Table rows without a caption');
    }

    // Placeholder notes such as "[FIGURE PLACEHOLDER: …]".
    if (single && isPlaceholderNote(t)) {
      return push('ignore', 'low', 'Placeholder note — upload the image in the Figure block instead');
    }

    if (single && isEditorialNote(t)) return push('ignore', 'low', NOTE_REASON);

    // Markdown headings: the number of "#" gives the level.
    if (single && md) {
      if (md <= 2) return push('heading', 'high', `Markdown '${'#'.repeat(md)}' heading`);
      const level = md === 3 && !RE.sub3.test(t) ? 2 : 3;
      return push('subheading', 'high', `Markdown '${'#'.repeat(md)}' heading`, { level });
    }

    if (single) {
      // 10–11: numbered / lettered sub-headings
      if (t.length <= 100 && RE.sub3.test(t)) return push('subheading', 'high', "Matched 'n.n.n' numbering", { level: 3 });
      if ((t.length <= 100 && RE.sub2num.test(t)) || (t.length <= 80 && RE.sub2alpha.test(t) && !/\.$/.test(t))) {
        return push('subheading', 'high', "Matched 'n.n' or 'A.' numbering", { level: 2 });
      }
      // 11b: "a) Thermal Throttling Model" on its own above a paragraph
      if (t.length <= 80 && RE.sub3paren.test(t) && !/[.;:,]$/.test(t)
        && isTitleCaseHeading(t.replace(RE.headingNumber, '')) && nextIsProse(segs, i)) {
        return push('subheading', 'low', "Short 'a)' line before a paragraph — probably a sub-heading", { level: 3 });
      }
      // 12: numbered section heading
      if (t.length <= 80 && !/\.$/.test(t) && (RE.romanHeading.test(t) || RE.arabicHeading.test(t))) {
        return push('heading', 'high', "Matched 'I.' / '1.' section numbering");
      }
      // 13: well-known section name
      if (isKnownHeading(t)) return push('heading', 'high', 'Common section name');
      // 14: ALL CAPS
      if (isAllCapsHeading(t)) return push('heading', 'low', 'ALL-CAPS line — probably a section heading');
      // 15: short Title Case line followed by prose
      if (isTitleCaseHeading(t) && nextIsProse(segs, i)) {
        return push('heading', 'low', 'Short Title-Case line before a paragraph — probably a heading');
      }
    }

    // 16–17: lists
    if (isBulletLine(first) && seg.lines.filter(l => isBulletLine(l)).length >= 2) {
      return push('list', 'high', 'Lines start with bullets', { listStyle: 'bullet' });
    }
    if (isNumberedLine(first) && seg.lines.filter(l => isNumberedLine(l)).length >= 2) {
      return push('list', 'high', 'Lines start with 1. / (1) / a)', { listStyle: 'numbered' });
    }

    // 18: lone page number (repeated lines are caught during segmentation)
    if (single && RE.pageNumber.test(first)) return push('ignore', 'low', 'Looks like a page number');

    if (isCodeLike(seg.lines)) {
      return push('paragraph', 'low', 'Looks like program code — the paper has no code block, so its lines run together; consider adding it as a figure');
    }

    // 19: paragraph
    if (!seenHeading) return push('paragraph', 'low', PRE_HEADING_REASON);
    return push('paragraph', 'high', 'Body text');
  });

  return flagNumberShifts(absorbTableParts(absorbEmptyMarkers(blocks)));
}

const isRowsOnly = (b: ImportBlock) => b.type === 'table' && rawLines(b.raw).every(l => isRowLine(l));
const hasRows = (b: ImportBlock) => rawLines(b.raw).some(l => isRowLine(l));

/**
 * "TABLE I" / "DAILY ENERGY CONSUMPTION…" / rows written as separate
 * paragraphs (common in Markdown and Word exports): join the caption
 * marker, an optional one-line caption and the rows into one table block.
 */
function absorbTableParts(blocks: ImportBlock[]): ImportBlock[] {
  const out: ImportBlock[] = [];
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (b.type !== 'table' || hasRows(b)) { out.push(b); continue; }

    let j = i + 1;
    const parts = [b.raw];
    const capCand = blocks[j];
    if (capCand && (capCand.type === 'heading' || capCand.type === 'paragraph')
      && rawLines(capCand.raw).length === 1 && !b.caption) {
      parts.push(capCand.raw);
      j++;
    }
    const rows = blocks[j];
    if (!rows || !isRowsOnly(rows)) { out.push(b); continue; }
    parts.push(rows.raw);

    const raw = parts.join(NL);
    const { consistent } = parseTableRows(rawLines(raw));
    out.push(makeBlock(
      'table', raw, consistent ? 'high' : 'low',
      consistent ? "Matched 'Table n' caption with rows" : 'Table rows have different column counts — check the grid',
    ));
    i = j;
  }
  return out;
}

/**
 * "Abstract" or "Keywords" alone on a line, followed by its text as a
 * separate paragraph: fold the paragraph into the marker block.
 */
function absorbEmptyMarkers(blocks: ImportBlock[]): ImportBlock[] {
  const out: ImportBlock[] = [];
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    const next = blocks[i + 1];
    if ((b.type === 'abstract' || b.type === 'keywords') && !b.text && next?.type === 'paragraph') {
      out.push(makeBlock(b.type, `${b.raw}\n${next.raw}`, 'high', b.reason));
      i++;
      continue;
    }
    out.push(b);
  }
  return out;
}
