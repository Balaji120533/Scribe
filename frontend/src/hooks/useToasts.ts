'use client';

import { useCallback, useState } from 'react';

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface Toast {
  id: string;
  level: 'info' | 'warn' | 'error';
  message: string;
  action?: ToastAction;
  /** Auto-dismiss delay in ms (default 6000). */
  durationMs?: number;
}

export interface ToastOptions {
  action?: ToastAction;
  durationMs?: number;
}

let nextId = 0;

export function useToasts() {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const pushToast = useCallback((level: Toast['level'], message: string, opts: ToastOptions = {}) => {
    const id = `t${++nextId}`;
    setToasts(prev => [...prev, { id, level, message, ...opts }]);
    return id;
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);

  return { toasts, pushToast, dismissToast };
}
