import assert from 'node:assert/strict';
import test from 'node:test';
import { onOneLine } from '../src/render-bridge/osmd/page-touch-up.ts';
import { keepChordSymbolsApart, widthForChordSymbols } from '../src/render-bridge/osmd/engraver-patches.ts';

const box = (left: number, right: number, top: number, bottom: number) => ({ left, right, top, bottom });
const mark = box(100, 150, 10, 30);
const word = box(105, 185, 40, 60);

test('the tempo number goes behind its word, on the line of the word', () => {
  assert.deepEqual(onOneLine(mark, word, [], 10), { mark: { dx: 91, dy: 30 }, word: { dx: 0, dy: 0 } });
});

test('where a slur or a note is in the way, both stand on the line above', () => {
  assert.deepEqual(onOneLine(mark, word, [box(200, 210, 50, 80)], 10), { mark: { dx: 91, dy: 0 }, word: { dx: 0, dy: -30 } });
  assert.equal(onOneLine(mark, word, [box(200, 210, 0, 80)], 10), null);
});

/** A bar of 4/4 as the engraver holds it: chord symbols at a time, over a note at `noteX` or between the notes. */
function bar(chords: { at: number; x: number; width: number; noteX?: number }[]) {
  const staffEntries = chords.map(({ at, x, width, noteX }) => ({
    relInMeasureTimestamp: { RealValue: at },
    graphicalVoiceEntries: noteX === undefined ? [] : [{}],
    PositionAndShape: { RelativePosition: { x: noteX ?? 0 } },
    graphicalChordContainers: [{ PositionAndShape: { RelativePosition: { x } }, GraphicalLabel: { PositionAndShape: { RelativePosition: { x: 0 }, Size: { width } } } }],
  }));
  return { parentSourceMeasure: { Duration: { RealValue: 1 } }, staffEntries } as never;
}
const positions = (measure: never) => (measure as { staffEntries: { graphicalChordContainers: { PositionAndShape: { RelativePosition: { x: number } } }[] }[] }).staffEntries
  .map((entry) => entry.graphicalChordContainers[0]!.PositionAndShape.RelativePosition.x);

test('a chord symbol between two notes keeps its distance to the one before it', () => {
  const narrow = bar([{ at: 0, x: 0, width: 4, noteX: 3 }, { at: 0.5, x: 5, width: 3 }, { at: 0.75, x: 9, width: 3 }]);
  keepChordSymbolsApart(narrow, 1);
  assert.deepEqual(positions(narrow), [0, 8, 12]);
  const wide = bar([{ at: 0, x: 0, width: 4, noteX: 3 }, { at: 0.5, x: 20, width: 3 }]);
  keepChordSymbolsApart(wide, 1);
  assert.deepEqual(positions(wide), [0, 20]);
});

test('a bar is wide enough for the chord symbols between its notes, and others are left alone', () => {
  assert.equal(widthForChordSymbols(bar([{ at: 0, x: 0, width: 4, noteX: 3 }, { at: 0.5, x: 0, width: 3 }, { at: 0.75, x: 0, width: 3 }]), 1), 16);
  assert.equal(widthForChordSymbols(bar([{ at: 0, x: 0, width: 4, noteX: 3 }, { at: 0.5, x: 0, width: 3, noteX: 9 }]), 1), 0);
});
