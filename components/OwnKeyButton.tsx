'use client';

import { useEffect, useRef, useState } from 'react';
import { useI18n } from '@/lib/i18n';
import { shortcutLabel } from '@/lib/shortcut-hints';
import { assignKey, chordOf, commandWithKey, getOwnKeys, isReservedChord, setCapturingKey, setOwnKeys, type KeyedCommand } from '@/src/score-input/own-keys';
import { getActiveKeyboardLayoutContext } from '@/src/score-input/keyboard-layout';

interface Props {
  command: KeyedCommand & { ownKey?: string };
  commands: KeyedCommand[];
}

const BUTTON = 'shrink-0 rounded-md border border-nex-border bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:border-nex-accent hover:text-nex-accent';

/** The key of a command in the list of keys: a press on it asks for another one. */
export default function OwnKeyButton({ command, commands }: Props) {
  const { t } = useI18n();
  const [asking, setAsking] = useState(false);
  const [pressed, setPressed] = useState<{ chord: string; usedBy: string | null; reserved: boolean } | null>(null);

  // The list is made anew while the question stands; that must not take the answer away.
  const commandsRef = useRef(commands);
  commandsRef.current = commands;

  useEffect(() => {
    if (!asking) return;
    setCapturingKey(true);
    const onKeyDown = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.key === 'Escape') {
        setAsking(false);
        return;
      }
      const chord = chordOf(event, getActiveKeyboardLayoutContext());
      if (!chord) return;
      const reserved = isReservedChord(chord);
      const usedBy = reserved ? null : commandWithKey(chord, commandsRef.current, getOwnKeys(), command.id);
      if (reserved || usedBy) {
        setPressed({ chord, usedBy, reserved });
        return;
      }
      setOwnKeys(assignKey(getOwnKeys(), command.id, chord));
      setAsking(false);
    };
    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () => {
      window.removeEventListener('keydown', onKeyDown, { capture: true });
      setCapturingKey(false);
      setPressed(null);
    };
  }, [asking, command.id]);

  if (!asking) {
    return (
      <span className="flex shrink-0 items-center gap-1.5">
        {command.ownKey && (
          <button type="button" className={BUTTON} title={t('ownKeys.reset')} aria-label={`${command.title}: ${t('ownKeys.reset')}`}
            onClick={() => setOwnKeys(assignKey(getOwnKeys(), command.id, null))}>↺</button>
        )}
        <button type="button" data-testid={`own-key-${command.id}`} className={`${BUTTON} ${command.ownKey ? '!border-nex-accent !text-nex-accent' : ''}`}
          title={t('ownKeys.change')} aria-label={`${command.title}: ${t('ownKeys.change')}`} onClick={() => setAsking(true)}>
          {command.shortcut ? shortcutLabel(command.shortcut, undefined, command.literalKey) : t('ownKeys.none')}
        </button>
      </span>
    );
  }
  return (
    <span className="flex max-w-[55%] shrink-0 flex-wrap items-center justify-end gap-1.5 text-xs text-slate-700" role="status" data-testid="own-key-question">
      <span>
        {!pressed ? t('ownKeys.press')
          : pressed.reserved ? t('ownKeys.reserved', { key: shortcutLabel(pressed.chord, undefined, true) })
            : t('ownKeys.used', { key: shortcutLabel(pressed.chord, undefined, true), command: pressed.usedBy === 'note' ? t('ownKeys.note') : pressed.usedBy! })}
      </span>
      {pressed?.usedBy && (
        <button type="button" className={BUTTON} onClick={() => { setOwnKeys(assignKey(getOwnKeys(), command.id, pressed.chord)); setAsking(false); }}>{t('ownKeys.useAnyway')}</button>
      )}
      <button type="button" className={BUTTON} onClick={() => setAsking(false)}>{t('ownKeys.cancel')}</button>
    </span>
  );
}
