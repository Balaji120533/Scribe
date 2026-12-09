'use client';

import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type { CompileState } from '@/hooks/useCompileJob';
import { api } from '@/lib/api';
import type { CompileFormats } from '@/lib/api';
import { downloadFileName } from '@/lib/downloadName';

interface Props {
  state: CompileState;
  projectId: string | null;
  projectError: string | null;
  /** Paper title — the downloads are named after it. */
  paperTitle: string;
  onCompile: (formats: CompileFormats) => void;
  onReset: () => void;
}

export default function CompilePanel({ state, projectError, paperTitle, onCompile, onReset }: Props) {
  const { phase, artifacts, warnings, error } = state;
  const isIdle = phase === 'idle';
  const isCompiling = phase === 'compiling';
  const isDone = phase === 'done';
  const isFailed = phase === 'failed';

  const [wantDocx, setWantDocx] = useState(true);
  const [wantPdf, setWantPdf] = useState(false);
  const noFormatSelected = !wantDocx && !wantPdf;

  return (
    <div className="flex flex-col h-full">
      {/* Project bootstrap error — compiling will retry automatically */}
      {projectError && (
        <div className="mx-4 mt-3 px-3 py-2 rounded-lg bg-red-50 border border-red-100 text-xs text-red-600">
          {projectError}
        </div>
      )}

      {/* Format selection */}
      {(isIdle || isFailed) && (
        <div className="flex items-center gap-4 px-4 pt-3 text-sm text-gray-600">
          <label className="flex items-center gap-1.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={wantDocx}
              onChange={e => setWantDocx(e.target.checked)}
              className="accent-black"
            />
            Word (.docx)
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={wantPdf}
              onChange={e => setWantPdf(e.target.checked)}
              className="accent-black"
            />
            PDF (.pdf)
          </label>
        </div>
      )}

      {/* Compile button bar */}
      <div className="flex items-center gap-3 px-4 py-3 border-b border-gray-100">
        <button
          onClick={isIdle || isFailed ? () => onCompile({ docx: wantDocx, pdf: wantPdf }) : onReset}
          disabled={isCompiling || ((isIdle || isFailed) && noFormatSelected)}
          className={[
            'flex items-center gap-2 px-5 py-2 rounded-full text-sm font-medium transition-all',
            isCompiling || ((isIdle || isFailed) && noFormatSelected)
              ? 'bg-gray-100 text-gray-400 cursor-not-allowed'
              : isDone
                ? 'bg-black text-white hover:bg-gray-800'
                : 'bg-black text-white hover:bg-gray-800 active:scale-95',
          ].join(' ')}
        >
          {isCompiling && (
            <svg className="w-3.5 h-3.5 animate-spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <circle cx="12" cy="12" r="10" strokeOpacity="0.25" />
              <path d="M12 2a10 10 0 0 1 10 10" />
            </svg>
          )}
          {isCompiling ? 'Compiling…' : isDone ? '↺ Compile Again' : isFailed ? '↺ Retry' : '▶ Compile to IEEE'}
        </button>

        {(isDone || isFailed) && (
          <button
            onClick={onReset}
            className="text-xs text-gray-400 hover:text-gray-600 underline"
          >
            Reset
          </button>
        )}
      </div>

      {/* Compile error — the progress log itself is intentionally not shown
          (it's backend job detail, not something the user needs to watch);
          only surface a failure message. */}
      <AnimatePresence>
        {isFailed && error && (
          <motion.div
            key="error"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden px-4 pt-3"
          >
            <div className="px-3 py-2 rounded-lg bg-red-50 border border-red-100 text-xs text-red-600">
              {error}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Preflight warnings */}
      <AnimatePresence>
        {(isDone || isCompiling) && warnings.length > 0 && (
          <motion.div
            key="warnings"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden px-4 pt-3"
          >
            <p className="text-xs font-medium text-gray-500 uppercase tracking-widest mb-1.5">
              Preflight Warnings
            </p>
            <div className="flex flex-col gap-1.5">
              {warnings.map((w, i) => (
                <div
                  key={i}
                  className={[
                    'flex items-start gap-2 px-3 py-2 rounded-lg border text-xs',
                    w.level === 'error'
                      ? 'bg-red-50 border-red-100 text-red-700'
                      : 'bg-amber-50 border-amber-100 text-amber-700',
                  ].join(' ')}
                >
                  <span className="font-mono text-[10px] font-semibold uppercase opacity-70 flex-shrink-0">
                    {w.anchor}
                  </span>
                  <span>{w.message}</span>
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Download artifacts */}
      <AnimatePresence>
        {isDone && Object.keys(artifacts).length > 0 && (
          <motion.div
            key="downloads"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className="px-4 py-4 flex flex-col gap-2"
          >
            <p className="text-xs font-medium text-gray-500 uppercase tracking-widest mb-1">
              Downloads
            </p>
            {Object.keys(artifacts).map(filename => {
              const jobId = state.jobId;
              const isDocx = filename.endsWith('.docx');
              // Saved as "<paper title>.docx / .pdf", not the engine's "output.docx".
              const saveAs = downloadFileName(paperTitle, isDocx ? 'docx' : 'pdf');
              const url = api.artifactUrl(jobId, filename, saveAs);
              return (
                <a
                  key={filename}
                  href={url}
                  download={saveAs}
                  className="flex items-center gap-3 px-4 py-3 rounded-xl border border-gray-200 hover:border-black hover:bg-gray-50 transition-all group"
                >
                  <svg className="w-5 h-5 text-gray-400 flex-shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                    <polyline points="14 2 14 8 20 8" />
                  </svg>
                  <div>
                    <p className="text-sm font-medium text-gray-800 group-hover:text-gray-900">
                      {saveAs}
                    </p>
                    <p className="text-xs text-gray-400">
                      {isDocx ? 'Word document (.docx)' : 'PDF document (.pdf)'}
                    </p>
                  </div>
                  <span className="ml-auto text-gray-400 group-hover:text-gray-600 text-sm">↓</span>
                </a>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Idle hint */}
      {isIdle && (
        <div className="flex-1 flex flex-col items-center justify-center text-gray-300 gap-2 py-8">
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.2">
            <circle cx="12" cy="12" r="10" />
            <polyline points="10 8 14 12 10 16" />
          </svg>
          <p className="text-xs text-gray-400">Click Compile to generate your IEEE document</p>
        </div>
      )}
    </div>
  );
}
