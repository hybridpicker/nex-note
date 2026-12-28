import assert from 'node:assert/strict';
import test from 'node:test';
import { lowestFree } from '../src/render-bridge/osmd/page-touch-up.ts';
import { keepChordSymbolsApart, placeBetween, widthForChordSymbols } from '../src/render-bridge/osmd/engraver-patches.ts';

const box = (left: number, right: number, top: number, bottom: number) => ({ left, right, top, bottom });

test('marks above the staff go to the lowest place where they touch nothing', () => {
  const word = box(100, 180, 40, 60);
  const mark = box(186, 230, 40, 60);
  // The staff begins at 200, one space of 10 is left free.
  assert.equal(lowestFree([word, mark], [], 190, 10), 130);
  // A note that reaches up to 150 under the number holds both.
  assert.equal(lowestFree([word, mark], [box(200, 210, 150, 220)], 190, 10), 85);
  assert.equal(lowestFree([word, mark], [box(0, 500, -400, 300)], 190, 10), null);
  // What just touches is free, whatever the last digit of the browser says.
  for (const noise of [-1e-4, 0, 1e-4]) assert.equal(lowestFree([box(0, 10, 0, 10)], [box(0, 10, 13 + noise, 30)], 10, 10), 0);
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

test('a chord symbol on the third beat of a whole note stands where the third beat would be', () => {
  const whole = bar([{ at: 0, x: 0, width: 3, noteX: 2 }, { at: 0.5, x: 2, width: 3 }]) as { PositionAndShape?: unknown };
  whole.PositionAndShape = { Size: { width: 22 } };
  keepChordSymbolsApart(whole as never, 1);
  assert.deepEqual(positions(whole as never), [0, 12]);
  assert.equal(placeBetween(0.75, [{ share: 0, x: 0 }, { share: 0.5, x: 10 }], 30), 20);
});

test('a bar is wide enough for the chord symbols between its notes, and others are left alone', () => {
  assert.equal(widthForChordSymbols(bar([{ at: 0, x: 0, width: 4, noteX: 3 }, { at: 0.5, x: 0, width: 3 }, { at: 0.75, x: 0, width: 3 }]), 1), 16);
  assert.equal(widthForChordSymbols(bar([{ at: 0, x: 0, width: 4, noteX: 3 }, { at: 0.5, x: 0, width: 3, noteX: 9 }]), 1), 0);
});
