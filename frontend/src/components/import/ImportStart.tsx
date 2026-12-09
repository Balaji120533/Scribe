'use client';

import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ACCEPTED_FILES, FileReadError, readDraftFile } from '@/lib/smartPaste';
import type { ReadResult } from '@/lib/smartPaste';

export type StartStage = 'tile' | 'choose';

interface Props {
  initialStage: StartStage;
  /** User chose "Paste text". */
  onPaste: () => void;
  /** User chose a file and it was read successfully. */
  onFile: (result: ReadResult, fileName: string) => void;
  /** User does not want to import — they write straight into the sections. */
  onCancel: () => void;
}

const EASE = [0.22, 1, 0.36, 1] as const;

function IconImport() {
  return (
    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
      <line x1="12" y1="18" x2="12" y2="11" />
      <polyline points="9 14 12 11 15 14" />
    </svg>
  );
}
function IconPaste() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
      <rect x="8" y="2" width="8" height="4" rx="1" />
      <line x1="8" y1="11" x2="16" y2="11" />
      <line x1="8" y1="15" x2="14" y2="15" />
    </svg>
  );
}
function IconDevice() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="4" width="18" height="12" rx="2" />
      <line x1="2" y1="20" x2="22" y2="20" />
      <line x1="9" y1="16" x2="9" y2="20" />
      <line x1="15" y1="16" x2="15" y2="20" />
    </svg>
  );
}

/**
 * The first thing a new paper shows: an "Import draft" squircle. Clicking it
 * offers Paste text or From device. Cancel (or Esc, or a click outside) simply
 * closes it so the user can write straight into the sections.
 */
export default function ImportStart({ initialStage, onPaste, onFile, onCancel }: Props) {
  const [stage, setStage] = useState<StartStage>(initialStage);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const cancelled = useRef(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !reading) onCancel(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel, reading]);

  const cancel = () => {
    cancelled.current = true;
    onCancel();
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setReading(true);
    try {
      const result = await readDraftFile(file);
      if (!cancelled.current) onFile(result, file.name);
    } catch (e) {
      setError(e instanceof FileReadError ? e.message : 'Could not read that file. Try another one.');
    } finally {
      setReading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  return (
    <motion.div
      className="absolute inset-0 z-20 flex items-center justify-center p-5 bg-black/25"
      style={{ backdropFilter: 'blur(6px)', WebkitBackdropFilter: 'blur(6px)' }}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.25 }}
      onClick={() => { if (!reading) cancel(); }}
      role="dialog"
      aria-label="Start your paper"
    >
      <motion.div
        layout
        className="squircle w-full max-w-[380px] bg-white shadow-2xl border border-black/5 p-5 overflow-hidden"
        initial={{ opacity: 0, scale: 0.94, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 8 }}
        transition={{ duration: 0.34, ease: EASE, layout: { duration: 0.34, ease: EASE } }}
        onClick={e => e.stopPropagation()}
      >
        <AnimatePresence mode="wait" initial={false}>
          {stage === 'tile' ? (
            <motion.div
              key="tile"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
            >
              <p className="text-[11px] font-medium uppercase tracking-wider text-gray-400 text-center mb-3">
                New paper
              </p>
              <button
                type="button"
                autoFocus
                onClick={() => setStage('choose')}
                className="squircle group w-full flex flex-col items-center gap-3 px-6 py-8 bg-[#f5f5f7] hover:bg-[#0071e3]/[0.07] border border-transparent hover:border-[#0071e3]/25 transition-all duration-300 hover:scale-[1.015] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0071e3]/20"
              >
                <span className="squircle w-14 h-14 flex items-center justify-center bg-[#0071e3] text-white shadow-md shadow-[#0071e3]/25 transition-transform duration-300 group-hover:scale-105">
                  <IconImport />
                </span>
                <span className="text-[17px] font-semibold tracking-tight text-[#1d1d1f]">Import draft</span>
                <span className="text-[12.5px] leading-snug text-gray-500 text-center max-w-[250px]">
                  Already have your paper written? Bring it in and we’ll sort it into sections.
                </span>
              </button>
              <button
                type="button"
                onClick={cancel}
                className="mt-4 w-full text-center text-[12.5px] text-gray-500 hover:text-gray-800 transition-colors"
              >
                No thanks — I’ll write it here
              </button>
            </motion.div>
          ) : (
            <motion.div
              key="choose"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
            >
              <div className="flex items-center gap-1 mb-4">
                <button
                  type="button"
                  onClick={() => { setError(null); setStage('tile'); }}
                  disabled={reading}
                  aria-label="Back"
                  className="p-1.5 -ml-1.5 rounded-full text-gray-400 hover:text-gray-700 hover:bg-black/5 transition-colors disabled:opacity-40"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="15 18 9 12 15 6" />
                  </svg>
                </button>
                <p className="text-[15px] font-semibold tracking-tight text-[#1d1d1f]">Import draft</p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={onPaste}
                  disabled={reading}
                  className="squircle group flex flex-col items-center gap-2.5 px-3 py-6 bg-[#f5f5f7] hover:bg-[#0071e3]/[0.07] border border-transparent hover:border-[#0071e3]/25 transition-all duration-300 hover:scale-[1.03] disabled:opacity-50 disabled:hover:scale-100 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0071e3]/20"
                >
                  <span className="squircle w-12 h-12 flex items-center justify-center bg-white text-[#0071e3] shadow-sm">
                    <IconPaste />
                  </span>
                  <span className="text-[14px] font-semibold text-[#1d1d1f]">Paste text</span>
                  <span className="text-[11.5px] text-gray-500 text-center leading-snug">Copy from Word, Docs or anywhere</span>
                </button>

                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  onDragOver={e => { e.preventDefault(); if (!reading) setDragging(true); }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={e => {
                    e.preventDefault();
                    setDragging(false);
                    if (!reading) void handleFile(e.dataTransfer.files[0]);
                  }}
                  disabled={reading}
                  className={[
                    'squircle group flex flex-col items-center gap-2.5 px-3 py-6 border transition-all duration-300 hover:scale-[1.03] disabled:hover:scale-100 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0071e3]/20',
                    dragging
                      ? 'bg-[#0071e3]/10 border-[#0071e3] scale-[1.03]'
                      : 'bg-[#f5f5f7] hover:bg-[#0071e3]/[0.07] border-transparent hover:border-[#0071e3]/25',
                  ].join(' ')}
                >
                  <span className="squircle w-12 h-12 flex items-center justify-center bg-white text-[#0071e3] shadow-sm">
                    {reading
                      ? <span className="w-5 h-5 border-2 border-[#0071e3]/25 border-t-[#0071e3] rounded-full animate-spin" />
                      : <IconDevice />}
                  </span>
                  <span className="text-[14px] font-semibold text-[#1d1d1f]">{reading ? 'Reading…' : 'From device'}</span>
                  <span className="text-[11.5px] text-gray-500 text-center leading-snug">
                    {dragging ? 'Drop to import' : '.docx, .txt or .md — click or drop'}
                  </span>
                </button>
              </div>

              <input
                ref={inputRef}
                type="file"
                accept={ACCEPTED_FILES}
                className="hidden"
                onChange={e => void handleFile(e.target.files?.[0])}
              />

              <AnimatePresence>
                {error && (
                  <motion.p
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    role="alert"
                    className="mt-3 text-[12px] leading-snug text-red-600 bg-red-50 border border-red-100 rounded-2xl px-3.5 py-2.5"
                  >
                    {error}
                  </motion.p>
                )}
              </AnimatePresence>

              <button
                type="button"
                onClick={cancel}
                disabled={reading}
                className="mt-4 w-full text-center text-[12.5px] text-gray-500 hover:text-gray-800 transition-colors disabled:opacity-40"
              >
                Cancel — I’ll write it here
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </motion.div>
  );
}
