'use client';

import { createContext, useContext, useEffect, useRef, type ReactNode, type Ref } from 'react';

/** What is typed into the palette's search field; while there is something, every group is open. */
export const PaletteQuery = createContext('');

interface Props {
  /** For a group that commands and tests ask for by name. */
  id?: string;
  title: string;
  summary?: ReactNode;
  open: boolean;
  onToggle: () => void;
  contentRef?: Ref<HTMLDivElement>;
  children: ReactNode;
}

const plain = (text: string) => text.toLocaleLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');

/** One group of the palette: a line with its name, below it the signs. */
export function PaletteGroup({ id, title, summary, open, onToggle, contentRef, children }: Props) {
  const query = plain(useContext(PaletteQuery).trim());
  const root = useRef<HTMLElement | null>(null);
  const toggle = useRef<HTMLButtonElement | null>(null);
  const shown = open || query !== '';

  // The signs carry their names already, as the title of their button: the search reads those.
  useEffect(() => {
    const element = root.current;
    if (!element?.querySelectorAll) return;
    const all = !query || plain(title).includes(query);
    let hits = all ? 1 : 0;
    element.querySelectorAll<HTMLElement>('.nex-note-sidebar-section-content :is(button, input, select)').forEach((control) => {
      const hit = all || plain(control.title || control.getAttribute('aria-label') || control.textContent || '').includes(query);
      control.toggleAttribute('data-search-miss', !hit);
      if (hit) hits += 1;
    });
    element.toggleAttribute('data-search-miss', hits === 0);
  });

  return (
    <section ref={root} className="nex-note-sidebar-section">
      <button
        ref={toggle}
        type="button"
        data-palette-section={id}
        className="nex-note-sidebar-section-toggle"
        aria-expanded={shown}
        onClick={onToggle}
      >
        <span className="min-w-0">
          <span className="nex-note-sidebar-section-label block">{title}</span>
          {summary && <span className="nex-note-sidebar-section-summary">{summary}</span>}
        </span>
        <svg className={`h-4 w-4 shrink-0 transition-transform ${shown ? 'rotate-90' : ''}`} viewBox="0 0 16 16" fill="none" aria-hidden>
          <path d="M6 3.8L10.2 8L6 12.2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {shown && (
        <div
          ref={contentRef}
          id={id ? `edit-palette-panel-${id}` : undefined}
          role="group"
          aria-label={title}
          className="nex-note-sidebar-section-content"
          onKeyDown={(event) => {
            if (!id || event.key !== 'Escape' || query) return;
            event.preventDefault();
            event.stopPropagation();
            onToggle();
            toggle.current?.focus();
          }}
        >
          {children}
        </div>
      )}
    </section>
  );
}
