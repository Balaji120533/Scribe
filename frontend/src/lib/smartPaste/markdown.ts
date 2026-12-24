// Markdown awareness. Drafts are often written or exported as Markdown
// ("## Abstract", "**Index Terms—**", "*IEEE Access*"). Markdown markup is a
// structural marker like "I." or "Fig. 1:", so it may be removed — but only
// from markers, titles, headings, captions and reference fields. Paragraph and
// list text is never touched (an asterisk there may be maths).

const MD_HEADING = /^\s{0,3}(#{1,6})\s+/;

/** Number of leading "#" on a Markdown heading line, or 0. */
export function mdHeadingLevel(line: string): number {
  return MD_HEADING.exec(line)?.[1].length ?? 0;
}

/**
 * A line with its Markdown markup removed: leading "#"s, bold markers
 * ("**", "__") anywhere, and a single "*" / "_" pair wrapping the whole line.
 * Used to test structural patterns and to derive marker-type text.
 */
export function plain(line: string): string {
  let s = line.replace(MD_HEADING, '');
  s = s.replace(/\*\*|__/g, '');
  const wrapped = /^(\s*)([*_])(\S(?:.*\S)?)\2(\s*)$/.exec(s);
  if (wrapped) s = wrapped[1] + wrapped[3] + wrapped[4];
  return s;
}

/** Reference text: also drops "*italic*" / "_italic_" markers around venues. */
export function plainReference(s: string): string {
  return plain(s)
    .replace(/(^|[\s(,"“])\*([^*\n]+)\*(?=[\s,.;:)]|$)/g, '$1$2')
    .replace(/(^|[\s(,"“])_([^_\n]+)_(?=[\s,.;:)]|$)/g, '$1$2');
}

/**
 * "[REVIEWER CHECK: …]", "[TODO: …]", "[Note to editor …]" — a whole line in
 * brackets that talks about the draft rather than belonging to it.
 */
export function isEditorialNote(line: string): boolean {
  return /^\s*\[\s*(?:reviewers?|editors?|authors?|note|todo|to do|fixme|comment|check|verify|remove|draft|internal|reminder)\b[^\]]*\]\s*$/i.test(line);
}

/** "[FIGURE PLACEHOLDER: …]", "[Insert image here]" — an author's note, not content. */
export function isPlaceholderNote(line: string): boolean {
  return /^\s*\[\s*(?:figure|fig\.?|image|insert|placeholder|diagram)\b[^\]]*\]\s*$/i.test(line);
}
