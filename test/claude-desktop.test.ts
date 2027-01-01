import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { NextRequest } from 'next/server';
import { POST as callRoute } from '@/app/api/local-agent/route';
import { connectionFiles, createNexNote } from '@/integrations/claude-desktop/nex-note';
import { AGENT_CLIENTS, setupText } from '@/integrations/claude-desktop/setup';
import { TOOLS } from '@/integrations/claude-desktop/tools';
import type { LiveEdit } from '@/src/nex-note/agent/live-edit';
import { readMeasures } from '@/src/nex-note/agent/read-measures';
import { connectLiveWindow, noteLiveWindowScore, settleLiveMessage } from '@/src/nex-note/server/live-windows';
import { storeScoreSession } from '@/src/nex-note/server/score-session-cache';
import { applyDocumentCommands, buildDocumentState } from '@/src/score-core/commands/apply-document-commands';

const require = createRequire(import.meta.url);
const { writeAgentLauncher } = require('../electron/agent-launcher.cjs');
const { AGENT_CONNECTION_FILENAME, CHANNELS, createAgentConnection, registerAgentConnectionIpc } = require('../electron/agent-connection.cjs');

const note = (step: string, octave: number, extra = '', before = '') => `<note>${before}<pitch><step>${step}</step><octave>${octave}</octave></pitch><duration>1</duration>${extra.includes('<tie ') ? '<tie type="start"/>' : ''}<voice>1</voice><type>quarter</type>${extra.replace('<tie type="start"/>', '')}</note>`;
const XML = `<?xml version="1.0"?><score-partwise version="3.1"><part-list><score-part id="P1"><part-name>Violin</part-name></score-part><score-part id="P2"><part-name>Clarinet</part-name></score-part></part-list>
<part id="P1"><measure number="1"><attributes><divisions>1</divisions><key><fifths>2</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>
${note('C', 5, '<notations><articulations><staccato/></articulations></notations><lyric number="1"><syllabic>begin</syllabic><text>Ky</text></lyric>')}${note('E', 5)}${note('G', 5, '', '<chord/>')}<note><rest/><duration>2</duration><voice>1</voice><type>half</type></note></measure>
<measure number="2">${note('D', 5)}${note('D', 5)}${note('D', 5)}${note('D', 5)}</measure></part>
<part id="P2"><measure number="1"><attributes><divisions>1</divisions><transpose><diatonic>-1</diatonic><chromatic>-2</chromatic></transpose><clef><sign>G</sign><line>2</line></clef></attributes><note><rest measure="yes"/><duration>4</duration><voice>1</voice></note></measure>
<measure number="2"><note><rest measure="yes"/><duration>4</duration><voice>1</voice></note></measure></part></score-partwise>`;

type Music = { measures: Array<{ measureNumber: number; staves: Array<{ corePartId: string; voices: Record<string, string> }> }>; parts: Array<Record<string, unknown>>; nextMeasureNumber: number | null };

const folders: string[] = [];
function folder() {
  const path = mkdtempSync(join(tmpdir(), 'nex-note-agent-'));
  folders.push(path);
  return path;
}

/** The requests of the extension, answered by the route of the app without a network. */
const toRoute = ((url: string, init: RequestInit) => callRoute(new NextRequest(url, init as never))) as unknown as typeof fetch;

async function allowedApp() {
  const connection = createAgentConnection({ userDataPath: folder() });
  await connection.serverStarts('http://127.0.0.1:27417');
  await connection.set(true);
  process.env.NEX_NOTE_AGENT_FILE = connection.filePath;
  return connection;
}

test.beforeEach(() => {
  delete process.env.NEX_NOTE_ENABLE_LOCAL_AGENT;
  delete process.env.NEX_NOTE_AGENT_SECRET;
  globalThis.__NEX_NOTE_SCORE_SESSIONS__ = undefined;
  globalThis.__NEX_NOTE_AGENT_PREVIEWS__ = undefined;
  globalThis.__NEX_NOTE_LIVE_WINDOWS__ = undefined;
});
test.afterEach(() => {
  delete process.env.NEX_NOTE_AGENT_FILE;
  for (const path of folders.splice(0)) rmSync(path, { recursive: true, force: true });
});

function openScore() {
  storeScoreSession({ scoreKey: 'score-1', revision: 0, xml: XML, selection: null });
  noteLiveWindowScore('window-one', { scoreKey: 'score-1', name: 'Test.musicxml', revision: 0 });
  const state = { xml: XML };
  connectLiveWindow('window-one', (_kind, message) => {
    const edit = message as LiveEdit;
    const next = applyDocumentCommands(buildDocumentState(state.xml), edit.commands);
    state.xml = next.xml;
    // An unsaved score has another key after each change.
    queueMicrotask(() => settleLiveMessage('window-one', 'edit', edit.id, { status: 'applied', scoreKey: 'score-2', revision: next.revision, xml: next.xml }));
  });
  return state;
}

test('the switch of the desktop app: off without a file, private when on, another secret at each start', async () => {
  const userDataPath = folder();
  const file = join(userDataPath, AGENT_CONNECTION_FILENAME);
  const connection = createAgentConnection({ userDataPath });
  assert.deepEqual(await connection.set(true), { ok: false, on: false }, 'nothing to offer before the server of the app runs');
  await connection.serverStarts('http://127.0.0.1:27417');
  assert.equal(existsSync(file), false);
  assert.deepEqual(await connection.get(), { ok: true, on: false });

  assert.deepEqual(await connection.set(true), { ok: true, on: true });
  assert.equal(statSync(file).mode & 0o777, 0o600);
  const first = JSON.parse(readFileSync(file, 'utf8'));
  assert.equal(first.url, 'http://127.0.0.1:27417');
  assert.ok(first.secret.length >= 40);

  const restarted = createAgentConnection({ userDataPath });
  await restarted.serverStarts('http://127.0.0.1:27500');
  const second = JSON.parse(readFileSync(file, 'utf8'));
  assert.equal(second.url, 'http://127.0.0.1:27500');
  assert.notEqual(second.secret, first.secret);

  assert.deepEqual(await restarted.set(false), { ok: true, on: false });
  assert.equal(existsSync(file), false);
});

test('the launcher runs the server of the app, holds no secret, and is there only while it is offered', { skip: process.platform === 'win32' }, async () => {
  const userDataPath = join(folder(), "it's a profile");
  const bundledServer = join(folder(), 'server.mjs');
  writeFileSync(bundledServer, 'console.log(JSON.stringify([process.argv.slice(2), process.env.NEX_NOTE_AGENT_FILE, process.env.NEX_NOTE_AGENT_LAUNCHER]))');
  const connection = createAgentConnection({ userDataPath, writeLauncher: (connectionFile: string) => writeAgentLauncher({ userDataPath, connectionFile, bundledServer, executable: process.execPath }) });
  await connection.serverStarts('http://127.0.0.1:27417');
  const launcher = join(userDataPath, 'nex-note-agent');
  assert.equal(existsSync(launcher), false, 'nothing is written before the user allows it');
  assert.deepEqual(await connection.set(true), { ok: true, on: true, launcher });
  assert.equal(statSync(launcher).mode & 0o777, 0o700);
  assert.deepEqual(JSON.parse(execFileSync(launcher, ['ask', 'two words'], { encoding: 'utf8' })), [['ask', 'two words'], connection.filePath, launcher]);
  const { secret } = JSON.parse(readFileSync(connection.filePath, 'utf8'));
  assert.ok(!readFileSync(launcher, 'utf8').includes(secret));
  assert.deepEqual(await connection.set(false), { ok: true, on: false });
  assert.equal(await writeAgentLauncher({ userDataPath, connectionFile: 'x', bundledServer: join(userDataPath, 'missing') }), null);
});

test('what the settings offer to copy is right for the shell, for JSON and for TOML', () => {
  const launcher = "/Users/a b/it's/nex-note-agent";
  for (const client of AGENT_CLIENTS) {
    const { where, text } = setupText(client, [launcher]);
    if (text.startsWith('{')) assert.deepEqual(JSON.parse(text), { mcpServers: { 'nex-note': { command: launcher } } });
    else if (where) assert.match(text, /command = "\/Users\/a b\/it's\/nex-note-agent"/);
    else assert.equal(execFileSync('sh', ['-c', `printf %s ${text.match(/'.*agent'/)![0]}`], { encoding: 'utf8' }), launcher);
  }
});

test('only the page of the app reaches the switch, and it never sees the secret', async () => {
  const handlers = new Map<string, (event: unknown, payload?: unknown) => Promise<Record<string, unknown>>>();
  const connection = createAgentConnection({ userDataPath: folder() });
  await connection.serverStarts('http://127.0.0.1:27417');
  registerAgentConnectionIpc({ handle: (channel: string, handler: never) => handlers.set(channel, handler) }, connection);
  const from = (url: string) => ({ senderFrame: { url } });
  assert.deepEqual(await handlers.get(CHANNELS.set)!(from('https://example.com/'), { on: true }), { ok: false, on: false });
  assert.equal(existsSync(connection.filePath), false);
  assert.deepEqual(await handlers.get(CHANNELS.set)!(from('http://127.0.0.1:27417/nex-note-app'), { on: true }), { ok: true, on: true });
  assert.deepEqual(await handlers.get(CHANNELS.get)!(from('http://127.0.0.1:27417/nex-note-app')), { ok: true, on: true });
});

test('the extension reads, checks and changes the open score with the secret of the file', async () => {
  await allowedApp();
  const window = openScore();
  const nexNote = createNexNote([process.env.NEX_NOTE_AGENT_FILE!], toRoute);
  assert.deepEqual(await nexNote.openScores(), [{ scoreKey: 'score-1', name: 'Test.musicxml', revision: 0 }]);
  assert.match(String((await nexNote.describeCommands()).reference), /"type":"insertNoteAt"/);

  const music = await nexNote.withScore('get_measures', 'score-1', { startMeasureNumber: 1, endMeasureNumber: 2 }) as unknown as Music;
  const violin = music.measures[0].staves[0];
  assert.equal(violin.voices[1], '0/4 quarter C5 staccato "Ky-", 1/4 quarter E5+G5, 2/4 half rest');
  assert.equal(music.parts[1].soundsSemitonesAway, -2);
  assert.equal(music.measures[1].staves[1].voices[1], '0/4 whole-bar rest');

  const preview = await nexNote.withScore('preview_score_commands', 'score-1', {
    explanation: 'one note higher',
    commands: [{ type: 'changeNotePitch', corePartId: violin.corePartId, measureNumber: 2, staffIndex: 1, voiceId: 1, timestampNum: 0, timestampDen: 4, step: 'F', octave: 5, alter: 1 }],
  }) as unknown as { previewId: string; changesScore: boolean; music: Music['measures'] };
  assert.equal(preview.changesScore, true);
  assert.match(preview.music[0].staves[0].voices[1], /^0\/4 quarter F#5, 1\/4 quarter D5/);
  assert.equal(window.xml, XML, 'a preview changes nothing');

  const applied = await nexNote.withScore('apply_score_preview', 'score-1', { previewId: preview.previewId, confirm: true });
  assert.deepEqual([applied.live, applied.scoreKey], [true, 'score-2']);
  const after = await nexNote.withScore('get_measures', 'score-2', { startMeasureNumber: 2 }) as unknown as Music;
  assert.match(after.measures[0].staves[0].voices[1], /^0\/4 quarter F#5/);
});

test('the score key: left out with one score, asked for with several, and an old one still leads to the score', async () => {
  await allowedApp();
  openScore();
  const nexNote = createNexNote([process.env.NEX_NOTE_AGENT_FILE!], toRoute);
  const title = (name: string) => ({ explanation: 'title', commands: [{ type: 'setTitle', title: name }] });
  const preview = await nexNote.withScore('preview_score_commands', undefined, title('One'));
  const applied = await nexNote.withScore('apply_score_preview', undefined, { previewId: preview.previewId, confirm: true });
  assert.equal(applied.scoreKey, 'score-2');
  noteLiveWindowScore('window-one', { scoreKey: 'score-2', name: 'Test.musicxml', revision: 1 });
  assert.equal((await nexNote.withScore('get_score_summary', 'score-1')).scoreKey, 'score-2', 'the key before the change');

  storeScoreSession({ scoreKey: 'other', revision: 0, xml: XML, selection: null });
  connectLiveWindow('window-two', () => {});
  noteLiveWindowScore('window-two', { scoreKey: 'other', name: 'Other.musicxml', revision: 0 });
  await assert.rejects(nexNote.withScore('get_score_summary'), /Several scores are open.*"other" \(Other\.musicxml\), "score-2" \(Test\.musicxml\)/);
  await assert.rejects(nexNote.withScore('get_score_summary', 'nonsense'), /No open window has this score.*Open now/);
});

test('get_measures: one part, ids on request, wrong questions refused', async () => {
  await allowedApp();
  openScore();
  const nexNote = createNexNote([process.env.NEX_NOTE_AGENT_FILE!], toRoute);
  const one = await nexNote.withScore('get_measures', 'score-1', { startMeasureNumber: 1, partId: 'P2', withIds: true }) as unknown as Music;
  assert.deepEqual(one.parts.map((part) => part.name), ['Clarinet']);
  assert.match(one.measures[0].staves[0].voices[1], /\[.+\]$/);
  await assert.rejects(nexNote.withScore('get_measures', 'score-1', { startMeasureNumber: 1, partId: 'P9' }), /unknown_part/);
  await assert.rejects(nexNote.withScore('get_measures', 'score-1', { startMeasureNumber: 3, endMeasureNumber: 2 }), /invalid_measures/);
});

test('get_measures tells slashes, silent notes and frets', () => {
  const special = XML.replace(note('D', 5).repeat(4), [
    note('B', 4).replace('<note>', '<note dynamics="0">').replace('</type>', '</type><notehead>slash</notehead>'),
    note('B', 4).replace('</type>', '</type><notehead>slash</notehead>'),
    note('E', 4, '<notations><technical><string>1</string><fret>0</fret></technical></notations>'),
    note('D', 5),
  ].join(''));
  assert.notEqual(special, XML);
  const { measures } = readMeasures(buildDocumentState(special).coreDocument!, { startMeasureNumber: 2, endMeasureNumber: 2, partId: 'P1' });
  assert.equal((measures as Music['measures'])[0].staves[0].voices[1],
    '0/4 quarter B4 slash-notehead silent, 1/4 quarter B4 slash-notehead, 2/4 quarter E4 string/fret 1/0, 3/4 quarter D5');
});

test('switched off, the extension gets nothing and says what to do', async () => {
  const connection = await allowedApp();
  openScore();
  const nexNote = createNexNote([connection.filePath], toRoute);
  await nexNote.openScores();
  const old = readFileSync(connection.filePath, 'utf8');
  await connection.set(false);
  await assert.rejects(nexNote.withScore('get_score_summary', 'score-1'), /switch on "AI agents may work in Nex Note"/);

  // Someone who kept the secret has no use for it, neither now nor after the next switch.
  const kept = join(folder(), 'kept.json');
  writeFileSync(kept, old);
  const stranger = createNexNote([kept], toRoute);
  await assert.rejects(stranger.openScores(), /agent_disabled/);
  await connection.set(true);
  await assert.rejects(stranger.openScores(), /unauthorized/);
});

test('the secret goes to this computer only', async () => {
  const file = join(folder(), 'agent-connection.json');
  let sent = 0;
  const nexNote = createNexNote([file], (async () => { sent += 1; return Response.json({ result: { scores: [] } }); }) as typeof fetch);
  for (const url of ['http://example.com', 'https://127.0.0.1', 'http://127.0.0.1.example.com:27417', 'nonsense']) {
    writeFileSync(file, JSON.stringify({ version: 1, url, secret: 's'.repeat(43) }));
    await assert.rejects(nexNote.openScores(), /does not answer/);
  }
  assert.equal(sent, 0);
});

test('the extension looks where the desktop app has its data', () => {
  assert.deepEqual(connectionFiles({} as NodeJS.ProcessEnv, 'darwin', '/Users/x'), [
    '/Users/x/Library/Application Support/Nex Note/agent-connection.json',
    '/Users/x/Library/Application Support/Nex Note Dev/agent-connection.json',
  ]);
  assert.equal(connectionFiles({} as NodeJS.ProcessEnv, 'linux', '/home/x')[0], '/home/x/.config/Nex Note/agent-connection.json');
});

test('the manifest names the tools that the server has', () => {
  const manifest = JSON.parse(readFileSync('integrations/claude-desktop/manifest.json', 'utf8'));
  assert.deepEqual(manifest.tools.map((tool: { name: string }) => tool.name), TOOLS.map((tool) => tool.name));
});
