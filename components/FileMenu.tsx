'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import MenuIcon, { type MenuIconName } from '@/components/MenuIcon';
import { shortcutLabel } from '@/lib/shortcut-hints';

export interface FileMenuItem {
  id: string;
  label: string;
  shortcut?: string;
  disabled?: boolean;
  disabledReason?: string;
  danger?: boolean;
  separatorBefore?: boolean;
  /** The name of the group that begins with this entry. */
  heading?: string;
  icon?: MenuIconName;
  /** Said on the right, such as the ending of the file. */
  hint?: string;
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
  /** The score, when a click on the button took the keys away from it. */
  const cameFromRef = useRef<HTMLElement | null>(null);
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
        event.preventDefault();
        event.stopImmediatePropagation();
        setOpen(false);
        // A menu opened with the mouse gives the keys back to the score, one opened by key to its button.
        const from = cameFromRef.current;
        (from?.isConnected ? from : triggerRef.current)?.focus();
      }
    };

    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown, { capture: true });
    };
  }, [open]);

  /** Once more after the click has ended, but never away from an entry that has the focus by then. */
  const focusIfOutside = (index: number) => {
    window.setTimeout(() => {
      if (!itemRefs.current.some((element) => element && element === document.activeElement)) itemRefs.current[index]?.focus();
    }, 0);
  };

  useEffect(() => {
    if (!open) return;
    if (typeof document === 'undefined' || typeof window === 'undefined') return;
    const focusedIndex = itemRefs.current.findIndex((element) => element === document.activeElement);
    const index = pendingFocusIndex ?? (focusedIndex >= 0 ? focusedIndex : activeIndex);
    setActiveIndex(index);
    setPendingFocusIndex(null);
    focusIfOutside(index);
  }, [open, pendingFocusIndex]);

  useLayoutEffect(() => {
    if (!open) return;
    if (typeof window === 'undefined') return;
    itemRefs.current[activeIndex]?.focus();
    focusIfOutside(activeIndex);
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
    <div ref={menuRef} className={`relative ${isName ? 'min-w-24' : ''}`}>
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
        onPointerDown={() => {
          const from = document.activeElement;
          cameFromRef.current = from instanceof HTMLElement && from.closest('[data-testid="score-viewport"]') ? from : null;
        }}
        onClick={() => setOpen((value) => !value)}
        onKeyDown={(event) => {
          cameFromRef.current = null;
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
        className={isName ? `nex-score-name flex h-9 max-w-[min(260px,100%)] items-center gap-2 rounded-md px-2 text-[15px] font-semibold text-nex-ink hover:bg-nex-surface ${open ? 'bg-nex-surface' : ''}` : `h-9 shrink-0 whitespace-nowrap rounded-md border px-3 text-sm font-medium transition-colors ${
          open
            ? 'border-transparent bg-nex-accent-muted text-nex-accent'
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
          className={`absolute ${standalone && !isName ? 'right-0' : 'left-0'} top-10 z-40 w-80 overflow-hidden rounded-xl border border-slate-200 bg-white py-1.5 shadow-[0_18px_60px_-24px_rgba(15,23,42,0.65)]`}
        >
          {items.map((item, index) => {
            const title = item.disabled && item.disabledReason
              ? `${item.label} - ${item.disabledReason}`
              : item.label;

            return (
              <div key={item.id}>
                {item.separatorBefore && <div className="mx-3 my-1.5 border-t border-nex-border" />}
                {item.heading && <p className="px-4 pb-1.5 pt-2 text-[13px] font-semibold text-slate-700" role="presentation">{item.heading}</p>}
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
                  className={`flex min-h-10 w-[calc(100%-12px)] mx-1.5 rounded-lg items-center gap-3 px-3 py-1.5 text-left text-sm transition-colors ${
                    item.disabled
                      ? 'cursor-not-allowed text-slate-300'
                      : index === activeIndex
                        ? item.danger
                          ? 'bg-rose-50 text-rose-800'
                          : 'bg-nex-accent-muted text-nex-ink'
                      : item.danger
                        ? 'text-rose-700 hover:bg-rose-50'
                        : 'text-slate-700 hover:bg-slate-50 hover:text-slate-950'
                  }`}
                >
                  {item.icon && <MenuIcon name={item.icon} />}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{item.label}</span>
                    {item.disabled && item.disabledReason && (
                      <span className="block truncate text-[11px] font-medium text-slate-500">
                        {item.disabledReason}
                      </span>
                    )}
                  </span>
                  {item.hint && <span className="shrink-0 text-sm text-slate-600">{item.hint}</span>}
                  {item.shortcut && (
                    <kbd className="shrink-0 font-sans text-[13px] text-slate-600">
                      {shortcutLabel(item.shortcut)}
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
