'use client';

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { AccidentalGlyph, NoteDurationGlyph, RestGlyph } from '@/components/NotationGlyphs';
import type { AccidentalChoice, NoteDuration } from '@/hooks/useNoteEditor';
import { useI18n } from '@/lib/i18n';
import { formatPitchLabel } from '@/src/score-input/staff-pitch';
import {
  CHORD_WINDOW_MS, HIGHEST_OCTAVE, keyPitch, LOWEST_OCTAVE, pianoKeys, whiteKeyCount, type KeyboardPitch,
} from '@/src/score-input/touch-keyboard';

const VALUES: NoteDuration[] = ['1', '2', '4', '8', '16'];
const ACCIDENTALS = ['flat', 'natural', 'sharp'] as const;
/** `Quarter note (5)`: a finger has no use for the key. */
const withoutKey = (title: string) => title.replace(/\s*\([^)]*\)\s*$/, '');

interface Props {
  duration: NoteDuration;
  dotted: boolean;
  accidental: AccidentalChoice;
  chord: boolean;
  /** Black keys are flats in the key of the bar. */
  preferFlats: boolean;
  /** The octave the keyboard starts with, for the clef at the cursor. */
  homeOctave: number;
  /** Enter a note at the cursor, or add it to the note entered last. */
  onKey: (pitch: KeyboardPitch, joinsLast: boolean) => void;
  onDuration: (duration: NoteDuration) => void;
  onDotted: () => void;
  onRest: () => void;
  onAccidental: (accidental: AccidentalChoice) => void;
  onChord: () => void;
  onStep: (direction: 'prev' | 'next') => void;
  onTakeBack: () => void;
  /** On a drum staff: the pads in place of the piano. */
  pads?: ReactNode;
}

function Tool({ name, title, active, wide, onClick, children }: {
  name: string; title: string; active?: boolean; wide?: boolean; onClick: () => void; children: ReactNode;
}) {
  return (
    <button
      type="button"
      data-touch-tool={name}
      title={title}
      aria-label={title}
      aria-pressed={active}
      // The score keeps the focus: a connected keyboard goes on typing notes.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={`flex h-12 min-w-11 items-center justify-center gap-1.5 rounded-lg text-sm font-semibold ${wide ? 'shrink-0 px-3' : 'max-w-16 flex-1'} ${
        active ? 'bg-nex-accent-muted text-nex-accent' : 'bg-white text-nex-ink active:bg-slate-100'
      }`}
    >
      {children}
    </button>
  );
}

/**
 * The piano under the score on a touch screen: a key writes its note at the input cursor in the
 * chosen value and is heard at once (IP2 in docs/first-class-editor-ledger.md).
 */
export default function TouchKeyboard({
  duration, dotted, accidental, chord, preferFlats, homeOctave,
  onKey, onDuration, onDotted, onRest, onAccidental, onChord, onStep, onTakeBack, pads,
}: Props) {
  const { t } = useI18n();
  const pianoRef = useRef<HTMLDivElement | null>(null);
  const [whites, setWhites] = useState(15);
  const [octave, setOctave] = useState(homeOctave);
  const [down, setDown] = useState<ReadonlyMap<number, number>>(new Map());
  const lastPressRef = useRef(-Infinity);

  // Another clef at the cursor, such as the left hand of a piano: its register.
  useEffect(() => setOctave(homeOctave), [homeOctave]);
  useLayoutEffect(() => {
    const piano = pianoRef.current;
    if (!piano) return;
    const measure = () => setWhites(whiteKeyCount(piano.clientWidth));
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(piano);
    return () => observer.disconnect();
  }, [Boolean(pads)]); // eslint-disable-line react-hooks/exhaustive-deps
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
  const press = (midi: number, at: number) => {
    const together = at - lastPressRef.current <= CHORD_WINDOW_MS;
    lastPressRef.current = at;
    onKey(keyPitch(midi, accidental, preferFlats), chord || together);
  };
  const shift = (by: number) => setOctave((current) => Math.max(LOWEST_OCTAVE, Math.min(HIGHEST_OCTAVE - 1, current + by)));
  const pressed = new Set(down.values());
  const divider = <div className="mx-1 h-6 w-px shrink-0 bg-nex-border" aria-hidden />;
  const arrow = (points: string) => (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={points} /></svg>
  );

  return (
    <section data-testid="touch-keyboard" aria-label={t('touch.keyboard')} className="nex-touch-keyboard shrink-0 border-t border-nex-border bg-nex-surface">
      <div className="flex items-center gap-1 overflow-x-auto px-2 py-1.5">
        {VALUES.map((value) => (
          <Tool key={value} name={`value-${value}`} title={withoutKey(t(`note.duration.${value as '1' | '2' | '4' | '8' | '16'}`))} active={duration === value} onClick={() => onDuration(value)}>
            <NoteDurationGlyph duration={value} className="h-7 w-7" />
          </Tool>
        ))}
        <Tool name="dot" title={withoutKey(t('note.dotted'))} active={dotted} onClick={onDotted}>
          <svg width="8" height="8" viewBox="0 0 6 6" fill="currentColor" aria-hidden><circle cx="3" cy="3" r="2.6" /></svg>
        </Tool>
        <Tool name="rest" title={withoutKey(t('tool.insertRest'))} onClick={onRest}><RestGlyph className="h-7 w-7" /></Tool>
        {divider}
        {ACCIDENTALS.map((sign) => (
          <Tool key={sign} name={sign} title={t(`noteInputBar.${sign}`)} active={accidental === sign} onClick={() => onAccidental(accidental === sign ? null : sign)}>
            <AccidentalGlyph accidental={sign} className="h-6 w-6" />
          </Tool>
        ))}
        {divider}
        <Tool name="chord" wide title={withoutKey(t('tool.chordInput'))} active={chord} onClick={onChord}>{t('note.chordShort')}</Tool>
        {divider}
        <Tool name="prev" title={t('touch.cursorBack')} onClick={() => onStep('prev')}>{arrow('M15 5l-7 7 7 7')}</Tool>
        <Tool name="next" title={t('touch.cursorForward')} onClick={() => onStep('next')}>{arrow('M9 5l7 7-7 7')}</Tool>
        <Tool name="take-back" wide title={t('touch.takeBackTitle')} onClick={onTakeBack}>
          {arrow('M9 5h11v14H9l-6-7zM12.5 9.5l4 5M16.5 9.5l-4 5')}
          <span className="hidden whitespace-nowrap min-[900px]:inline">{t('touch.takeBack')}</span>
        </Tool>
      </div>
      {pads ? <div className="nex-touch-piano-row flex px-2 pb-2">{pads}</div> : <div className="nex-touch-piano-row flex gap-1 px-2 pb-2">
        <button type="button" data-touch-tool="octave-down" title={t('touch.octaveDown')} aria-label={t('touch.octaveDown')} disabled={octave <= LOWEST_OCTAVE}
          onMouseDown={(event) => event.preventDefault()} onClick={() => shift(-1)}
          className="flex w-11 shrink-0 items-center justify-center rounded-lg border border-nex-border bg-white text-nex-ink disabled:text-slate-300">{arrow('M15 5l-7 7 7 7')}</button>
        <div ref={pianoRef} data-testid="touch-piano" data-lowest-octave={octave} className="relative min-w-0 flex-1 select-none">
          {keys.map((key) => {
            const pitch = keyPitch(key.midi, null, preferFlats);
            const label = formatPitchLabel(pitch.step, pitch.alter, pitch.octave);
            const active = pressed.has(key.midi);
            return (
              <button
                key={key.midi}
                type="button"
                tabIndex={-1}
                data-midi={key.midi}
                aria-label={label}
                onPointerDown={(event: ReactPointerEvent) => {
                  if (event.button !== 0) return;
                  event.preventDefault();
                  const { pointerId, timeStamp } = event;
                  setDown((current) => new Map(current).set(pointerId, key.midi));
                  press(key.midi, timeStamp);
                }}
                // VoiceOver and a connected keyboard press a button without a pointer.
                onClick={(event) => { if (event.detail === 0) press(key.midi, event.timeStamp); }}
                className={`absolute flex items-end justify-center border text-[11px] font-semibold ${
                  key.black
                    ? `top-0 z-10 h-[60%] rounded-b-md border-slate-900 ${active ? 'bg-nex-accent' : 'bg-slate-900'}`
                    : `inset-y-0 rounded-b-lg border-slate-300 pb-1.5 text-slate-500 ${active ? 'bg-nex-accent-muted' : 'bg-white'}`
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
        <button type="button" data-touch-tool="octave-up" title={t('touch.octaveUp')} aria-label={t('touch.octaveUp')} disabled={octave >= HIGHEST_OCTAVE - 1}
          onMouseDown={(event) => event.preventDefault()} onClick={() => shift(1)}
          className="flex w-11 shrink-0 items-center justify-center rounded-lg border border-nex-border bg-white text-nex-ink disabled:text-slate-300">{arrow('M9 5l7 7-7 7')}</button>
      </div>}
    </section>
  );
}
