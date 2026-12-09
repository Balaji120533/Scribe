'use client';

import { useMemo, useState } from 'react';
import {
  mergeTarget, mergeWithPrevious, retypeBlock, splitBlock, summarizeImport,
} from '@/lib/smartPaste';
import type { ImportBlock, ImportBlockType, ImportMode } from '@/lib/smartPaste';
import type { PaperForm } from '@/types/paper-form';
import ReviewCard from './ReviewCard';

interface Props {
  blocks: ImportBlock[];
  onBlocksChange: (blocks: ImportBlock[]) => void;
  form: PaperForm;
  formIsEmpty: boolean;
  mode: ImportMode;
  onModeChange: (mode: ImportMode) => void;
}

const SUMMARY_ORDER: [ImportBlockType, string, string][] = [
  ['title', 'title', 'titles'],
  ['authors', 'author block', 'author blocks'],
  ['heading', 'section', 'sections'],
  ['subheading', 'sub-heading', 'sub-headings'],
  ['paragraph', 'paragraph', 'paragraphs'],
  ['list', 'list', 'lists'],
  ['equation', 'equation', 'equations'],
  ['figure', 'figure', 'figures'],
  ['table', 'table', 'tables'],
  ['reference', 'reference', 'references'],
  ['ignore', 'ignored', 'ignored'],
];

export default function ReviewStrip({ blocks, onBlocksChange, form, formIsEmpty, mode, onModeChange }: Props) {
  const [onlyLow, setOnlyLow] = useState(false);

  const counts = useMemo(() => {
    const c = new Map<ImportBlockType, number>();
    for (const b of blocks) c.set(b.type, (c.get(b.type) ?? 0) + 1);
    return c;
  }, [blocks]);
  const lowCount = blocks.filter(b => b.confidence === 'low').length;
  const summary = useMemo(() => summarizeImport(blocks, form, mode), [blocks, form, mode]);

  const update = (fn: (bs: ImportBlock[]) => ImportBlock[]) => onBlocksChange(fn(blocks));
  const replaceAt = (index: number, b: ImportBlock) =>
    update(bs => bs.map((x, i) => (i === index ? b : x)));

  const visible = blocks
    .map((block, index) => ({ block, index }))
    .filter(({ block }) => !onlyLow || block.confidence === 'low');

  return (
    <div className="flex flex-col min-h-0 flex-1">
      {/* Summary bar */}
      <div className="flex-shrink-0 px-4 py-2.5 border-b border-gray-100 space-y-2">
        <p className="text-[11.5px] text-gray-500 leading-relaxed">
          {SUMMARY_ORDER
            .filter(([t]) => counts.get(t))
            .map(([t, one, many]) => {
              const n = counts.get(t) ?? 0;
              return `${n} ${n === 1 ? one : many}`;
            })
            .join(' · ')}
          {lowCount > 0 && (
            <>
              {' · '}
              <b className="text-amber-700">{lowCount} need review</b>
            </>
          )}
        </p>
        <label className="inline-flex items-center gap-2 text-[11px] text-gray-500 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={onlyLow}
            onChange={e => setOnlyLow(e.target.checked)}
            className="w-3 h-3 accent-[#0071e3]"
          />
          Show only blocks that need review
        </label>
      </div>

      {/* Cards */}
      <div className="flex-1 overflow-y-auto scroll-thin px-4 py-3 space-y-2 min-h-0 bg-[#fafafa]">
        {visible.length === 0 && (
          <p className="text-xs text-gray-400 italic text-center py-6">
            {onlyLow ? 'Nothing left to review.' : 'No blocks detected.'}
          </p>
        )}
        {visible.map(({ block, index }) => (
          <ReviewCard
            key={block.id}
            block={block}
            canMerge={mergeTarget(blocks, index) >= 0}
            onRetype={type => replaceAt(index, retypeBlock(block, type))}
            onLevel={level => replaceAt(index, retypeBlock(block, 'subheading', { level }))}
            onMerge={() => update(bs => mergeWithPrevious(bs, index))}
            onSplit={line => update(bs => splitBlock(bs, index, line))}
            onIgnore={() => replaceAt(index, retypeBlock(block, 'ignore'))}
          />
        ))}
      </div>

      {/* Mode */}
      <div className="flex-shrink-0 px-4 pt-2.5 pb-1 border-t border-gray-100 space-y-1.5">
        <div className="inline-flex bg-black/5 rounded-full p-[3px]">
          {([
            ['replace', 'Replace whole paper'],
            ['append', 'Append to end'],
          ] as [ImportMode, string][]).map(([m, label]) => (
            <button
              key={m}
              type="button"
              onClick={() => onModeChange(m)}
              className={[
                'px-3 py-1 text-[11.5px] font-medium rounded-full transition-colors',
                mode === m ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700',
              ].join(' ')}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="text-[10.5px] text-gray-400 leading-snug">
          {mode === 'replace'
            ? formIsEmpty
              ? 'Fills the empty paper.'
              : `Replaces the title, abstract, keywords, sections and references${summary.authors ? ', authors and affiliations' : ''}.`
            : 'Adds the sections and references after what you already have.'}
          {mode === 'replace' && !summary.authors && ' Authors and affiliations are kept.'}
          {mode === 'append' && (summary.authors
            ? ' Authors are filled in because the paper has none yet.'
            : counts.get('authors') ? ' Your existing authors are kept.' : '')}
          {summary.citationOffset > 0 && (
            <> Citation numbers shifted by +{summary.citationOffset}.</>
          )}
        </p>
      </div>
    </div>
  );
}
