import test from 'node:test';

import { assertRandomEditsKeepMusic, fixtureScores } from './support/round-trip.ts';

test('property: save and reopen keeps every note length after random edits of the other fixtures', () => {
  assertRandomEditsKeepMusic(fixtureScores((name) => !name.startsWith('page-corpus/')));
});
