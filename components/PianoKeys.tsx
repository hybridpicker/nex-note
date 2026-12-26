'use client';

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { useI18n } from '@/lib/i18n';
import { formatPitchLabel } from '@/src/score-input/staff-pitch';
import {
  highestStartOctave, keyPitch, LOWEST_OCTAVE, octaveInView, pianoKeys, whiteKeyCount, type KeySize,
} from '@/src/score-input/touch-keyboard';

const arrow = (points: string) => (
  <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={points} /></svg>
);

/** The keys of a piano between two buttons for the octave. Used under the fingers and with the mouse. */
export default function PianoKeys({ homeOctave, preferFlats, size, chosen, onPress }: {
  /** The octave of the staff at the cursor. */
  homeOctave: number;
  /** Black keys are flats in the key of the bar. */
  preferFlats: boolean;
  size: KeySize;
  /** The keys of the selected notes. */
  chosen?: ReadonlySet<number>;
  onPress: (midi: number, at: number) => void;
}) {
  const { t } = useI18n();
  const pianoRef = useRef<HTMLDivElement | null>(null);
  const [whites, setWhites] = useState(15);
  const [octave, setOctave] = useState(homeOctave);
  const [down, setDown] = useState<ReadonlyMap<number, number>>(new Map());

  // Another clef at the cursor, such as the left hand of a piano: its register.
  const drawnRef = useRef(0);
  useEffect(() => {
    const stay = size === 'pointer' && drawnRef.current === whites;
    drawnRef.current = whites;
    setOctave((current) => octaveInView(stay ? current : null, homeOctave, whites));
  }, [homeOctave, size, whites]);
  useLayoutEffect(() => {
    const piano = pianoRef.current;
    if (!piano) return;
    const measure = () => setWhites(whiteKeyCount(piano.clientWidth, size));
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(piano);
    return () => observer.disconnect();
  }, [size]);
  useEffect(() => {
    // On the window: a finger may leave the key, and the key may be drawn anew under it.
    const release = (event: PointerEvent) => setDown((current) => {
      if (!current.has(event.pointerId)) return current;
      const next = new Map(current);
      next.delete(event.pointerId);
      return next;
    });
    window.addEventListener('pointerup', release, true);
    window.addEventListener('pointercancel', release, true);
    return () => {
      window.removeEventListener('pointerup', release, true);
      window.removeEventListener('pointercancel', release, true);
    };
  }, []);

  const keys = useMemo(() => pianoKeys(octave, whites), [octave, whites]);
  const highest = highestStartOctave(whites);
  const shift = (by: number) => setOctave((current) => Math.max(LOWEST_OCTAVE, Math.min(highest, current + by)));
  const pressed = new Set(down.values());
  const octaveButton = (name: string, title: string, by: number, disabled: boolean, points: string) => (
    <button type="button" data-touch-tool={name} title={title} aria-label={title} disabled={disabled}
      onMouseDown={(event) => event.preventDefault()} onClick={() => shift(by)}
      className={`flex shrink-0 items-center justify-center rounded-lg border border-nex-border bg-white text-nex-ink disabled:text-slate-300 ${size === 'finger' ? 'w-11' : 'w-7'}`}>{arrow(points)}</button>
  );
  return (
    <>
      {octaveButton('octave-down', t('touch.octaveDown'), -1, octave <= LOWEST_OCTAVE, 'M15 5l-7 7 7 7')}
      <div ref={pianoRef} data-testid="touch-piano" data-lowest-octave={octave} className="relative min-w-0 flex-1 select-none">
        {keys.map((key) => {
          const pitch = keyPitch(key.midi, null, preferFlats);
          const label = formatPitchLabel(pitch.step, pitch.alter, pitch.octave);
          const held = pressed.has(key.midi);
          const picked = Boolean(chosen?.has(key.midi));
          return (
            <button
              key={key.midi}
              type="button"
              tabIndex={-1}
              data-midi={key.midi}
              data-chosen={picked || undefined}
              aria-label={label}
              // The score keeps the focus: a connected keyboard goes on typing notes.
              onMouseDown={(event) => event.preventDefault()}
              onPointerDown={(event: ReactPointerEvent) => {
                if (event.button !== 0) return;
                event.preventDefault();
                const { pointerId, timeStamp } = event;
                setDown((current) => new Map(current).set(pointerId, key.midi));
                onPress(key.midi, timeStamp);
              }}
              // VoiceOver and a connected keyboard press a button without a pointer.
              onClick={(event) => { if (event.detail === 0) onPress(key.midi, event.timeStamp); }}
              className={`absolute flex items-end justify-center border text-[11px] font-semibold ${
                key.black
                  ? `top-0 z-10 h-[60%] rounded-b-md border-slate-900 ${held || picked ? 'bg-nex-accent' : 'bg-slate-900'}`
                  : `inset-y-0 rounded-b-lg border-slate-300 pb-1.5 text-slate-500 ${held ? 'bg-nex-accent-muted' : picked ? 'bg-[#c9c5ff]' : 'bg-white'}`
              }`}
              style={key.black
                ? { left: `${((key.at - 0.31) / whites) * 100}%`, width: `${(0.62 / whites) * 100}%` }
                : { left: `${(key.at / whites) * 100}%`, width: `${100 / whites}%` }}
            >
              {!key.black && pitch.step === 'C' ? label : null}
            </button>
          );
        })}
      </div>
      {octaveButton('octave-up', t('touch.octaveUp'), 1, octave >= highest, 'M9 5l7 7-7 7')}
    </>
  );
}
