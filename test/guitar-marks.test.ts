import assert from 'node:assert/strict';
import test from 'node:test';
import { Midi } from '@tonejs/midi';

import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands';
import { parseInlineEntry } from '../src/score-input/inline-entry';
import { buildFallbackMidiFromMusicXml, sanitizeXmlForMidiExport } from '../lib/midi-export';

const chord = '<note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration><voice>1</voice><type>whole</type><notations><technical><up-bow/><fingering>2</fingering></technical></notations></note><note><chord/><pitch><step>G</step><octave>3</octave></pitch><duration>4</duration><voice>1</voice><type>whole</type></note>';
const note = '<note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration><voice>1</voice><type>whole</type></note>';
const score = (first: string, second = note, style = '') => `<?xml version="1.0"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Guitar</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>${first}</measure><measure number="2">${style}${second}</measure></part></score-partwise>`;
const at = { corePartId: 'part:P1', measureNumber: 1, staffIndex: 1, voiceId: 1, timestampNum: 0, timestampDen: 4 };
const typed = (kind: 'fingering' | 'staffText', text: string) => {
  const parsed = parseInlineEntry(kind, text, { anchor: at });
  assert.ok(parsed.ok, parsed.ok ? '' : parsed.message);
  return parsed.commands;
};

test('fingers replace the ones that stand there, chord notes get theirs from below, other marks stay', () => {
  const state = buildDocumentState(score(chord));
  const both = applyDocumentCommands(state, typed('fingering', '1,3'));
  const notes = both.xml.split('<note').slice(1);
  assert.match(notes.find((entry) => entry.includes('<step>G</step>'))!, /<fingering>1<\/fingering>/);
  assert.match(notes.find((entry) => entry.includes('<up-bow/>'))!, /<fingering>3<\/fingering>/);
  assert.equal(both.xml.match(/<fingering>/g)!.length, 2);
  const none = applyDocumentCommands({ ...state, ...both }, [{ type: 'addFingering', ...at, fingering: '' }]);
  assert.doesNotMatch(none.xml, /<fingering/);
  assert.match(none.xml, /<up-bow\/>/);
  assert.equal(parseInlineEntry('fingering', '1 <2', { anchor: at }).ok, false);
});

test('a capo is a text that raises the sound, is kept in the file, and comes back from it', () => {
  const state = buildDocumentState(score(note));
  const result = applyDocumentCommands(state, typed('staffText', 'Capo III'));
  assert.match(result.xml, /<staff-details><capo>3<\/capo><\/staff-details>/);
  assert.match(result.xml, /<words[^>]*>Capo III<\/words>/);
  assert.equal(buildDocumentState(result.xml).coreDocument!.score.parts[0]!.capo, 3);
  assert.deepEqual(new Midi(buildFallbackMidiFromMusicXml(result.xml).data).tracks.flatMap((track) => track.notes.map((entry) => entry.midi)), [63, 63]);
  assert.match(sanitizeXmlForMidiExport(result.xml).xml, /<transpose><chromatic>3<\/chromatic><\/transpose>/);
  const off = applyDocumentCommands({ ...state, ...result }, [{ type: 'setCapo', partId: 'part:P1', fret: 0 }]);
  assert.doesNotMatch(off.xml, /<capo>/);
  assert.deepEqual(typed('staffText', 'with capo').map((command) => command.type), ['addWords']);
});

test('an edit elsewhere keeps bars of slashes and beat repeats', () => {
  for (const style of ['<slash type="start" use-stems="yes"/>', '<beat-repeat type="start" slashes="1"/>']) {
    const state = buildDocumentState(score(note, note, `<attributes><measure-style>${style}</measure-style></attributes>`));
    const result = applyDocumentCommands(state, [{ type: 'addDynamic', dynamic: 'f', ...at }]);
    assert.ok(result.xml.includes(style), style);
  }
});
