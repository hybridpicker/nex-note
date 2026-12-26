'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { shortcutLabel } from '@/lib/shortcut-hints';

export interface ContextMenuItem { id: string; label: string; shortcut?: string; literalKey?: boolean; disabled?: boolean; onRun: () => void }

interface Props {
  /** Groups of entries with a line between them. */
  groups: ContextMenuItem[][];
  x: number;
  y: number;
  label: string;
  onClose: () => void;
}

/** What can be done with the selection, at the pointer. Arrow keys, a first letter, Enter and Escape work as in a system menu. */
export default function ContextMenu({ groups, x, y, label, onClose }: Props) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState({ left: x, top: y });
  const close = useRef(onClose);
  close.current = onClose;

  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!menu) return;
    const { width, height } = menu.getBoundingClientRect();
    setPlace({ left: Math.max(8, Math.min(x, window.innerWidth - width - 8)), top: Math.max(8, Math.min(y, window.innerHeight - height - 8)) });
    const before = document.activeElement as HTMLElement | null;
    menu.querySelector<HTMLElement>('[role="menuitem"]:not(:disabled)')?.focus();
    return () => before?.focus?.();
  }, [x, y]);

  useEffect(() => {
    const entries = () => [...(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ?? [])];
    const onKeyDown = (event: KeyboardEvent) => {
      const list = entries();
      const index = list.indexOf(document.activeElement as HTMLButtonElement);
      const go = (next: number) => list[(next + list.length) % list.length]?.focus();
      if (event.key === 'Escape' || event.key === 'Tab') close.current();
      else if (event.key === 'ArrowDown') go(index + 1);
      else if (event.key === 'ArrowUp') go(index < 0 ? -1 : index - 1);
      else if (event.key === 'Home') go(0);
      else if (event.key === 'End') go(-1);
      else if (event.key === 'Enter' || event.key === ' ') list[index]?.click();
      else if (event.key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey) {
        const letter = event.key.toLowerCase();
        const after = [...list.slice(index + 1), ...list.slice(0, index + 1)];
        after.find((entry) => entry.textContent?.trim().toLowerCase().startsWith(letter))?.focus();
      } else return;
      // The score listens on the window: no key of the menu may write a note.
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    const onPointerDown = (event: PointerEvent) => { if (!menuRef.current?.contains(event.target as Node)) close.current(); };
    const leave = () => close.current();
    window.addEventListener('keydown', onKeyDown, { capture: true });
    window.addEventListener('pointerdown', onPointerDown, { capture: true });
    window.addEventListener('blur', leave);
    window.addEventListener('resize', leave);
    return () => {
      window.removeEventListener('keydown', onKeyDown, { capture: true });
      window.removeEventListener('pointerdown', onPointerDown, { capture: true });
      window.removeEventListener('blur', leave);
      window.removeEventListener('resize', leave);
    };
  }, []);

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label={label}
      data-testid="score-context-menu"
      onContextMenu={(event) => event.preventDefault()}
      className="fixed z-[70] max-h-[calc(100vh-16px)] min-w-[230px] overflow-y-auto rounded-lg border border-nex-border bg-white py-1.5 text-sm text-nex-ink shadow-[0_16px_40px_-12px_rgba(15,23,42,0.35)]"
      style={place}
    >
      {groups.filter((group) => group.length > 0).map((group, index) => (
        <div key={group[0]!.id} role="group" className={index > 0 ? 'mt-1.5 border-t border-nex-border pt-1.5' : ''}>
          {group.map((item) => (
            <button
              key={item.id}
              type="button"
              role="menuitem"
              disabled={item.disabled}
              onPointerEnter={(event) => event.currentTarget.focus()}
              onClick={() => { close.current(); item.onRun(); }}
              className="flex h-8 w-full items-center justify-between gap-6 px-3 text-left outline-none focus:bg-indigo-50 disabled:text-slate-400"
            >
              <span>{item.label}</span>
              {item.shortcut && <span className="text-xs text-slate-500">{shortcutLabel(item.shortcut, undefined, item.literalKey)}</span>}
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}
