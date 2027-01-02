import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createCloseGuard } = require('../electron/close-guard.cjs');
const { createAppTexts } = require('../electron/app-texts.cjs');
const { createScoreFiles, safeBaseName } = require('../electron/score-files.cjs');

function desktop(dialogResponse = 0) {
  const app = Object.assign(new EventEmitter(), { quits: 0, quit() { app.quits += 1; } });
  const ipcMain = new EventEmitter();
  const sent: number[] = [];
  const contents = Object.assign(new EventEmitter(), {
    isDestroyed: () => false,
    isCrashed: () => false,
    send: (_channel: string, id: number) => { sent.push(id); },
  });
  const window = Object.assign(new EventEmitter(), {
    webContents: contents, destroyed: false, isDestroyed: () => window.destroyed, destroy() { window.destroyed = true; },
  });
  const asked: string[] = [];
  const dialog = { showMessageBox: async (_window: unknown, options: { message: string }) => { asked.push(options.message); return { response: dialogResponse }; } };
  const guard = createCloseGuard({ app, dialog, ipcMain, text: createAppTexts({ userDataPath: '/nowhere' }).text, seenTimeoutMs: 10 });
  guard.attach(window);
  const close = () => {
    let prevented = false;
    window.emit('close', { preventDefault: () => { prevented = true; } });
    return prevented;
  };
  return { app, asked, close, contents, guard, ipcMain, sent, window };
}

test('a window whose page cannot answer closes at once', () => {
  const { close, sent } = desktop();
  assert.equal(close(), false);
  assert.deepEqual(sent, []);
});

test('quitting goes on when the page agrees and stops when it does not', () => {
  const { app, close, contents, ipcMain, sent, window } = desktop();
  ipcMain.emit('nex-note:close-guard-ready', { sender: contents });
  app.emit('before-quit');
  assert.equal(close(), true);
  ipcMain.emit('nex-note:close-seen', { sender: contents }, sent[0]);
  ipcMain.emit('nex-note:close-answer', { sender: contents }, { id: sent[0], close: false });
  assert.equal(window.destroyed, false);
  assert.equal(app.quits, 0);
  // Closing the window later is not a quit any more.
  close();
  ipcMain.emit('nex-note:close-answer', { sender: contents }, { id: sent[1], close: true });
  assert.equal(window.destroyed, true);
  assert.equal(app.quits, 0);
});

test('a restart asks first, leaves the window open and then closes without a second question', async () => {
  const { app, close, contents, guard, ipcMain, sent, window } = desktop();
  assert.equal(await guard.mayRestart(window), true, 'a page that cannot answer has nothing to ask');
  ipcMain.emit('nex-note:close-guard-ready', { sender: contents });
  const refused = guard.mayRestart(window);
  assert.equal(await guard.mayRestart(window), false, 'one question at a time');
  ipcMain.emit('nex-note:close-answer', { sender: contents }, { id: sent[0], close: false });
  assert.equal(await refused, false);
  assert.equal(close(), true, 'the window is still guarded');
  ipcMain.emit('nex-note:close-answer', { sender: contents }, { id: sent[1], close: false });
  const agreed = guard.mayRestart(window);
  ipcMain.emit('nex-note:close-answer', { sender: contents }, { id: sent[2], close: true });
  assert.equal(await agreed, true);
  assert.equal(window.destroyed, false);
  assert.equal(app.quits, 0);
  assert.equal(close(), false);
  assert.equal(sent.length, 3);
});

test('a page that does not react lets the user decide', async () => {
  const { asked, close, contents, ipcMain, window } = desktop(1);
  ipcMain.emit('nex-note:close-guard-ready', { sender: contents });
  close();
  await new Promise((resolve) => { setTimeout(resolve, 60); });
  assert.equal(asked.length, 1);
  assert.equal(window.destroyed, true);
});

test('score files are written whole, only where the user chose, and found again after a restart', async () => {
  const root = mkdtempSync(join(tmpdir(), 'nex-note-files-'));
  try {
    const create = (filePath: string) => createScoreFiles({
      text: createAppTexts({ userDataPath: '/nowhere' }).text,
      dialog: { showSaveDialog: async () => ({ canceled: false, filePath }) },
      getWindow: () => ({}), userDataPath: root, documentsPath: root,
    });
    const chosen = await create(join(root, 'Song')).choose({ suggestedName: 'Song', format: 'mxl' });
    assert.equal(chosen.name, 'Song.mxl');
    const later = create(join(root, 'Song.mxl'));
    assert.deepEqual(await later.write({ fileId: chosen.fileId, data: new Uint8Array([1, 2]) }), { ok: true });
    assert.deepEqual([...readFileSync(join(root, 'Song.mxl'))], [1, 2]);
    assert.equal((await later.write({ fileId: chosen.fileId, data: '' })).ok, false, 'an empty score never replaces a file');
    assert.equal((await later.write({ fileId: join(root, 'other'), data: 'x' })).ok, false);
    assert.equal((await later.choose({ suggestedName: 'Song' })).fileId, chosen.fileId);
    assert.deepEqual(readdirSync(root).filter((name) => name.endsWith('.tmp')), []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
  assert.equal(safeBaseName('../../a/b.musicxml'), 'b');
});
