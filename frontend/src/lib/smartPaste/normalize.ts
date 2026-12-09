/**
 * Whitespace-only normalisation of a pasted draft. Changes line endings and
 * blank-line runs, nothing else — no quote, dash or Unicode normalisation,
 * so every later `raw` slice is still the user's exact text.
 */
export function normalize(input: string): string {
  const lines = input
    .replace(/\r\n?/g, '\n')
    .split('\n')
    // Strip trailing whitespace; a line holding only whitespace (incl. NBSP
    // and tabs) becomes blank.
    .map(line => line.replace(/[ \t ]+$/, ''));

  return lines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/^\n+/, '')
    .replace(/\n+$/, '');
}

/** Removes all whitespace — the comparison basis of the no-rewrite invariant. */
export function squash(s: string): string {
  return s.replace(/[\s ]+/g, '');
}
