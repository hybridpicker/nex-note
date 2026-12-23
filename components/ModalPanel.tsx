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
}

/** A dialog over the score that keeps its keys to itself: Tab stays inside, Escape closes. */
export default function ModalPanel({ title, testId, width = 'max-w-lg', onClose, onSubmit, children, footer }: Props) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const actions = useRef({ onClose, onSubmit });
  actions.current = { onClose, onSubmit };

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    panelRef.current?.querySelector<HTMLElement>('select, input, button')?.focus();
    return () => before?.focus?.();
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        actions.current.onClose();
      } else if (event.key === 'Tab') {
        const stops = [...(panelRef.current?.querySelectorAll<HTMLElement>('select, input, button:not(:disabled)') ?? [])];
        const index = stops.indexOf(document.activeElement as HTMLElement);
        event.preventDefault();
        stops[(index + (event.shiftKey ? -1 : 1) + stops.length) % stops.length]?.focus();
      } else if (event.key === 'Enter' && document.activeElement instanceof HTMLInputElement) {
        event.preventDefault();
        actions.current.onSubmit?.();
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
        <h2 id={titleId} className="border-b border-nex-border px-6 py-4 text-lg font-semibold text-nex-ink">{title}</h2>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>
        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-nex-border px-6 py-4">{footer}</div>
      </div>
    </div>
  );
}
