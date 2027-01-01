'use client';

import { useEffect, useRef } from 'react';
import InstrumentIcon from '@/components/InstrumentIcon';
import { PanelHeader } from '@/components/PanelSection';
import { MidiOutputSection, PartMidiOutput } from '@/components/PartMidiOutput';
import type { MidiOutputControls } from '@/hooks/useMidiOutput';
import { useI18n, type TranslationKey } from '@/lib/i18n';
import { resolvePartInstrumentId, SOUND_CHOICES, soundChoiceOf } from '@/lib/midi-instruments';
import type { PlayingStyle } from '@/lib/interpretation';
import { findOutput } from '@/lib/midi-output';
import type { PartNode } from '@/src/score-core/model/types';
import {
  MAX_CHANNEL_VOLUME,
  formatDecibels,
  getChannel,
  meterFill,
  updateChannel,
  type MixerChannel,
  type MixerState,
} from '@/lib/playback-mixer';

interface PlaybackMixerProps {
  parts: readonly PartNode[];
  state: MixerState;
  onChange: (state: MixerState) => void;
  masterVolume?: number;
  onMasterVolumeChange?: (volume: number) => void;
  /** As a musician would play the score, or exactly as it is written. */
  playingStyle?: PlayingStyle;
  onPlayingStyleChange?: (style: PlayingStyle) => void;
  /** Another instrument is to play the part. */
  onSoundChange?: (part: PartNode, soundId: string) => void;
  /** Peaks of a part, left and right, while it plays. */
  readLevels?: (partId: string) => [number, number] | null;
  /** Parts can play through other programs and devices. */
  midi?: MidiOutputControls;
  onOpenMaps?: () => void;
}

const SWITCH = 'flex h-9 w-9 items-center justify-center rounded-lg border text-sm font-semibold transition-colors';

function VolumeSlider({ value, max, label, onChange }: { value: number; max: number; label: string; onChange: (value: number) => void }) {
  return (
    <div className="flex items-center gap-4">
      <input
        type="range" min={0} max={max} step={0.01} value={value} aria-label={label} aria-valuetext={formatDecibels(value)}
        onChange={(event) => onChange(Number(event.target.value))}
        onDoubleClick={() => onChange(1)}
        className="nex-range min-w-0 flex-1"
        style={{ '--nex-fill': `${(value / max) * 100}%` } as React.CSSProperties}
      />
      <span className="w-14 shrink-0 text-right text-sm tabular-nums text-nex-ink">{formatDecibels(value)}</span>
    </div>
  );
}

/** Left and right of one part. The bars are drawn every frame without React, like the playhead. */
function LevelMeter({ partId, readLevels }: { partId: string; readLevels: NonNullable<PlaybackMixerProps['readLevels']> }) {
  const bars = useRef<Array<HTMLSpanElement | null>>([]);
  useEffect(() => {
    let frame = 0;
    const shown = [0, 0];
    const draw = () => {
      const peaks = readLevels(partId);
      shown.forEach((before, channel) => {
        // Up at once, down slowly, so a short note can be seen.
        const next = Math.max(meterFill(peaks?.[channel] ?? 0), before - 0.02);
        if (next !== before && bars.current[channel]) bars.current[channel]!.style.transform = `scaleX(${next})`;
        shown[channel] = next;
      });
      frame = window.requestAnimationFrame(draw);
    };
    frame = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(frame);
  }, [partId, readLevels]);
  return (
    <div className="mt-2 space-y-1.5" data-testid="level-meter" aria-hidden>
      {['L', 'R'].map((channel, index) => (
        <div key={channel} className="flex items-center gap-2">
          <span className="w-3 text-[11px] leading-none text-slate-600">{channel}</span>
          <span className="h-1.5 flex-1 overflow-hidden rounded-sm bg-nex-border">
            <span ref={(bar) => { bars.current[index] = bar; }} className="block h-full origin-left bg-emerald-400" style={{ transform: 'scaleX(0)' }} />
          </span>
        </div>
      ))}
    </div>
  );
}

function MixerRows({ parts, state, onChange, playingStyle, onPlayingStyleChange, readLevels, masterVolume, onMasterVolumeChange, onSoundChange, midi, onOpenMaps }: PlaybackMixerProps) {
  const { t } = useI18n();
  const patch = (partId: string, change: Partial<MixerChannel>) => onChange(updateChannel(state, partId, change));
  return (
    <>
      {playingStyle && onPlayingStyleChange && (
        <section className="border-b border-nex-border py-4" aria-label={t('mixer.style')}>
          <h3 className="mb-2 text-[15px] font-semibold text-nex-ink">{t('mixer.style')}</h3>
          <div className="grid grid-cols-2 gap-2">
            {(['interpreted', 'written'] as const).map((style) => (
              <button key={style} type="button" aria-pressed={playingStyle === style} title={t(`mixer.style.${style}.hint`)} onClick={() => onPlayingStyleChange(style)}
                className={`min-h-9 rounded-lg border px-2 py-1 text-sm transition-colors ${playingStyle === style ? 'border-nex-accent font-semibold text-nex-accent' : 'border-nex-border text-nex-ink hover:bg-nex-surface'}`}>
                {t(`mixer.style.${style}`)}
              </button>
            ))}
          </div>
        </section>
      )}
      {parts.map((part, index) => {
        const channel = getChannel(state, part.id);
        const name = part.name || part.id;
        // The other program has the sound and the volume of what it plays.
        const elsewhere = Boolean(midi?.routing[part.id] && findOutput(midi.outputs, midi.routing[part.id]!));
        return (
          <section key={part.id} className="border-b border-nex-border py-4" aria-label={name} data-testid="mixer-part">
            <div className="mb-2 flex items-center gap-3">
              <InstrumentIcon instrumentId={resolvePartInstrumentId(part, { siblings: parts })} />
              <h3 className="min-w-0 flex-1 truncate text-[15px] font-semibold text-nex-ink" title={name}>{name}</h3>
              <button type="button" aria-pressed={channel.mute} aria-label={t('mixer.muteOf', { part: name })} title={t('mixer.mute')} onClick={() => patch(part.id, { mute: !channel.mute })}
                className={`${SWITCH} ${channel.mute ? 'border-red-200 bg-red-100 text-red-700' : 'border-nex-border text-nex-ink hover:bg-nex-surface'}`}>M</button>
              <button type="button" aria-pressed={channel.solo} aria-label={t('mixer.soloOf', { part: name })} title={t('mixer.solo')} onClick={() => patch(part.id, { solo: !channel.solo })}
                className={`${SWITCH} ${channel.solo ? 'border-amber-200 bg-amber-100 text-amber-800' : 'border-nex-border text-nex-ink hover:bg-nex-surface'}`}>S</button>
            </div>
            {midi?.status === 'connected' && (midi.outputs.length > 0 || midi.routing[part.id]) && <PartMidiOutput partId={part.id} name={name} index={index} drums={Boolean(part.drums)} midi={midi} />}
            {onSoundChange && !part.drums && !elsewhere && (
              <select
                value={part.soundId ?? soundChoiceOf(resolvePartInstrumentId(part, { siblings: parts }))}
                aria-label={t('mixer.soundOf', { part: name })}
                title={t('mixer.sound')}
                onChange={(event) => onSoundChange(part, event.target.value)}
                className="mb-2 h-9 w-full rounded-lg border border-nex-border bg-white px-2 text-sm text-nex-ink"
              >
                {SOUND_CHOICES.map(({ id }) => <option key={id} value={id}>{t(`sound.${id}` as TranslationKey)}</option>)}
              </select>
            )}
            {!elsewhere && <VolumeSlider value={channel.volume} max={MAX_CHANNEL_VOLUME} label={t('mixer.volumeOf', { part: name })} onChange={(volume) => patch(part.id, { volume })} />}
            {readLevels && !elsewhere && <LevelMeter partId={part.id} readLevels={readLevels} />}
          </section>
        );
      })}
      {onMasterVolumeChange && masterVolume != null && (
        <section className="border-b border-nex-border py-5" aria-label={t('mixer.master')}>
          <h3 className="mb-2 flex items-center gap-3 text-[15px] font-semibold text-nex-ink">
            <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11" /></svg>
            {t('mixer.master')}
          </h3>
          <VolumeSlider value={masterVolume} max={1} label={t('mixer.master')} onChange={onMasterVolumeChange} />
        </section>
      )}
      {midi && onOpenMaps && <MidiOutputSection midi={midi} onOpenMaps={onOpenMaps} />}
    </>
  );
}

/** Compact mixer shown as a popover next to the playback controls. */
export default function PlaybackMixer(props: PlaybackMixerProps) {
  const { t } = useI18n();
  const anyActive = Object.values(props.state).some((channel) => channel.mute || channel.solo || channel.volume !== 1);

  if (props.parts.length === 0) return null;

  return (
    <details className="relative hidden shrink-0 sm:block" data-testid="playback-mixer">
      <summary
        className={`flex h-8 cursor-pointer list-none items-center rounded-md px-2 text-[11px] font-semibold ${anyActive ? 'text-nex-accent' : 'text-slate-600'}`}
        title={t('mixer.hint')}
      >
        {t('mixer.title')}
      </summary>
      <div className="absolute left-0 top-9 z-50 max-h-[60vh] w-72 overflow-y-auto rounded-lg border border-slate-200 bg-white px-4 shadow-lg">
        <MixerRows {...props} />
      </div>
    </details>
  );
}

/** The mixer beside the score in the playback mode. */
export function PlaybackMixerPanel({ onClose, ...props }: PlaybackMixerProps & { onClose: () => void }) {
  const { t } = useI18n();
  return (
    <aside className="nex-workspace-panel flex w-[340px] shrink-0 flex-col overflow-y-auto border-l border-nex-border bg-white p-5" data-testid="playback-panel" aria-label={t('mixer.title')}>
      <PanelHeader title={t('mixer.title')} closeLabel={t('panel.close')} onClose={onClose} />
      <MixerRows {...props} />
      <p className="flex items-center gap-3 pt-5 text-sm text-nex-ink" aria-hidden>
        <kbd className={`${SWITCH} border-nex-border font-sans`}>M</kbd>{t('mixer.mute')}
        <kbd className={`${SWITCH} ml-5 border-nex-border font-sans`}>S</kbd>{t('mixer.solo')}
      </p>
    </aside>
  );
}
