import test from 'node:test';
import assert from 'node:assert/strict';

import { importMusicXmlToCore } from '../src/musicxml-adapter/import/import-musicxml.ts';
import { readLocalTransposeIntent } from '../src/nex-note/intent/local-transpose-intent.ts';
import { runAiCommandPipeline } from '../src/nex-note/pipeline/run-ai-command-pipeline.ts';
import { applyDocumentCommands } from '../src/score-core/commands/apply-document-commands.ts';
import { deriveInverseCommands } from '../src/score-core/history/derive-inverse-commands.ts';

const note = (step: string, octave: number, more = '', tab = '') => `<note><pitch><step>${step}</step>${more}<octave>${octave}</octave></pitch><duration>4</duration><voice>1</voice><type>whole</type>${tab}</note>`;
const scoreXml = (first: string, second = '', fifths = 0) => `<?xml version="1.0"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Invented</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>1</divisions><key><fifths>${fifths}</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>${first}</measure><measure number="2">${second || note('G', 4)}</measure></part></score-partwise>`;
const C_MAJOR = importMusicXmlToCore(scoreXml(note('C', 5)));

const read = (message: string, document = C_MAJOR, locale?: 'de' | 'en') => {
  const intent = readLocalTransposeIntent(message, document, locale);
  if (!intent) return null;
  const commands = intent.commands as Array<{ type: string; fifths?: number; semitones?: number }>;
  return [commands.find((command) => command.type === 'setKey')?.fifths, commands.find((command) => command.semitones)?.semitones];
};

test('FB6: a key or an interval is understood without the assistant', () => {
  for (const [message, expected] of [
    ['Transpose in Bb', [-2, -2]], ['transpose to B flat major', [-2, -2]], ['Please transpose the whole score up to Bb.', [-2, 10]],
    ['Transpose to C minor', [-3, 3]], ['transpose to F#', [6, 6]], ['Transpose to B', [5, -1]],
    ['transpose up a whole step', [2, 2]], ['Transpose down 3 semitones', [3, -3]], ['transpose it up a minor third', [-3, 3]],
    ['Transponiere nach B', [-2, -2]], ['Transponiere das Stück nach H-Dur', [5, -1]], ['Bitte transponiere nach Es-Dur', [-3, 3]],
    ['Transponiere nach As', [-4, -4]], ['Transponiere um zwei Halbtöne nach oben', [2, 2]], ['alles eine Oktave tiefer transponieren', [0, -12]],
    ['Kannst du das Stück einen Ganzton höher transponieren?', [2, 2]], ['Transposer en si bémol majeur', [-2, -2]], ['transponer a re mayor', [2, 2]],
  ] as const) assert.deepEqual(read(message), expected, message);
});

test('FB6: what is not understood word for word is left to the assistant', () => {
  for (const message of [
    'Transpose the melody to Bb', 'Transpose bars 3 to 5 up a tone', 'Transpose to something brighter', 'transpose to Bb and add a bass line',
    'Write a transposed copy', 'Transpose', 'Transponiere die linke Hand eine Oktave tiefer', 'transpose 2 semitones', 'arrange in Bb',
  ]) assert.equal(read(message), null, message);
});

test('FB6: the answer names both keys, and a score in the key already stays', () => {
  assert.match(readLocalTransposeIntent('Transponiere nach B', C_MAJOR)!.explanation, /von C-Dur nach B-Dur transponiert: 2 Halbtöne nach unten/);
  assert.match(readLocalTransposeIntent('Transpose in Bb', C_MAJOR, 'de')!.explanation, /from C major to Bb major: 2 semitones down/);
  const same = readLocalTransposeIntent('Transpose to C', C_MAJOR)!;
  assert.deepEqual(same.commands, []);
});

test('FB6: transposing runs without any provider and changes notes and key', async () => {
  const xml = scoreXml(note('C', 5));
  const result = await runAiCommandPipeline({
    message: 'Transpose in Bb', xml, provider: 'ollama',
    ask: async () => { throw new Error('the provider was asked'); },
  });
  assert.ok(!('error' in result), JSON.stringify(result).slice(0, 200));
  if ('error' in result) return;
  assert.equal(result.requiresConfirmation, false);
  assert.match(result.xml, /<fifths>-2<\/fifths>/);
  assert.match(result.xml, /<step>B<\/step>\s*<alter>-1<\/alter>\s*<octave>4<\/octave>/);
});

test('FB6: the frets move with the notes; a note off the neck stops the order before it changes anything; drums stay', () => {
  const fret = (string: number, value: number) => `<notations><technical><string>${string}</string><fret>${value}</fret></technical></notations>`;
  const guitar = (first: string) => `<?xml version="1.0"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Guitar</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>TAB</sign><line>5</line></clef><staff-details><staff-lines>6</staff-lines></staff-details></attributes>${first}</measure></part></score-partwise>`;
  const tab = (xml: string) => importMusicXmlToCore(xml).score.parts[0]!.staves[0]!.measures[0]!.voices.flatMap((voice) => voice.events)
    .flatMap((event) => (event.kind === 'note' ? [`${event.pitch.step}${event.pitch.octave} ${event.guitar?.string}/${event.guitar?.fret}`] : []));
  const before = guitar(note('A', 3, '', fret(3, 2)));
  const run = (xml: string, semitones: number) => applyDocumentCommands({ xml, coreDocument: importMusicXmlToCore(xml) }, [{ type: 'transposeDocumentChromatic', semitones }]);
  assert.deepEqual(tab(before), ['A3 3/2']);
  assert.deepEqual(tab(run(before, -2).xml), ['G3 3/0']);
  const low = run(guitar(note('E', 2, '', fret(6, 0))), -2);
  assert.deepEqual(tab(low.xml), ['E2 6/0']);
  assert.ok(low.diagnostics.some((entry) => entry.code === 'transpose_command_rejected'));
  // Another string can come out of the way back: Undo restores the stored score instead.
  assert.equal(deriveInverseCommands(importMusicXmlToCore(before), [{ type: 'transposeDocumentChromatic', semitones: -2 }]).inverseCommands.length, 0);
  assert.equal(deriveInverseCommands(C_MAJOR, [{ type: 'transposeDocumentChromatic', semitones: -2 }]).inverseCommands.length, 1);

  const drums = scoreXml('<note><unpitched><display-step>F</display-step><display-octave>4</display-octave></unpitched><duration>4</duration><voice>1</voice><type>whole</type></note>');
  const beat = (xml: string) => importMusicXmlToCore(xml).score.parts[0]!.staves[0]!.measures[0]!.voices[0]!.events[0];
  assert.deepEqual(beat(run(drums, 2).xml), beat(drums));
});
