'use client';

import { useState, type ReactNode } from 'react';
import { ARTICULATION_GLYPHS, NoteDurationGlyph } from '@/components/NotationGlyphs';
import NoteMarkGlyph from '@/components/NoteMarkGlyph';
import { PanelSection } from '@/components/PanelSection';
import type { MidiInputStatus } from '@/hooks/useMidiInput';
import type { ArticulationKind, NoteDuration } from '@/hooks/useNoteEditor';
import { useI18n, type TranslationKey } from '@/lib/i18n';

const DURATIONS: NoteDuration[] = ['1', '2', '4', '8', '16', '32', '64', '128'];
/** In the order of the design board; the slur stands before them, the trill after them. */
const ARTICULATIONS: Array<{ kind: ArticulationKind & keyof typeof ARTICULATION_GLYPHS; titleKey: TranslationKey }> = [
  { kind: 'staccato', titleKey: 'tool.staccato' },
  { kind: 'accent', titleKey: 'tool.accent' },
  { kind: 'tenuto', titleKey: 'tool.tenuto' },
  { kind: 'strong-accent', titleKey: 'tool.marcatoPlain' },
  { kind: 'staccatissimo', titleKey: 'tool.staccatissimo' },
  { kind: 'fermata', titleKey: 'tool.fermata' },
];
const MIDI_COLOURS: Record<MidiInputStatus, string> = {
  connected: 'bg-green-500', waiting: 'bg-amber-500', requesting: 'bg-amber-500', denied: 'bg-red-500', error: 'bg-red-500', idle: 'bg-slate-300', unsupported: 'bg-slate-300',
};

export interface NoteEntryActions {
  voice: number;
  duration: NoteDuration;
  midiStatus: MidiInputStatus;
  /** False on a drum staff: a place there is a drum, not a pitch. */
  pitched: boolean;
  onVoice: (voice: number) => void;
  onDuration: (duration: NoteDuration) => void;
  onStepPitch: (semitones: 1 | -1) => void;
  onToggleSlur: () => void;
  onToggleArticulation: (articulation: ArticulationKind) => void;
  onToggleTrill: () => void;
  onOpenMidi: () => void;
}

/** "Note entry" in the panel on the right while note input is on (board screen 03). */
export default function NoteEntryPanel({ actions, pitch, isRest, articulations, slurred }: {
  actions: NoteEntryActions;
  /** The note at the cursor; null without one. */
  pitch: string | null;
  isRest: boolean;
  articulations: readonly string[];
  slurred: boolean;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(true);
  const noNote = !pitch || isRest;
  const plain = (title: string) => title.replace(/\s*\([^)]*\)\s*$/, '');
  const row = (label: string, children: ReactNode) => (
    <div role="group" aria-label={label} className="border-t border-nex-border py-3 first:border-t-0 first:pt-0">
      <p className="mb-2 text-sm font-semibold text-nex-ink">{label}</p>
      {children}
    </div>
  );
  const choice = (key: string, title: string, on: boolean, disabled: boolean, onClick: () => void, children: ReactNode, solid = false) => (
    <button key={key} type="button" data-entry-choice={key} title={title} aria-label={title} aria-pressed={on} disabled={disabled}
      // The score keeps the focus: the next key is a note.
      onMouseDown={(event) => event.preventDefault()} onClick={onClick}
      className={`flex h-9 items-center justify-center rounded-md border text-sm font-medium disabled:cursor-not-allowed disabled:text-slate-300 ${
        on ? (solid ? 'border-nex-accent bg-nex-accent text-white' : 'border-nex-accent bg-nex-accent-muted text-nex-accent') : 'border-nex-border bg-white text-nex-ink hover:bg-nex-surface'
      }`}>
      {children}
    </button>
  );
  const step = (semitones: 1 | -1, title: string, path: string) => (
    <button type="button" data-entry-choice={semitones > 0 ? 'pitch-up' : 'pitch-down'} title={title} aria-label={title} disabled={noNote || !actions.pitched}
      onMouseDown={(event) => event.preventDefault()} onClick={() => actions.onStepPitch(semitones)}
      className="flex h-1/2 w-8 items-center justify-center text-nex-ink hover:text-nex-accent disabled:text-slate-300">
      <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={path} /></svg>
    </button>
  );
  return (
    <div data-testid="note-entry-panel">
      <PanelSection id="note-entry-controls" title={t('toolbar.noteInput')} open={open} onToggle={() => setOpen((current) => !current)}>
        {row(t('note.voice'), <div className="grid grid-cols-4 gap-1.5">
          {[1, 2, 3, 4].map((voice) => choice(`voice-${voice}`, `${t('note.voice')} ${voice}`, actions.voice === voice, false, () => actions.onVoice(voice), voice, true))}
        </div>)}
        {row(t('inspector.pitch'), <div className="flex h-9 items-stretch rounded-md border border-nex-border bg-white">
          <span data-entry-pitch className="flex min-w-0 flex-1 items-center truncate px-3 text-sm text-nex-ink">{pitch ?? '–'}</span>
          <span className="flex flex-col">
            {step(1, t('noteEntry.up'), 'm6 15 6-6 6 6')}
            {step(-1, t('noteEntry.down'), 'm6 9 6 6 6-6')}
          </span>
        </div>)}
        {row(t('inspector.value'), <div className="relative">
          <span aria-hidden className="pointer-events-none absolute inset-y-0 left-2.5 flex items-center"><NoteDurationGlyph duration={actions.duration} className="h-6 w-6" /></span>
          <select aria-label={t('inspector.value')} className="nex-panel-field w-full !pl-10" value={actions.duration}
            onChange={(event) => {
              actions.onDuration(event.target.value as NoteDuration);
              document.querySelector<HTMLElement>('[data-testid="score-viewport"]')?.focus({ preventScroll: true });
            }}>
            {(DURATIONS.includes(actions.duration) ? DURATIONS : [actions.duration, ...DURATIONS]).map((value) => <option key={value} value={value}>{plain(t(`note.duration.${value}`))}</option>)}
          </select>
        </div>)}
        {row(t('palette.articulations'), <div className="grid grid-cols-4 gap-1.5">
          {choice('slur', plain(t('note.slur')), slurred, noNote, actions.onToggleSlur, <svg width="26" height="10" viewBox="0 0 22 10" fill="none" aria-hidden><path d="M1.2 8C5 2.4 17 2.4 20.8 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>)}
          {ARTICULATIONS.map(({ kind, titleKey }) => choice(kind, plain(t(titleKey)), articulations.includes(kind), kind === 'fermata' ? !pitch : noNote, () => actions.onToggleArticulation(kind), ARTICULATION_GLYPHS[kind]))}
          {choice('trill', t('mark.trill-mark'), false, noNote, actions.onToggleTrill, <NoteMarkGlyph mark="trill-mark" />)}
        </div>)}
        {row('MIDI', <button type="button" data-midi-status={actions.midiStatus} title={t('noteEntry.midi')} onMouseDown={(event) => event.preventDefault()} onClick={actions.onOpenMidi}
          className="flex w-full items-center gap-2.5 text-sm text-nex-ink hover:text-nex-accent">
          <span aria-hidden className={`h-2.5 w-2.5 shrink-0 rounded-full ${MIDI_COLOURS[actions.midiStatus]}`} />
          <span className="flex-1 text-left first-letter:uppercase">{t(`adv.midiStatus.${actions.midiStatus}`)}</span>
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m9 5 7 7-7 7" /></svg>
        </button>)}
      </PanelSection>
    </div>
  );
}
