import { plain } from './markdown';
import type { ImportBlock } from './types';

const ROMAN: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100 };

function toNumber(s: string): number {
  if (/^\d+$/.test(s)) return Number(s);
  const v = s.toUpperCase().split('').map(c => ROMAN[c] ?? 0);
  return v.reduce((sum, x, i) => sum + (x < (v[i + 1] ?? 0) ? -x : x), 0);
}

const firstLine = (b: ImportBlock) => plain(b.raw.trim().split('\n')[0]).trim();

/** The number the draft printed on a figure, table or equation, or null when it has none. */
function printed(b: ImportBlock): { label: string; value: number | null } | null {
  if (b.type === 'figure') {
    const m = /^(?:figure|fig\.?)\s*(\d+)/i.exec(firstLine(b));
    return m && { label: `Fig. ${m[1]}`, value: Number(m[1]) };
  }
  if (b.type === 'table') {
    const m = /^table\s+([IVXLC]+|\d+)\b/i.exec(firstLine(b));
    return m && { label: `Table ${m[1]}`, value: toNumber(m[1]) };
  }
  if (b.type === 'equation') {
    const m = /\(((?:[A-Z]\.)?\d{1,3}[a-z]?)\)\s*$/.exec(b.raw) ?? /\\tag\*?\{([^}]*)\}/.exec(b.raw);
    return m && { label: `(${m[1]})`, value: /^\d+$/.test(m[1]) ? Number(m[1]) : null };
  }
  return null;
}

const NAME = { figure: 'figure', table: 'table', equation: 'equation' } as const;

/**
 * The paper numbers figures, tables, equations and sections itself, in order.
 * Where the draft printed a different number, mentions such as "see Fig. 3" or
 * "Section II" in the text would point at the wrong one, so the block is
 * flagged. Only `confidence` and `reason` change, never the content.
 */
export function flagNumberShifts(blocks: ImportBlock[]): ImportBlock[] {
  const count = { figure: 0, table: 0, equation: 0 };
  const flagged = blocks.map((b, i) => {
    if (b.type !== 'figure' && b.type !== 'table' && b.type !== 'equation') return b;
    const n = ++count[b.type];
    const p = printed(b);
    if (b.type === 'table' && !p && blocks.slice(i + 1).some(x => x.type === 'table' && printed(x))) {
      return {
        ...b,
        confidence: 'low' as const,
        reason: `Table without a number or caption — it will be numbered table ${n}, which moves every later table up by one`,
      };
    }
    if (!p || p.value === n || b.confidence === 'low') return b;
    return {
      ...b,
      confidence: 'low' as const,
      reason: `Labelled ${p.label} in the draft, but it is ${NAME[b.type]} ${n} in order and will be numbered that way — check where the text mentions it`,
    };
  });

  // "Nomenclature" without a number above "I. Introduction" pushes every section up by one.
  const first = flagged.findIndex(b => b.type === 'heading' && /^(?:I|1)[.\s]/.test(firstLine(b)));
  return flagged.map((b, i) => (i < first && b.type === 'heading' && b.confidence === 'high' ? {
    ...b,
    confidence: 'low' as const,
    reason: "Section without a number before section I — it will be numbered too, so mentions like 'Section II' in the text will be off by one",
  } : b));
}
