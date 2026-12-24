'use client';

import { useEffect, useLayoutEffect, useRef } from 'react';

import { useOutsidePress } from '@/hooks/useOutsidePress';

interface HeadingEditorProps {
  label: string;
  value: string;
  left: number;
  top: number;
  width: number;
  height: number;
  align: 'center' | 'left' | 'right';
  onCommit: (value: string) => void;
  onClose: (reason: 'key' | 'outside') => void;
}

/** The field over a line of the heading (FB17 in docs/first-class-editor-ledger.md): the text is changed where it stands. */
export default function HeadingEditor({ label, value, left, top, width, height, align, onCommit, onClose }: HeadingEditorProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    inputRef.current?.focus({ preventScroll: true });
    inputRef.current?.select();
  }, []);
  // The second half of the double click that opened the field may hand the focus back to the page.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (document.activeElement !== inputRef.current) inputRef.current?.focus({ preventScroll: true });
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const finish = (reason: 'key' | 'outside') => {
    const text = inputRef.current?.value.trim() ?? value;
    onClose(reason);
    if (text !== value.trim()) onCommit(text);
  };
  const formRef = useOutsidePress<HTMLDivElement>(() => () => finish('outside'));

  return (
    <div ref={formRef} className="pointer-events-auto absolute z-30" style={{ left: `${left}px`, top: `${top}px`, width: `${width}px` }} onPointerDown={(event) => event.stopPropagation()}>
      <input
        ref={inputRef}
        data-testid="heading-editor"
        defaultValue={value}
        aria-label={label}
        spellCheck={false}
        autoComplete="off"
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === 'Enter') { event.preventDefault(); finish('key'); }
          if (event.key === 'Escape') { event.preventDefault(); onClose('key'); }
        }}
        style={{ height: `${height}px`, fontSize: `${Math.max(12, height * 0.6)}px`, textAlign: align }}
        className="w-full rounded-md border border-nex-accent bg-white px-2 font-serif text-nex-ink shadow-lg outline-none"
      />
    </div>
  );
}
