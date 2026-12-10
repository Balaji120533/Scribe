'use client';

import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import Link from 'next/link';
import { useSession, signOut } from 'next-auth/react';
import type { PaperForm } from '@/types/paper-form';
import type { SaveStatus, SavedProject } from '@/hooks/useProject';
import { isFormEmpty } from '@/lib/smartPaste';
import type { ImportSummary, ReadResult } from '@/lib/smartPaste';
import ImportDraftPanel from '@/components/import/ImportDraftPanel';
import ImportStart from '@/components/import/ImportStart';
import type { StartStage } from '@/components/import/ImportStart';
import type { JumpTarget } from '@/components/editor/EditorShell';
import PaperInfoForm from './PaperInfoForm';
import AuthorForm from './AuthorForm';
import ContentBuilder from './ContentBuilder';
import ReferenceForm from './ReferenceForm';

interface Props {
  form: PaperForm;
  saveStatus: SaveStatus;
  savedProjects: SavedProject[];
  onChange: (patch: Partial<PaperForm>) => void;
  onUploadImage: (file: File) => Promise<{ ref: string; filename: string }>;
  /** Creates a blank paper; rejects if the gateway can't be reached. */
  onNewProject: () => Promise<unknown> | void;
  onLoadProject: (id: string) => void;
  /** Returns 'empty' when the last paper was deleted. */
  onDeleteProject: (id: string) => 'switched' | 'empty' | 'removed' | void;
  /** Smart Paste apply — the shell applies the form and offers Undo. */
  onImport: (next: PaperForm, summary: ImportSummary) => void;
  /** Latest click in the preview; the editor opens and focuses that field. */
  jumpTarget: JumpTarget | null;
}

type Tab = 'info' | 'authors' | 'content' | 'references';

/** Which tab holds the field a preview `sourceId` points at. */
function tabForSource(sourceId: string): Tab {
  if (sourceId.startsWith('field:')) return 'info';
  if (sourceId === 'tab:authors') return 'authors';
  if (sourceId.startsWith('ref:')) return 'references';
  return 'content';
}

// First editable control inside a jump target (hidden file inputs, checkboxes
// and selects are skipped so focus lands on the text the user clicked).
const FIELD_SELECTOR = 'textarea, input:not([type]), input[type="text"], math-field';
const JUMP_HIGHLIGHT = ['ring-2', 'ring-[#0071e3]', 'ring-offset-2'];

function IconDoc() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
    </svg>
  );
}
function IconUsers() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  );
}
function IconEdit() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
      <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4z" />
    </svg>
  );
}
function IconBook() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
      <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
    </svg>
  );
}

const TABS: { id: Tab; label: string; Icon: () => React.JSX.Element }[] = [
  { id: 'info',       label: 'Paper',      Icon: IconDoc },
  { id: 'authors',    label: 'Authors',    Icon: IconUsers },
  { id: 'content',    label: 'Content',    Icon: IconEdit },
  { id: 'references', label: 'References', Icon: IconBook },
];

const SAVE_LABEL: Record<SaveStatus, { text: string; color: string }> = {
  saved:   { text: 'Saved',   color: 'text-gray-400' },
  saving:  { text: 'Saving…', color: 'text-gray-400' },
  unsaved: { text: 'Unsaved', color: 'text-gray-400' },
  error:   { text: 'Error',   color: 'text-red-500'  },
};

export default function FormEditor({
  form, saveStatus, savedProjects,
  onChange, onUploadImage, onNewProject, onLoadProject, onDeleteProject,
  onImport, jumpTarget,
}: Props) {
  const [tab, setTab] = useState<Tab>('info');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  // Import flow: the squircle chooser ('tile' → 'choose'), then the panel
  // ('panel') for pasted or file text. null = closed; the user writes directly.
  const [flow, setFlow] = useState<
    | null
    | { stage: StartStage }
    | { stage: 'panel'; text?: string; sourceName?: string; notes?: string[] }
  >(null);
  const importOpen = flow !== null;
  const scrollRef = useRef<HTMLDivElement>(null);
  const formEmpty = isFormEmpty(form);

  // Click-to-jump: open the field's tab, then scroll to it, focus its first
  // text control and flash a highlight. Ignored while the import panel covers
  // the form. The lookup is scoped to this pane — the preview carries the same
  // data-source-id attributes.
  useEffect(() => {
    if (!jumpTarget || importOpen) return;
    const { sourceId } = jumpTarget;
    setTab(tabForSource(sourceId));
    let clearHighlight: ReturnType<typeof setTimeout> | undefined;
    const timer = setTimeout(() => {
      const box = scrollRef.current;
      const el = box?.querySelector<HTMLElement>(`[data-source-id="${CSS.escape(sourceId)}"]`);
      if (!box || !el) return;
      // Scroll only this pane's scroll container. scrollIntoView would also
      // shift the overflow-hidden ancestors, nudging the whole pane (and the
      // panels layered over it) out of place.
      const offset = el.getBoundingClientRect().top - box.getBoundingClientRect().top;
      box.scrollTo({
        top: box.scrollTop + offset - (box.clientHeight - Math.min(el.offsetHeight, box.clientHeight)) / 2,
        behavior: 'smooth',
      });
      const field = el.matches(FIELD_SELECTOR) ? el : el.querySelector<HTMLElement>(FIELD_SELECTOR);
      field?.focus({ preventScroll: true });
      el.classList.add(...JUMP_HIGHLIGHT);
      clearHighlight = setTimeout(() => el.classList.remove(...JUMP_HIGHLIGHT), 1000);
    }, 60);
    return () => {
      clearTimeout(timer);
      if (clearHighlight) clearTimeout(clearHighlight);
    };
    // Only a new click should jump — not tab changes or import toggles.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jumpTarget]);

  const handleImport = (next: PaperForm, summary: ImportSummary) => {
    onImport(next, summary);
    setFlow(null);
    setTab('content');
  };

  // A brand-new visitor (no saved papers, nothing written) is creating their
  // first paper, so offer the import chooser straight away. Evaluated once.
  const offeredFirst = useRef(false);
  useEffect(() => {
    if (offeredFirst.current) return;
    offeredFirst.current = true;
    if (formEmpty && savedProjects.length === 0) setFlow({ stage: 'tile' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // "+ New Paper": create the blank paper, then offer to import a draft. If
  // the paper could not be created the shell already shows why — no chooser.
  const startNewPaper = async () => {
    setSidebarOpen(false);
    try {
      await onNewProject();
    } catch {
      return;
    }
    setTab('info');
    setFlow({ stage: 'tile' });
  };

  const handleFileRead = (result: ReadResult, fileName: string) =>
    setFlow({ stage: 'panel', text: result.text, sourceName: fileName, notes: result.notes });
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  // Id of the paper awaiting delete confirmation — deleting is irreversible
  // (the form lives only in localStorage), so the ✕ arms a confirm step
  // rather than removing on the first click.
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const { text: saveText, color: saveColor } = SAVE_LABEL[saveStatus];
  const { data: session } = useSession();
  const user = session?.user;
  const initial = (user?.name || user?.email || '?').trim().charAt(0).toUpperCase();

  return (
    <div className="flex flex-col h-full bg-white relative overflow-hidden">
      {/* Top bar */}
      <div className="glass-bar flex items-center gap-2 px-4 h-12 flex-shrink-0">
        <button
          onClick={() => setSidebarOpen(true)}
          className="p-1.5 rounded-md text-gray-400 hover:text-gray-700 hover:bg-black/5 transition-colors"
          title="Saved papers"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <line x1="3" y1="6" x2="21" y2="6" /><line x1="3" y1="12" x2="21" y2="12" /><line x1="3" y1="18" x2="21" y2="18" />
          </svg>
        </button>
        <span className="flex-1 text-sm font-medium text-[#1d1d1f] truncate">
          {form.title || 'New Paper'}
        </span>
        <span className={`inline-flex items-center gap-1.5 text-[11px] ${saveColor}`}>
          {saveStatus === 'saved' && <span className="w-1.5 h-1.5 rounded-full bg-[#34c759]" />}
          {saveText}
        </span>
        <button
          onClick={() => setFlow({ stage: 'choose' })}
          title="Import a draft by pasting it or choosing a file"
          className="ml-1 inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium text-[#0071e3] bg-[#0071e3]/10 hover:bg-[#0071e3]/15 transition-colors"
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
            <rect x="8" y="2" width="8" height="4" rx="1" />
          </svg>
          Import draft
        </button>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-gray-100 flex-shrink-0">
        {TABS.map(t => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={[
              'relative flex-1 flex items-center justify-center gap-1.5 py-2.5 text-[11px] font-medium transition-colors',
              tab === t.id ? 'text-[#0071e3]' : 'text-gray-400 hover:text-gray-600',
            ].join(' ')}
          >
            <t.Icon />{t.label}
            {tab === t.id && (
              <motion.div
                layoutId="form-tab-line"
                className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#0071e3]"
              />
            )}
          </button>
        ))}
      </div>

      {/* Tab content — scrollable */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto scroll-thin px-4 py-4 min-h-0">
        {tab === 'content' && formEmpty && (
          <button
            type="button"
            onClick={() => setFlow({ stage: 'choose' })}
            className="w-full mb-4 text-left rounded-xl border border-[#0071e3]/20 bg-[#0071e3]/[0.04] hover:bg-[#0071e3]/[0.07] px-4 py-3 transition-colors"
          >
            <p className="text-sm font-semibold text-[#1d1d1f]">Already have a draft?</p>
            <p className="text-[12px] text-gray-500 mt-0.5 leading-snug">
              Paste it or pick a file and Smart Paste fills in the sections, figures, tables and references for you to review.{' '}
              <span className="text-[#0071e3] font-medium">Import draft →</span>
            </p>
          </button>
        )}
        {tab === 'info' && (
          <PaperInfoForm form={form} onChange={onChange} />
        )}
        {tab === 'authors' && (
          <AuthorForm form={form} onChange={onChange} />
        )}
        {tab === 'content' && (
          <ContentBuilder form={form} onChange={onChange} onUploadImage={onUploadImage} />
        )}
        {tab === 'references' && (
          <ReferenceForm form={form} onChange={onChange} />
        )}
      </div>

      {/* Footer */}
      <div className="flex-shrink-0 px-4 py-2 border-t border-gray-100 flex items-center justify-between">
        <button
          onClick={() => void startNewPaper()}
          className="text-[11px] text-gray-400 hover:text-gray-600 transition-colors"
        >
          + New Paper
        </button>
        <span className="text-[11px] text-gray-400">
          {form.sections.length} section{form.sections.length !== 1 ? 's' : ''} · {form.references.length} ref{form.references.length !== 1 ? 's' : ''}
        </span>
      </div>

      {/* Import — covers this pane only, never the preview. Cancelling just
          closes it and leaves the blank paper to write into. */}
      <AnimatePresence>
        {flow && flow.stage !== 'panel' && (
          <ImportStart
            key="start"
            initialStage={flow.stage}
            onPaste={() => setFlow({ stage: 'panel' })}
            onFile={handleFileRead}
            onCancel={() => setFlow(null)}
          />
        )}
        {flow && flow.stage === 'panel' && (
          <ImportDraftPanel
            key="panel"
            form={form}
            onApply={handleImport}
            onClose={() => setFlow(null)}
            onBack={() => setFlow({ stage: 'choose' })}
            initialText={flow.text}
            sourceName={flow.sourceName}
            notes={flow.notes}
          />
        )}
      </AnimatePresence>

      {/* Saved projects sidebar */}
      <AnimatePresence>
        {sidebarOpen && (
          <motion.div className="absolute inset-0 z-30 flex">
            {/* Full-bleed backdrop: it must sit UNDER the panel and span the
                whole pane, not just the area to the panel's right. The panel's
                rounded corner is transparent, so whatever is behind it shows
                through — if the backdrop stopped at the panel's edge, that
                corner would reveal the bare white editor as a stray box. */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              className="absolute inset-0 z-0 bg-black/20"
              onClick={() => { setSidebarOpen(false); setProfileMenuOpen(false); setConfirmDeleteId(null); }}
            />
            <motion.div
              initial={{ x: -280, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: -280, opacity: 0 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              className="relative z-10 w-72 bg-white rounded-r-2xl overflow-hidden border-r border-gray-200 flex flex-col shadow-xl"
              // A click on blank space in the sidebar closes the profile menu;
              // the profile button and menu stop the click (below) so they work normally.
              onClick={() => setProfileMenuOpen(false)}
            >
            <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
              <span className="text-sm font-semibold text-gray-700">Saved Papers</span>
              <button onClick={() => { setSidebarOpen(false); setConfirmDeleteId(null); }} className="text-gray-400 hover:text-gray-700">✕</button>
            </div>
            <div className="flex-1 overflow-y-auto py-2 scroll-thin">
              {savedProjects.length === 0
                ? <p className="text-xs text-gray-400 px-4 py-3 italic">No saved papers yet</p>
                : savedProjects.map(p => (
                  <div
                    key={p.id}
                    className="group relative flex items-center border-b border-gray-50 hover:bg-gray-50 transition-colors"
                  >
                    <button
                      onClick={() => { onLoadProject(p.id); setSidebarOpen(false); }}
                      className="min-w-0 flex-1 text-left pl-4 pr-2 py-2.5"
                    >
                      <p className="text-sm font-medium text-gray-700 truncate">{p.title}</p>
                      <p className="text-[10px] text-gray-400 mt-0.5">{new Date(p.savedAt).toLocaleDateString()}</p>
                    </button>

                    {confirmDeleteId === p.id ? (
                      <div className="flex items-center gap-1 pr-3">
                        <button
                          onClick={() => {
                            const result = onDeleteProject(p.id);
                            setConfirmDeleteId(null);
                            // Last paper gone: start a blank one and offer to import a draft.
                            if (result === 'empty') void startNewPaper();
                          }}
                          className="px-2 py-1 text-[11px] font-medium text-white bg-red-500 rounded-md hover:bg-red-600 transition-colors"
                        >
                          Delete
                        </button>
                        <button
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-1 text-[11px] text-gray-500 rounded-md hover:bg-gray-200 transition-colors"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => setConfirmDeleteId(p.id)}
                        title={`Delete "${p.title}"`}
                        aria-label={`Delete "${p.title}"`}
                        className="mr-2 p-1.5 rounded-md text-gray-300 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:text-red-500 hover:bg-red-50 transition-all"
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                        </svg>
                      </button>
                    )}
                  </div>
                ))
              }
            </div>
            <div className="flex-shrink-0 p-3 border-t border-gray-100 space-y-2">
              <button
                onClick={() => void startNewPaper()}
                className="pill pill-primary w-full py-2.5 text-sm"
              >
                + New Paper
              </button>

              {user && (
                <div className="relative" onClick={e => e.stopPropagation()}>
                  <AnimatePresence>
                    {profileMenuOpen && (
                      <motion.div
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: 6 }}
                        transition={{ duration: 0.15 }}
                        className="absolute bottom-full left-0 right-0 mb-2 bg-white border border-gray-200 rounded-xl shadow-lg overflow-hidden"
                      >
                        <Link
                          href="/guide"
                          onClick={() => setProfileMenuOpen(false)}
                          className="w-full flex items-center gap-2 px-4 py-2.5 text-sm text-gray-700 hover:bg-gray-50 transition-colors border-b border-gray-100"
                        >
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                            <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
                            <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
                          </svg>
                          User guide
                        </Link>
                        <button
                          onClick={() => { setProfileMenuOpen(false); signOut({ callbackUrl: '/' }); }}
                          className="w-full flex items-center gap-2 px-4 py-2.5 text-sm text-red-500 hover:bg-red-50 transition-colors"
                        >
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                            <polyline points="16 17 21 12 16 7" />
                            <line x1="21" y1="12" x2="9" y2="12" />
                          </svg>
                          Sign out
                        </button>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  <button
                    onClick={() => setProfileMenuOpen(o => !o)}
                    className="w-full flex items-center gap-2.5 px-2 py-2 rounded-lg hover:bg-gray-50 transition-colors text-left"
                  >
                    <div className="w-8 h-8 flex-shrink-0 rounded-full bg-[#0071e3] text-white flex items-center justify-center text-xs font-semibold">
                      {initial}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-gray-800 truncate">{user.name || 'Account'}</p>
                      <p className="text-[11px] text-gray-400 truncate">{user.email}</p>
                    </div>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="flex-shrink-0 text-gray-300">
                      <polyline points="18 15 12 9 6 15" />
                    </svg>
                  </button>
                </div>
              )}
            </div>
          </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
