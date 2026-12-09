import { classify } from './classify';
import { normalize } from './normalize';
import { segment } from './segment';
import type { ImportBlock } from './types';

export const MAX_DRAFT_CHARS = 200_000;

/**
 * Pasted draft → detected blocks. Pure and deterministic: no React, DOM or
 * network. A later AI classifier (M5) plugs in behind the same output shape.
 */
export function parseDraft(text: string): ImportBlock[] {
  return classify(segment(normalize(text)));
}

export { toForm, summarizeImport, isFormEmpty } from './toForm';
export type { ImportSummary } from './toForm';
export { retypeBlock, mergeTarget, mergeWithPrevious, splitBlock } from './edit';
export { parseReference } from './parseReference';
export { convertCitations } from './citations';
export { readDraftFile, FileReadError, ACCEPTED_FILES, MAX_FILE_BYTES } from './readFile';
export type { ReadResult } from './readFile';
export * from './types';
