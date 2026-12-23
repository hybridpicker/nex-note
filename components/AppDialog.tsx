'use client';

import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';

export interface AppDialogAction {
  id: string;
  label: string;
  kind?: 'primary' | 'danger' | 'plain';
}

export interface AppDialogRequest {
  title: string;
  body?: ReactNode;
  /** With an input the dialog asks for a text; its value comes back with the answer. */
  input?: { label: string; value: string };
  /** Left to right. The first `primary` action is what Enter does; Escape always answers null. */
  actions: AppDialogAction[];
}

export interface AppDialogAnswer { action: string; value: string }

const KIND_CLASS: Record<NonNullable<AppDialogAction['kind']>, string> = {
  primary: 'bg-nex-accent text-white hover:brightness-110',
  danger: 'border border-red-200 bg-white text-red-700 hover:bg-red-50',
  plain: 'border border-nex-border bg-white text-slate-700 hover:bg-slate-50',
};

/**
 * One question at a time, answered in the app: `window.prompt` does not exist in Electron and
 * `window.confirm` cannot offer three answers.
 */
export function useAppDialog() {
  const [open, setOpen] = useState<{ request: AppDialogRequest; answer: (value: AppDialogAnswer | null) => void } | null>(null);
  const pendingRef = useRef<((value: AppDialogAnswer | null) => void) | null>(null);

  const ask = useCallback((request: AppDialogRequest) => new Promise<AppDialogAnswer | null>((resolve) => {
    // A newer question takes the place of an open one, which counts as cancelled.
    pendingRef.current?.(null);
    const answer = (value: AppDialogAnswer | null) => {
      if (pendingRef.current === answer) {
        pendingRef.current = null;
        setOpen(null);
      }
      resolve(value);
    };
    pendingRef.current = answer;
    setOpen({ request, answer });
  }), []);

  const dialog = useMemo(() => (open
    ? <AppDialog request={open.request} onAnswer={open.answer} />
    : null), [open]);

  return { ask, dialog };
}

function AppDialog({ request, onAnswer }: { request: AppDialogRequest; onAnswer: (value: AppDialogAnswer | null) => void }) {
  const titleId = useId();
  const inputId = useId();
  const panelRef = useRef<HTMLFormElement>(null);
  const [value, setValue] = useState(request.input?.value ?? '');
  const primary = request.actions.find((action) => action.kind === 'primary');
  const blocked = Boolean(request.input) && !value.trim();

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const before = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    const input = panel?.querySelector('input');
    if (input) input.select();
    (input ?? panel?.querySelector<HTMLElement>('[data-primary="true"]') ?? panel?.querySelector('button'))?.focus();
    return () => before?.focus?.();
  }, []);

  // The score listens on the window; nothing typed here may reach it.
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        onAnswer(null);
        return;
      }
      if (event.key === 'Tab') {
        const stops = [...(panelRef.current?.querySelectorAll<HTMLElement>('input, button:not(:disabled)') ?? [])];
        const index = stops.indexOf(document.activeElement as HTMLElement);
        event.preventDefault();
        stops[(index + (event.shiftKey ? -1 : 1) + stops.length) % stops.length]?.focus();
      }
      if (event.key === 'Enter' && document.activeElement instanceof HTMLInputElement) {
        event.preventDefault();
        if (primary && !blocked) onAnswer({ action: primary.id, value: value.trim() });
      }
      event.stopImmediatePropagation();
    };
    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true });
  }, [blocked, onAnswer, primary, value]);

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/30 px-4">
      <form
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-testid="app-dialog"
        onSubmit={(event) => event.preventDefault()}
        className="w-full max-w-md rounded-xl border border-nex-border bg-white p-6 shadow-[0_24px_80px_-24px_rgba(15,23,42,0.45)]"
      >
        <h2 id={titleId} className="text-lg font-semibold text-nex-ink">{request.title}</h2>
        {request.body && <div className="mt-2 text-sm leading-6 text-slate-600">{request.body}</div>}
        {request.input && (
          <div className="mt-4">
            <label htmlFor={inputId} className="text-xs font-medium text-slate-600">{request.input.label}</label>
            <input
              id={inputId}
              value={value}
              onChange={(event) => setValue(event.target.value)}
              autoComplete="off"
              className="mt-1 h-10 w-full rounded-lg border border-nex-border px-3 text-sm text-nex-ink outline-none focus:border-nex-accent"
            />
          </div>
        )}
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          {request.actions.map((action) => (
            <button
              key={action.id}
              type="button"
              data-action={action.id}
              data-primary={action === primary}
              disabled={blocked && action === primary}
              onClick={() => onAnswer(action.id === 'cancel' ? null : { action: action.id, value: value.trim() })}
              className={`h-10 rounded-lg px-4 text-sm font-semibold transition-colors disabled:opacity-40 ${KIND_CLASS[action.kind ?? 'plain']}`}
            >
              {action.label}
            </button>
          ))}
        </div>
      </form>
    </div>
  );
}
