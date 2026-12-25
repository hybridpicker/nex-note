import test from 'node:test';
import assert from 'node:assert/strict';
import { Midi } from '@tonejs/midi';

import { buildFallbackMidiFromMusicXml, sanitizeXmlForMidiExport } from '../lib/midi-export.ts';
import { readLocalPlainOrders } from '../src/nex-note/intent/local-plain-orders.ts';
import { runAiCommandPipeline } from '../src/nex-note/pipeline/run-ai-command-pipeline.ts';
import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands.ts';
import { repairCommandBatch } from '../src/nex-note/repair/repair-command-batch.ts';

const ATTRIBUTES = '<attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>';
const note = (step: string, extra = '') => `<note><pitch><step>${step}</step><octave>4</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type>${extra}</note>`;
const slashes = note('B', '<stem>none</stem><notehead>slash</notehead>').repeat(4);
/** Two bars of melody, then four bars of rhythm slashes. */
const XML = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Guitar</part-name></score-part></part-list>
<part id="P1">${[note('C').repeat(4), note('D').repeat(4), slashes, slashes, slashes, slashes].map((bar, index) => `<measure number="${index + 1}">${index === 0 ? ATTRIBUTES : ''}${bar}</measure>`).join('')}</part></score-partwise>`;

const OWNER_WORDS = 'Die Slashes ab takt 3 sidn lautlose slashes deaktiviere den ton';
const ask = (message: string, xml = XML) => runAiCommandPipeline({ message, xml, provider: 'ollama' } as Parameters<typeof runAiCommandPipeline>[0]);
const run = (xml: string, commands: unknown[]) => {
  const { validCommands, droppedCommands } = repairCommandBatch(commands as never);
  assert.deepEqual(droppedCommands, []);
  return applyDocumentCommands(buildDocumentState(xml), validCommands).xml;
};
const events = (xml: string) => buildDocumentState(xml).coreDocument!.score.parts[0]!.staves[0]!.measures.flatMap((measure) => measure.voices.flatMap((voice) => voice.events));
const silentBars = (xml: string) => [...new Set(events(xml).filter((event) => event.silent).map((event) => event.measureNumber))];
const played = (xml: string) => new Midi(buildFallbackMidiFromMusicXml(sanitizeXmlForMidiExport(xml).xml).data).tracks.flatMap((track) => track.notes.map((entry) => entry.midi));

test('"the slashes from bar 3 are silent" keeps them written and takes away their sound', async () => {
  assert.equal(played(XML).length, 24);
  const result = await ask(OWNER_WORDS);
  assert.ok(!('error' in result));
  assert.equal(result.noChange, undefined);
  assert.equal(result.explanation, 'Slashes stumm geschaltet in Takt 3 bis 6.');
  assert.deepEqual(result.affectedMeasures, [3, 4, 5, 6]);
  assert.deepEqual(silentBars(result.xml), [3, 4, 5, 6]);
  assert.equal(events(result.xml).filter((event) => event.notehead === 'slash').length, 16);
  assert.deepEqual(played(result.xml), [60, 60, 60, 60, 62, 62, 62, 62]);

  const again = await ask('make the slashes in bars 3 to 4 audible again', result.xml);
  assert.ok(!('error' in again));
  assert.deepEqual(silentBars(again.xml), [5, 6]);
  assert.equal(played(again.xml).length, 16);
});

test('muting is understood in everyday words, and only for slashes', () => {
  const document = buildDocumentState(XML).coreDocument;
  const read = (message: string) => {
    const command = readLocalPlainOrders(message, document, 'de')?.commands?.[0] as { silent: boolean; startMeasureNumber?: number; endMeasureNumber?: number } | undefined;
    return command ? [command.silent, command.startMeasureNumber, command.endMeasureNumber] : null;
  };
  for (const message of [
    'Schalte die Slashes ab Takt 3 stumm', 'die Slashes ab Takt 3 nicht abspielen', 'Slashes ab Takt 3 ohne Ton', 'Die Slashes ab Takt 3 sind lautlos, deaktiviere den Ton',
    'mute the slashes from bar 3 on', "don't play the slashes from bar 3 on", 'turn off the sound of the slashes from bar 3 on',
  ]) assert.deepEqual(read(message), [true, 3, 6], message);
  assert.deepEqual(read('alle Slashes stumm'), [true, undefined, undefined]);
  for (const message of [
    'die Slashes ab Takt 3 sind nicht stumm', 'die Slashes ab Takt 3 stumm oder leiser', 'mute the guitar', 'die Slashes ab Takt 3 löschen', 'die Slashes ab Takt 3', 'kein Ton', 'die Slashes ab Takt 3 stumm außer Takt 5',
  ]) assert.equal(readLocalPlainOrders(message, document, 'de'), null, message);
  // Nothing to mute is said, not tried.
  assert.equal(readLocalPlainOrders('Slashes in Takt 1 stumm', document, 'de')?.explanation, 'Keine Slashes in Takt 1.');
});

test('silent notes stay silent through the file, and MuseScore gets them as cue notes for its MIDI only', () => {
  const muted = run(XML, [{ type: 'setNotesSilent', silent: true, notehead: 'slash', startMeasureNumber: 3 }]);
  assert.equal(muted.match(/<note dynamics="0">/g)?.length, 16);
  assert.doesNotMatch(muted, /<cue/);
  assert.deepEqual(silentBars(run(muted, [{ type: 'setTempo', bpm: 90 }])), [3, 4, 5, 6]);
  assert.equal(sanitizeXmlForMidiExport(muted).xml.match(/<note dynamics="0"><cue\/><pitch>/g)?.length, 16);
  assert.equal(run(muted, [{ type: 'setNotesSilent', silent: false }]).includes('dynamics="0"'), false);
});

test('without a notehead every note of the bars is meant, and a slash turned into a note sounds again', () => {
  const muted = run(XML, [{ type: 'setNotesSilent', silent: true, startMeasureNumber: 2, endMeasureNumber: 3 }]);
  assert.deepEqual(silentBars(muted), [2, 3]);
  const first = { measureNumber: 3, staffIndex: 1, voiceId: 1, timestampNum: 0, timestampDen: 4 };
  const plain = events(run(muted, [{ type: 'setNoteStyle', ...first }])).filter((event) => event.measureNumber === 3);
  assert.deepEqual(plain.map((event) => Boolean(event.silent)), [false, true, true, true]);
});
