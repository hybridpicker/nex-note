import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveScoreRequestXml } from '../src/nex-note/server/resolve-score-request-xml.ts';
import { storeScoreSession } from '../src/nex-note/server/score-session-cache.ts';
import { scoreFingerprint } from '../src/score-core/score-fingerprint.ts';

test('FB19: the assistant never works on another score of the same name, or on the one before the undo', () => {
  const [mine, other] = ['<score>one</score>', '<score>two</score>'];
  storeScoreSession({ scoreKey: 'invented.musicxml', revision: 3, xml: other });
  const ask = (xml: string) => resolveScoreRequestXml({ scoreKey: 'invented.musicxml', scoreRevision: 3, scoreFingerprint: scoreFingerprint(xml) });
  assert.equal(ask(mine), null, 'the client then sends its score along');
  assert.equal(ask(other), other);
  assert.equal(resolveScoreRequestXml({ scoreKey: 'invented.musicxml', scoreRevision: 3 }), other);
});
