import test from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { POST as callTool } from '@/app/api/local-agent/route';
import { GET as listen, POST as answerEdit } from '@/app/api/local-agent/live/route';
import { POST as storeSession } from '@/app/api/score-session/route';
import type { LiveEdit, LiveEditAnswer } from '@/src/nex-note/agent/live-edit';
import { applyInLiveWindow, connectLiveWindow, listLiveScores, noteLiveWindowScore, settleLiveMessage } from '@/src/nex-note/server/live-windows';
import { getScoreSession } from '@/src/nex-note/server/score-session-cache';
import { applyDocumentCommands, buildDocumentState } from '@/src/score-core/commands/apply-document-commands';
import { scoreFingerprint } from '@/src/score-core/score-fingerprint';

const XML = `<?xml version="1.0"?><score-partwise version="3.1"><part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes><note><rest/><duration>4</duration><voice>1</voice><type>whole</type></note></measure></part></score-partwise>`;
const SECRET = 'test-agent-secret';
const WINDOW = 'window-one';
const SAME_ORIGIN = { 'sec-fetch-site': 'same-origin' };

function post(path: string, body: unknown, headers: Record<string, string> = SAME_ORIGIN, host = 'localhost') {
  return new NextRequest(`http://${host}:3000${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
}
async function tool(name: string, args: Record<string, unknown> = {}, scoreKey: string | undefined = 'score-1') {
  const response = await callTool(post('/api/local-agent', { tool: name, scoreKey, arguments: args }, { authorization: `Bearer ${SECRET}` }));
  return { status: response.status, body: await response.json() };
}
const previewTitle = async (title: string) => (await tool('preview_score_commands', { commands: [{ type: 'setTitle', title }], explanation: `Title ${title}` })).body.result.previewId as string;
const openScore = (xml = XML, revision = 0, headers?: Record<string, string>, host?: string) => storeSession(post('/api/score-session', { scoreKey: 'score-1', revision, xml, windowId: WINDOW, name: 'Test.musicxml' }, headers, host));

/** A window as the app is one: it applies the edit to the score it has. */
function openWindow(id = WINDOW, xml = XML) {
  const received: LiveEdit[] = [];
  const state = { xml };
  const disconnect = connectLiveWindow(id, (_kind, message) => {
    const edit = message as LiveEdit;
    received.push(edit);
    let answer: LiveEditAnswer = { status: 'stale' };
    if (scoreFingerprint(state.xml) === edit.baseFingerprint) {
      const next = applyDocumentCommands(buildDocumentState(state.xml), edit.commands);
      state.xml = next.xml;
      answer = { status: 'applied', scoreKey: 'score-1', revision: next.revision, xml: next.xml };
    }
    queueMicrotask(() => settleLiveMessage(id, 'edit', edit.id, answer));
  });
  return { received, state, disconnect };
}

test.beforeEach(() => {
  process.env.NEX_NOTE_ENABLE_LOCAL_AGENT = 'true';
  process.env.NEX_NOTE_AGENT_SECRET = SECRET;
  globalThis.__NEX_NOTE_SCORE_SESSIONS__ = undefined;
  globalThis.__NEX_NOTE_AGENT_PREVIEWS__ = undefined;
  globalThis.__NEX_NOTE_LIVE_WINDOWS__ = undefined;
});
test.afterEach(() => {
  delete process.env.NEX_NOTE_ENABLE_LOCAL_AGENT;
  delete process.env.NEX_NOTE_AGENT_SECRET;
});

test('an applied preview reaches the open window once and the server keeps what the window has', async () => {
  await openScore();
  const window = openWindow();
  assert.deepEqual((await tool('list_open_scores', {}, undefined)).body.result.scores, [{ scoreKey: 'score-1', name: 'Test.musicxml', revision: 0 }]);
  const previewId = await previewTitle('Live');
  assert.equal(window.received.length, 0, 'a preview changes nothing');
  assert.equal((await tool('apply_score_preview', { previewId })).status, 409, 'not without confirmation');

  const applied = await tool('apply_score_preview', { previewId, confirm: true });
  assert.equal(applied.status, 200);
  assert.equal(applied.body.result.live, true);
  assert.equal(window.received.length, 1);
  assert.match(window.state.xml, /Live/);
  assert.equal(getScoreSession('score-1')!.xml, window.state.xml);
  assert.equal((await tool('apply_score_preview', { previewId, confirm: true })).status, 404);
  assert.equal(window.received.length, 1);
});

test('without an open window the edit stays on the server and the agent is told', async () => {
  await openScore();
  const applied = await tool('apply_score_preview', { previewId: await previewTitle('Alone'), confirm: true });
  assert.equal(applied.body.result.live, false);
  assert.match(getScoreSession('score-1')!.xml, /Alone/);
});

test('a score that changed is refused: in the window, and on the server under the same revision number', async () => {
  await openScore();
  const window = openWindow();
  const first = await previewTitle('Old');
  window.state.xml = XML.replace('Piano', 'Flute');
  const inWindow = await tool('apply_score_preview', { previewId: first, confirm: true });
  assert.deepEqual([inWindow.status, inWindow.body.code], [409, 'stale_preview']);
  assert.equal(getScoreSession('score-1')!.xml, XML);

  const second = await previewTitle('Old');
  await openScore(window.state.xml, 0);
  assert.equal((await tool('apply_score_preview', { previewId: second, confirm: true })).body.code, 'stale_preview');
  assert.equal(window.received.length, 1, 'the second never left the server');
});

test('a refusal of the window and a window that goes away are told apart from success', async () => {
  await openScore();
  let gone = () => {};
  const disconnect = connectLiveWindow(WINDOW, (_kind, edit) => queueMicrotask(() => settleLiveMessage(WINDOW, 'edit', edit.id, { status: 'rejected', reason: 'no-xml-change' })));
  const refused = await tool('apply_score_preview', { previewId: await previewTitle('A'), confirm: true });
  assert.deepEqual([refused.status, refused.body.code], [422, 'window_rejected']);
  disconnect();
  gone = connectLiveWindow(WINDOW, () => queueMicrotask(() => gone()));
  const silent = await tool('apply_score_preview', { previewId: await previewTitle('B'), confirm: true });
  assert.deepEqual([silent.status, silent.body.code], [504, 'window_no_answer']);
  assert.equal(getScoreSession('score-1')!.xml, XML);
  assert.deepEqual(listLiveScores(), []);
});

test('of two windows with one score only the one in the planned state takes the edit; no other window can answer for it', async () => {
  for (const id of ['window-one', 'window-two']) noteLiveWindowScore(id, { scoreKey: 'score-1', name: '', revision: 0 });
  const right = openWindow('window-one');
  const other = openWindow('window-two', XML.replace('Piano', 'Flute'));
  const answer = await applyInLiveWindow('score-1', { commands: [{ type: 'setTitle', title: 'One' }], explanation: '', baseFingerprint: scoreFingerprint(XML) });
  assert.equal(answer.status, 'applied');
  assert.match(right.state.xml, /One/);
  assert.doesNotMatch(other.state.xml, /One/);

  right.disconnect(); other.disconnect();
  let editId = '';
  connectLiveWindow('window-one', (_kind, edit) => { editId = edit.id; });
  const waiting = applyInLiveWindow('score-1', { commands: [], explanation: '', baseFingerprint: '' }, 30);
  assert.equal(settleLiveMessage('window-two', 'edit', editId, { status: 'stale' }), false);
  assert.equal((await waiting).status, 'no-answer');
});

test('only a window of the app on this computer can listen or answer, and only while the agent is on', async () => {
  const connect = (headers: Record<string, string>, host = 'localhost') => listen(new NextRequest(`http://${host}:3000/api/local-agent/live?window=${WINDOW}`, { headers }));
  const refused: Array<[string, Record<string, string>, string?]> = [
    ['another site', { 'sec-fetch-site': 'cross-site' }], ['another port', { 'sec-fetch-site': 'same-site' }], ['no browser', {}],
    ['another host', SAME_ORIGIN, 'example.com'], ['behind a proxy', { ...SAME_ORIGIN, 'x-real-ip': '203.0.113.5' }],
  ];
  for (const [who, headers, host] of refused) {
    assert.equal((await connect(headers, host)).status, 404, who);
    assert.equal((await answerEdit(post('/api/local-agent/live', { window: WINDOW, edit: 'x', answer: { status: 'stale' } }, headers, host))).status, 404, who);
    assert.equal((await (await openScore(XML, 0, headers, host)).json()).liveAgent, false, who);
  }
  assert.equal((await (await openScore()).json()).liveAgent, true);
  delete process.env.NEX_NOTE_ENABLE_LOCAL_AGENT;
  assert.equal((await connect(SAME_ORIGIN)).status, 404);
  assert.equal((await (await openScore()).json()).liveAgent, false);
});

test('the stream carries an edit to the window, and its answer goes back by the route', async () => {
  await openScore();
  const abort = new AbortController();
  const stream = await listen(new NextRequest(`http://localhost:3000/api/local-agent/live?window=${WINDOW}`, { headers: SAME_ORIGIN, signal: abort.signal }));
  assert.match(stream.headers.get('content-type')!, /event-stream/);
  assert.match(stream.headers.get('cache-control')!, /no-transform/);
  const reader = stream.body!.getReader();
  const read = async () => new TextDecoder().decode((await reader.read()).value);
  assert.match(await read(), /connected/);
  const applying = tool('apply_score_preview', { previewId: await previewTitle('Wire'), confirm: true });
  const edit = JSON.parse((await read()).match(/^event: edit\ndata: (.*)\n\n$/)![1]!) as LiveEdit;
  assert.equal(edit.commands[0]!.type, 'setTitle');
  assert.equal((await answerEdit(post('/api/local-agent/live', { window: WINDOW, edit: edit.id, answer: { status: 'applied' } }))).status, 400, 'no score, no success');
  const xml = XML.replace('Piano', 'Wire');
  const answer = await answerEdit(post('/api/local-agent/live', { window: WINDOW, edit: edit.id, answer: { status: 'applied', scoreKey: 'score-2', revision: 1, xml } }));
  assert.deepEqual(await answer.json(), { ok: true });
  assert.equal((await applying).body.result.scoreKey, 'score-2', 'the key of a score without a file changes with its music');
  assert.equal(getScoreSession('score-2')!.xml, xml);
  abort.abort();
  assert.deepEqual(listLiveScores(), []);
});
