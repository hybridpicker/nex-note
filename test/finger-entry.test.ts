import assert from 'node:assert/strict';
import { test } from 'node:test';
import React from 'react';
import { act, create, type ReactTestInstance } from 'react-test-renderer';
import TouchKeyboard from '../components/TouchKeyboard';
import TouchModeBar from '../components/TouchModeBar';
import { loupeStaffTop, placeLoupe } from '../components/PitchLoupe';
import {
  fingerCancelled, fingerDown, fingerMove, fingerRested, fingerUp, holdRefused, keepsTouch, nearestPlaceForTap, NO_FINGER,
  type FingerAct, type FingerState, type FingerStep,
} from '../src/score-input/finger-gesture';
import { highestStartOctave, homeOctave, keyPitch, octaveInView, pianoKeys, whiteKeyCount, writtenKey, type KeyboardPitch } from '../src/score-input/touch-keyboard';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const at = (id: number, x: number, y: number) => ({ id, x, y });

/** Plays the steps and returns the last state and every act on the way. */
function play(...steps: Array<(state: FingerState) => FingerStep>) {
  let state: FingerState = NO_FINGER;
  const acts: FingerAct[] = [];
  for (const step of steps) {
    const next = step(state);
    state = next.state;
    if (next.act) acts.push(next.act);
  }
  return { state, acts };
}

test('a short touch is a tap, also when the finger rolls a little', () => {
  const { state, acts } = play(
    (s) => fingerDown(s, at(1, 100, 100)), (s) => fingerMove(s, at(1, 104, 103)), (s) => fingerUp(s, 1),
  );
  assert.deepEqual(acts.map((act) => act.type), ['tap']);
  assert.equal(state.phase, 'idle');
});

test('a swipe belongs to the browser and never becomes a note, however long it then rests', () => {
  const swiped = play((s) => fingerDown(s, at(1, 100, 100)), (s) => fingerMove(s, at(1, 100, 130)));
  assert.equal(keepsTouch(swiped.state), false);
  const rested = fingerRested(swiped.state);
  assert.equal(rested.act, undefined);
  assert.equal(fingerUp(rested.state, 1).act, undefined);
  // The browser tells that it scrolls by a cancel.
  assert.equal(fingerCancelled(swiped.state, 1).act, undefined);
});

test('a resting finger takes hold of a note and keeps the page still', () => {
  const held = play((s) => fingerDown(s, at(1, 100, 100)), (s) => fingerMove(s, at(1, 103, 100)), fingerRested);
  assert.deepEqual(held.acts, [{ type: 'hold', finger: at(1, 103, 100) }]);
  assert.equal(keepsTouch(held.state), true);
  assert.equal(fingerUp(fingerMove(held.state, at(1, 103, 60)).state, 1).act, undefined, 'the lift is not a tap as well');
  assert.equal(keepsTouch(holdRefused(held.state)), false, 'without a place for a note the page may scroll');
});

test('a second finger lets go of the held note, and so does the system', () => {
  const held = play((s) => fingerDown(s, at(1, 100, 100)), fingerRested).state;
  assert.deepEqual(fingerDown(held, at(2, 200, 100)).act, { type: 'drop' });
  assert.deepEqual(fingerCancelled(held, 1).act, { type: 'drop' });
});

test('two fingers zoom about the place where they landed', () => {
  const { acts, state } = play(
    (s) => fingerDown(s, at(1, 100, 100)), (s) => fingerDown(s, at(2, 200, 100)),
    (s) => fingerMove(s, at(2, 220, 100)), (s) => fingerMove(s, at(2, 240, 100)), (s) => fingerMove(s, at(1, 60, 100)),
  );
  const zooms = acts.filter((act) => act.type === 'zoom');
  assert.equal(acts.length, zooms.length);
  assert.ok(Math.abs(zooms.reduce((factor, act) => factor * act.factor, 1) - 180 / 120) < 1e-9);
  assert.deepEqual([zooms[0]!.x, zooms[0]!.y], [150, 100]);
  // One finger that stays writes and taps nothing.
  const one = fingerUp(state, 2);
  assert.equal(one.act, undefined);
  assert.equal(fingerRested(one.state).act, undefined);
  assert.equal(fingerUp(one.state, 1).act, undefined);
});

test('two fingers that move together scroll', () => {
  const { acts } = play(
    (s) => fingerDown(s, at(1, 100, 100)), (s) => fingerDown(s, at(2, 200, 100)),
    (s) => fingerMove(s, at(1, 100, 120)), (s) => fingerMove(s, at(2, 200, 120)), (s) => fingerMove(s, at(1, 100, 140)), (s) => fingerMove(s, at(2, 200, 140)),
  );
  assert.ok(acts.length > 0 && acts.every((act) => act.type === 'pan'), JSON.stringify(acts));
});

test('a tap means the nearest note or rest of the input voice on the tapped staff', () => {
  const entry = (id: string, x: number, y: number, voiceId = 1, staffIndex = 1, measureNumber = 2) => ({
    id, note: { measureNumber, staffIndex, voiceId, corePartId: 'P1' }, domCenter: { x, y },
  });
  const entries = [
    entry('first', 100, 50), entry('low', 200, 60), entry('high', 200.4, 40), entry('other voice', 150, 50, 2), entry('left hand', 152, 150, 5, 2), entry('next bar', 155, 50, 1, 1, 3),
  ];
  const staff = { measureNumber: 2, staffIndex: 1, corePartId: 'part:P1' };
  assert.equal(nearestPlaceForTap(entries, staff, { x: 140, y: 50 }, 1)?.id, 'first');
  assert.equal(nearestPlaceForTap(entries, staff, { x: 190, y: 38 }, 1)?.id, 'high');
  assert.equal(nearestPlaceForTap(entries, staff, { x: 190, y: 62 }, 1)?.id, 'low');
  assert.equal(nearestPlaceForTap(entries, { ...staff, staffIndex: 2 }, { x: 100, y: 150 }, 1)?.id, 'left hand', 'a voice without music in the bar');
  assert.equal(nearestPlaceForTap(entries, { ...staff, measureNumber: 9 }, { x: 100, y: 50 }, 1), null);
});

test('the loupe stays above the finger, and beside it where the window ends', () => {
  const window = { width: 1032, height: 1376 };
  const above = placeLoupe({ x: 500, y: 700 }, window);
  assert.equal(above.side, 'above');
  assert.ok(above.top + 176 < 700 - 40, 'clear of the fingertip');
  assert.equal(placeLoupe({ x: 10, y: 700 }, window).left, 8);
  const beside = placeLoupe({ x: 500, y: 150 }, window);
  assert.equal(beside.side, 'left');
  assert.ok(beside.left + 232 < 500 - 40);
  assert.equal(placeLoupe({ x: 100, y: 150 }, window).side, 'right');
});

test('the loupe draws the note at its own place and moves the staff for ledger lines', () => {
  const middle = loupeStaffTop(4, 5);
  assert.equal(loupeStaffTop(2, 5), middle, 'the staff stands still while the note moves in it');
  for (const step of [-9, -4, 12, 17]) {
    const y = loupeStaffTop(step, 5) + step * 7;
    assert.ok(y >= 54 && y <= 128, `step ${step} at ${y}`);
  }
});

test('the keys of the piano', () => {
  const keys = pianoKeys(4, 15);
  assert.equal(keys.filter((key) => !key.black).length, 15);
  assert.equal(keys[0]!.midi, 60);
  assert.deepEqual(keys.filter((key) => key.black).map((key) => key.midi), [61, 63, 66, 68, 70, 73, 75, 78, 80, 82]);
  assert.equal(whiteKeyCount(920), 15);
  assert.equal(homeOctave({ sign: 'G', line: 2 }), 4);
  assert.equal(homeOctave({ sign: 'F', line: 4 }), 2);
  assert.equal(homeOctave({ sign: 'G', line: 2, octaveChange: -1 }), 3);
  assert.equal(homeOctave({ sign: 'C', line: 3 }), 3);
});

test('a key is spelled by the armed sign, else by the key of the bar', () => {
  const name = (pitch: KeyboardPitch) => `${pitch.step}${pitch.alter}/${pitch.octave}=${pitch.midi}${pitch.writtenAccidental ? ` ${pitch.writtenAccidental}` : ''}`;
  assert.equal(name(keyPitch(61, null, false)), 'C1/4=61');
  assert.equal(name(keyPitch(61, null, true)), 'D-1/4=61');
  assert.equal(name(keyPitch(61, 'flat', false)), 'D-1/4=61');
  assert.equal(name(keyPitch(61, 'sharp', true)), 'C1/4=61');
  assert.equal(name(keyPitch(65, 'sharp', false)), 'F1/4=66 sharp');
  assert.equal(name(keyPitch(60, 'flat', false)), 'C-1/4=59 flat');
  assert.equal(name(keyPitch(65, 'natural', false)), 'F0/4=65 natural');
});

function mountKeyboard(over: Partial<React.ComponentProps<typeof TouchKeyboard>> = {}) {
  const listeners = new Map<string, Set<(event: unknown) => void>>();
  const target = globalThis as { window?: unknown };
  const before = target.window;
  target.window = {
    addEventListener: (type: string, run: (event: unknown) => void) => listeners.set(type, (listeners.get(type) ?? new Set()).add(run)),
    removeEventListener: (type: string, run: (event: unknown) => void) => listeners.get(type)?.delete(run),
  };
  const played: string[] = [];
  let renderer: ReturnType<typeof create>;
  act(() => {
    renderer = create(React.createElement(TouchKeyboard, {
      duration: '4', dotted: false, accidental: null, chord: false, preferFlats: false, homeOctave: 4,
      onKey: (pitch, joins) => played.push(`${pitch.midi}${joins ? '+' : ''}`),
      onDuration: () => {}, onDotted: () => {}, onRest: () => {}, onAccidental: () => {}, onChord: () => {}, onStep: () => {}, onTakeBack: () => {},
      ...over,
    }));
  });
  const key = (midi: number): ReactTestInstance => renderer.root.findAllByProps({ 'data-midi': midi })[0]!;
  return {
    played, key, root: renderer!.root,
    down: (midi: number, pointerId: number, timeStamp: number) => act(() => key(midi).props.onPointerDown({ button: 0, pointerId, timeStamp, preventDefault() {} })),
    up: (pointerId: number) => act(() => listeners.get('pointerup')?.forEach((run) => run({ pointerId }))),
    close: () => { act(() => renderer.unmount()); target.window = before; },
  };
}

test('fingers that land together play a chord, overlapping fingers play a melody', () => {
  const board = mountKeyboard();
  board.down(60, 1, 1000);
  board.down(64, 2, 1030);
  board.down(67, 3, 1060);
  board.up(1); board.up(2); board.up(3);
  board.down(72, 1, 1500);
  board.down(71, 2, 1720); // the finger before is still down
  assert.deepEqual(board.played, ['60', '64+', '67+', '72', '71']);
  assert.match(board.key(71).props.className, /bg-nex-accent-muted/);
  board.up(2);
  assert.doesNotMatch(board.key(71).props.className, /bg-nex-accent-muted/);
  board.close();
});

test('with chord input on, every key joins the last entry, and VoiceOver can press keys', () => {
  const board = mountKeyboard({ chord: true });
  board.down(60, 1, 1000);
  act(() => board.key(64).props.onClick({ detail: 0, timeStamp: 5000 }));
  act(() => board.key(65).props.onClick({ detail: 1, timeStamp: 6000 })); // the click after a touch
  assert.deepEqual(board.played, ['60+', '64+']);
  assert.equal(board.key(61).props['aria-label'], 'C♯4');
  board.close();
});

test('a wide piano stands still between two hands and never ends before its right edge', () => {
  assert.equal(whiteKeyCount(1500, 'pointer'), 35);
  assert.equal(octaveInView(null, 4, 35), 3, 'one octave below the staff');
  assert.equal(octaveInView(2, 4, 35), 2);
  assert.equal(octaveInView(3, 2, 35), 1, 'the left hand was out of view');
  assert.equal(octaveInView(null, 4, 14), 4, 'a narrow one starts at the staff');
  for (const whites of [7, 15, 22, 29, 36]) {
    assert.equal(pianoKeys(highestStartOctave(whites), whites).filter((key) => !key.black).length, whites);
  }
  assert.deepEqual([{ step: 'C', alter: 0, octave: 4 }, { step: 'B', alter: -1, octave: 3 }, { step: 'B', alter: 1, octave: 3 }].map(writtenKey), [60, 58, 60]);
});

test('the octave buttons move the keys', () => {
  const board = mountKeyboard({ homeOctave: 2 });
  act(() => board.root.findAllByProps({ 'data-touch-tool': 'octave-up' })[0]!.props.onClick());
  assert.equal(board.root.findAllByProps({ 'data-testid': 'touch-piano' })[0]!.props['data-lowest-octave'], 3);
  board.close();
});

test('the mode bar offers the way back from the pencil to the fingers', () => {
  const bar = (pencilInUse: boolean) => {
    let renderer: ReturnType<typeof create>;
    act(() => { renderer = create(React.createElement(TouchModeBar, { writing: true, handwriting: false, pencilInUse, onWrite() {}, onHandwriting() {}, onMark() {}, onWriteWithFingers() {} })); });
    return renderer!.root;
  };
  assert.equal(bar(false).findAllByProps({ 'data-testid': 'write-with-fingers' }).length, 0);
  assert.equal(bar(true).findAllByProps({ 'data-testid': 'write-with-fingers' }).length, 1);
});
