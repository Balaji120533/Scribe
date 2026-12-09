'use client';

import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  MAX_DRAFT_CHARS, isFormEmpty, parseDraft, summarizeImport, toForm,
} from '@/lib/smartPaste';
import type { ImportBlock, ImportMode, ImportSummary } from '@/lib/smartPaste';
import type { PaperForm } from '@/types/paper-form';
import ReviewStrip from './ReviewStrip';

interface Props {
  form: PaperForm;
  onApply: (next: PaperForm, summary: ImportSummary) => void;
  onClose: () => void;
  /** Back to the "Paste text / From device" chooser. */
  onBack?: () => void;
  /** Text read from a file: the panel opens on the review step with it. */
  initialText?: string;
  /** File name shown in the header when the draft came from a file. */
  sourceName?: string;
  /** Things in the file that could not be carried over. */
  notes?: string[];
}

type Step = 'paste' | 'review';

const EASE = [0.22, 1, 0.36, 1] as const;

/**
 * Smart Paste: paste a draft → review every detected block → apply to the
 * form in one update. The draft text lives only in this component's state
 * and is never persisted.
 */
export default function ImportDraftPanel({ form, onApply, onClose, onBack, initialText, sourceName, notes }: Props) {
  const formIsEmpty = isFormEmpty(form);
  const fromFile = initialText !== undefined && initialText.trim().length > 0 && initialText.length <= MAX_DRAFT_CHARS;
  const [step, setStep] = useState<Step>(fromFile ? 'review' : 'paste');
  const [text, setText] = useState(initialText ?? '');
  const [blocks, setBlocks] = useState<ImportBlock[]>(() => (fromFile ? parseDraft(initialText as string) : []));
  const [mode, setMode] = useState<ImportMode>(formIsEmpty ? 'replace' : 'append');
  const [confirmReplace, setConfirmReplace] = useState(false);

  const tooLong = text.length > MAX_DRAFT_CHARS;
  const canDetect = text.trim().length > 0 && !tooLong;
  const hasImportable = blocks.some(b => b.type !== 'ignore');

  const detect = () => {
    if (!canDetect) return;
    setBlocks(parseDraft(text));
    setConfirmReplace(false);
    setStep('review');
  };

  const apply = () => {
    if (mode === 'replace' && !formIsEmpty && !confirmReplace) {
      setConfirmReplace(true);
      return;
    }
    onApply(toForm(blocks, form, mode), summarizeImport(blocks, form, mode));
  };

  const changeMode = (m: ImportMode) => {
    setMode(m);
    setConfirmReplace(false);
  };

  return (
    <motion.div
      className="absolute inset-0 z-20 bg-white flex flex-col"
      initial={{ x: '-100%' }}
      animate={{ x: 0 }}
      exit={{ x: '-100%' }}
      transition={{ duration: 0.32, ease: EASE }}
      role="dialog"
      aria-label="Import draft"
    >
      {/* Header */}
      <div className="glass-bar flex items-center gap-2 px-4 h-12 flex-shrink-0">
        <span className="flex-1 min-w-0 text-sm font-semibold text-[#1d1d1f] truncate">
          Import draft
          {sourceName && <span className="ml-2 font-normal text-gray-400">· {sourceName}</span>}
        </span>
        <span className="text-[11px] text-gray-400">
          Step {step === 'paste' ? 1 : 2} of 2 · {step === 'paste' ? 'Paste' : 'Review'}
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close import"
          className="ml-2 p-1 rounded-md text-gray-400 hover:text-gray-700 hover:bg-black/5 transition-colors"
        >
          ✕
        </button>
      </div>

      {notes && notes.length > 0 && (
        <div className="flex-shrink-0 mx-4 mt-3 text-[11.5px] leading-snug text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 space-y-0.5">
          {notes.map(n => <p key={n}>{n}</p>)}
        </div>
      )}

      <AnimatePresence mode="wait" initial={false}>
        {step === 'paste' ? (
          <motion.div
            key="paste"
            className="flex-1 min-h-0 flex flex-col px-4 py-4 gap-3"
            initial={{ opacity: 0, x: -12 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -12 }}
            transition={{ duration: 0.2 }}
          >
            <p className="text-[12px] text-gray-500 leading-relaxed">
              Paste your whole draft. Smart Paste finds the title, abstract, keywords, headings,
              paragraphs, lists, equations, figure and table captions, and references. Your words
              are never changed. You check every block before anything goes into the paper.
            </p>
            <textarea
              autoFocus
              value={text}
              onChange={e => setText(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) detect(); }}
              placeholder="Paste your draft — plain text or copied from Word / Google Docs"
              spellCheck={false}
              className={[
                'flex-1 min-h-0 w-full resize-none rounded-xl border px-3 py-2.5 text-[12.5px] leading-relaxed font-mono text-gray-800 placeholder-gray-300 focus:outline-none focus:ring-1 transition-colors',
                tooLong ? 'border-red-300 focus:border-red-400 focus:ring-red-400' : 'border-gray-200 focus:border-[#0071e3] focus:ring-[#0071e3]',
              ].join(' ')}
            />
            <div className="flex items-center justify-between text-[11px]">
              {tooLong ? (
                <span className="text-red-500">
                  Too long — the limit is {MAX_DRAFT_CHARS.toLocaleString()} characters. Import it in parts with “Append to end”.
                </span>
              ) : (
                <span className="text-gray-400">{text.length.toLocaleString()} characters</span>
              )}
              <span className="text-gray-300">Ctrl + Enter to detect</span>
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="review"
            className="flex-1 min-h-0 flex flex-col"
            initial={{ opacity: 0, x: 12 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 12 }}
            transition={{ duration: 0.2 }}
          >
            <ReviewStrip
              blocks={blocks}
              onBlocksChange={b => { setBlocks(b); setConfirmReplace(false); }}
              form={form}
              formIsEmpty={formIsEmpty}
              mode={mode}
              onModeChange={changeMode}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Footer */}
      <div className="flex-shrink-0 px-4 py-3 border-t border-gray-100 space-y-2">
        <AnimatePresence>
          {step === 'review' && confirmReplace && (
            <motion.p
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="text-[11.5px] text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2 leading-snug"
            >
              This replaces your current title, abstract, sections and references
              {blocks.some(b => b.type === 'authors' && b.authorData?.authors.length) ? ', authors and affiliations' : ''}.
              Press “Replace paper” to confirm, or switch to “Append to end”.
            </motion.p>
          )}
        </AnimatePresence>
        <div className="flex items-center gap-2">
          {step === 'review' && (
            <button type="button" onClick={() => setStep('paste')} className="pill pill-quiet px-4 py-1.5 text-[12.5px]">
              Back
            </button>
          )}
          {step === 'paste' && onBack && (
            <button type="button" onClick={onBack} className="pill pill-quiet px-4 py-1.5 text-[12.5px]">
              Back
            </button>
          )}
          <button type="button" onClick={onClose} className="px-3 py-1.5 text-[12.5px] text-gray-500 hover:text-gray-800 transition-colors">
            Cancel
          </button>
          <div className="flex-1" />
          {step === 'paste' ? (
            <button
              type="button"
              onClick={detect}
              disabled={!canDetect}
              className="pill pill-primary px-5 py-1.5 text-[12.5px] disabled:opacity-40 disabled:hover:scale-100 disabled:cursor-not-allowed"
            >
              Detect structure
            </button>
          ) : (
            <button
              type="button"
              onClick={apply}
              disabled={!hasImportable}
              className={[
                'pill px-5 py-1.5 text-[12.5px] disabled:opacity-40 disabled:hover:scale-100 disabled:cursor-not-allowed',
                confirmReplace ? 'bg-red-500 text-white hover:bg-red-600' : 'pill-primary',
              ].join(' ')}
            >
              {confirmReplace ? 'Replace paper' : 'Apply'}
            </button>
          )}
        </div>
      </div>
    </motion.div>
  );
}
