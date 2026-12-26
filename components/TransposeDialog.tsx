'use client';

import { useState } from 'react';
import { useI18n } from '@/lib/i18n';
import { keySignatureName } from '@/lib/key-names';
import type { ScoreCommand } from '@/src/shared/schemas/score-command';
import { intervalBetweenKeys } from '@/src/score-core/transpose-interval';
import ModalPanel from './ModalPanel';

interface Props {
  /** The key the score begins with, as the first part reads it. */
  fifths: number;
  /** The selected notes; none selected means the whole score. */
  eventIds: string[];
  onClose: () => void;
  /** Answers with the reason when nothing was changed. */
  onTranspose: (command: ScoreCommand) => string | null;
}

/** Name, letters and semitones. */
const INTERVALS = [
  ['m2', 1, 1], ['M2', 1, 2], ['m3', 2, 3], ['M3', 2, 4], ['P4', 3, 5], ['A4', 3, 6], ['d5', 4, 6],
  ['P5', 4, 7], ['m6', 5, 8], ['M6', 5, 9], ['m7', 6, 10], ['M7', 6, 11], ['P8', 7, 12], ['A1', 0, 1],
] as const;
const STEPS = [1, 2, 3, 4, 5, 6, 7] as const;
const HOW = ['key', 'interval', 'steps'] as const;
const FIELD = 'h-10 w-full rounded-lg border border-nex-border bg-white px-3 text-sm text-nex-ink outline-none focus:border-nex-accent';

/** Transposes to a key, by an interval or within the key: the whole score or the selected notes. */
export default function TransposeDialog({ fifths, eventIds, onClose, onTranspose }: Props) {
  const { t, locale } = useI18n();
  const several = eventIds.length > 1;
  const [how, setHow] = useState<(typeof HOW)[number]>(several ? 'interval' : 'key');
  const [selected, setSelected] = useState(several);
  const [target, setTarget] = useState(fifths);
  const [interval, setInterval] = useState<(typeof INTERVALS)[number][0]>('M2');
  const [steps, setSteps] = useState(1);
  const [direction, setDirection] = useState<'closest' | 'up' | 'down'>(several ? 'up' : 'closest');
  const [keys, setKeys] = useState(true);
  const [chordSymbols, setChordSymbols] = useState(true);
  const [refused, setRefused] = useState<string | null>(null);

  const directions = how === 'key' ? (['closest', 'up', 'down'] as const) : (['up', 'down'] as const);
  const shownDirection = how !== 'key' && direction === 'closest' ? 'up' : direction;
  const sign = shownDirection === 'down' ? -1 : 1;
  const [, letters, semitones] = INTERVALS.find(([name]) => name === interval)!;
  const way = how === 'key' ? intervalBetweenKeys(fifths, target, direction)
    : how === 'interval' ? { diatonic: sign * letters, chromatic: sign * semitones }
      : { diatonic: sign * steps };
  const nothing = way.diatonic === 0 && !('chromatic' in way && way.chromatic);
  const accept = () => {
    if (nothing) return;
    setRefused(onTranspose({
      type: 'transposeByInterval', ...way,
      ...('chromatic' in way ? { chordSymbols, keys: keys && !selected } : {}),
      ...(selected ? { eventIds } : {}),
    }));
  };
  const choice = (active: boolean) => `h-10 rounded-lg px-2 text-sm font-medium ${active ? 'bg-nex-accent-muted text-nex-accent' : 'text-nex-ink hover:bg-nex-surface'}`;

  return (
    <ModalPanel
      title={t('transpose.title')}
      testId="transpose-dialog"
      width="max-w-md"
      onClose={onClose}
      onSubmit={accept}
      footer={(
        <>
          <p role="status" className="mr-auto text-sm text-red-700">{refused ?? ''}</p>
          <button type="button" onClick={onClose} className="h-10 rounded-lg border border-nex-border bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50">{t('dialog.cancel')}</button>
          <button type="button" disabled={nothing} onClick={accept} className="h-10 rounded-lg bg-nex-accent px-4 text-sm font-semibold text-white hover:brightness-110 disabled:opacity-40">{t('transpose.apply')}</button>
        </>
      )}
    >
      <div role="group" aria-label={t('transpose.title')} className="grid grid-cols-3 gap-2">
        {HOW.map((name) => <button key={name} type="button" aria-pressed={how === name} className={choice(how === name)} onClick={() => setHow(name)}>{t(`transpose.how.${name}`)}</button>)}
      </div>
      <label className="mt-4 block text-sm font-semibold text-nex-ink">
        {t(`transpose.how.${how}`)}
        {how === 'key' ? (
          <select className={`mt-2 font-normal ${FIELD}`} value={target} onChange={(event) => setTarget(Number(event.target.value))}>
            {Array.from({ length: 15 }, (_, index) => index - 7).map((key) => <option key={key} value={key}>{keySignatureName(key, locale)}</option>)}
          </select>
        ) : how === 'interval' ? (
          <select className={`mt-2 font-normal ${FIELD}`} value={interval} onChange={(event) => setInterval(event.target.value as typeof interval)}>
            {INTERVALS.map(([name]) => <option key={name} value={name}>{t(`transpose.interval.${name}`)}</option>)}
          </select>
        ) : (
          <select className={`mt-2 font-normal ${FIELD}`} value={steps} onChange={(event) => setSteps(Number(event.target.value))}>
            {STEPS.map((count) => <option key={count} value={count}>{t(`transpose.steps.${count}`)}</option>)}
          </select>
        )}
      </label>
      <div role="group" aria-label={t('transpose.direction')} className="mt-3 grid auto-cols-fr grid-flow-col gap-2">
        {directions.map((name) => <button key={name} type="button" aria-pressed={shownDirection === name} className={choice(shownDirection === name)} onClick={() => setDirection(name)}>{t(`transpose.direction.${name}`)}</button>)}
      </div>
      <div className="mt-4 border-t border-nex-border pt-3">
        {([
          ['selected', selected, setSelected, eventIds.length > 0],
          ['keys', keys && !selected && how !== 'steps', setKeys, !selected && how !== 'steps'],
          ['chordSymbols', chordSymbols && how !== 'steps', setChordSymbols, how !== 'steps'],
        ] as const).map(([name, checked, change, enabled]) => (
          <label key={name} className={`flex h-9 items-center gap-2.5 text-sm text-nex-ink ${enabled ? '' : 'opacity-50'}`}>
            <input type="checkbox" className="h-4 w-4 accent-nex-accent" disabled={!enabled} checked={checked} onChange={(event) => change(event.target.checked)} />
            {t(`transpose.${name}`)}
          </label>
        ))}
      </div>
    </ModalPanel>
  );
}
