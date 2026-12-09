'use client';

import { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { Toast } from '@/hooks/useToasts';

const AUTO_DISMISS_MS = 6000;

const LEVEL_STYLE: Record<Toast['level'], { box: string; icon: string }> = {
  info:  { box: 'bg-white border-gray-200 text-gray-700', icon: '✓' },
  warn:  { box: 'bg-amber-50 border-amber-100 text-amber-700', icon: '!' },
  error: { box: 'bg-red-50 border-red-100 text-red-700', icon: '⚠' },
};

interface Props {
  toasts: Toast[];
  onDismiss: (id: string) => void;
}

export default function ToastStack({ toasts, onDismiss }: Props) {
  return (
    <div className="fixed bottom-4 left-4 z-50 flex flex-col-reverse gap-2 w-80 max-w-[calc(100vw-2rem)]">
      <AnimatePresence>
        {toasts.map(t => (
          <ToastItem key={t.id} toast={t} onDismiss={onDismiss} />
        ))}
      </AnimatePresence>
    </div>
  );
}

function ToastItem({ toast, onDismiss }: { toast: Toast; onDismiss: (id: string) => void }) {
  const duration = toast.durationMs ?? AUTO_DISMISS_MS;
  useEffect(() => {
    const timer = setTimeout(() => onDismiss(toast.id), duration);
    return () => clearTimeout(timer);
  }, [toast.id, duration, onDismiss]);

  const style = LEVEL_STYLE[toast.level];

  return (
    <motion.div
      layout
      initial={{ opacity: 0, x: -16 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -16 }}
      className={`flex items-start gap-2 px-3 py-2.5 rounded-xl border shadow-lg text-xs ${style.box}`}
    >
      <span className="mt-0.5 flex-shrink-0">{style.icon}</span>
      <span className="flex-1">{toast.message}</span>
      {toast.action && (
        <button
          onClick={() => { toast.action!.onClick(); onDismiss(toast.id); }}
          className="flex-shrink-0 font-semibold text-[#0071e3] hover:underline underline-offset-2"
        >
          {toast.action.label}
        </button>
      )}
      <button
        onClick={() => onDismiss(toast.id)}
        className="flex-shrink-0 opacity-50 hover:opacity-100 transition-opacity"
        aria-label="Dismiss"
      >
        ✕
      </button>
    </motion.div>
  );
}
