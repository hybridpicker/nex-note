import test from 'node:test';
import assert from 'node:assert/strict';
import { askClaude, askGemini, askOllama } from '@/lib/ai-providers';

const originalFetch = globalThis.fetch;
const INTENT_TEXT = '{"commands":[],"explanation":"Analysis only","confidence":"high","ambiguities":[],"plan":[]}';

test.afterEach(() => {
  globalThis.fetch = originalFetch;
});

function requestBody(init: RequestInit | undefined) {
  return JSON.parse(String(init?.body)) as Record<string, unknown>;
}

function claudeMessage(content: unknown[], stopReason = 'end_turn') {
  return new Response(JSON.stringify({
    id: 'msg_test',
    type: 'message',
    role: 'assistant',
    model: 'claude-opus-5-6',
    content,
    stop_reason: stopReason,
    stop_sequence: null,
    usage: { input_tokens: 1, output_tokens: 1 },
  }), { status: 200, headers: { 'Content-Type': 'application/json' } });
}

test('Claude defaults to the current model and reads the answer after a thinking block', async () => {
  let body: Record<string, unknown> = {};
  globalThis.fetch = (async (_input, init) => {
    body = requestBody(init);
    return claudeMessage([
      { type: 'thinking', thinking: '', signature: 'sig' },
      { type: 'text', text: INTENT_TEXT },
    ]);
  }) as typeof fetch;

  const response = await askClaude('Return JSON', { apiKeys: { claude: 'sk-test-claude-0001' } });
  assert.equal(response.error, undefined);
  assert.equal(body.model, 'claude-opus-5-6');
  assert.equal(body.max_tokens, 16000);
  assert.equal(response.text, INTENT_TEXT);
});

test('Claude reports a refusal as an error instead of an empty answer', async () => {
  globalThis.fetch = (async () => claudeMessage([], 'refusal')) as typeof fetch;
  const response = await askClaude('Return JSON', { apiKeys: { claude: 'sk-test-claude-0001' } });
  assert.match(response.error ?? '', /declined/);
  assert.equal(response.text, '');
});

test('Gemini defaults to the current model and asks for JSON output', async () => {
  let url = '';
  let body: Record<string, unknown> = {};
  globalThis.fetch = (async (input, init) => {
    url = String(input);
    body = requestBody(init);
    return new Response(JSON.stringify({
      candidates: [{ content: { role: 'model', parts: [{ text: INTENT_TEXT }] }, finishReason: 'STOP', index: 0 }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as typeof fetch;

  const response = await askGemini('Return JSON', { apiKeys: { gemini: 'test-gemini-key-0001' } });
  assert.equal(response.error, undefined);
  assert.match(url, /models\/gemini-4-hydrogen:generateContent/);
  assert.deepEqual(body.generationConfig, { responseMimeType: 'application/json' });
  assert.equal(response.text, INTENT_TEXT);
});

test('local Ollama asks for JSON output; Ollama cloud sends no format', async () => {
  const bodies: Array<{ url: string; body: Record<string, unknown> }> = [];
  globalThis.fetch = (async (input, init) => {
    const url = String(input);
    bodies.push({ url, body: requestBody(init) });
    const payload = url.endsWith('/api/generate')
      ? { response: INTENT_TEXT }
      : { message: { role: 'assistant', content: INTENT_TEXT } };
    return new Response(JSON.stringify(payload), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as typeof fetch;

  const local = await askOllama('Return JSON', 'gemma4:31b', { serverKeyFallback: false });
  assert.equal(local.text, INTENT_TEXT);
  assert.match(bodies[0].url, /localhost:11434\/api\/generate$/);
  assert.equal(bodies[0].body.format, 'json');

  const cloud = await askOllama('Return JSON', 'gemma4:31b', { apiKeys: { ollama: 'test-ollama-key-0001' } });
  assert.equal(cloud.text, INTENT_TEXT);
  assert.match(bodies[1].url, /ollama\.com\/api\/chat$/);
  assert.equal(bodies[1].body.format, undefined);
});
