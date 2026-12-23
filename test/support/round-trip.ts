import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { applyDocumentCommands, buildDocumentState, type DocumentState } from '../../src/score-core/commands/apply-document-commands.ts';
import { getEffectiveMeasureTimingFromStaff } from '../../src/score-core/measure-timing.ts';
import type { ScoreDocumentModel, TimedEvent } from '../../src/score-core/model/types.ts';
import type { ValidatedScoreCommand } from '../../src/shared/schemas/score-command.ts';

// Random edits on the synthetic fixtures: after every one the file reopens with the same music.

/** Every event as part/staff/bar/voice/kind/pitch with onset and length in quarter notes. */
export function quarterSummary(document: ScoreDocumentModel, options: { notesOnly?: boolean } = {}) {
  const lines: string[] = [];
  for (const part of document.score.parts) {
    for (const staff of part.staves) {
      for (const measure of staff.measures) {
        const divisions = getEffectiveMeasureTimingFromStaff(staff, { measureId: measure.id, measureNumber: measure.measureNumber })?.divisions ?? 1;
        for (const voice of measure.voices) {
          for (const event of voice.events) {
            if (options.notesOnly && event.kind !== 'note') continue;
            const pitch = event.kind === 'note' ? `${event.pitch.step}${event.pitch.alter}${event.pitch.octave}` : 'r';
            const onset = (event.timestampNum / Math.max(event.timestampDen, 1)) * 4;
            lines.push(`${part.sourcePartId}/${staff.staffIndex}/m${measure.measureNumber}/v${voice.voiceId}/${pitch}${event.isChord ? '+' : ''}@${onset.toFixed(4)}:${(event.durationDivisions / divisions).toFixed(4)}`);
          }
        }
      }
    }
  }
  return lines.sort();
}

/**
 * The file reopens with the same notes (onsets and lengths in quarter notes), and from then on
 * save and reopen is a fixed point: the same events, rests included, and the same XML. The first
 * reopening may still fill a gap in an under-full bar of the source file with a rest.
 */
export function assertRoundTripKeepsMusic(xml: string, document: ScoreDocumentModel, label: string, options: { restsToo?: boolean } = {}) {
  const reopened = buildDocumentState(xml);
  const notesOnly = !options.restsToo;
  assert.deepEqual(quarterSummary(reopened.coreDocument!, { notesOnly }), quarterSummary(document, { notesOnly }), `${label}: note lengths survive save and reopen`);
  const again = buildDocumentState(reopened.xml);
  assert.deepEqual(quarterSummary(again.coreDocument!), quarterSummary(reopened.coreDocument!), `${label}: a second save and reopen keeps every event`);
  assert.equal(again.xml, reopened.xml, `${label}: export -> import -> export is a fixed point`);
}

const FIXTURE_DIR = path.join(process.cwd(), 'test', 'fixtures');

function fixtureFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return fixtureFiles(full);
    return /\.(musicxml|xml)$/.test(entry.name) ? [full] : [];
  });
}

function mulberry32(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Voices whose sounding events overlap cannot be written as sequential MusicXML voices. */
function overlappingVoice(document: ScoreDocumentModel) {
  for (const part of document.score.parts) {
    for (const staff of part.staves) {
      for (const measure of staff.measures) {
        for (const voice of measure.voices) {
          let end = 0;
          const sounding = voice.events
            .filter((event) => !event.isChord && event.durationDivisions > 0)
            .sort((left, right) => left.timestampNum / left.timestampDen - right.timestampNum / right.timestampDen);
          const divisions = getEffectiveMeasureTimingFromStaff(staff, { measureId: measure.id, measureNumber: measure.measureNumber })?.divisions ?? 1;
          for (const event of sounding) {
            const start = (event.timestampNum / event.timestampDen) * 4 * divisions;
            if (start < end - 1e-6) return `${part.sourcePartId}/${staff.staffIndex}/m${measure.measureNumber}/v${voice.voiceId}`;
            end = Math.max(end, start + event.durationDivisions);
          }
        }
      }
    }
  }
  return null;
}

function randomCommand(document: ScoreDocumentModel, random: () => number): ValidatedScoreCommand | null {
  const pick = <T,>(values: readonly T[]) => values[Math.floor(random() * values.length)]!;
  const part = pick(document.score.parts);
  const staff = pick(part.staves);
  const measure = pick(staff.measures);
  const voice = measure.voices.find((entry) => entry.events.length > 0);
  const event: TimedEvent | undefined = voice ? pick(voice.events) : undefined;
  const roll = random();
  const locator = event && voice ? {
    coreEntityId: event.id,
    coreMeasureId: measure.id,
    corePartId: part.id,
    measureNumber: measure.measureNumber,
    staffIndex: staff.staffIndex,
    voiceId: voice.voiceId,
    timestampNum: event.timestampNum,
    timestampDen: event.timestampDen,
  } : null;
  const durationType = pick(['whole', 'half', 'quarter', 'eighth', '16th', '32nd'] as const);
  const isDotted = random() < 0.3;
  if (roll < 0.45 && locator) {
    return {
      type: 'insertNoteAt', ...locator, coreEntityId: undefined, step: pick(['C', 'D', 'E', 'F', 'G', 'A', 'B']), octave: 4 + Math.floor(random() * 2), alter: 0,
      durationType, isDotted, asChord: random() < 0.15,
    } as unknown as ValidatedScoreCommand;
  }
  if (roll < 0.6 && locator && event?.kind === 'note') {
    return { type: 'changeNoteDuration', ...locator, step: event.pitch.step, octave: event.pitch.octave, alter: event.pitch.alter, durationType, isDotted } as unknown as ValidatedScoreCommand;
  }
  if (roll < 0.7 && locator && event?.kind === 'note') {
    return { type: 'deleteNote', ...locator, step: event.pitch.step, octave: event.pitch.octave, alter: event.pitch.alter } as unknown as ValidatedScoreCommand;
  }
  if (roll < 0.8) return { type: pick(['insertMeasureBefore', 'insertMeasureAfter'] as const), measureNumber: measure.measureNumber } as unknown as ValidatedScoreCommand;
  if (roll < 0.88) return { type: 'deleteMeasure', measureNumber: measure.measureNumber } as unknown as ValidatedScoreCommand;
  const [beats, beatType] = pick([[2, 4], [3, 4], [4, 4], [6, 8]] as const);
  return { type: 'setTimeSignature', beats, beatType, measureNumber: measure.measureNumber } as unknown as ValidatedScoreCommand;
}

/** Ids that more than one event carries: every command that goes by id would hit them all. */
function sharedEventIds(document: ScoreDocumentModel) {
  const ids = document.score.parts.flatMap((part) => part.staves.flatMap((staff) => staff.measures.flatMap((measure) => (
    measure.voices.flatMap((voice) => voice.events.map((event) => event.id))
  ))));
  return ids.filter((id, index) => ids.indexOf(id) !== index);
}

export type NamedScore = { name: string; xml: string; seed: number };

/** The fixture scores with their seed, which is the place in the sorted list and stays the same per file. */
export function fixtureScores(wanted: (name: string) => boolean): NamedScore[] {
  return fixtureFiles(FIXTURE_DIR)
    .map((file, index) => ({ file, name: path.relative(FIXTURE_DIR, file), seed: 48_115 + index * 31 }))
    .filter(({ name }) => wanted(name))
    .map(({ file, name, seed }) => ({ name, seed, xml: readFileSync(file, 'utf8') }));
}

export function assertRandomEditsKeepMusic(scores: NamedScore[]) {
  let checked = 0;
  for (const { name, xml, seed } of scores) {
    const opened = buildDocumentState(xml);
    assertRoundTripKeepsMusic(opened.xml, opened.coreDocument!, `${name} as imported`);
    for (let sequence = 0; sequence < 3; sequence += 1) {
      const random = mulberry32(seed + sequence);
      let state: DocumentState = buildDocumentState(xml);
      for (let step = 0; step < 12; step += 1) {
        const command = randomCommand(state.coreDocument!, random);
        if (!command) continue;
        const next = applyDocumentCommands(state, [command]);
        if (next.diagnostics.some((diagnostic) => diagnostic.code.endsWith('_rejected'))) continue;
        state = next;
        const label = `${name} sequence ${sequence} step ${step} ${command.type}`;
        assert.deepEqual(sharedEventIds(state.coreDocument!), [], `${label}: every event has its own id`);
        assert.equal(overlappingVoice(state.coreDocument!), null, `${label}: no voice overlaps itself`);
        assertRoundTripKeepsMusic(state.xml, state.coreDocument!, label);
        checked += 1;
      }
    }
  }
  assert.ok(checked > scores.length * 6, `checked ${checked} edited states of ${scores.length} scores`);
}
