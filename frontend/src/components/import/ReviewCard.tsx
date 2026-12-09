'use client';

import { useState } from 'react';
import MathBlock from '@/components/editor/MathBlock';
import { BLOCK_TYPES, BLOCK_TYPE_LABEL } from '@/lib/smartPaste';
import type { ImportBlock, ImportBlockType } from '@/lib/smartPaste';

interface Props {
  block: ImportBlock;
  /** Whether "Merge with previous" applies to this block. */
  canMerge: boolean;
  onRetype: (type: ImportBlockType) => void;
  onLevel: (level: 2 | 3) => void;
  onMerge: () => void;
  onSplit: (lineIndex: number) => void;
  onIgnore: () => void;
}

const CHIP_TONE: Record<ImportBlockType, string> = {
  title: 'bg-violet-50 text-violet-700 border-violet-200',
  authors: 'bg-violet-50 text-violet-700 border-violet-200',
  abstract: 'bg-violet-50 text-violet-700 border-violet-200',
  keywords: 'bg-violet-50 text-violet-700 border-violet-200',
  heading: 'bg-blue-50 text-blue-700 border-blue-200',
  subheading: 'bg-blue-50 text-blue-700 border-blue-200',
  paragraph: 'bg-gray-50 text-gray-700 border-gray-200',
  list: 'bg-gray-50 text-gray-700 border-gray-200',
  equation: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  figure: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  table: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  reference: 'bg-orange-50 text-orange-700 border-orange-200',
  ignore: 'bg-white text-gray-400 border-gray-200',
};

const ACTION_BTN = 'px-1.5 py-0.5 rounded text-[10.5px] text-gray-500 hover:text-gray-800 hover:bg-gray-100 transition-colors disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-gray-500';

function Body({ block, expanded }: { block: ImportBlock; expanded: boolean }) {
  const clamp = expanded ? '' : 'line-clamp-3';
  const dim = block.type === 'ignore' ? 'text-gray-400 line-through decoration-gray-300' : 'text-gray-700';

  switch (block.type) {
    case 'equation':
      return (
        <div className="overflow-x-auto py-1">
          <MathBlock latex={block.latex ?? block.text} style={{ fontSize: 13 }} />
          {/* Plain-text math was converted to LaTeX — show the source to compare. */}
          {!/^\s*(\$|\\\[|\\begin\{)/.test(block.raw) && (
            <p className="mt-1.5 text-[10.5px] text-gray-400 font-mono whitespace-pre-wrap break-words">
              <span className="font-sans text-gray-400">Original: </span>{block.raw.trim()}
            </p>
          )}
        </div>
      );

    case 'list':
      return (
        <ul className={`text-[12px] leading-snug space-y-0.5 ${dim}`}>
          {(expanded ? block.items ?? [] : (block.items ?? []).slice(0, 3)).map((it, i) => (
            <li key={i} className="flex gap-1.5">
              <span className="text-gray-400 flex-shrink-0">{block.listStyle === 'numbered' ? `${i + 1}.` : '•'}</span>
              <span>{it}</span>
            </li>
          ))}
          {!expanded && (block.items?.length ?? 0) > 3 && (
            <li className="text-gray-400">+ {(block.items?.length ?? 0) - 3} more</li>
          )}
        </ul>
      );

    case 'table': {
      const rows = block.rows ?? [];
      return (
        <div className="space-y-1">
          {block.caption && <p className={`text-[12px] ${dim}`}>{block.caption}</p>}
          <table className="text-[10.5px] border-collapse">
            <tbody>
              {(expanded ? rows : rows.slice(0, 3)).map((r, i) => (
                <tr key={i}>
                  {r.map((c, j) => (
                    <td key={j} className="border border-gray-200 px-1.5 py-0.5 text-gray-600 max-w-[8rem] truncate">
                      {c || <span className="text-gray-300">·</span>}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-[10.5px] text-gray-400">{rows.length} × {rows[0]?.length ?? 0} grid</p>
        </div>
      );
    }

    case 'authors': {
      const data = block.authorData;
      if (!data?.authors.length) {
        return <p className="text-[12px] text-gray-500 whitespace-pre-wrap line-clamp-3">{block.raw}</p>;
      }
      const affLine = (key: string) => {
        const a = data.affiliations.find(x => x.key === key);
        return a ? [a.department, a.institution, a.city, a.country].filter(Boolean).join(', ') : '';
      };
      return (
        <div className="space-y-1.5 text-[11.5px] leading-snug">
          <ul className="space-y-0.5">
            {data.authors.map((a, i) => (
              <li key={i} className="text-gray-700">
                <span className="font-semibold">{a.name}</span>
                {a.affiliationKeys.length > 0 && (
                  <sup className="text-[9px] text-gray-400 ml-0.5">{a.affiliationKeys.join(',')}</sup>
                )}
                <span className={a.email ? 'text-gray-500' : 'text-gray-300 italic'}> · {a.email || 'no e-mail'}</span>
              </li>
            ))}
          </ul>
          {data.affiliations.length > 0 && (
            <ul className="space-y-0.5 border-t border-gray-100 pt-1.5">
              {data.affiliations.map(a => (
                <li key={a.key} className="text-gray-500">
                  <sup className="text-[9px] text-gray-400 mr-0.5">{a.key}</sup>
                  {affLine(a.key) || <span className="italic text-gray-300">empty</span>}
                </li>
              ))}
            </ul>
          )}
          <p className="text-[10.5px] text-gray-400">Fills the Authors tab. You can edit everything there after applying.</p>
        </div>
      );
    }

    case 'reference': {
      const r = block.ref;
      const field = (label: string, value: string | undefined) => (
        <div className="contents">
          <dt className="text-gray-400">{label}</dt>
          <dd className={value ? 'text-gray-700' : 'text-gray-300 italic'}>{value || 'not found'}</dd>
        </div>
      );
      return (
        <dl className="grid grid-cols-[3.5rem_1fr] gap-x-2 gap-y-0.5 text-[11px] leading-snug">
          {field('Authors', r?.authors)}
          {field('Title', r?.title)}
          {field('Venue', r?.venue)}
          {field('Year', r?.year)}
          {(r?.doi || expanded) && field('DOI', r?.doi)}
          {(r?.url || expanded) && field('URL', r?.url)}
        </dl>
      );
    }

    default:
      return (
        <p className={`text-[12px] leading-snug whitespace-pre-wrap ${clamp} ${dim} ${block.type === 'heading' || block.type === 'subheading' || block.type === 'title' ? 'font-semibold' : ''}`}>
          {block.text || <span className="italic text-gray-300">empty</span>}
        </p>
      );
  }
}

export default function ReviewCard({ block, canMerge, onRetype, onLevel, onMerge, onSplit, onIgnore }: Props) {
  const [expanded, setExpanded] = useState(false);
  const [splitting, setSplitting] = useState(false);
  const low = block.confidence === 'low';
  const lines = block.raw.split('\n');
  const canSplit = lines.filter(l => l.trim()).length >= 2;

  return (
    <div
      className={[
        'rounded-lg border bg-white pl-3 pr-2 py-2 space-y-1.5 border-l-[3px]',
        low ? 'border-amber-200 border-l-amber-400 bg-amber-50/30' : 'border-gray-200 border-l-gray-200',
      ].join(' ')}
    >
      <div className="flex items-center gap-1.5 flex-wrap">
        <select
          aria-label="Block type"
          value={block.type}
          onChange={e => onRetype(e.target.value as ImportBlockType)}
          className={`text-[11px] font-medium rounded-full border pl-2 pr-1 py-0.5 cursor-pointer focus:outline-none focus:ring-1 focus:ring-[#0071e3] ${CHIP_TONE[block.type]}`}
        >
          {BLOCK_TYPES.map(t => <option key={t} value={t}>{BLOCK_TYPE_LABEL[t]}</option>)}
        </select>

        {block.type === 'subheading' && (
          <select
            aria-label="Heading level"
            value={block.level ?? 2}
            onChange={e => onLevel(Number(e.target.value) as 2 | 3)}
            className="text-[11px] rounded-full border border-gray-200 bg-white pl-2 pr-1 py-0.5 text-gray-600 focus:outline-none focus:ring-1 focus:ring-[#0071e3]"
          >
            <option value={2}>Level 2 (A.)</option>
            <option value={3}>Level 3 (1))</option>
          </select>
        )}

        <div className="ml-auto flex items-center gap-0.5">
          <button type="button" className={ACTION_BTN} disabled={!canMerge} onClick={onMerge} title="Join this block onto the previous block of the same type">
            Merge ↑
          </button>
          <button type="button" className={ACTION_BTN} disabled={!canSplit} onClick={() => setSplitting(s => !s)}>
            {splitting ? 'Done' : 'Split'}
          </button>
          {block.type !== 'ignore' && (
            <button type="button" className={ACTION_BTN} onClick={onIgnore} title="Leave this block out of the paper">
              Ignore
            </button>
          )}
        </div>
      </div>

      {low && <p className="text-[10.5px] text-amber-700 leading-snug">{block.reason}</p>}

      {splitting ? (
        <div className="rounded-md border border-gray-200 bg-gray-50 py-1 text-[11px] font-mono text-gray-600">
          {lines.map((line, i) => (
            <div key={i} className="group">
              {i > 0 && lines.slice(0, i).some(l => l.trim()) && lines.slice(i).some(l => l.trim()) && (
                <button
                  type="button"
                  onClick={() => { onSplit(i); setSplitting(false); }}
                  className="w-full text-left px-2 py-0.5 text-[10px] font-sans text-[#0071e3] opacity-40 hover:opacity-100 hover:bg-blue-50 transition-opacity"
                >
                  ✂ Split before this line
                </button>
              )}
              <div className="px-2 whitespace-pre-wrap break-words">{line || ' '}</div>
            </div>
          ))}
        </div>
      ) : (
        <div
          className={block.type === 'equation' ? '' : 'cursor-pointer'}
          onClick={() => block.type !== 'equation' && setExpanded(e => !e)}
          title={low ? undefined : block.reason}
        >
          <Body block={block} expanded={expanded} />
        </div>
      )}
    </div>
  );
}
