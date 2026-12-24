'use client';
import { useI18n } from '@/lib/i18n';
import { useState } from 'react';
import type { useMidiRecording } from '@/hooks/useMidiRecording';
import type { SelectedNote } from '@/hooks/useNoteEditor';
import type { ScoreDocumentModel, TimedEvent } from '@/src/score-core/model/types';
import type { NoteLocatorLike, ScoreCommand } from '@/src/shared/schemas/score-command';
import { prepareDocumentCommands, type PreparedDocumentCommands } from '@/src/score-core/commands/apply-document-commands';

interface Props {
  xml: string;
  document: ScoreDocumentModel;
  selected: SelectedNote | null;
  selection: SelectedNote[];
  apply: (commands: ScoreCommand[], prepared: PreparedDocumentCommands) => boolean;
  recording: ReturnType<typeof useMidiRecording>;
  midi: { enabled: boolean; status: string; toggle: () => void; devices: Array<{ id: string; name: string }>; selectedDeviceId: string; selectDevice: (id: string) => void };
}
export function AdvancedNoteInput({ xml, document, selected, selection, apply, midi, recording }: Props) {
  const { t: text } = useI18n();
  const valueName = (value: '1' | '2' | '4' | '8' | '16' | '32' | '64') => text(`note.duration.${value}`).replace(/\s*\([^)]*\)\s*$/, '');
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
  const [message, setMessage] = useState('');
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
      if (rejection) { setMessage(rejection.message); return; }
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
  const control = 'rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800';
  return <details className="nex-advanced-input border-b border-nex-border bg-white px-3 py-1.5 text-xs" data-testid="advanced-note-input">
    <summary className="nex-advanced-input-summary"><svg className="nex-advanced-input-chevron" width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden><path d="M4 2.5 7.5 6 4 9.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/></svg>{text('noteInput.advanced')}</summary>
    <div className="flex flex-wrap items-start gap-5 py-3">
      <fieldset disabled={!selected} className="space-y-2 disabled:opacity-50">
        <legend className="font-semibold">{text('adv.rhythm')}</legend>
        <label>{text('adv.scope')} <select className={control} aria-label={text('adv.rhythmScope')} value={scope} onChange={e => setScope(e.target.value as typeof scope)}><option value="voice">{text('adv.scopeVoice')}</option><option value="instrument">{text('adv.scopeInstrument')}</option><option value="score">{text('adv.scopeScore')}</option></select></label>{' '}
        <label>{text('adv.stopAfter')} <input className={`${control} w-16`} aria-label={text('adv.stopBar')} type="number" min={selected?.measureNumber ?? 1} value={endMeasure} onChange={e => setStopBar(Number(e.target.value))}/></label>
        <div><select className={control} aria-label={text('adv.rhythmDuration')} value={durationType} onChange={e => setDurationType(e.target.value)}>{([['whole','1'],['half','2'],['quarter','4'],['eighth','8'],['16th','16'],['32nd','32'],['64th','64']] as const).map(([type, value]) => <option key={type} value={type}>{valueName(value)}</option>)}</select>{' '}
          {(['insert','delete','resize'] as const).map(operation => <button className={control} key={operation} onClick={() => run([{ type: 'editRhythm', ...locator(), operation, scope, endMeasureNumber: endMeasure, durationType }])}>{operation === 'insert' ? text('adv.insertTime') : operation === 'delete' ? text('adv.deleteTime') : text('adv.resize')}</button>)}
        </div><p>{text('adv.shiftEnds', { bar: endMeasure })}</p>
      </fieldset>
      <fieldset disabled={!selected} className="space-y-2">
        <legend className="font-semibold">{text('adv.tuplets')}</legend>
        <label>{text('adv.actual')} <input aria-label={text('adv.tupletActual')} className={`${control} w-14`} type="number" min="2" max="32" value={actual} onChange={e => setActual(Number(e.target.value))}/></label>{' : '}
        <label>{text('adv.normal')} <input aria-label={text('adv.tupletNormal')} className={`${control} w-14`} type="number" min="1" max="32" value={normal} onChange={e => setNormal(Number(e.target.value))}/></label>
        <div><button className={control} onClick={() => addTuplet(false)}>{text('adv.divide')}</button>{' '}<button className={control} onClick={() => addTuplet(true)}>{text('adv.convert')}</button></div>
        {selected?.coreEntityId && document.tuplets.some(t => t.eventIds.includes(selected.coreEntityId!)) && <div>
          <select aria-label={text('adv.unitPitch')} className={control} value={unitPitch} onChange={e => setUnitPitch(e.target.value)}>{'CDEFGAB'.split('').map(n => <option key={n}>{n}</option>)}</select>
          <input aria-label={text('adv.unitOctave')} className={`${control} w-14`} type="number" min="0" max="8" value={unitOctave} onChange={e => setUnitOctave(Number(e.target.value))}/>
          <select aria-label={text('adv.unitAccidental')} className={control} value={unitAlter} onChange={e => setUnitAlter(Number(e.target.value))}>{([[-1,'noteInputBar.flat'],[0,'noteInputBar.natural'],[1,'noteInputBar.sharp']] as const).map(([n,label]) => <option key={n} value={n}>{text(label)}</option>)}</select>
          {(['pitch','chord','rest'] as const).map(action => <button key={action} className={control} onClick={() => run([{ type: 'editTupletUnit', ...locator(), action, step: unitPitch, alter: unitAlter, octave: unitOctave }])}>{action === 'pitch' ? text('adv.setUnit') : action === 'chord' ? text('adv.chordUnit') : text('adv.restUnit')}</button>)}
        </div>}
      </fieldset>
      <fieldset disabled={!selected} className="space-y-2">
        <legend className="font-semibold">{text('adv.notation')}</legend>
        <label>{text('adv.beatGroups')} <input aria-label={text('adv.beatGroups')} className={`${control} w-20`} value={groups} onChange={e => setGroups(e.target.value)}/></label>{' / '}
        <select aria-label={text('adv.beatUnit')} className={control} value={beatType} onChange={e => setBeatType(Number(e.target.value))}>{[2,4,8,16].map(n => <option key={n}>{n}</option>)}</select>{' '}
        <button className={control} onClick={() => { const beatGroups = groups.split('+').map(Number); run([{ type: 'setTimeSignature', measureNumber: selected!.measureNumber, beats: beatGroups.reduce((a,b) => a+b, 0), beatType, beatGroups }]); }}>{text('adv.applyMeter')}</button>
        <div><button className={control} onClick={() => run([{ type: 'setRhythmSpelling', ...locator(), literal: true }])}>{text('adv.keepWritten')}</button>{' '}<button className={control} onClick={() => run([{ type: 'setRhythmSpelling', ...locator(), literal: false }])}>{text('adv.automatic')}</button></div>
        <label>{text('adv.cautionaries')} <select aria-label={text('adv.cautionaries')} className={control} value={document.accidentalPolicy ?? 'none'} onChange={e => run([{ type: 'setAccidentalPolicy', policy: e.target.value as 'none' | 'barline' | 'always' }])}><option value="none">{text('adv.off')}</option><option value="barline">{text('adv.previousBar')}</option><option value="always">{text('adv.everyPitch')}</option></select></label>
      </fieldset>
      <fieldset disabled={!selected} className="space-y-2">
        <legend className="font-semibold">{text('adv.grace')}</legend>
        <button className={control} onClick={() => run([{ type: 'addGraceNote', ...locator(), slash: true }])}>{text('adv.addGrace')}</button>{' '}
        <select aria-label={text('adv.graceNote')} className={control} value={activeGrace ?? ''} onChange={e => setActiveGrace(e.target.value)}><option value="">{text('adv.selectGrace')}</option>{graceNotes.map((e,i) => <option key={e.id} value={e.id}>{i+1}: {e.kind === 'note' ? `${e.pitch.step}${e.pitch.alter ? `(${e.pitch.alter})` : ''}${e.pitch.octave}` : 'rest'}</option>)}</select>
        {grace?.kind === 'note' && <div><select aria-label={text('adv.gracePitch')} className={control} value={grace.pitch.step} onChange={e => run([{ type: 'changeNotePitch', ...locator(grace), ...grace.pitch, step: e.target.value }])}>{'CDEFGAB'.split('').map(n => <option key={n}>{n}</option>)}</select><input aria-label={text('adv.graceOctave')} className={`${control} w-14`} type="number" min="0" max="8" value={grace.pitch.octave} onChange={e => run([{ type: 'changeNotePitch', ...locator(grace), ...grace.pitch, octave: Number(e.target.value) }])}/>{(['earlier', 'later'] as const).map(direction => <button className={control} key={direction} onClick={() => run([{ type: 'moveGraceNote', ...locator(grace), direction }])}>{text(`adv.${direction}`)}</button>)}<button className={control} onClick={() => run([{ type: 'removeGraceNote', ...locator(grace) }])}>{text('adv.deleteGrace')}</button></div>}
      </fieldset>
      <div><button className={control} onClick={midi.toggle}>{midi.enabled ? text('adv.midiOff') : text('adv.midiOn')}</button><p>MIDI: {midi.status}</p></div>
      <fieldset disabled={!midi.enabled} className="space-y-2">
        <legend className="font-semibold">{text('adv.realTime')}</legend>
        <label>{text('adv.tempo')} <input aria-label={text('adv.recTempo')} className={`${control} w-16`} type="number" min="20" max="300" value={recording.bpm} onChange={e => recording.setBpm(Number(e.target.value))}/></label>{' '}
        <label>{text('adv.countIn')} <input aria-label={text('adv.recCountIn')} className={`${control} w-14`} type="number" min="0" max="16" value={recording.countIn} onChange={e => recording.setCountIn(Number(e.target.value))}/></label>{' '}
        <label>{text('adv.quantize')} <select aria-label={text('adv.recQuantize')} className={control} value={recording.grid} onChange={e => recording.setGrid(Number(e.target.value))}>{([[1,'4'],[2,'8'],[4,'16'],[8,'32']] as const).map(([n, value]) => <option key={n} value={n}>{valueName(value)}</option>)}</select></label>
        <div>{recording.phase === 'recording' || recording.phase === 'count-in' ? <><button className={control} onClick={recording.stop}>{text('adv.stopTake')}</button><button className={control} onClick={recording.cancel}>{text('adv.cancelTake')}</button></> : <button className={control} onClick={() => { void recording.start(); }}>{text('adv.record')}</button>}{' '}
          <button className={control} disabled={!recording.noteCount} onClick={() => { const command = recording.buildCommand(); if (!command || command.type !== 'replaceMidiPassage') return; const proposal = prepareDocumentCommands({ xml, coreDocument: document }, [command]); const rejection = proposal.result.diagnostics.find(d => d.code.endsWith('_rejected')); if (rejection) { setMessage(rejection.message); return; } if (apply([command], proposal)) recording.applied(proposal.result.coreDocument, command.lengthTicks / command.ticksPerQuarter); else setMessage(text('adv.takeRefused')); }}>{text('adv.applyTake')}</button>
        </div><p role="status">{recording.phase} · Beat {recording.beat} · {recording.noteCount} captured notes</p><p>{recording.message}</p><p>{text('adv.gates')}</p>
      </fieldset>
      {midi.enabled && <label>{text('adv.midiInput')} <select aria-label={text('adv.midiDevice')} className={control} value={midi.selectedDeviceId} onChange={e => midi.selectDevice(e.target.value)}><option value="">{text('adv.selectDevice')}</option>{!midi.devices.some(d => d.id === midi.selectedDeviceId) && midi.selectedDeviceId && <option value={midi.selectedDeviceId}>{text('adv.disconnected')}</option>}{midi.devices.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select><p>{text('adv.release')}</p></label>}
    </div>
    {message && <p role="status" className="pb-2">{message}</p>}
  </details>;
}
