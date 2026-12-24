import { plain, plainReference } from './markdown';
import { RE, isBulletLine, isListLine, isRowLine, isTableCaption } from './patterns';
import { linearToLatex, looksLikeLatex } from './linearMath';
import { parseAuthorBlock } from './parseAuthors';
import { parseReference, stripReferenceLabel } from './parseReference';
import type { ImportBlock, ImportBlockType } from './types';

export type DerivedFields = Pick<
  ImportBlock,
  'text' | 'level' | 'listStyle' | 'items' | 'latex' | 'caption' | 'rows' | 'ref' | 'authorData'
>;

export const EMPTY_GRID = (): string[][] => [['', ''], ['', '']];

/** Non-blank, trimmed lines of a raw slice. */
export function rawLines(raw: string): string[] {
  return raw.split('\n').map(l => l.trim()).filter(Boolean);
}

/**
 * Joins hard-wrapped lines with one space. A line ending in "-" followed by
 * a lowercase start is joined with no space and the hyphen is kept
 * ("state-" + "of-the-art" → "state-of-the-art").
 */
export function joinWrapped(lines: string[]): string {
  let out = '';
  for (const l of lines) {
    if (!out) out = l;
    else if (out.endsWith('-') && /^[a-zß-ÿ]/.test(l)) out += l;
    else out += ` ${l}`;
  }
  return out;
}

function stripFirst(lines: string[], re: RegExp): string[] {
  if (!lines.length) return lines;
  const first = lines[0].replace(re, '').trim();
  return first ? [first, ...lines.slice(1)] : lines.slice(1);
}

export function stripHeadingNumber(s: string): string {
  return s.replace(RE.headingNumber, '').trim();
}

/** Pipe or tab rows → cells. Markdown separator rows ("|---|:--:|") are skipped. */
export function parseTableRows(lines: string[]): { rows: string[][]; consistent: boolean } {
  const rows: string[][] = [];
  for (const line of lines) {
    if (!isRowLine(line)) continue;
    let cells: string[];
    if (line.includes('|')) {
      const inner = line.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '');
      // "\|" is a bar inside a cell, not a column edge.
      cells = inner.split(/(?<!\\)\|/).map(c => c.replace(/\\\|/g, '|').trim());
      if (cells.every(c => /^:?-{2,}:?$/.test(c))) continue;
    } else {
      cells = line.split('\t').map(c => c.trim());
    }
    rows.push(cells);
  }
  const widths = new Set(rows.map(r => r.length));
  const width = Math.max(0, ...rows.map(r => r.length));
  return {
    rows: rows.map(r => [...r, ...Array(width - r.length).fill('')]),
    consistent: rows.length > 0 && widths.size === 1 && width >= 2,
  };
}

function stripMathDelimiters(raw: string): string {
  let s = raw.trim();
  // Trailing equation number after the closing delimiter: "$$ … $$ (3)"
  s = s.replace(/\s*\((?:[A-Z]\.)?\d{1,3}[a-z]?\)\s*$/, '');
  // An equation number written inside: "\tag{3}" (the engine numbers equations).
  s = s.replace(/\s*\\tag\*?\{[^}]*\}\s*/g, ' ');
  const env = s.match(/^\\begin\{(equation|align|gather)\*?\}([\s\S]*?)\\end\{\1\*?\}$/);
  if (env) return env[2].trim();
  if (s.startsWith('$$') && s.endsWith('$$') && s.length >= 4) return s.slice(2, -2).trim();
  if (s.startsWith('\\[') && s.endsWith('\\]')) return s.slice(2, -2).trim();
  if (s.startsWith('$') && s.endsWith('$') && s.length >= 2) return s.slice(1, -1).trim();
  return s;
}

function deriveList(lines: string[], forced?: 'bullet' | 'numbered'): DerivedFields {
  const items: string[] = [];
  let style: 'bullet' | 'numbered' | undefined = forced;
  const hasMarkers = lines.some(l => isListLine(l));
  for (const l of lines) {
    if (isListLine(l)) {
      style ??= isBulletLine(l) ? 'bullet' : 'numbered';
      items.push(l.replace(isBulletLine(l) ? RE.bullet : RE.numbered, '').trim());
    } else if (hasMarkers && items.length) {
      items[items.length - 1] = joinWrapped([items[items.length - 1], l]);
    } else {
      items.push(l);
    }
  }
  return { text: items.join('\n'), items, listStyle: style ?? 'bullet' };
}

/**
 * Builds a block's text and type-specific fields from its raw slice. Used
 * both by the classifier and when the user changes a block's type in review,
 * so a block always reflects its raw text under its current type.
 */
export function deriveFields(
  type: ImportBlockType,
  raw: string,
  opts: { level?: 2 | 3; listStyle?: 'bullet' | 'numbered' } = {},
): DerivedFields {
  const lines = rawLines(raw);
  // Markdown markup removed — for marker-type blocks only. Paragraph, list
  // and equation text keeps every character.
  const pl = lines.map(l => plain(l).trim()).filter(Boolean);

  switch (type) {
    case 'paragraph':
    case 'ignore':
      return { text: joinWrapped(lines) };

    case 'title':
      return { text: joinWrapped(pl) };

    case 'authors': {
      const authorData = parseAuthorBlock(pl);
      return { text: authorData.authors.map(a => a.name).join(', '), authorData };
    }

    case 'abstract':
      return { text: joinWrapped(stripFirst(pl, RE.abstract)) };

    case 'keywords':
      // A closing full stop ends the list; it is not part of the last keyword.
      return { text: joinWrapped(stripFirst(pl, RE.keywords)).replace(/\s*\.$/, '') };

    case 'heading':
      return { text: stripHeadingNumber(joinWrapped(pl)) };

    case 'subheading': {
      const joined = joinWrapped(pl);
      const level = opts.level ?? (/^\s*\d+\.\d+\.\d+/.test(joined) ? 3 : 2);
      return { text: stripHeadingNumber(joined), level };
    }

    case 'list':
      return deriveList(lines, opts.listStyle);

    case 'equation': {
      const stripped = stripMathDelimiters(raw);
      // No $…$ / \[…\] delimiters and no LaTeX commands: plain-text math.
      const delimited = /^\s*(\$|\\\[|\\begin\{)/.test(raw);
      const latex = !delimited && !looksLikeLatex(stripped) ? linearToLatex(stripped) : stripped;
      return { text: latex, latex };
    }

    case 'figure': {
      const caption = joinWrapped(stripFirst(pl, RE.figure));
      return { text: caption, caption };
    }

    case 'table': {
      const body = pl.length && isTableCaption(pl[0])
        ? stripFirst(pl, RE.tableCaption)
        : pl;
      const captionLines = body.filter(l => !isRowLine(l));
      const caption = joinWrapped(captionLines);
      const { rows } = parseTableRows(body);
      return { text: caption, caption, rows: rows.length ? rows : EMPTY_GRID() };
    }

    case 'reference': {
      const joined = stripReferenceLabel(plainReference(joinWrapped(lines))).trim();
      return { text: joined, ref: parseReference(joined).ref };
    }
  }
}
