'use client';

import type { ReactNode } from 'react';

/** One group of a side panel: a heading that opens and closes, a line below, no box around it. */
export function PanelSection({ id, title, open, onToggle, children }: {
  id: string;
  title: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <section className="border-b border-nex-border">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={id}
        className="flex min-h-12 w-full items-center justify-between gap-3 py-2 text-left text-[15px] font-semibold text-nex-ink hover:text-nex-accent"
      >
        {title}
        <svg className={`h-4 w-4 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8} aria-hidden>
          <path strokeLinecap="round" strokeLinejoin="round" d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {open && <div id={id} className="pb-5 pt-1">{children}</div>}
    </section>
  );
}

/** A side panel of its own with a title, what it applies to, and a cross. */
export function PanelHeader({ title, context, closeLabel, onClose }: {
  title: string; context?: string | null; closeLabel?: string; onClose?: () => void;
}) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-nex-border pb-4">
      <div className="min-w-0">
        <h2 className="text-lg font-semibold text-nex-ink">{title}</h2>
        {context && <p className="mt-0.5 text-sm text-slate-600">{context}</p>}
      </div>
      {onClose && (
        <button type="button" aria-label={closeLabel} title={closeLabel} onClick={onClose} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-nex-ink hover:bg-nex-surface">
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8} aria-hidden><path strokeLinecap="round" d="M5 5l14 14M19 5 5 19" /></svg>
        </button>
      )}
    </div>
  );
}
