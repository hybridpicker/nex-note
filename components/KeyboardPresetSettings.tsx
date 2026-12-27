'use client';

import { useEffect, useState } from 'react';

import { useI18n } from '@/lib/i18n';
import { formatShortcutHint } from '@/lib/shortcut-hints';
import {
  DEFAULT_KEYBOARD_PRESET,
  KEYBOARD_PRESETS,
  KEYBOARD_PRESET_LABELS,
  describeKeyboardPreset,
  getActiveKeyboardPreset,
  isKeyboardPreset,
  onKeyboardPresetChange,
  setActiveKeyboardPreset,
  type KeyboardPresetId,
} from '@/src/score-input/keyboard-preset';

export default function KeyboardPresetSettings() {
  const { t } = useI18n();
  const [preset, setPreset] = useState<KeyboardPresetId>(DEFAULT_KEYBOARD_PRESET);

  // The stored choice is read after mount so the server-rendered markup matches.
  useEffect(() => {
    const read = () => setPreset(getActiveKeyboardPreset());
    read();
    return onKeyboardPresetChange(read);
  }, []);

  return (
      <select
        id="nex-note-keyboard-preset"
        aria-label={t('app.keyboardPreset')}
        value={preset}
        onChange={(event) => {
          if (!isKeyboardPreset(event.target.value)) return;
          setActiveKeyboardPreset(event.target.value);
          setPreset(event.target.value);
        }}
        className="nex-panel-field w-full"
        title={`${t('app.keyboardPreset')}\n${formatShortcutHint(describeKeyboardPreset(preset, t), undefined, true)}`}
      >
        {KEYBOARD_PRESETS.map((id) => (
          <option key={id} value={id}>{KEYBOARD_PRESET_LABELS[id]}</option>
        ))}
      </select>
  );
}
