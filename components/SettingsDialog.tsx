'use client';

import { useState, type ReactNode } from 'react';
import AiStatus, { type AiStatusProps } from '@/components/AiStatus';
import KeyboardPresetSettings from '@/components/KeyboardPresetSettings';
import LanguageSettings from '@/components/LanguageSettings';
import MenuIcon, { type MenuIconName } from '@/components/MenuIcon';
import ModalPanel from '@/components/ModalPanel';
import { useI18n, type TranslationKey } from '@/lib/i18n';
import { formatDecibels } from '@/lib/playback-mixer';

export type SettingsArea = 'general' | 'input' | 'playback' | 'shortcuts' | 'assistant';

const AREAS: ReadonlyArray<readonly [SettingsArea, TranslationKey, MenuIconName]> = [
  ['general', 'settings.general', 'gear'],
  ['input', 'settings.input', 'pencil'],
  ['playback', 'settings.playback', 'play'],
  ['shortcuts', 'settings.shortcuts', 'keyboard'],
  ['assistant', 'settings.assistant', 'sparkle'],
];

export interface SettingsSwitch { label: TranslationKey; on: boolean; toggle: () => void }

interface Props {
  onClose: () => void;
  input: SettingsSwitch[];
  playback: SettingsSwitch[];
  masterVolume: number;
  onMasterVolumeChange: (volume: number) => void;
  onShowShortcuts: () => void;
  aiStatus: AiStatusProps;
  /** Provider and models. */
  assistant: ReactNode;
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mb-7">
      <h3 className="mb-2 border-b border-nex-border pb-3 text-base font-semibold text-nex-ink">{title}</h3>
      {children}
    </section>
  );
}

/** A setting's name on the left, its control on the right. */
export function SettingsRow({ label, htmlFor, children }: { label: string; htmlFor?: string; children: ReactNode }) {
  return (
    <div className="flex min-h-12 flex-wrap items-center justify-between gap-x-6 gap-y-1 py-1.5">
      <label className="text-sm text-nex-ink" htmlFor={htmlFor}>{label}</label>
      <div className="flex w-full justify-end sm:w-[300px]">{children}</div>
    </div>
  );
}

function SwitchRow({ label, on, toggle }: SettingsSwitch) {
  const { t } = useI18n();
  const id = `setting-${label}`;
  return <SettingsRow label={t(label)} htmlFor={id}><input id={id} type="checkbox" role="switch" className="nex-switch" checked={on} onChange={toggle} /></SettingsRow>;
}

/** All settings of the app, by area. What is changed applies at once. */
export default function SettingsDialog({ onClose, input, playback, masterVolume, onMasterVolumeChange, onShowShortcuts, aiStatus, assistant }: Props) {
  const { t, manualHref } = useI18n();
  const [area, setArea] = useState<SettingsArea>('general');
  const entry = 'flex h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm font-medium';
  return (
    <ModalPanel
      title={t('app.settings')}
      testId="settings-dialog"
      width="max-w-[862px] sm:h-[520px]"
      onClose={onClose}
      closeLabel={t('panel.close')}
      aside={(
        <nav className="flex h-full flex-row flex-wrap gap-1 sm:flex-col sm:flex-nowrap" aria-label={t('app.settings')}>
          {AREAS.map(([id, label, icon]) => (
            <button key={id} type="button" aria-current={area === id ? 'page' : undefined} onClick={() => setArea(id)}
              className={`${entry} ${area === id ? 'bg-nex-accent-muted text-nex-accent' : 'text-nex-ink hover:bg-white'}`}>
              <MenuIcon name={icon} />{t(label)}
            </button>
          ))}
          <a href={manualHref} target="_blank" rel="noreferrer" className={`${entry} text-nex-ink hover:bg-white sm:mt-auto`}>
            <MenuIcon name="book" />{t('app.manual')}
          </a>
        </nav>
      )}
      footer={<button type="button" className="nex-panel-primary h-10 min-w-24 px-5" onClick={onClose}>{t('settings.done')}</button>}
    >
      <div data-settings-area={area}>
        {area === 'general' && (
          <Group title={t('settings.interface')}>
            <SettingsRow label={t('app.language')} htmlFor="nex-note-language"><LanguageSettings /></SettingsRow>
            <SettingsRow label={t('app.keyboardPreset')} htmlFor="nex-note-keyboard-preset"><KeyboardPresetSettings /></SettingsRow>
          </Group>
        )}
        {area === 'input' && <Group title={t('settings.input')}>{input.map((row) => <SwitchRow key={row.label} {...row} />)}</Group>}
        {area === 'playback' && (
          <Group title={t('settings.playback')}>
            {playback.map((row) => <SwitchRow key={row.label} {...row} />)}
            <SettingsRow label={t('mixer.master')} htmlFor="setting-master-volume">
              <span className="flex w-full items-center gap-3">
                <input id="setting-master-volume" type="range" min={0} max={1} step={0.01} value={masterVolume} aria-valuetext={formatDecibels(masterVolume)}
                  onChange={(event) => onMasterVolumeChange(Number(event.target.value))} className="nex-range min-w-0 flex-1" style={{ '--nex-fill': `${masterVolume * 100}%` } as React.CSSProperties} />
                <span className="w-14 text-right text-sm tabular-nums text-nex-ink">{formatDecibels(masterVolume)}</span>
              </span>
            </SettingsRow>
          </Group>
        )}
        {area === 'shortcuts' && (
          <Group title={t('settings.shortcuts')}>
            <SettingsRow label={t('app.keyboardPreset')} htmlFor="nex-note-keyboard-preset"><KeyboardPresetSettings /></SettingsRow>
            <SettingsRow label={t('settings.allShortcuts')}><button type="button" className="nex-panel-button px-4" onClick={onShowShortcuts}>{t('settings.show')}</button></SettingsRow>
          </Group>
        )}
        {area === 'assistant' && <><Group title={t('settings.connection')}><AiStatus {...aiStatus} /></Group>{assistant}</>}
      </div>
    </ModalPanel>
  );
}
