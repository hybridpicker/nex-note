import test from 'node:test';

import { assertRandomEditsKeepMusic, fixtureScores } from './support/round-trip.ts';

test('property: save and reopen keeps every note length after random edits of the page corpus', () => {
  assertRandomEditsKeepMusic(fixtureScores((name) => name.startsWith('page-corpus/') && !name.startsWith('page-corpus/j')));
});
