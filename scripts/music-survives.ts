// Gate 2: opens every score of the page corpus and its MuseScore export, writes it again and compares.
// Also changes one note and lists what else is different afterwards.
//
//   npx tsx scripts/music-survives.ts [name…] [--all]     (--all prints every difference)
import { readFileSync } from 'node:fs';
import { DOMParser, XMLSerializer } from '@xmldom/xmldom';
import { exportCoreToMusicXml } from '../src/musicxml-adapter/export/export-core-to-musicxml';
import { importMusicXmlToCore } from '../src/musicxml-adapter/import/import-musicxml';
import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands';
import type { NoteEvent } from '../src/score-core/model/types';
import type { ScoreCommand } from '../src/shared/schemas/score-command';
import { corpusNames } from './build-page-corpus.mjs';
import { compareMusic } from './page-report/music-facts.mjs';

Object.assign(globalThis, { DOMParser, XMLSerializer });
const args = process.argv.slice(2);
const all = args.includes('--all');
const names = args.filter((arg) => !arg.startsWith('--'));
type Difference = { kind: string; what: string };
const kinds = (list: Difference[]) => {
  const counts = new Map<string, number>();
  list.forEach(({ kind }) => counts.set(kind, (counts.get(kind) ?? 0) + 1));
  return [...counts].map(([kind, count]) => `${kind} ${count}`).join(', ') || 'none';
};
const STEPS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'] as const;

/** Raises the first plain note of a bar in the middle of the piece by one step. */
function changeOneNote(xml: string) {
  const state = buildDocumentState(xml);
  const part = state.coreDocument!.score.parts[0]!;
  const staff = part.staves[0]!;
  for (const measure of staff.measures.slice(Math.floor(staff.measures.length / 2))) {
    for (const voice of measure.voices) {
      const event = voice.events.find((entry): entry is NoteEvent => entry.kind === 'note' && !entry.tieStart && !entry.isChord);
      if (!event) continue;
      const step = STEPS[(STEPS.indexOf(event.pitch.step as typeof STEPS[number]) + 1) % 7]!;
      const command: ScoreCommand = {
        type: 'changeNotePitch', coreEntityId: event.id, corePartId: part.id, measureNumber: event.measureNumber, staffIndex: event.staffIndex, voiceId: event.voiceId,
        timestampNum: event.timestampNum, timestampDen: event.timestampDen, step, alter: 0, octave: event.pitch.octave + (step === 'C' ? 1 : 0),
      };
      return applyDocumentCommands(state, [command]).xml;
    }
  }
  return null;
}

let total = 0;
for (const name of (names.length ? names : corpusNames) as string[]) {
  for (const suffix of ['', '.musescore']) {
    const xml = readFileSync(new URL(`../test/fixtures/page-corpus/${name}${suffix}.musicxml`, import.meta.url), 'utf8');
    const { lost, added } = compareMusic(xml, exportCoreToMusicXml(xml, importMusicXmlToCore(xml))) as { lost: Difference[]; added: Difference[] };
    total += lost.length + added.length;
    if (lost.length + added.length) console.log(`${name}${suffix}\n  lost:  ${kinds(lost)}\n  added: ${kinds(added)}`);
    const edited = changeOneNote(xml);
    if (!edited) console.log(`${name}${suffix}: no note to change`);
    else {
      const change = compareMusic(xml, edited) as { lost: Difference[]; added: Difference[] };
      // Every fact names its note, so the changed note itself accounts for facts of its own bar and beat.
      const own = change.lost.find((entry) => entry.kind === 'note')?.what.match(/^part \d+ bar \d+ @\S+ staff \d /)?.[0];
      const strangers = [...change.lost, ...change.added].filter((entry) => !own || !entry.what.startsWith(own));
      total += strangers.length;
      if (strangers.length) console.log(`${name}${suffix}\n  one note changed, also different: ${kinds(strangers)}`);
      if (all) strangers.forEach((entry) => console.log(`  ! ${entry.what}`));
    }
    if (all) [...lost.map((entry) => `  - ${entry.what}`), ...added.map((entry) => `  + ${entry.what}`)].forEach((line) => console.log(line));
  }
}
console.log(`${total} differences`);
process.exitCode = total ? 1 : 0;
