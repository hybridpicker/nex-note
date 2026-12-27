import assert from 'node:assert/strict';
import test from 'node:test';

import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands';
import { getEffectiveMeasureTimingFromStaff } from '../src/score-core/measure-timing';
import type { ScoreDocumentModel } from '../src/score-core/model/types';
import { validateScoreDocument } from '../src/score-core/validation/validate-score-document';
import { deepFreeze } from './support/frozen';
import { FUZZ_FIXTURES, mulberry32 } from './support/entry-fuzz';
import { summarizeScore } from './support/score-summary';

/*
 * Random splitting, joining, transposing and hiding (NEX_FUZZ_SEQUENCES, NEX_FUZZ_SEED as for the
 * entry fuzzer). After every command the document is valid, the file says what the document says, and
 * splitting or joining bars changes neither what sounds nor when.
 */
const sequences = Number(process.env.NEX_FUZZ_SEQUENCES ?? 5);
const baseSeed = Number(process.env.NEX_FUZZ_SEED ?? 20261225);

/** Every sounding note as "part start length key", tied notes as one. */
function sounding(document: ScoreDocumentModel) {
  const graces = new Set(document.graceNotes.map((link) => link.eventId));
  return document.score.parts.flatMap((part, partIndex) => part.staves.flatMap((staff) => {
    const notes = new Map<string, { at: number; length: number }>();
    let start = 0;
    const lines: string[] = [];
    for (const measure of staff.measures) {
      const timing = getEffectiveMeasureTimingFromStaff(staff, { measureNumber: measure.measureNumber })!;
      const events = measure.voices.flatMap((voice) => voice.events).sort((left, right) => left.timestampNum - right.timestampNum);
      for (const event of events) {
        if (event.kind !== 'note' || graces.has(event.id)) continue;
        const key = `${event.voiceId} ${event.pitch.step}${event.pitch.alter}${event.pitch.octave}`;
        const [at, length] = [start + event.timestampNum / timing.divisions, event.durationDivisions / timing.divisions];
        const held = notes.get(key);
        if (held && Math.abs(held.at + held.length - at) < 1e-6) held.length += length;
        else {
          if (held) lines.push(`${key} ${held.at.toFixed(3)} ${held.length.toFixed(3)}`);
          notes.set(key, { at, length });
        }
        if (!event.tieStart) {
          const done = notes.get(key)!;
          lines.push(`${key} ${done.at.toFixed(3)} ${done.length.toFixed(3)}`);
          notes.delete(key);
        }
      }
      start += timing.durationDivisions / timing.divisions;
    }
    for (const [key, held] of notes) lines.push(`${key} ${held.at.toFixed(3)} ${held.length.toFixed(3)}`);
    return lines.map((line) => `p${partIndex} s${staff.staffIndex} ${line}`);
  })).sort();
}

const errors = (document: ScoreDocumentModel) => validateScoreDocument(document).filter((issue) => issue.level === 'error').map((issue) => `${issue.code} ${issue.message}`);

for (const [name, build] of Object.entries(FUZZ_FIXTURES)) {
  test(`bars and keys fuzzer: ${name} (${sequences} sequences, base seed ${baseSeed})`, () => {
    for (let index = 0; index < sequences; index += 1) {
      const random = mulberry32(baseSeed + index);
      const pick = (count: number) => Math.floor(random() * count);
      let state = buildDocumentState(build());
      const known = new Set(errors(state.coreDocument!));
      const log: object[] = [];
      for (let step = 0; step < 14; step += 1) {
        const document = state.coreDocument!;
        const bars = document.score.parts[0]!.staves[0]!.measures;
        const measureNumber = bars[pick(bars.length)]!.measureNumber;
        const events = document.score.parts.flatMap((part) => part.staves.flatMap((staff) => staff.measures.flatMap((measure) => measure.voices.flatMap((voice) => voice.events))));
        const event = events[pick(events.length)]!;
        const [up, down] = [[2, 4], [-1, -1]] as const;
        const interval = random() < 0.5 ? up : down;
        const command = [
          { type: 'splitMeasure', measureNumber, timestampNum: 1 + pick(7), timestampDen: 8 },
          { type: 'splitMeasure', measureNumber: event.measureNumber, timestampNum: event.timestampNum, timestampDen: event.timestampDen },
          { type: 'joinMeasures', measureNumber },
          { type: 'joinMeasures', measureNumber },
          { type: 'transposeByInterval', diatonic: interval[0], chromatic: interval[1], keys: random() < 0.5, chordSymbols: true },
          { type: 'transposeByInterval', diatonic: 1, eventIds: [event.id] },
        ][pick(6)]!;
        log.push(command);
        deepFreeze(state.coreDocument);
        const next = applyDocumentCommands(state, [command] as never);
        const where = `${name}, seed ${baseSeed + index}: ${JSON.stringify(log)}`;
        assert.deepEqual(errors(next.coreDocument!).filter((issue) => !known.has(issue)), [], where);
        const reopened = buildDocumentState(next.xml);
        assert.deepEqual(summarizeScore(reopened.xml), summarizeScore(next.xml), where);
        assert.deepEqual(sounding(reopened.coreDocument!), sounding(next.coreDocument!), where);
        if (command.type !== 'transposeByInterval') assert.deepEqual(sounding(next.coreDocument!), sounding(document), where);
        state = next;
      }
    }
  });
}
