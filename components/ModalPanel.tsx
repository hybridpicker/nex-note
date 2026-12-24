'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';

interface Props {
  title: string;
  testId: string;
  /** Tailwind width of the panel. */
  width?: string;
  onClose: () => void;
  /** Enter in a field. */
  onSubmit?: () => void;
  children: ReactNode;
  footer: ReactNode;
  /** A column on the left, such as the areas of the settings. */
  aside?: ReactNode;
  /** Shows a cross in the title. */
  closeLabel?: string;
}

/** A dialog over the score that keeps its keys to itself: Tab stays inside, Escape closes. */
export default function ModalPanel({ title, testId, width = 'max-w-lg', onClose, onSubmit, children, footer, aside, closeLabel }: Props) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const actions = useRef({ onClose, onSubmit });
  actions.current = { onClose, onSubmit };

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    panelRef.current?.querySelector<HTMLElement>('select, input')?.focus();
    return () => before?.focus?.();
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        actions.current.onClose();
      } else if (event.key === 'Tab') {
        const stops = [...(panelRef.current?.querySelectorAll<HTMLElement>('select, input:not(:disabled), textarea, a[href], button:not(:disabled)') ?? [])];
        const index = stops.indexOf(document.activeElement as HTMLElement);
        event.preventDefault();
        stops[(index + (event.shiftKey ? -1 : 1) + stops.length) % stops.length]?.focus();
      } else if (event.key === 'Enter' && actions.current.onSubmit && document.activeElement instanceof HTMLInputElement) {
        event.preventDefault();
        actions.current.onSubmit();
      } else if (event.key === 'Enter' && !actions.current.onSubmit && document.activeElement instanceof HTMLInputElement) {
        // A field of its own, such as the name of a model, takes the key itself.
        return;
      }
      // The score listens on the window; nothing typed here may reach it.
      event.stopImmediatePropagation();
    };
    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true });
  }, []);

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/30 px-4 py-6">
      <div ref={panelRef} role="dialog" aria-modal="true" aria-labelledby={titleId} data-testid={testId} className={`flex max-h-full w-full flex-col rounded-xl border border-nex-border bg-white shadow-[0_24px_80px_-24px_rgba(15,23,42,0.45)] ${width}`}>
        <div className="flex items-center justify-between border-b border-nex-border px-6 py-4">
          <h2 id={titleId} className="text-lg font-semibold text-nex-ink">{title}</h2>
          {closeLabel && (
            <button type="button" aria-label={closeLabel} title={closeLabel} onClick={onClose} className="flex h-8 w-8 items-center justify-center rounded-md text-nex-ink hover:bg-nex-surface">
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8} aria-hidden><path strokeLinecap="round" d="M5 5l14 14M19 5 5 19" /></svg>
            </button>
          )}
        </div>
        <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
          {aside && <div className="shrink-0 border-nex-border bg-nex-surface p-3 max-sm:border-b sm:w-[242px] sm:overflow-y-auto sm:border-r sm:rounded-bl-xl">{aside}</div>}
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>
            <div className="flex flex-wrap items-center justify-end gap-3 border-t border-nex-border px-6 py-4">{footer}</div>
          </div>
        </div>
      </div>
    </div>
  );
}
