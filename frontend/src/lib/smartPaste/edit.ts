// Pure operations behind the review strip's card actions. A block's fields
// are always re-derived from `raw`, so no action can alter the user's text.

import { uid } from '@/types/paper-form';
import { deriveFields } from './derive';
import type { ImportBlock, ImportBlockType } from './types';

const USER_REASON = 'Set by you';

export function retypeBlock(
  block: ImportBlock,
  type: ImportBlockType,
  opts: { level?: 2 | 3 } = {},
): ImportBlock {
  const level = type === 'subheading' ? (opts.level ?? block.level) : undefined;
  return {
    id: block.id,
    type,
    raw: block.raw,
    confidence: 'high',
    reason: USER_REASON,
    ...deriveFields(type, block.raw, { level }),
  };
}

export const MERGEABLE: ReadonlySet<ImportBlockType> = new Set<ImportBlockType>(['paragraph', 'list', 'reference', 'authors']);

/** Index of the block `index` would merge into (previous non-ignored block), or -1. */
export function mergeTarget(blocks: ImportBlock[], index: number): number {
  const b = blocks[index];
  if (!b || !MERGEABLE.has(b.type)) return -1;
  for (let j = index - 1; j >= 0; j--) {
    if (blocks[j].type === 'ignore') continue;
    return blocks[j].type === b.type ? j : -1;
  }
  return -1;
}

/** Merges block `index` into its merge target. Blocks in between stay put. */
export function mergeWithPrevious(blocks: ImportBlock[], index: number): ImportBlock[] {
  const j = mergeTarget(blocks, index);
  if (j < 0) return blocks;
  const prev = blocks[j];
  const cur = blocks[index];
  const merged: ImportBlock = {
    id: prev.id,
    type: prev.type,
    raw: `${prev.raw}\n${cur.raw}`,
    confidence: 'high',
    reason: USER_REASON,
    ...deriveFields(prev.type, `${prev.raw}\n${cur.raw}`, { listStyle: prev.listStyle }),
  };
  return blocks.flatMap((b, k) => (k === j ? [merged] : k === index ? [] : [b]));
}

/** Splits a block before raw line `lineIndex`; both halves keep the block's type. */
export function splitBlock(blocks: ImportBlock[], index: number, lineIndex: number): ImportBlock[] {
  const b = blocks[index];
  if (!b) return blocks;
  const lines = b.raw.split('\n');
  const head = lines.slice(0, lineIndex).join('\n');
  const tail = lines.slice(lineIndex).join('\n');
  if (!head.trim() || !tail.trim()) return blocks;
  const make = (raw: string, id: string): ImportBlock => ({
    id,
    type: b.type,
    raw,
    confidence: 'high',
    reason: USER_REASON,
    ...deriveFields(b.type, raw, { level: b.level, listStyle: b.listStyle }),
  });
  return [
    ...blocks.slice(0, index),
    make(head, b.id),
    make(tail, uid()),
    ...blocks.slice(index + 1),
  ];
}
