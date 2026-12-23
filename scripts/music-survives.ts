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

type Difference = { kind: string; what: string };
const STEPS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'] as const;

/** Raises the first plain note of a bar in the middle of the piece by one step. */
export function changeOneNote(xml: string) {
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

/** What opening and saving loses or adds, and what else is different after one note has changed. */
export function surveyMusic(xml: string) {
  const { lost, added } = compareMusic(xml, exportCoreToMusicXml(xml, importMusicXmlToCore(xml))) as { lost: Difference[]; added: Difference[] };
  const edited = changeOneNote(xml);
  if (!edited) throw new Error('no note to change');
  const change = compareMusic(xml, edited) as { lost: Difference[]; added: Difference[] };
  // Every fact names its note, so the changed note itself accounts for facts of its own bar and beat.
  const own = change.lost.find((entry) => entry.kind === 'note')?.what.match(/^part \d+ bar \d+ @\S+ staff \d /)?.[0];
  return { lost, added, strangers: [...change.lost, ...change.added].filter((entry) => !own || !entry.what.startsWith(own)) };
}

if (process.argv[1]?.endsWith('music-survives.ts')) {
  Object.assign(globalThis, { DOMParser, XMLSerializer });
  const args = process.argv.slice(2);
  const names = args.filter((arg) => !arg.startsWith('--'));
  const kinds = (list: Difference[]) => {
    const counts = new Map<string, number>();
    list.forEach(({ kind }) => counts.set(kind, (counts.get(kind) ?? 0) + 1));
    return [...counts].map(([kind, count]) => `${kind} ${count}`).join(', ') || 'none';
  };
  let total = 0;
  for (const name of (names.length ? names : corpusNames) as string[]) {
    for (const suffix of ['', '.musescore']) {
      const { lost, added, strangers } = surveyMusic(readFileSync(new URL(`../test/fixtures/page-corpus/${name}${suffix}.musicxml`, import.meta.url), 'utf8'));
      const sum = lost.length + added.length + strangers.length;
      total += sum;
      if (!sum) continue;
      console.log(`${name}${suffix}\n  lost:  ${kinds(lost)}\n  added: ${kinds(added)}\n  also different after one changed note: ${kinds(strangers)}`);
      if (args.includes('--all')) [...lost.map((entry) => `  - ${entry.what}`), ...added.map((entry) => `  + ${entry.what}`), ...strangers.map((entry) => `  ! ${entry.what}`)].forEach((line) => console.log(line));
    }
  }
  console.log(`${total} differences`);
  process.exitCode = total ? 1 : 0;
}
