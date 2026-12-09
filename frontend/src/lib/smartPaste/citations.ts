// In-text IEEE citations → the form's "[CITE n]" anchors.
//   [3]        → [CITE 3]
//   [1, 4]     → [CITE 1], [CITE 4]
//   [2–5]      → [CITE 2]–[CITE 5]
//   [2]–[5]    → [CITE 2]–[CITE 5]   (each bracket converted on its own)
// A bracket is only converted when every number in it is between 1 and
// `maxRef`, so intervals like "[0, 1]" or numbers with no matching reference
// are left exactly as typed.

const GROUP_RE = /\[\s*(\d{1,3}(?:\s*[–—-]\s*\d{1,3})?(?:\s*,\s*\d{1,3}(?:\s*[–—-]\s*\d{1,3})?)*)\s*\]/g;

export interface CitationOptions {
  /** Added to every number (append mode: count of existing references). */
  offset: number;
  /** Highest reference number the draft's own list contains. */
  maxRef: number;
}

export function convertCitations(text: string, { offset, maxRef }: CitationOptions): string {
  if (maxRef < 1) return text;
  return text.replace(GROUP_RE, (whole, inner: string) => {
    const parts = inner.split(',').map(p => p.trim());
    const nums = parts.flatMap(p => p.split(/\s*[–—-]\s*/).map(Number));
    if (nums.some(n => !Number.isInteger(n) || n < 1 || n > maxRef)) return whole;
    return parts
      .map(p => p.split(/\s*[–—-]\s*/).map(n => `[CITE ${Number(n) + offset}]`).join('–'))
      .join(', ');
  });
}
