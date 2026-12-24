import test from 'node:test';
import assert from 'node:assert/strict';

import { describeCommandChanges } from '../lib/command-preview.ts';
import { explainChatError } from '../lib/chat-error.ts';

const XML = `<?xml version="1.0"?><score-partwise><work><work-title>Study</work-title></work><part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list><part id="P1">
<measure number="1"><attributes><key><fifths>1</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time></attributes><direction><sound tempo="76"/></direction></measure>
<measure number="2"/><measure number="3"><attributes><key><fifths>-2</fifths></key></attributes></measure></part></score-partwise>`;

test('a preview shows the value in the score and the one that replaces it', () => {
  const { changes, otherCount } = describeCommandChanges(XML, [
    { type: 'setTempo', bpm: 84 },
    { type: 'setKey', fifths: 0, measureNumber: 2 },
    { type: 'setKey', fifths: 0, measureNumber: 3 },
    { type: 'setTimeSignature', beats: 3, beatType: 4 },
    { type: 'setTitle', title: 'New' },
    { type: 'deleteMeasure', measureNumber: 2 },
  ]);
  assert.deepEqual(changes.map(({ kind, before, after }) => [kind, before, after]), [
    ['tempo', '76', '84'], ['key', '1', '0'], ['key', '-2', '0'], ['time', '4/4', '3/4'], ['title', 'Study', 'New'],
  ]);
  assert.equal(otherCount, 1);
});

test('a preview without a score has no value before', () => {
  assert.deepEqual(describeCommandChanges('', [{ type: 'setTempo', bpm: 90 }]).changes, [{ kind: 'tempo', measureNumber: 1, before: '', after: '90' }]);
});

test('assistant errors name what to do and lose the repeated prefix', () => {
  assert.deepEqual(explainChatError('Error: Error: Ollama HTTP 401'), { key: 'chat.errorKey', detail: 'Ollama HTTP 401' });
  assert.equal(explainChatError('Error: Ollama HTTP 401 from ollama.com with the stored key').key, 'chat.errorOllamaKey');
  assert.equal(explainChatError('Error: Ollama HTTP 401 from ollama.com with the key in OLLAMA_API_KEY').key, 'chat.errorOllamaEnvKey');
  assert.equal(explainChatError(new TypeError('Failed to fetch')).key, 'chat.errorOffline');
  assert.equal(explainChatError('OpenAI HTTP 429').key, 'chat.errorLimit');
  assert.deepEqual(explainChatError('TypeError: odd'), { key: 'chat.error', detail: 'odd' });
});
