'use client';

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { formatShortcutHint } from '@/lib/shortcut-hints';

export interface FileMenuItem {
  id: string;
  label: string;
  shortcut?: string;
  disabled?: boolean;
  disabledReason?: string;
  danger?: boolean;
  separatorBefore?: boolean;
  onRun: () => void | Promise<void>;
}

interface Props {
  menuId: string;
  label: string;
  items: FileMenuItem[];
  /** A button of its own, not a part of the menu bar and its arrow keys. */
  standalone?: boolean;
  /** `name`: the name of the score with a small arrow, the menu below its left edge. */
  trigger?: 'button' | 'name';
  title?: string;
}

function getMenubarTriggers(currentMenuId?: string) {
  if (typeof document === 'undefined') return [];
  return Array.from(document.querySelectorAll<HTMLButtonElement>('[data-menubar-trigger="true"]'))
    .filter((button) => !currentMenuId || button.dataset.menuId !== currentMenuId);
}

export default function FileMenu({ menuId, label, items, standalone: standaloneProp = false, trigger = 'button', title: triggerTitle }: Props) {
  const isName = trigger === 'name';
  const standalone = standaloneProp || isName;
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [pendingFocusIndex, setPendingFocusIndex] = useState<number | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const firstEnabledIndex = () => {
    const index = items.findIndex((item) => !item.disabled);
    return index >= 0 ? index : 0;
  };

  const lastEnabledIndex = () => {
    for (let index = items.length - 1; index >= 0; index -= 1) {
      if (!items[index].disabled) return index;
    }
    return Math.max(items.length - 1, 0);
  };

  const moveEnabledIndex = (currentIndex: number, direction: 1 | -1) => {
    if (items.length === 0) return 0;
    if (!items.some((item) => !item.disabled)) return currentIndex;

    let index = currentIndex;
    for (let step = 0; step < items.length; step += 1) {
      index = (index + direction + items.length) % items.length;
      if (!items[index].disabled) return index;
    }

    return currentIndex;
  };

  useEffect(() => {
    if (!open) return;
    if (
      typeof window === 'undefined'
      || typeof window.addEventListener !== 'function'
      || typeof window.removeEventListener !== 'function'
    ) {
      return;
    }

    const onPointerDown = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    if (typeof document === 'undefined' || typeof window === 'undefined') return;
    const focusedIndex = itemRefs.current.findIndex((element) => element === document.activeElement);
    const index = pendingFocusIndex ?? (focusedIndex >= 0 ? focusedIndex : activeIndex);
    setActiveIndex(index);
    setPendingFocusIndex(null);
    window.setTimeout(() => itemRefs.current[index]?.focus(), 0);
  }, [open, pendingFocusIndex]);

  useLayoutEffect(() => {
    if (!open) return;
    if (typeof window === 'undefined') return;
    itemRefs.current[activeIndex]?.focus();
    window.setTimeout(() => itemRefs.current[activeIndex]?.focus(), 0);
  }, [activeIndex, open]);

  const runItem = (item: FileMenuItem) => {
    if (item.disabled) return;
    setOpen(false);
    void item.onRun();
  };

  const focusAdjacentTrigger = (direction: 1 | -1, openTarget = false) => {
    if (typeof document === 'undefined') return;
    const triggers = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-menubar-trigger="true"]'));
    const currentIndex = triggers.findIndex((button) => button.dataset.menuId === menuId);
    if (currentIndex < 0 || triggers.length === 0) return;
    const nextIndex = (currentIndex + direction + triggers.length) % triggers.length;
    const nextTrigger = triggers[nextIndex];
    if (!nextTrigger) return;
    nextTrigger.focus();
    if (openTarget) {
      nextTrigger.click();
    }
  };

  const focusEdgeTrigger = (edge: 'first' | 'last') => {
    const triggers = getMenubarTriggers();
    if (triggers.length === 0) return;
    const target = edge === 'first' ? triggers[0] : triggers[triggers.length - 1];
    target?.focus();
  };

  const openMenuAt = (index: number) => {
    setPendingFocusIndex(index);
    setOpen(true);
  };

  const focusMenuItem = (index: number) => {
    setActiveIndex(index);
    itemRefs.current[index]?.focus();
  };

  return (
    <div ref={menuRef} className={`relative ${isName ? 'min-w-0' : ''}`}>
      <button
        ref={triggerRef}
        type="button"
        title={triggerTitle}
        data-menubar-trigger={standalone ? undefined : 'true'}
        data-testid={standalone ? `${menuId}-menu` : undefined}
        data-menu-id={menuId}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? `file-menu-${menuId}` : undefined}
        onClick={() => setOpen((value) => !value)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            openMenuAt(firstEnabledIndex());
            return;
          }
          if (event.key === 'ArrowUp') {
            event.preventDefault();
            openMenuAt(lastEnabledIndex());
            return;
          }
          if (event.key === 'ArrowRight') {
            event.preventDefault();
            if (open) {
              setOpen(false);
              focusAdjacentTrigger(1, true);
            } else {
              focusAdjacentTrigger(1);
            }
            return;
          }
          if (event.key === 'ArrowLeft') {
            event.preventDefault();
            if (open) {
              setOpen(false);
              focusAdjacentTrigger(-1, true);
            } else {
              focusAdjacentTrigger(-1);
            }
            return;
          }
          if (event.key === 'Home') {
            event.preventDefault();
            focusEdgeTrigger('first');
            return;
          }
          if (event.key === 'End') {
            event.preventDefault();
            focusEdgeTrigger('last');
            return;
          }
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            if (open) {
              setOpen(false);
            } else {
              openMenuAt(firstEnabledIndex());
            }
          }
        }}
        className={isName ? `nex-score-name flex h-9 max-w-[260px] items-center gap-2 rounded-md px-2 text-[15px] font-semibold text-nex-ink hover:bg-nex-surface ${open ? 'bg-nex-surface' : ''}` : `h-9 shrink-0 whitespace-nowrap rounded-md border px-3 text-sm font-medium transition-colors ${
          open
            ? 'border-nex-accent bg-nex-accent text-white'
            : standalone
              ? 'border-nex-border bg-white text-nex-ink hover:border-slate-300 hover:bg-nex-surface'
              : 'border-transparent bg-transparent text-slate-600 hover:bg-nex-surface hover:text-nex-ink'
        }`}
      >
        <span className={`inline-flex min-w-0 items-center gap-2 ${isName ? '' : 'shrink-0'}`}>
          {standalone && !isName && (
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6} aria-hidden>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 15V3.5m0 0L8 7.5m4-4 4 4M7 11H5v9.5h14V11h-2" />
            </svg>
          )}
          {isName ? <span className="truncate">{label}</span> : label}
          {isName && <svg className="h-3 w-3 shrink-0" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth={1.6} aria-hidden><path strokeLinecap="round" strokeLinejoin="round" d="m2.5 4.5 3.5 3.5 3.5-3.5" /></svg>}
        </span>
      </button>

      {open && (
        <div
          id={`file-menu-${menuId}`}
          role="menu"
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') {
              event.preventDefault();
              focusMenuItem(moveEnabledIndex(activeIndex, 1));
              return;
            }
            if (event.key === 'ArrowUp') {
              event.preventDefault();
              focusMenuItem(moveEnabledIndex(activeIndex, -1));
              return;
            }
            if (event.key === 'Home') {
              event.preventDefault();
              focusMenuItem(firstEnabledIndex());
              return;
            }
            if (event.key === 'End') {
              event.preventDefault();
              focusMenuItem(lastEnabledIndex());
              return;
            }
            if (event.key === 'ArrowRight') {
              event.preventDefault();
              setOpen(false);
              focusAdjacentTrigger(1, true);
              return;
            }
            if (event.key === 'ArrowLeft') {
              event.preventDefault();
              setOpen(false);
              focusAdjacentTrigger(-1, true);
              return;
            }
            if (event.key === 'Tab') {
              setOpen(false);
            }
          }}
          className={`absolute ${standalone && !isName ? 'right-0' : 'left-0'} top-10 z-40 w-72 overflow-hidden rounded-xl border border-slate-200 bg-white py-1.5 shadow-[0_18px_60px_-24px_rgba(15,23,42,0.65)]`}
        >
          {items.map((item, index) => {
            const title = item.disabled && item.disabledReason
              ? `${item.label} - ${item.disabledReason}`
              : item.label;

            return (
              <div key={item.id}>
                {item.separatorBefore && <div className="my-1 border-t border-slate-100" />}
                <button
                  ref={(element) => {
                    itemRefs.current[index] = element;
                  }}
                  type="button"
                  role="menuitem"
                  aria-disabled={item.disabled || undefined}
                  aria-label={title}
                  title={title}
                  onClick={() => runItem(item)}
                  onMouseEnter={() => {
                    setActiveIndex(index);
                  }}
                  tabIndex={index === activeIndex ? 0 : -1}
                  className={`flex min-h-9 w-full items-center justify-between gap-3 px-3 py-1.5 text-left text-sm transition-colors ${
                    item.disabled
                      ? 'cursor-not-allowed text-slate-300'
                      : index === activeIndex
                        ? item.danger
                          ? 'bg-rose-50 text-rose-800'
                          : 'bg-slate-100 text-slate-950'
                      : item.danger
                        ? 'text-rose-700 hover:bg-rose-50'
                        : 'text-slate-700 hover:bg-slate-50 hover:text-slate-950'
                  }`}
                >
                  <span className="min-w-0">
                    <span className="block truncate">{item.label}</span>
                    {item.disabled && item.disabledReason && (
                      <span className="block truncate text-[11px] font-medium text-slate-500">
                        {item.disabledReason}
                      </span>
                    )}
                  </span>
                  {item.shortcut && (
                    <kbd className="shrink-0 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[11px] font-semibold text-slate-500">
                      {formatShortcutHint(item.shortcut)}
                    </kbd>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * Overflow popover for the lower-priority header controls (provider, AI settings, keyboard preset,
 * language, Manual). The children stay mounted in the same place at every width: above the
 * breakpoint the wrapper uses `display: contents` and the trigger is hidden; below it (see the
 * `ui-chrome` block in globals.css) the wrapper becomes a popover that this trigger toggles.
 */
export function HeaderOverflowMenu({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="nex-header-overflow" data-open={open ? 'true' : 'false'}>
      <button
        ref={triggerRef}
        type="button"
        data-testid="header-overflow-trigger"
        className="nex-header-overflow-trigger nex-brand-button h-8 w-8 items-center justify-center rounded-md"
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={label}
        title={label}
        onClick={() => setOpen((value) => !value)}
      >
        <svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} aria-hidden>
          <circle cx="12" cy="12" r="3" />
          <path strokeLinecap="round" strokeLinejoin="round" d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-2.8 1.17V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-2.9-1.07l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 3.09 14H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.18-2.8l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 10 3.09V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 2.8 1.18l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 20.91 10H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
      </button>
      <div className="nex-header-overflow-panel" data-testid="header-overflow-panel">
        {children}
      </div>
    </div>
  );
}
