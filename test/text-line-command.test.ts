import assert from 'node:assert/strict';
import test from 'node:test';
import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands.ts';
import type { ScoreCommand } from '../src/shared/schemas/score-command.ts';
import { TREBLE, scoreXml } from './support/entry-fixtures.ts';

const quarter = '<note><pitch><step>C</step><octave>5</octave></pitch><duration>4</duration><voice>1</voice><type>quarter</type></note>';
const bar = quarter.repeat(4);
const SCORE = scoreXml({ beats: 4, beatType: 4, measures: 3, parts: [{ ...TREBLE, content: { '1:1': bar, '2:1': bar, '3:1': bar } }] });
const line = { type: 'addTextLine', text: 'rit.', staffIndex: 1, startMeasureNumber: 1, startTimestampNum: 2, startTimestampDen: 4, stopMeasureNumber: 3, stopTimestampNum: 1, stopTimestampDen: 4 } as ScoreCommand;
const run = (xml: string, ...commands: ScoreCommand[]) => applyDocumentCommands(buildDocumentState(xml), commands);
const wordsOf = (state: ReturnType<typeof run>) => state.coreDocument!.score.parts[0]!.staves[0]!.measures[0]!.directions.find((direction) => direction.kind === 'words')!;
const remove = (state: ReturnType<typeof run>) => run(state.xml, { type: 'removeDirection', text: 'rit.', measureNumber: 1, directionId: wordsOf(run(state.xml)).id });

test('words with a dashed line are written before the line and come back from the file', () => {
  const state = run(SCORE, line);
  assert.match(state.xml.replace(/>\s+</g, '><'), /<words>rit\.<\/words>.*<dashes type="start" number="1"\/>.*<measure number="3".*<dashes type="stop" number="1"\/>/s);
  const again = run(state.xml, { ...line, text: 'cresc.', placement: 'below' } as ScoreCommand);
  assert.equal((again.xml.match(/<dashes /g) ?? []).length, 4);
  assert.match(again.xml, /<dashes type="start" number="2"\/>/);
});

test('the line goes with its words, also in a file that writes both in one direction', () => {
  assert.doesNotMatch(remove(run(SCORE, line)).xml, /dashes|rit\./);
  const together = SCORE.replace(quarter, `<direction placement="above"><direction-type><words>rit.</words></direction-type><direction-type><dashes type="start" number="1"/></direction-type></direction>${quarter}`)
    .replace(/<measure number="2"[^>]*>/, (open) => `${open}<direction><direction-type><dashes type="stop" number="1"/></direction-type></direction>`);
  assert.equal((run(together).xml.match(/<dashes /g) ?? []).length, 2);
  assert.doesNotMatch(remove(run(together)).xml, /dashes|rit\./);
});
