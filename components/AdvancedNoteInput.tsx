'use client';
import type { MidiInputStatus } from '@/hooks/useMidiInput';
import { useI18n } from '@/lib/i18n';
import { pitchName } from '@/lib/pitch-names';
import { useState, type ReactNode } from 'react';
import { PanelHeader, PanelSection } from '@/components/PanelSection';
import { barFromShown, shownBar } from '@/src/score-core/bar-numbers';
import { inputVoiceOf } from '@/src/score-input/voice-mapping';
import type { useMidiRecording } from '@/hooks/useMidiRecording';
import type { SelectedNote } from '@/hooks/useNoteEditor';
import type { ScoreDocumentModel, TimedEvent } from '@/src/score-core/model/types';
import type { NoteLocatorLike, ScoreCommand } from '@/src/shared/schemas/score-command';
import { prepareDocumentCommands, type PreparedDocumentCommands } from '@/src/score-core/commands/apply-document-commands';

interface Props {
  /** `rhythm` for the selected note, `record` for playing notes in. */
  view: 'rhythm' | 'record';
  onClose: () => void;
  /** The microphone controls, which live in the toolbar component. */
  microphone?: ReactNode;
  xml: string;
  document: ScoreDocumentModel;
  selected: SelectedNote | null;
  selection: SelectedNote[];
  apply: (commands: ScoreCommand[], prepared: PreparedDocumentCommands) => boolean;
  recording: ReturnType<typeof useMidiRecording>;
  midi: { enabled: boolean; status: MidiInputStatus; toggle: () => void; rescan: () => unknown; devices: Array<{ id: string; name: string }>; selectedDeviceId: string; selectDevice: (id: string) => void };
}
export function AdvancedNoteInput({ view, onClose, microphone, xml, document, selected, selection, apply, midi, recording }: Props) {
  const { t: text, say, locale, pitch: pitchText } = useI18n();
  const valueName = (value: '1' | '2' | '4' | '8' | '16' | '32' | '64' | '128') => text(`note.duration.${value}`).replace(/\s*\([^)]*\)\s*$/, '');
  const [actual, setActual] = useState(3);
  const [normal, setNormal] = useState(2);
  const [unitPitch, setUnitPitch] = useState('C');
  const [unitOctave, setUnitOctave] = useState(4);
  const [unitAlter, setUnitAlter] = useState(0);
  const [groups, setGroups] = useState('3+2');
  const [beatType, setBeatType] = useState(8);
  const [scope, setScope] = useState<'voice' | 'instrument' | 'score'>('voice');
  const [stopBar, setStopBar] = useState<number | null>(null);
  const [durationType, setDurationType] = useState('quarter');
  const [ownRatio, setOwnRatio] = useState(false);
  const [message, setMessage] = useState('');
  const [open, setOpen] = useState<Record<string, boolean>>({ tuplets: true, duration: true, keyboard: true, take: true, mic: true });
  const section = (id: string, title: string, children: ReactNode) => (
    <PanelSection id={`note-panel-${id}`} title={title} open={Boolean(open[id])} onToggle={() => setOpen((state) => ({ ...state, [id]: !state[id] }))}>{children}</PanelSection>
  );
  const [activeGrace, setActiveGrace] = useState<string | null>(null);
  const part = document.score.parts.find(p => p.id === selected?.corePartId) ?? document.score.parts[0];
  const staff = part?.staves.find(s => s.staffIndex === selected?.staffIndex);
  const measure = staff?.measures.find(m => m.measureNumber === selected?.measureNumber);
  const voice = measure?.voices.find(v => v.voiceId === selected?.voiceId);
  const endMeasure = stopBar ?? staff?.measures.at(-1)?.measureNumber ?? 1;
  const graceIds = new Set(document.graceNotes.map(g => g.eventId));
  const graceNotes = voice?.events.filter(e => graceIds.has(e.id) && selected && e.timestampNum / e.timestampDen === selected.timestampNum / selected.timestampDen) ?? [];
  const grace = graceNotes.find(e => e.id === activeGrace);
  const locator = (event?: TimedEvent): NoteLocatorLike => ({ coreEntityId: event?.id ?? selected?.coreEntityId, corePartId: part?.id, coreMeasureId: measure?.id, measureNumber: event?.measureNumber ?? selected!.measureNumber, staffIndex: event?.staffIndex ?? selected!.staffIndex, voiceId: event?.voiceId ?? selected!.voiceId, timestampNum: event?.timestampNum ?? selected!.timestampNum, timestampDen: event?.timestampDen ?? selected!.timestampDen });
  const run = (commands: ScoreCommand[]) => {
    try {
      const proposal = prepareDocumentCommands({ xml, coreDocument: document }, commands);
      const rejection = proposal.result.diagnostics.find(d => d.code.endsWith('_rejected'));
      if (rejection) { setMessage(say(rejection.message)); return; }
      if (proposal.result.xml === xml) { setMessage(text('adv.noChange')); return; }
      setMessage(apply(commands, proposal) ? text('adv.applied') : text('adv.refused'));
    } catch { setMessage(text('adv.check')); }
  };
  const addTuplet = (convertRange: boolean) => {
    if (!selected) return;
    const ordered = (selection.length ? selection : [selected]).slice().sort((a, b) => a.timestampNum / a.timestampDen - b.timestampNum / b.timestampDen);
    if (ordered.some(n => n.measureNumber !== selected.measureNumber || n.staffIndex !== selected.staffIndex || n.voiceId !== selected.voiceId || n.corePartId !== selected.corePartId)) { setMessage(text('adv.oneVoice')); return; }
    const first = convertRange ? ordered[0]! : selected;
    const last = convertRange ? ordered.at(-1)! : selected;
    run([{ type: 'addTuplet', ...locator(), coreEntityId: first.coreEntityId, startTimestampNum: first.timestampNum, startTimestampDen: first.timestampDen, stopTimestampNum: last.timestampNum, stopTimestampDen: last.timestampDen, actualNotes: actual, normalNotes: normal, convertRange, bracket: true, showNumber: 'both' }]);
  };
  const field = 'nex-panel-field';
  const button = 'nex-panel-button';
  const row = 'flex items-center justify-between gap-3 text-sm text-nex-ink';
  const preset = actual === 3 && normal === 2 ? 'triplet' : actual === 5 && normal === 4 ? 'quintuplet' : 'custom';
  const inTuplet = Boolean(selected?.coreEntityId && document.tuplets.some(t => t.eventIds.includes(selected.coreEntityId!)));
  const applyTake = () => {
    const command = recording.buildCommand();
    if (!command || command.type !== 'replaceMidiPassage') return;
    const proposal = prepareDocumentCommands({ xml, coreDocument: document }, [command]);
    const rejection = proposal.result.diagnostics.find(d => d.code.endsWith('_rejected'));
    if (rejection) { setMessage(say(rejection.message)); return; }
    if (apply([command], proposal)) recording.applied(proposal.result.coreDocument, command.lengthTicks / command.ticksPerQuarter);
    else setMessage(text('adv.takeRefused'));
  };

  const rhythm = <>
    {!selected && <p className="border-b border-nex-border py-4 text-sm text-slate-600">{text('adv.selectFirst')}</p>}
    {section('tuplets', text('adv.tuplets'), <fieldset disabled={!selected} className="space-y-4 disabled:opacity-50">
      <div role="group" aria-label={text('adv.tuplets')} className="grid grid-cols-3 overflow-hidden rounded-lg border border-nex-border">
        {([['triplet', 3, 2], ['quintuplet', 5, 4], ['custom', 0, 0]] as const).map(([id, notes, instead]) => {
          const on = id === 'custom' ? ownRatio || preset === 'custom' : !ownRatio && preset === id;
          return <button key={id} type="button" aria-pressed={on} className={`h-9 border-l border-nex-border text-sm first:border-l-0 ${on ? 'bg-nex-accent-muted font-medium text-nex-accent' : 'bg-white text-nex-ink hover:bg-nex-surface'}`}
            onClick={() => { setOwnRatio(id === 'custom'); if (notes) { setActual(notes); setNormal(instead); } }}>{text(`adv.${id}`)}</button>;
        })}
      </div>
      <div className="flex items-center justify-between gap-3 text-sm">
        <input aria-label={text('adv.tupletActual')} className={`${field} w-24`} type="number" min="2" max="32" value={actual} onChange={e => setActual(Number(e.target.value))}/>
        <span>{text('adv.instead')}</span>
        <input aria-label={text('adv.tupletNormal')} className={`${field} w-24`} type="number" min="1" max="32" value={normal} onChange={e => setNormal(Number(e.target.value))}/>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="nex-panel-primary" onClick={() => addTuplet(false)}>{text('adv.divide')}</button>
        <button type="button" className={button} onClick={() => addTuplet(true)}>{text('adv.convert')}</button>
      </div>
      {inTuplet && <div className="space-y-2">
        <div className="flex gap-2">
          <select aria-label={text('adv.unitPitch')} className={field} value={unitPitch} onChange={e => setUnitPitch(e.target.value)}>{'CDEFGAB'.split('').map(n => <option key={n} value={n}>{pitchName(locale, { step: n, alter: 0 })}</option>)}</select>
          <select aria-label={text('adv.unitAccidental')} className={field} value={unitAlter} onChange={e => setUnitAlter(Number(e.target.value))}>{([[-1,'noteInputBar.flat'],[0,'noteInputBar.natural'],[1,'noteInputBar.sharp']] as const).map(([n,label]) => <option key={n} value={n}>{text(label)}</option>)}</select>
          <input aria-label={text('adv.unitOctave')} className={`${field} w-16`} type="number" min="0" max="8" value={unitOctave} onChange={e => setUnitOctave(Number(e.target.value))}/>
        </div>
        <div className="flex flex-wrap gap-2">{(['pitch','chord','rest'] as const).map(action => <button type="button" key={action} className={button} onClick={() => run([{ type: 'editTupletUnit', ...locator(), action, step: unitPitch, alter: unitAlter, octave: unitOctave }])}>{action === 'pitch' ? text('adv.setUnit') : action === 'chord' ? text('adv.chordUnit') : text('adv.restUnit')}</button>)}</div>
      </div>}
    </fieldset>)}
    {section('duration', text('adv.rhythm'), <fieldset disabled={!selected} className="space-y-3 disabled:opacity-50">
      <label className={row}>{text('adv.scope')}<select className={`${field} w-44`} aria-label={text('adv.rhythmScope')} value={scope} onChange={e => setScope(e.target.value as typeof scope)}><option value="voice">{text('adv.scopeVoice')}</option><option value="instrument">{text('adv.scopeInstrument')}</option><option value="score">{text('adv.scopeScore')}</option></select></label>
      <label className={row}>{text('adv.stopAfter')}<input className={`${field} w-44`} aria-label={text('adv.stopBar')} type="number" min={shownBar(document, selected?.measureNumber ?? 1)} value={shownBar(document, endMeasure)} onChange={e => setStopBar(barFromShown(document, Number(e.target.value)))}/></label>
      <label className={row}>{text('adv.value')}<select className={`${field} w-44`} aria-label={text('adv.rhythmDuration')} value={durationType} onChange={e => setDurationType(e.target.value)}>{([['whole','1'],['half','2'],['quarter','4'],['eighth','8'],['16th','16'],['32nd','32'],['64th','64'],['128th','128']] as const).map(([type, value]) => <option key={type} value={type}>{valueName(value)}</option>)}</select></label>
      {(['resize','insert','delete'] as const).map(operation => <button type="button" className={`${button} w-full`} key={operation} onClick={() => run([{ type: 'editRhythm', ...locator(), operation, scope, endMeasureNumber: endMeasure, durationType }])}>{operation === 'insert' ? text('adv.insertTime') : operation === 'delete' ? text('adv.deleteTime') : text('adv.resize')}</button>)}
      <p className="text-xs leading-5 text-slate-600">{text('adv.shiftEnds', { bar: shownBar(document, endMeasure) })}</p>
    </fieldset>)}
    {section('groups', text('adv.notation'), <fieldset disabled={!selected} className="space-y-3 disabled:opacity-50">
      <div className={row}><span>{text('adv.beatGroups')}</span><span className="flex items-center gap-2"><input aria-label={text('adv.beatGroups')} className={`${field} w-20`} value={groups} onChange={e => setGroups(e.target.value)}/>/
        <select aria-label={text('adv.beatUnit')} className={`${field} w-16`} value={beatType} onChange={e => setBeatType(Number(e.target.value))}>{[2,4,8,16].map(n => <option key={n}>{n}</option>)}</select></span></div>
      <button type="button" className={`${button} w-full`} onClick={() => { const beatGroups = groups.split('+').map(Number); run([{ type: 'setTimeSignature', measureNumber: selected!.measureNumber, beats: beatGroups.reduce((a,b) => a+b, 0), beatType, beatGroups }]); }}>{text('adv.applyMeter')}</button>
      <p className="pt-2 text-sm font-medium text-nex-ink">{text('adv.spelling')}</p>
      <div className="flex flex-wrap gap-2"><button type="button" className={button} onClick={() => run([{ type: 'setRhythmSpelling', ...locator(), literal: true }])}>{text('adv.keepWritten')}</button><button type="button" className={button} onClick={() => run([{ type: 'setRhythmSpelling', ...locator(), literal: false }])}>{text('adv.automatic')}</button></div>
      <label className="block space-y-1.5 pt-2 text-sm font-medium text-nex-ink">{text('adv.cautionaries')}<select aria-label={text('adv.cautionaries')} className={`${field} w-full font-normal`} value={document.accidentalPolicy ?? 'none'} onChange={e => run([{ type: 'setAccidentalPolicy', policy: e.target.value as 'none' | 'barline' | 'always' }])}><option value="none">{text('adv.off')}</option><option value="barline">{text('adv.previousBar')}</option><option value="always">{text('adv.everyPitch')}</option></select></label>
    </fieldset>)}
    {section('grace', text('adv.grace'), <fieldset disabled={!selected} className="space-y-3 disabled:opacity-50">
      <div className="flex gap-2"><button type="button" className={button} onClick={() => run([{ type: 'addGraceNote', ...locator(), slash: true }])}>{text('adv.addGrace')}</button>
        <select aria-label={text('adv.graceNote')} className={`${field} min-w-0 flex-1`} value={activeGrace ?? ''} onChange={e => setActiveGrace(e.target.value)}><option value="">{text('adv.selectGrace')}</option>{graceNotes.map((e,i) => <option key={e.id} value={e.id}>{i+1}: {e.kind === 'note' ? pitchText(e.pitch) : text('note.rest')}</option>)}</select></div>
      {grace?.kind === 'note' && <>
        <div className="flex gap-2"><select aria-label={text('adv.gracePitch')} className={field} value={grace.pitch.step} onChange={e => run([{ type: 'changeNotePitch', ...locator(grace), ...grace.pitch, step: e.target.value }])}>{'CDEFGAB'.split('').map(n => <option key={n} value={n}>{pitchName(locale, { step: n, alter: 0 })}</option>)}</select>
          <input aria-label={text('adv.graceOctave')} className={`${field} w-16`} type="number" min="0" max="8" value={grace.pitch.octave} onChange={e => run([{ type: 'changeNotePitch', ...locator(grace), ...grace.pitch, octave: Number(e.target.value) }])}/></div>
        <div className="flex flex-wrap gap-2">{(['earlier', 'later'] as const).map(direction => <button type="button" className={button} key={direction} onClick={() => run([{ type: 'moveGraceNote', ...locator(grace), direction }])}>{text(`adv.${direction}`)}</button>)}<button type="button" className={button} onClick={() => run([{ type: 'removeGraceNote', ...locator(grace) }])}>{text('adv.deleteGrace')}</button></div>
      </>}
    </fieldset>)}
  </>;

  const record = <>
    {section('keyboard', text('adv.keyboard'), <div className="space-y-3 text-sm">
      <div className="flex items-center gap-3"><button type="button" className={midi.enabled ? button : 'nex-panel-primary'} onClick={midi.toggle}>{midi.enabled ? text('adv.midiOff') : text('adv.midiOn')}</button><span className="text-slate-600">MIDI: {text(`adv.midiStatus.${midi.status}`)}</span></div>
      {midi.enabled && <label className="block space-y-1.5 font-medium">{text('adv.midiInput')}<select aria-label={text('adv.midiDevice')} className={`${field} w-full font-normal`} value={midi.selectedDeviceId} onChange={e => midi.selectDevice(e.target.value)}><option value="">{text('adv.selectDevice')}</option>{!midi.devices.some(d => d.id === midi.selectedDeviceId) && midi.selectedDeviceId && <option value={midi.selectedDeviceId}>{text('adv.disconnected')}</option>}{midi.devices.map(d => <option key={d.id} value={d.id}>{say(d.name)}</option>)}</select></label>}
      {midi.enabled && <button type="button" className={button} disabled={midi.status === 'requesting'} onClick={() => { void midi.rescan(); }}>{text('adv.midiRescan')}</button>}
      <p className="text-xs leading-5 text-slate-600">{text('adv.release')}</p>
    </div>)}
    {section('take', text('adv.realTime'), <fieldset disabled={!midi.enabled} className="space-y-3 disabled:opacity-50">
      <label className={row}>{text('adv.tempo')}<input aria-label={text('adv.recTempo')} className={`${field} w-44`} type="number" min="20" max="300" value={recording.bpm} onChange={e => recording.setBpm(Number(e.target.value))}/></label>
      <label className={row}>{text('adv.countIn')}<input aria-label={text('adv.recCountIn')} className={`${field} w-44`} type="number" min="0" max="16" value={recording.countIn} onChange={e => recording.setCountIn(Number(e.target.value))}/></label>
      <label className={row}>{text('adv.quantize')}<select aria-label={text('adv.recQuantize')} className={`${field} w-44`} value={recording.grid} onChange={e => recording.setGrid(Number(e.target.value))}>{([[1,'4'],[2,'8'],[4,'16'],[8,'32']] as const).map(([n, value]) => <option key={n} value={n}>{valueName(value)}</option>)}</select></label>
      <div className="flex flex-wrap gap-2">
        {recording.phase === 'recording' || recording.phase === 'count-in'
          ? <><button type="button" className="nex-panel-primary" onClick={recording.stop}>{text('adv.stopTake')}</button><button type="button" className={button} onClick={recording.cancel}>{text('adv.cancelTake')}</button></>
          : <button type="button" className="nex-panel-primary" onClick={() => { void recording.start(); }}>{text('adv.record')}</button>}
        <button type="button" className={button} disabled={!recording.noteCount} onClick={applyTake}>{text('adv.applyTake')}</button>
      </div>
      <p role="status" data-take-phase={recording.phase} className="text-xs text-slate-600">{text('adv.takeState', { beat: recording.beat, notes: recording.noteCount })}</p>
      {recording.message && <p className="text-xs text-slate-600">{say(recording.message)}</p>}
      <p className="text-xs leading-5 text-slate-600">{text('adv.gates')}</p>
    </fieldset>)}
    {section('mic', text('adv.micTitle'), <div className="flex flex-wrap items-center gap-2">{microphone}</div>)}
  </>;

  return (
    <aside className="nex-workspace-panel nex-side-panel" data-testid="advanced-note-input" data-panel={view} aria-label={text(view === 'rhythm' ? 'toolbar.rhythm' : 'adv.recTitle')}>
      <PanelHeader
        title={text(view === 'rhythm' ? 'toolbar.rhythm' : 'adv.recTitle')}
        context={view === 'record' ? text('adv.recHint') : selected ? text('adv.barVoice', { bar: shownBar(document, selected.measureNumber), voice: inputVoiceOf(selected.voiceId) }) : null}
        closeLabel={text('panel.close')}
        onClose={onClose}
      />
      {message && <p role="status" className="mt-3 rounded-lg bg-nex-surface px-3 py-2 text-sm text-nex-ink">{message}</p>}
      {view === 'rhythm' ? rhythm : record}
    </aside>
  );
}
