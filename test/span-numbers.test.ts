import assert from 'node:assert/strict';
import test from 'node:test';
import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands.ts';
import { TREBLE, scoreXml } from './support/entry-fixtures.ts';

const quarter = (step: string) => `<note><pitch><step>${step}</step><octave>5</octave></pitch><duration>4</duration><voice>1</voice><type>quarter</type></note>`;

test('the fortieth hairpin and slur still have a number the file format knows, and their own ends', () => {
  const bars = 40;
  const xml = scoreXml({ beats: 4, beatType: 4, measures: bars, parts: [{ ...TREBLE, content: Object.fromEntries(Array.from({ length: bars }, (_, bar) => [`${bar + 1}:1`, ['C', 'D', 'E', 'F'].map(quarter).join('')])) }] });
  const at = (measureNumber: number, timestampNum: number) => ({ measureNumber, staffIndex: 1, voiceId: 1, timestampNum, timestampDen: 4 });
  let state = buildDocumentState(xml);
  // One slur over everything, and one in each bar under it.
  state = applyDocumentCommands(state, [{ type: 'toggleSlur', ...at(1, 0), stopLocator: at(bars, 3) }]);
  for (let bar = 1; bar <= bars; bar += 1) {
    state = applyDocumentCommands(state, [
      { type: 'toggleSlur', ...at(bar, 1), stopLocator: at(bar, 2) },
      { type: 'addWedge', kind: 'crescendo', staffIndex: 1, startMeasureNumber: bar, startTimestampNum: 0, startTimestampDen: 4, stopMeasureNumber: bar, stopTimestampNum: 3, stopTimestampDen: 4 },
    ]);
  }
  const numbers = [...state.xml.matchAll(/<(slur|wedge)\b[^>]*number="(\d+)"/g)].map((match) => Number(match[2]));
  assert.equal(numbers.length, 2 * (bars + 1) + 2 * bars);
  assert.ok(Math.max(...numbers) <= 16, `highest ${Math.max(...numbers)}`);
  const reread = buildDocumentState(state.xml).coreDocument!;
  const places = new Map(reread.score.parts[0]!.staves[0]!.measures.flatMap((measure) => measure.voices[0]!.events).map((event) => [event.id, `${event.measureNumber}:${event.timestampNum / event.timestampDen}`]));
  const spans = reread.slurs.map((slur) => `${places.get(slur.startEventId!)}-${places.get(slur.stopEventId!)}`).sort();
  assert.deepEqual(spans, ['1:0-40:0.75', ...Array.from({ length: bars }, (_, bar) => `${bar + 1}:0.25-${bar + 1}:0.5`)].sort());
});
