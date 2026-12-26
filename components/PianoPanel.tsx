'use client';

import { useRef } from 'react';
import PianoKeys from '@/components/PianoKeys';
import type { AccidentalChoice } from '@/hooks/useNoteEditor';
import { useI18n } from '@/lib/i18n';
import { CHORD_WINDOW_MS, keyPitch, type KeyboardPitch } from '@/src/score-input/touch-keyboard';

/**
 * The piano below the score on a computer (board screen 03): the keys of the selected notes are
 * coloured, and a click writes its note while note input is on.
 */
export default function PianoPanel({ writes, homeOctave, preferFlats, accidental, chord, chosen, onKey, onClose }: {
  /** Note input is on: a key writes. Outside it a key is only heard, and joins no chord. */
  writes: boolean;
  homeOctave: number;
  preferFlats: boolean;
  accidental: AccidentalChoice;
  chord: boolean;
  chosen: ReadonlySet<number>;
  onKey: (pitch: KeyboardPitch, joinsLast: boolean) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const lastPressRef = useRef(-Infinity);
  return (
    <section data-testid="piano-panel" aria-label={t('touch.keyboard')} className="nex-touch-keyboard shrink-0 border-t border-nex-border bg-nex-surface">
      <button type="button" aria-expanded title={t('piano.hide')} onMouseDown={(event) => event.preventDefault()} onClick={onClose}
        className="flex h-9 items-center gap-2 px-4 text-sm font-semibold text-nex-ink hover:text-nex-accent">
        <svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} aria-hidden><path d="M3 5h18v14H3zM9 13v6M15 13v6" /><path d="M7.5 5h3v8h-3zM13.5 5h3v8h-3z" fill="currentColor" stroke="none" /></svg>
        {t('piano.title')}
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m6 9 6 6 6-6" /></svg>
      </button>
      <div className="nex-piano-row flex gap-1 px-2 pb-2">
        <PianoKeys
          homeOctave={homeOctave} preferFlats={preferFlats} size="pointer" chosen={chosen}
          onPress={(midi, at) => {
            const together = writes && at - lastPressRef.current <= CHORD_WINDOW_MS;
            lastPressRef.current = writes ? at : -Infinity;
            onKey(keyPitch(midi, accidental, preferFlats), chord || together);
          }}
        />
      </div>
    </section>
  );
}
