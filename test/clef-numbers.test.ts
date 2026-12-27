import assert from 'node:assert/strict';
import test from 'node:test';

import { translateMessage } from '../lib/message-texts.ts';
import { exportCoreToMusicXml } from '../src/musicxml-adapter/export/export-core-to-musicxml.ts';
import { importMusicXmlToCore } from '../src/musicxml-adapter/import/import-musicxml.ts';
import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands.ts';
import { applyLegacyXmlScoreCommands } from '../src/score-core/commands/legacy-xml-executor.ts';
import { parseClefText, parseInlineEntry } from '../src/score-input/inline-entry.ts';
import { resolveClefAtMeasure } from '../src/score-input/staff-pitch.ts';
import type { ScoreCommand } from '../src/shared/schemas/score-command.ts';

const xmlOf = (clef: string) => `<?xml version="1.0"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>A</part-name></score-part></part-list><part id="P1">${[1, 2].map((bar) => `<measure number="${bar}">${bar === 1 ? `<attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef>${clef}</clef></attributes>` : ''}${['C', 'D', 'E', 'F'].map((step) => `<note><pitch><step>${step}</step><octave>4</octave></pitch><duration>1</duration><type>quarter</type></note>`).join('')}</measure>`).join('')}</part></score-partwise>`;
const TREBLE_8 = '<sign>G</sign><line>2</line><clef-octave-change>-1</clef-octave-change>';
const TREBLE = '<sign>G</sign><line>2</line>';
const written = (xml: string) => [...xml.matchAll(/<clef\b[^>]*>([\s\S]*?)<\/clef>/g)].map(([, clef]) => clef!.replace(/<[^>]*>|\s+/g, ' ').trim().replace(/ +/g, ' '));
const apply = (xml: string, ...commands: ScoreCommand[]) => applyDocumentCommands(buildDocumentState(xml), commands);

test('WF36: the clefs of MuseScore are typed by name and number', () => {
  const name = (text: string) => { const clef = parseClefText(text); return clef && `${clef.sign}${clef.line} ${clef.octaveChange ?? 0} ${clef.name}`; };
  assert.equal(name('treble 8va'), 'G2 1 Treble clef 8va alta');
  assert.equal(name('Treble 15ma'), 'G2 2 Treble clef 15ma alta');
  assert.equal(name('g8vb'), 'G2 -1 Treble clef 8va bassa');
  assert.equal(name('8vb'), 'G2 -1 Treble clef 8va bassa');
  assert.equal(name('treble 15ma bassa'), 'G2 -2 Treble clef 15ma bassa');
  assert.equal(name('bass 8va'), 'F4 1 Bass clef 8va alta');
  assert.equal(name('bass 8vb'), 'F4 -1 Bass clef 8va bassa');
  assert.equal(name('alto'), 'C3 0 Alto clef');
  assert.equal(name('c4'), 'C4 0 Tenor clef');
  assert.equal(name('soprano'), 'C1 0 Soprano clef');
  assert.equal(name('f3'), 'F3 0 Baritone clef (F clef)');
  for (const text of ['', 'x', '9', 'treble 8xx', 'drums']) assert.equal(parseClefText(text), null, text);
  assert.equal(translateMessage('de', 'Treble clef 8va alta from bar 3'), 'Violinschlüssel 8va alta ab Takt 3');
});

test('WF36: a clef with a number is written, read back and sounds an octave away', () => {
  const entry = parseInlineEntry('clef', 'treble 15ma', { anchor: { measureNumber: 2, staffIndex: 1, voiceId: 1, timestampNum: 0, timestampDen: 1 } });
  assert.ok(entry.ok);
  const { xml } = apply(xmlOf(TREBLE), ...entry.commands);
  assert.deepEqual(written(xml), ['G 2', 'G 2 2']);
  const again = importMusicXmlToCore(xml);
  assert.equal(resolveClefAtMeasure(again, 2, 1).octaveChange, 2);
  assert.deepEqual(written(exportCoreToMusicXml(xml, again)), ['G 2', 'G 2 2']);
  // Inside the bar as well.
  const inside = apply(xmlOf(TREBLE), { type: 'setClef', sign: 'F', line: 4, octaveChange: 1, measureNumber: 1, timestampNum: 1, timestampDen: 2 });
  assert.deepEqual(written(inside.xml), ['G 2', 'F 4 1']);
});

test('WF36: another clef takes the 8 of the one before it away', () => {
  const command: ScoreCommand = { type: 'setClef', sign: 'F', line: 4, measureNumber: 1 };
  assert.deepEqual(written(apply(xmlOf(TREBLE_8), command).xml), ['F 4']);
  assert.deepEqual(written(applyLegacyXmlScoreCommands(xmlOf(TREBLE_8), [command])), ['F 4']);
  assert.deepEqual(written(applyLegacyXmlScoreCommands(xmlOf(TREBLE), [{ ...command, octaveChange: -1 }])), ['F 4 -1']);
});

test('WF36: the signs of a drum staff and a tablature stay, as in MuseScore', () => {
  for (const sign of ['<sign>percussion</sign>', '<sign>TAB</sign><line>5</line>']) {
    const before = written(xmlOf(sign));
    assert.deepEqual(written(apply(xmlOf(sign), { type: 'setClef', sign: 'G', line: 2, measureNumber: 1 }).xml), before);
    assert.deepEqual(written(apply(xmlOf(sign), { type: 'setClef', sign: 'G', line: 2, measureNumber: 2 }).xml), before);
  }
});
