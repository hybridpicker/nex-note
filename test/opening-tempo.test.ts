import assert from 'node:assert/strict';
import test from 'node:test';
import { DOMParser, XMLSerializer } from '@xmldom/xmldom';
import { Midi } from '@tonejs/midi';
import { buildFallbackMidiFromMusicXml } from '../lib/midi-export.ts';
import { createDefaultNewScoreDraft, createNewScoreXml } from '../lib/new-score.ts';
import { importMusicXmlToCore } from '../src/musicxml-adapter/import/import-musicxml.ts';
import { openingTempo } from '../src/score-core/model/direction-source.ts';

Object.assign(globalThis, { DOMParser, XMLSerializer });

const score = (directions: string) => importMusicXmlToCore(`<score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Flute</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>${directions}<note><rest/><duration>4</duration><voice>1</voice><type>whole</type></note></measure></part></score-partwise>`);
const mark = (unit: string, count: number) => `<direction placement="above"><direction-type><metronome><beat-unit>${unit}</beat-unit><per-minute>${count}</per-minute></metronome></direction-type></direction>`;

test('the transport bar begins at the tempo of the score', () => {
  assert.equal(openingTempo(score(mark('quarter', 96))), 96);
  assert.equal(openingTempo(score(mark('eighth', 184))), 92);
  assert.equal(openingTempo(score('')), null);
  assert.equal(openingTempo(null), null);
});

test('a new score is played at its tempo, with or without a mark on the page', () => {
  for (const showMarking of [true, false]) {
    const draft = createDefaultNewScoreDraft();
    const document = importMusicXmlToCore(createNewScoreXml({ ...draft, instrumentIds: ['flute'], tempo: { ...draft.tempo, bpm: 88, showMarking } }));
    assert.equal(openingTempo(document), 88, `showMarking ${showMarking}`);
  }
});

test('WF196: the MIDI the app makes itself follows a tempo that is heard and not seen', () => {
  const tempos = (xml: string) => new Midi(buildFallbackMidiFromMusicXml(xml).data).header.tempos.map(({ ticks, bpm }) => [ticks, Math.round(bpm)]);
  const draft = createDefaultNewScoreDraft();
  for (const showMarking of [true, false]) {
    const xml = createNewScoreXml({ ...draft, instrumentIds: ['flute'], tempo: { ...draft.tempo, bpm: 60, beatUnit: 'quarter', showMarking } });
    assert.deepEqual(tempos(xml), [[0, 60]], `showMarking ${showMarking}`);
    // A word with a tempo of its own, later in the piece.
    const word = '<direction placement="above"><direction-type><words>Lento</words></direction-type><sound tempo="40"/></direction>';
    const later = tempos(xml.replace(/<measure number="3"[^>]*>/, (bar) => bar + word));
    assert.deepEqual(later.map(([, bpm]) => bpm), [60, 40]);
  }
});
