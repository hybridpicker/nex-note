'use client';

import { useEffect, useState } from 'react';

import { useI18n } from '@/lib/i18n';
import { hasChosenKeyboardPreset, onKeyboardPresetChange, setActiveKeyboardPreset, type KeyboardPresetId } from '@/src/score-input/keyboard-preset';

const PROGRAMS: Array<[name: string, preset: KeyboardPresetId]> = [
  ['MuseScore', 'musescore'], ['Sibelius', 'sibelius'], ['Sibelius (Laptop)', 'sibelius-laptop'], ['Finale', 'finale'],
];

/** Asked once on a device, before the first score: the keys of the program somebody comes from. */
export default function StartKeysQuestion() {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const read = () => setOpen(!hasChosenKeyboardPreset());
    read();
    return onKeyboardPresetChange(read);
  }, []);
  if (!open) return null;
  return (
    <section className="start-keys" aria-labelledby="start-keys-title" data-testid="start-keys-question">
      <div>
        <h2 id="start-keys-title">{t('start.keys.title')}</h2>
        <p>{t('start.keys.description')}</p>
      </div>
      <div className="start-keys-choices">
        {PROGRAMS.map(([name, preset]) => <button key={preset} onClick={() => setActiveKeyboardPreset(preset)}>{name}</button>)}
        <button className="start-link" onClick={() => setActiveKeyboardPreset('nexnote')}>{t('start.keys.skip')}</button>
      </div>
    </section>
  );
}
