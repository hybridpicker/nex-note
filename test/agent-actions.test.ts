import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { NextRequest } from 'next/server';
import { POST as callTool } from '@/app/api/local-agent/route';
import { GET as listen, POST as answerWindow } from '@/app/api/local-agent/live/route';
import { createNexNote } from '@/integrations/claude-desktop/nex-note';
import { translate } from '@/lib/i18n';
import { createNewScoreXml } from '@/lib/new-score';
import { buildDocumentState } from '@/src/score-core/commands/apply-document-commands';
import { askClaudeText } from '@/src/nex-note/agent/ask-claude';
import type { LiveAction, LiveActionAnswer } from '@/src/nex-note/agent/live-action';
import { readNewScoreDraft } from '@/src/nex-note/agent/new-score-draft';
import { actInLiveWindow, connectLiveWindow, listLiveScores, noteLiveWindowScore, settleLiveMessage } from '@/src/nex-note/server/live-windows';

const require = createRequire(import.meta.url);
const { CHANNELS, createAgentFiles, registerAgentFilesIpc } = require('../electron/agent-files.cjs');
const { ASK_CHANNEL, createAskClaude, registerAskClaudeIpc } = require('../electron/ask-claude.cjs');
const { createAgentConnection, createAgentWindowOpener } = require('../electron/agent-connection.cjs');

const SECRET = 'test-agent-secret';
const SAME_ORIGIN = { 'sec-fetch-site': 'same-origin' };
const WINDOW = 'window-one';
const post = (path: string, body: unknown, headers: Record<string, string>) => new NextRequest(`http://localhost:3000${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
async function tool(name: string, args: Record<string, unknown> = {}, scoreKey?: string, secret = SECRET) {
  const response = await callTool(post('/api/local-agent', { tool: name, scoreKey, arguments: args }, { authorization: `Bearer ${secret}` }));
  return { status: response.status, body: await response.json() };
}
/** A window that answers every action the same way. */
function openWindow(answer: LiveActionAnswer, id = WINDOW) {
  const received: LiveAction[] = [];
  const disconnect = connectLiveWindow(id, (kind, message) => {
    assert.equal(kind, 'action');
    received.push(message as LiveAction);
    queueMicrotask(() => settleLiveMessage(id, 'action', message.id, answer));
  });
  return { received, disconnect };
}

const folders: string[] = [];
function folder() {
  const path = mkdtempSync(join(tmpdir(), 'nex-note-actions-'));
  folders.push(path);
  return path;
}

test.beforeEach(() => {
  process.env.NEX_NOTE_ENABLE_LOCAL_AGENT = 'true';
  process.env.NEX_NOTE_AGENT_SECRET = SECRET;
  globalThis.__NEX_NOTE_LIVE_WINDOWS__ = undefined;
});
test.afterEach(() => {
  delete process.env.NEX_NOTE_ENABLE_LOCAL_AGENT;
  delete process.env.NEX_NOTE_AGENT_SECRET;
  for (const path of folders.splice(0)) rmSync(path, { recursive: true, force: true });
});

test('an action goes to the window with the score, and without a score to any window that is there', async () => {
  assert.deepEqual([(await tool('list_library')).status, (await tool('list_library')).body.code], [404, 'no_window']);
  const start = openWindow({ status: 'done', result: { total: 0, scores: [] } });
  assert.deepEqual((await tool('list_library', { query: 'a' })).body.result, { total: 0, scores: [] });
  assert.deepEqual([start.received[0].action, start.received[0].args], ['list_library', { query: 'a' }]);
  assert.deepEqual(listLiveScores(), [], 'the start page is no score');

  assert.equal((await tool('see_page')).status, 400, 'which score?');
  assert.equal((await tool('see_page', {}, 'score-1')).body.code, 'score_not_open');
  noteLiveWindowScore(WINDOW, { scoreKey: 'score-1', name: 'One', revision: 0 });
  assert.equal((await tool('see_page', {}, 'score-1')).status, 200);
  assert.equal(start.received.at(-1)!.scoreKey, 'score-1');
  assert.equal((await tool('list_library', {}, undefined, 'wrong')).status, 401);
  assert.equal(start.received.length, 2);
});

test('without a window the desktop app is asked for one, and the action waits for it', async (t) => {
  const asked: unknown[] = [];
  const server = process as unknown as { parentPort?: { postMessage: (message: unknown) => void } };
  t.after(() => { delete server.parentPort; });
  server.parentPort = { postMessage: (message) => { asked.push(message); setTimeout(() => openWindow({ status: 'done', result: { total: 0 } }), 20); } };
  assert.equal((await tool('see_page', {}, 'score-1')).body.code, 'score_not_open', 'a new window would not have the score');
  assert.equal(asked.length, 0);
  assert.deepEqual((await tool('list_library')).body.result, { total: 0 });
  assert.equal((await tool('list_library')).status, 200);
  assert.deepEqual(asked, [{ type: 'nex-note:open-window' }], 'once, not for a window that is there');

  globalThis.__NEX_NOTE_LIVE_WINDOWS__ = undefined;
  server.parentPort = { postMessage: () => {} };
  assert.deepEqual(await actInLiveWindow({ action: 'list_library', args: {} }, 30), { status: 'no-window' });
});

test('the desktop app opens a window only for an allowed agent, and only when there is none', async () => {
  let [allowed, there, opened] = [false, false, 0];
  const hear = createAgentWindowOpener({ isAllowed: async () => allowed, hasWindow: () => there, openWindow: async () => { opened += 1; } });
  const ask = { type: 'nex-note:open-window' };
  await hear(ask);
  assert.equal(opened, 0, 'the switch is off');
  allowed = true;
  await hear({ type: 'something else' });
  await hear(undefined);
  assert.equal(opened, 0);
  await hear(ask);
  assert.equal(opened, 1);
  there = true;
  await hear(ask);
  assert.equal(opened, 1);
});

test('a question to Claude names the selected bars as the page counts them', () => {
  const t = (key: Parameters<typeof translate>[1], values?: Record<string, string | number>) => translate('en', key, values);
  const pickup = buildDocumentState(createNewScoreXml(readNewScoreDraft({ title: 'x', instruments: ['flute'], measures: 8, pickup: '1/4' }))).coreDocument!;
  assert.equal(askClaudeText(t, [], pickup), 'In Nex Note: ');
  assert.equal(askClaudeText(t, [3, 3], null), 'In Nex Note, selected bar 3: ');
  assert.equal(askClaudeText(t, [6, 4, 5], null), 'In Nex Note, selected bars 4–6: ');
  assert.equal(askClaudeText(t, [3, 5], pickup), 'In Nex Note, selected bars 2–4: ', 'the upbeat has no number');
});

test('the desktop app opens a new chat only while Claude is allowed, for its own page, and never sends it', async () => {
  const opened: string[] = [];
  let [allowed, installed] = [false, true];
  const ask = createAskClaude({ isAllowed: async () => allowed, hasClaude: () => installed, openExternal: async (url: string) => { opened.push(url); } });
  let handler!: (event: unknown, payload: unknown) => Promise<{ ok: boolean }>;
  registerAskClaudeIpc({ handle: (channel: string, given: typeof handler) => { assert.equal(channel, ASK_CHANNEL); handler = given; } }, ask);
  const own = { senderFrame: { url: 'http://127.0.0.1:27417/nex-note-app' } };
  assert.deepEqual(await handler(own, { text: 'In Nex Note: ' }), { ok: false });
  allowed = true;
  assert.deepEqual(await handler({ senderFrame: { url: 'https://example.com/' } }, { text: 'x' }), { ok: false });
  assert.deepEqual(await handler(own, { text: 'x'.repeat(301) }), { ok: false });
  assert.deepEqual(await handler(own, undefined), { ok: false });
  assert.deepEqual(opened, []);
  assert.deepEqual(await handler(own, { text: 'Bars 2–4 & more: ' }), { ok: true });
  assert.deepEqual(opened, ['claude://claude.ai/new?q=Bars%202%E2%80%934%20%26%20more%3A%20']);
  installed = false;
  assert.deepEqual(await handler(own, { text: 'x' }), { ok: false });
});

test('the agent reads the reason of a refusal, and that a silent window may have acted', async () => {
  noteLiveWindowScore(WINDOW, { scoreKey: 'score-1', name: 'One', revision: 0 });
  const window = openWindow({ status: 'refused', reason: 'There are 2 pages.' });
  const refused = await tool('see_page', { page: 9 }, 'score-1');
  assert.deepEqual([refused.status, refused.body.code, refused.body.error], [422, 'window_refused', 'There are 2 pages.']);
  window.disconnect();
  let id = '';
  connectLiveWindow(WINDOW, (_kind, message) => { id = message.id; });
  const waiting = actInLiveWindow({ action: 'see_page', args: {}, scoreKey: 'score-1' }, 30);
  assert.equal(settleLiveMessage(WINDOW, 'edit', id, { status: 'stale' }), false, 'an answer to an edit is none to an action');
  assert.equal((await waiting).status, 'no-answer');
});

test('the stream names the action, takes its answer, and hears that a score is closed', async () => {
  const abort = new AbortController();
  const stream = await listen(new NextRequest(`http://localhost:3000/api/local-agent/live?window=${WINDOW}`, { headers: SAME_ORIGIN, signal: abort.signal }));
  const reader = stream.body!.getReader();
  const read = async () => new TextDecoder().decode((await reader.read()).value);
  await read();
  const answer = (body: Record<string, unknown>, headers: Record<string, string> = SAME_ORIGIN) => answerWindow(post('/api/local-agent/live', { window: WINDOW, ...body }, headers));
  const asking = tool('list_library');
  const action = JSON.parse((await read()).match(/^event: action\ndata: (.*)\n\n$/)![1]!) as LiveAction;
  assert.equal((await answer({ action: action.id, answer: { status: 'done' } })).status, 400, 'no result, no success');
  assert.equal((await answer({ action: action.id, answer: { status: 'done', result: {} } }, {})).status, 404, 'no browser of the app');
  assert.deepEqual(await (await answer({ action: action.id, answer: { status: 'done', result: { total: 1 } } })).json(), { ok: true });
  assert.deepEqual((await asking).body.result, { total: 1 });

  noteLiveWindowScore(WINDOW, { scoreKey: 'score-1', name: 'One', revision: 0 });
  assert.equal(listLiveScores().length, 1);
  await answer({ closed: true });
  assert.deepEqual(listLiveScores(), []);
  abort.abort();
});

test('with two apps the library is one, and a score opens in the app that has it', async () => {
  const files = [join(folder(), 'a.json'), join(folder(), 'b.json')];
  files.forEach((file, index) => writeFileSync(file, JSON.stringify({ url: `http://127.0.0.1:${index + 1}000`, secret: 's' })));
  const calls: string[] = [];
  const send = (async (url: string, init: RequestInit) => {
    const port = new URL(url).port;
    const { tool: name } = JSON.parse(String(init.body));
    calls.push(`${port} ${name}`);
    const result = name === 'list_library' ? { total: 1, scores: [{ libraryId: `lib-${port}`, name: port }] } : { scoreKey: `score:${port}` };
    return Response.json({ ok: true, result });
  }) as unknown as typeof fetch;
  const nexNote = createNexNote([...files, join(folder(), 'none.json')], send);
  const library = await nexNote.library();
  assert.deepEqual([library.total, library.scores.map((score) => score.libraryId)], [2, ['lib-1000', 'lib-2000']]);
  assert.equal((await nexNote.openFromLibrary('lib-2000')).scoreKey, 'score:2000');
  await nexNote.withScore('see_page', 'score:2000');
  await nexNote.createScore({ title: 'New' });
  assert.deepEqual(calls.slice(2), ['2000 open_library_score', '2000 see_page', '2000 create_score']);
  await assert.rejects(nexNote.openFromLibrary('elsewhere'), /no such score/);
  await assert.rejects(createNexNote([join(folder(), 'none.json')], send).library(), /switch on "AI agents may work in Nex Note"/);
});

test('exports land in Downloads under a safe name and never over a file', async () => {
  const downloads = folder();
  let allowed = true;
  const files = createAgentFiles({ downloadsPath: () => downloads, isAllowed: async () => allowed, printPdf: async () => new Uint8Array([37, 80]) });
  const bytes = new Uint8Array([1, 2]);
  assert.deepEqual(await files.write({ name: 'Song.mxl', data: bytes }), { ok: true, name: 'Song.mxl' });
  assert.deepEqual(await files.write({ name: 'Song.mxl', data: new Uint8Array([3]) }), { ok: true, name: 'Song (2).mxl' });
  assert.deepEqual([...readFileSync(join(downloads, 'Song.mxl'))], [1, 2]);
  assert.equal((await files.write({ name: '../../.hidden/..\\up:x.abc', data: bytes })).name, '_up_x.abc');
  assert.equal((await files.pdf({ name: 'Song.pdf' })).name, 'Song.pdf');
  for (const name of ['run.command', 'x.sh', 'page.html', '.zshrc', '', undefined]) assert.equal((await files.write({ name, data: bytes })).reason, 'unknown-type', String(name));
  assert.equal((await files.pdf({ name: 'Song.mxl' })).reason, 'unknown-type');
  assert.equal((await files.write({ name: 'a.mid', data: 'text' })).reason, 'no-data');
  const before = readdirSync(downloads);
  allowed = false;
  assert.equal((await files.write({ name: 'b.mid', data: bytes })).reason, 'agent-off');
  assert.equal((await files.pdf({ name: 'b.pdf' })).reason, 'agent-off');

  allowed = true;
  const handlers = new Map<string, (event: unknown, payload?: unknown) => Promise<{ ok: boolean }> | { ok: boolean }>();
  registerAgentFilesIpc({ handle: (channel: string, handler: never) => handlers.set(channel, handler) }, files);
  assert.equal((await handlers.get(CHANNELS.write)!({ senderFrame: { url: 'https://example.com/' } }, { name: 'c.mid', data: bytes })).ok, false);
  assert.deepEqual(readdirSync(downloads), before);
});

test('the app hears when an agent is allowed: it then draws its window also while covered', async () => {
  const heard: boolean[] = [];
  const connection = createAgentConnection({ userDataPath: folder(), onChange: (on: boolean) => heard.push(on) });
  await connection.serverStarts('http://127.0.0.1:27417');
  await connection.set(true);
  await connection.set(false);
  assert.deepEqual(heard, [false, true, false]);
});

test('a new score takes names as people write them and refuses what it does not know', () => {
  const draft = readNewScoreDraft({ title: 'Waltz', instruments: ['Flute', 'clarinet-bb', 'Clarinet in Bb', 'piano'], key: 'F# minor', timeSignature: '3/4', pickup: '1/4', measures: 16, tempo: 140, composer: 'A & B' });
  assert.deepEqual(draft.instrumentIds, ['flute', 'clarinet-bb', 'clarinet-bb', 'piano']);
  assert.deepEqual([draft.keySignatureId, draft.timeBeats, draft.timeBeatType, draft.measureCount, draft.pickup.enabled, draft.tempo.showMarking], ['f-sharp-minor', 3, 4, 16, true, true]);
  assert.match(createNewScoreXml(draft), /A &amp; B/);
  const keys = { 'Bb major': 'b-flat-major', 'Bb': 'b-flat-major', 'B minor': 'b-minor', 'B♭ minor': 'b-flat-minor', 'e-flat-major': 'e-flat-major', d: 'd-major', 'C sharp minor': 'c-sharp-minor' };
  for (const [name, id] of Object.entries(keys)) assert.equal(readNewScoreDraft({ title: 'x', instruments: ['piano'], key: name }).keySignatureId, id, name);
  const refused: Array<[Record<string, unknown>, RegExp]> = [
    [{ instruments: ['kazoo'] }, /no instrument "kazoo".*piano/], [{ instruments: [] }, /instruments/], [{ title: '' }, /title/], [{ key: 'H major' }, /no key/],
    [{ timeSignature: '4/3' }, /timeSignature/], [{ pickup: '4/4' }, /shorter/], [{ measures: 1000 }, /measures/],
  ];
  for (const [args, reason] of refused) assert.throws(() => readNewScoreDraft({ title: 'x', instruments: ['piano'], ...args }), reason);
});
