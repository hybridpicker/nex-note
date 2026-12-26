import assert from 'node:assert/strict';
import test from 'node:test';

import { INSTRUMENT_NAMES, instrumentAbbreviation, instrumentName } from '../lib/instrument-names.ts';
import { SUPPORTED_LOCALES, type Locale } from '../lib/locales.ts';
import { resolveMidiInstrumentSound, resolvePartInstrumentId, resolvePartSoundId } from '../lib/midi-instruments.ts';
import { createDefaultNewScoreDraft, createNewScoreXml, INSTRUMENT_DEFINITIONS } from '../lib/new-score.ts';
import { exportCoreToMusicXml } from '../src/musicxml-adapter/export/export-core-to-musicxml.ts';
import { importMusicXmlToCore } from '../src/musicxml-adapter/import/import-musicxml.ts';
import type { ValidatedScoreCommand } from '../src/shared/schemas/score-command.ts';
import { applyCoreCommands } from '../src/score-core/commands/core-command-executor.ts';

const scoreOf = (instrumentIds: string[], locale: Locale) => createNewScoreXml({ ...createDefaultNewScoreDraft(), measureCount: 1, instrumentIds }, locale);
/** What a part is taken for: its instrument, what it sounds like, and what it plays from what is written. */
const identity = (xml: string) => {
  const { parts } = importMusicXmlToCore(xml).score;
  return parts.map((part) => ({
    instrument: resolvePartInstrumentId(part, { siblings: parts }),
    sound: resolveMidiInstrumentSound(resolvePartSoundId(part, { siblings: parts })).soundfont,
    chosen: part.soundId,
    transposition: [part.chromaticTranspose, part.diatonicTranspose, part.transposeOctaveChange],
    drums: Boolean(part.drums),
    staves: part.staves.length,
  }));
};

test('WF31: every instrument has a name and an abbreviation in every language', () => {
  for (const definition of INSTRUMENT_DEFINITIONS) {
    assert.equal(instrumentName(definition.id, 'en'), definition.name);
    for (const locale of SUPPORTED_LOCALES) {
      assert.ok(instrumentName(definition.id, locale), `${definition.id} ${locale}`);
      assert.ok(instrumentAbbreviation(definition.id, locale), `${definition.id} ${locale}`);
    }
  }
});

test('WF31: a part named in any language stays the same instrument, alone and in a file that was saved', () => {
  for (const { id } of INSTRUMENT_DEFINITIONS) {
    const english = identity(scoreOf([id], 'en'));
    assert.equal(english[0]!.instrument, id);
    for (const locale of SUPPORTED_LOCALES) {
      const xml = scoreOf([id], locale);
      const core = importMusicXmlToCore(xml);
      assert.equal(core.score.parts[0]!.name, instrumentName(id, locale));
      // The instruments of a drum part are its drums.
      if (id !== 'drum-set') assert.equal(core.score.parts[0]!.instrumentName, instrumentName(id, locale));
      assert.deepEqual(identity(xml), english, `${id} in ${locale}`);
      assert.deepEqual(identity(exportCoreToMusicXml(xml, core)), english, `${id} in ${locale}, saved`);
    }
  }
});

test('WF31: the same among other parts, where "Alto" and "Bass" stand for two instruments', () => {
  const groups = [['soprano', 'alto', 'tenor', 'bass'], ['violin', 'violin', 'viola', 'cello', 'double-bass'], ['violin', 'viola', 'soprano', 'alto', 'tenor', 'bass', 'cello'],
    ['flute', 'oboe', 'clarinet-bb', 'horn-f', 'bassoon'], ['trumpet-bb', 'trombone', 'tuba', 'sax-alto-eb'], ['piano', 'electric-guitar', 'electric-bass', 'drum-set']];
  for (const ids of groups) {
    const english = identity(scoreOf(ids, 'en'));
    assert.deepEqual(english.map((part) => part.instrument), ids);
    for (const locale of SUPPORTED_LOCALES) assert.deepEqual(identity(scoreOf(ids, locale)), english, `${ids} in ${locale}`);
  }
});

test('WF31: MuseScore names without a key stand for the same instruments', () => {
  for (const [id, names] of Object.entries(INSTRUMENT_NAMES)) {
    for (const name of 'also' in names ? names.also : []) {
      const xml = scoreOf([id], 'en').replaceAll(`>${names.en[0]}<`, `>${name}<`);
      assert.deepEqual(identity(xml), identity(scoreOf([id], 'en')), name);
    }
  }
});

test('WF31: added and exchanged instruments are named in the language of the command', () => {
  const xml = scoreOf(['violin'], 'de');
  const added = applyCoreCommands(importMusicXmlToCore(xml), [{ type: 'arrangeParts', parts: [{ partId: 'P1', instrumentId: 'viola' }, { instrumentId: 'clarinet-bb' }], language: 'fr' }] as ValidatedScoreCommand[]);
  assert.deepEqual(added.score.parts.map((part) => [part.name, part.instrumentName, part.abbreviation]), [['Alto', 'Alto', 'Alt.'], ['Clarinette en si♭', 'Clarinette en si♭', 'Clar.']]);
  assert.equal(added.score.parts[1]!.chromaticTranspose, -2);
  assert.deepEqual(identity(exportCoreToMusicXml(xml, added)).map((part) => part.instrument), ['viola', 'clarinet-bb']);
});
