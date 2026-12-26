import assert from 'node:assert/strict';
import test from 'node:test';
import { Midi } from '@tonejs/midi';

import { resolvePlaybackSoundfontInstrument } from '../hooks/usePlayback.ts';
import { buildFallbackMidiFromMusicXml } from '../lib/midi-export.ts';
import { resolveInstrumentIdFromSound, resolveMidiInstrumentSound, SOUND_CHOICES, soundChoiceOf } from '../lib/midi-instruments.ts';
import { importMusicXmlToCore } from '../src/musicxml-adapter/import/import-musicxml.ts';
import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands.ts';
import type { ScoreCommand } from '../src/shared/schemas/score-command.ts';
import { CLARINET_BB, scoreXml, TREBLE } from './support/entry-fixtures.ts';

const NOTE = '<note><pitch><step>C</step><octave>5</octave></pitch><duration>16</duration><voice>1</voice><type>whole</type></note>';
const DUO = scoreXml({ beats: 4, beatType: 4, measures: 1, parts: [{ ...TREBLE, content: { '1:1': NOTE } }, { ...CLARINET_BB, content: { '1:1': NOTE } }] });

function run(xml: string, command: ScoreCommand) {
  const result = applyDocumentCommands(buildDocumentState(xml), [command]);
  return { ...result, document: importMusicXmlToCore(result.xml) };
}

const lastProgram = async (xml: string) => new Midi((await buildFallbackMidiFromMusicXml(xml)).data).tracks.at(-1)!.instrument.number;

test('every choice names a sound the file format knows and samples of its own', () => {
  for (const choice of SOUND_CHOICES) {
    assert.equal(soundChoiceOf(resolveInstrumentIdFromSound(choice.musicXml)), choice.id);
    assert.equal(resolveMidiInstrumentSound(choice.id).percussion, false);
  }
  assert.equal(new Set(SOUND_CHOICES.map((choice) => resolveMidiInstrumentSound(choice.id).soundfont)).size, SOUND_CHOICES.length);
});

test('a part plays with the chosen sound, in the app and in the MIDI file, and keeps its name', async () => {
  const partId = importMusicXmlToCore(DUO).score.parts[1]!.sourcePartId;
  for (const [soundId, soundfont, program] of [['violin', 'violin', 40], ['piano', 'acoustic_grand_piano', 0]] as const) {
    const chosen = run(DUO, { type: 'setPartSound', partId, soundId });
    const again = importMusicXmlToCore(chosen.xml);
    assert.deepEqual(again.score.parts.map((part) => part.soundId), [undefined, soundId]);
    assert.equal(again.score.parts[1]!.name, importMusicXmlToCore(DUO).score.parts[1]!.name);
    assert.equal(again.score.parts[1]!.chromaticTranspose, -2);
    assert.equal(resolvePlaybackSoundfontInstrument(again, partId), soundfont);
    assert.equal(await lastProgram(chosen.xml), program);
    assert.equal(run(chosen.xml, { type: 'setPartSound', partId, soundId }).xml, chosen.xml);

    const back = run(chosen.xml, { type: 'setPartSound', partId, soundId: null });
    assert.equal(importMusicXmlToCore(back.xml).score.parts[1]!.soundId, undefined);
    assert.equal(resolvePlaybackSoundfontInstrument(importMusicXmlToCore(back.xml), partId), 'clarinet');
    assert.equal(await lastProgram(back.xml), 71);
  }
});

test('the sound of its own is no choice, and an unknown part is refused', () => {
  const partId = importMusicXmlToCore(DUO).score.parts[1]!.sourcePartId;
  assert.equal(run(DUO, { type: 'setPartSound', partId, soundId: 'clarinet-bb' }).document.score.parts[1]!.soundId, undefined);
  assert.equal(run(DUO, { type: 'setPartSound', partId: 'P9', soundId: 'violin' }).diagnostics[0]!.code, 'parts_command_rejected');
});
