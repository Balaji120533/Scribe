import { mdHeadingLevel, plain } from './markdown';
import {
  RE, isAllCapsHeading, isKnownHeading, isListLine, isRowLine, isStandaloneHeadingLine,
  isStartMarkerLine, isTableCaption,
} from './patterns';

/** A line that counts as a heading only because it is written in capitals. */
function isCapsOnlyLine(line: string): boolean {
  const t = plain(line).trim();
  return !mdHeadingLevel(line) && isAllCapsHeading(t) && !isKnownHeading(t)
    && !RE.romanHeading.test(t) && !RE.arabicHeading.test(t) && !RE.sub2alpha.test(t);
}

/**
 * body        ordinary text, classified later
 * math        a display-math block ($$…$$, \[…\], \begin{equation}…)
 * refsHeading the "References" heading line
 * reference   one entry of the reference list
 * noise       a page number or running header/footer line
 * afterRefs   text after a numbered reference list (author notes, TODOs)
 */
export type SegmentKind = 'body' | 'math' | 'refsHeading' | 'reference' | 'noise' | 'afterRefs';

export interface Segment {
  lines: string[];
  kind: SegmentKind;
}

export function segmentRaw(seg: Segment): string {
  return seg.lines.join('\n');
}

/** Index of the line closing a display-math block opened at `i`, or -1. */
function findMathEnd(lines: string[], i: number): number {
  const t = lines[i].trim();
  const scan = (from: number, close: (l: string) => boolean) => {
    for (let j = from; j < lines.length; j++) if (close(lines[j])) return j;
    return -1;
  };
  if (t.startsWith('$$')) {
    if (t.slice(2).includes('$$')) return i;
    return scan(i + 1, l => l.includes('$$'));
  }
  if (t.startsWith('\\[')) {
    if (t.slice(2).includes('\\]')) return i;
    return scan(i + 1, l => l.includes('\\]'));
  }
  if (/^\\begin\{(?:equation|align|gather)\*?\}/.test(t)) {
    return scan(i, l => /\\end\{(?:equation|align|gather)\*?\}/.test(l));
  }
  return -1;
}

/**
 * Splits normalised text into segments. Blank lines separate segments;
 * heading lines stand alone; caption/abstract/keyword lines start a new
 * segment; display math is kept whole; after the "References" heading,
 * each entry is its own segment. Segments only ever partition the input —
 * no text is added, dropped or changed.
 */
export function segment(text: string): Segment[] {
  const lines = text === '' ? [] : text.split('\n');

  // Running headers/footers: a non-structural line repeated ≥ 3 times.
  const counts = new Map<string, number>();
  for (const l of lines) {
    const t = l.trim();
    if (t.length >= 4 && !isRowLine(l) && !isListLine(l) && !/^[$\\]/.test(t)) {
      counts.set(t, (counts.get(t) ?? 0) + 1);
    }
  }
  const isNoise = (l: string) => RE.pageNumber.test(plain(l)) || (counts.get(l.trim()) ?? 0) >= 3;

  const segs: Segment[] = [];
  let cur: string[] | null = null;
  let inTable = false;
  let tableHasRows = false;

  const flush = () => {
    if (cur && cur.length) segs.push({ lines: cur, kind: 'body' });
    cur = null;
    inTable = false;
    tableHasRows = false;
  };

  let i = 0;
  let refsStart = -1;
  for (; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim() === '') { flush(); continue; }

    const mathEnd = findMathEnd(lines, i);
    if (mathEnd >= 0) {
      flush();
      segs.push({ lines: lines.slice(i, mathEnd + 1), kind: 'math' });
      i = mathEnd;
      continue;
    }
    if (RE.referencesHeading.test(plain(line))) {
      flush();
      segs.push({ lines: [line], kind: 'refsHeading' });
      refsStart = i + 1;
      break;
    }
    if (isNoise(line)) {
      flush();
      segs.push({ lines: [line], kind: 'noise' });
      continue;
    }
    if (isStandaloneHeadingLine(line, lines[i - 1], lines[i + 1])) {
      // An ALL-CAPS title wrapped over several lines at the very top of the
      // document stays one segment (only for lines that are "headings"
      // solely because they are in capitals).
      if (segs.length === 0 && isCapsOnlyLine(line) && (cur === null || cur.every(isCapsOnlyLine))) {
        (cur ??= []).push(line);
        continue;
      }
      flush();
      segs.push({ lines: [line], kind: 'body' });
      continue;
    }
    if (isStartMarkerLine(line)) {
      flush();
      cur = [line];
      inTable = isTableCaption(line);
      continue;
    }
    if (inTable) {
      if (isRowLine(line)) tableHasRows = true;
      else if (tableHasRows) flush(); // prose after the table's rows
    }
    (cur ??= []).push(line);
  }
  flush();

  const body = segs.flatMap(splitListRun);
  if (refsStart >= 0) body.push(...segmentReferences(lines.slice(refsStart), isNoise));
  return body;
}

/** "Our contributions are:\n- a\n- b" → the lead-in sentence and the list. */
function splitListRun(seg: Segment): Segment[] {
  if (seg.kind !== 'body' || seg.lines.length < 3 || isStartMarkerLine(seg.lines[0])) return [seg];
  const idx = seg.lines.findIndex(l => isListLine(l));
  if (idx <= 0 || seg.lines.slice(idx).filter(l => isListLine(l)).length < 2) return [seg];
  return [
    { lines: seg.lines.slice(0, idx), kind: 'body' },
    { lines: seg.lines.slice(idx), kind: 'body' },
  ];
}

/**
 * One segment per reference entry. Entries start at a "[n]" / "n." label;
 * when no line carries a label, blank lines separate the entries instead.
 */
function segmentReferences(lines: string[], isNoise: (l: string) => boolean): Segment[] {
  const out: Segment[] = [];
  const labeled = lines.some(l => RE.referenceLabel.test(plain(l)));
  let cur: string[] | null = null;
  // In a numbered list, an unnumbered paragraph after a blank line is not part
  // of the last reference: from there on the text is kept apart (afterRefs).
  let tail = false;
  let afterBlank = false;
  const flush = () => {
    if (cur && cur.length) out.push({ lines: cur, kind: tail ? 'afterRefs' : 'reference' });
    cur = null;
  };

  for (const line of lines) {
    if (line.trim() === '') {
      if (!labeled || tail) flush();
      afterBlank = true;
      continue;
    }
    const blankBefore = afterBlank;
    afterBlank = false;
    if (labeled && !tail && blankBefore && !RE.referenceLabel.test(plain(line))
      && out.some(s => s.kind === 'reference')) {
      flush();
      tail = true;
    }
    if (isNoise(line)) {
      flush();
      out.push({ lines: [line], kind: 'noise' });
      continue;
    }
    if (labeled && !tail && RE.referenceLabel.test(plain(line))) {
      flush();
      cur = [line];
      continue;
    }
    (cur ??= []).push(line);
  }
  flush();
  return out;
}
