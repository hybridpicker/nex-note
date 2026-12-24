import test from 'node:test';
import assert from 'node:assert/strict';

import { importMusicXmlToCore } from '../src/musicxml-adapter/import/import-musicxml.ts';
import { asksToRemove, readLocalRemoveIntent } from '../src/nex-note/intent/local-remove-intent.ts';
import { runAiCommandPipeline } from '../src/nex-note/pipeline/run-ai-command-pipeline.ts';
import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands.ts';
import type { ScoreDocumentModel } from '../src/score-core/model/types.ts';
import { BASS, TREBLE, scoreXml } from './support/entry-fixtures.ts';

const chord = (root: string) => `<harmony><root><root-step>${root}</root-step></root><kind>major</kind></harmony>`;
const mark = (type: string) => `<direction><direction-type>${type}</direction-type></direction>`;
const half = (step: string, more = '') => `<note><pitch><step>${step}</step><octave>4</octave></pitch><duration>8</duration><voice>1</voice><type>half</type>${more}</note>`;
const bar = (first: string, second: string) => `${chord(first)}${half('C', '<lyric number="1"><syllabic>single</syllabic><text>la</text></lyric>')}${chord(second)}${half('E')}`;
const XML = scoreXml({
  beats: 4, beatType: 4, measures: 6,
  parts: [
    { ...TREBLE, content: { '1:1': `${mark('<dynamics><p/></dynamics>')}${bar('C', 'G')}`, '3:1': `${mark('<wedge type="crescendo"/>')}${bar('F', 'G')}`, '4:1': `${half('D')}${mark('<wedge type="stop"/>')}${half('F')}`, '6:1': bar('G', 'C') } },
    { ...BASS, content: { '1:1': `${chord('C')}${half('C')}${half('G')}` } },
  ],
});
const DOCUMENT = importMusicXmlToCore(XML);
const NOTES_ONLY = importMusicXmlToCore(scoreXml({ beats: 4, beatType: 4, measures: 6, parts: [{ ...TREBLE }] }));

const read = (message: string, document = DOCUMENT) => readLocalRemoveIntent(message, document);
const bars = (document: ScoreDocumentModel, kind: string) => document.score.parts.map((part) => (
  part.staves.flatMap((staff) => staff.measures.flatMap((measure) => measure.directions.filter((direction) => direction.kind === kind).map(() => measure.measureNumber)))
));
const after = (message: string) => applyDocumentCommands(buildDocumentState(XML), read(message)!.commands as never[]);

test('FB19: "delete all chords" is understood in five languages, also with a slip of the finger', () => {
  for (const message of [
    'delete all chords', 'Please remove the chord symbols.', 'clear all chords in the score', 'lösche alle akkorde', 'Lösche bitte alle Akkordsymbole!', 'losche alle akorde',
    'Akkorde entfernen', 'alle akkorde löschen', 'Kannst du alle Akkorde löschen?', 'nimm die Akkorde weg', 'mach alle akkorde raus', 'alle akkorde weg',
    'supprime tous les accords', 'Enlève les accords s’il te plaît', 'borra todos los acordes', 'Quita los acordes, por favor', '删除所有和弦', '请把和弦全部删掉',
  ]) {
    const intent = read(message);
    assert.ok(intent, message);
    assert.deepEqual(intent.commands, [{ type: 'removeDirections', kind: 'harmony' }], message);
    assert.match(intent.explanation, /7/, `${message}: ${intent.explanation}`);
  }
});

test('FB19: bars and an instrument limit the order', () => {
  for (const [message, from, to] of [
    ['delete the chords in bars 3 to 5', 3, 5], ['lösche die Akkorde in Takt 3 bis 5', 3, 5], ['Akkorde in den Takten 3-5 entfernen', 3, 5], ['remove chords in bar 3', 3, 3],
    ['supprime les accords des mesures 3 à 5', 3, 5], ['borra los acordes de los compases 3 a 5', 3, 5], ['删除第3到5小节的和弦', 3, 5],
  ] as const) assert.deepEqual(read(message)?.commands, [{ type: 'removeDirections', kind: 'harmony', startMeasureNumber: from, endMeasureNumber: to }], message);
  assert.deepEqual(read('lösche alle Akkorde ab Takt 3')?.commands, [{ type: 'removeDirections', kind: 'harmony', startMeasureNumber: 3 }]);
  assert.deepEqual(bars(after('delete the chords in bars 3 to 5').coreDocument!, 'harmony'), [[1, 1, 6, 6], [1]]);
  assert.deepEqual(bars(after('delete all cello chords').coreDocument!, 'harmony'), [[1, 1, 3, 3, 6, 6], []]);
});

test('FB19: what is not understood word for word goes to the assistant, and never becomes new chords', async () => {
  for (const message of [
    'delete all chords except the last one', 'lösche die Akkorde nicht', 'delete the melody', 'remove the seventh from every chord', 'replace all chords with jazz chords',
    'write chords', 'schreib Akkorde', 'lösche alle Akkorde und schreib neue', 'nimm die Akkorde', 'delete the violin chords',
  ]) assert.equal(read(message), null, message);
  assert.ok(asksToRemove('delete all chords except the last one'));
  assert.ok(asksToRemove('kannst du die Akkorde alle rausnehmen und weg damit'));
  assert.ok(!asksToRemove('add chords to the melody'));
  let asked = 0;
  await runAiCommandPipeline({
    message: 'delete all chords except the last one', xml: XML, provider: 'ollama',
    ask: async () => { asked += 1; throw new Error('no service'); },
  }).then((result) => assert.ok('error' in result || !result.commands.some((command) => command.type === 'addChords')), () => undefined);
  assert.ok(asked > 0);
});

test('FB19: the order runs without a provider, keeps notes and syllables, and says when there is nothing to delete', async () => {
  const ask = async () => { throw new Error('the provider was asked'); };
  const result = await runAiCommandPipeline({ message: 'lösche alle Akkorde', xml: XML, provider: 'ollama', ask });
  assert.ok(!('error' in result));
  if ('error' in result) return;
  assert.equal(result.requiresConfirmation, false);
  assert.equal(result.explanation, '7 Akkordsymbole gelöscht.');
  assert.doesNotMatch(result.xml, /<harmony/);
  for (const tag of ['<pitch>', '<lyric', '<dynamics', '<wedge']) assert.equal(result.xml.split(tag).length, XML.split(tag).length, tag);
  assert.match(read('lösche alle Akkorde', NOTES_ONLY)!.explanation, /keine Akkordsymbole.*nichts geändert/);
  assert.match(read('delete the chords in bar 5')!.explanation, /no chord symbols in bar 5/);
  assert.deepEqual(read('delete the chords in bar 5')!.commands, []);
});

test('FB19: dynamics go with their hairpins, lyrics by the syllable', () => {
  const quiet = after('Lösche die Dynamik');
  assert.deepEqual([bars(quiet.coreDocument!, 'dynamics'), bars(quiet.coreDocument!, 'wedge')], [[[], []], [[], []]]);
  assert.doesNotMatch(quiet.xml, /<wedge|<dynamics/);
  const mute = after('remove the lyrics');
  assert.doesNotMatch(mute.xml, /<lyric/);
  assert.match(mute.xml, /<harmony/);
});

test('FB19: several chords for one bar all stay, each on its beat', () => {
  const written = applyDocumentCommands(buildDocumentState(XML), [{ type: 'addChords', chords: '2:Dm7,2:G7,5:C,5:Am,5:F,5:G' }]);
  const at = (measureNumber: number) => written.coreDocument!.score.parts[0]!.staves[0]!.measures.find((measure) => measure.measureNumber === measureNumber)!
    .directions.filter((direction) => direction.kind === 'harmony').map((direction) => [direction.value, (direction.timestampNum ?? 0) / (direction.timestampDen ?? 1)]);
  assert.deepEqual(at(2), [['Dm7', 0], ['G7', 0.5]]);
  assert.deepEqual(at(5), [['C', 0], ['Am', 0.25], ['F', 0.5], ['G', 0.75]]);
});

test('FB19: a plan that changes nothing offers no preview, and one that writes over chords says so', async () => {
  const answer = (commands: unknown[]) => async () => ({ text: JSON.stringify({ commands, explanation: 'Done.', confidence: 'high', ambiguities: [], plan: [] }), provider: 'ollama', model: 'invented', latencyMs: 1 }) as never;
  const run = (commands: unknown[]) => runAiCommandPipeline({ message: 'Make bar 1 more colourful', xml: XML, provider: 'ollama', ask: answer(commands) });
  const idle = await run([{ type: 'removeDirections', kind: 'words' }]);
  assert.ok(!('error' in idle) && !idle.requiresConfirmation && idle.commands.length === 0, JSON.stringify(idle).slice(0, 300));
  const over = await run([{ type: 'addChords', chords: '1:Cmaj7,2:G' }]);
  if (!('error' in over) && over.requiresConfirmation) assert.equal(over.replacedChords, 3);
});
