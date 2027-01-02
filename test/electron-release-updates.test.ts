import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { UPDATE_DISMISSAL_MS, dismissUpdate, parseDismissal, releasePageUrl, showsUpdate, type UpdateState } from '../lib/update-notice.ts';

const require = createRequire(import.meta.url);
const updates = require('../electron/release-updates.cjs');

const HOUR = 60 * 60 * 1000;
const settle = async () => { for (let i = 0; i < 20; i += 1) await new Promise((resolve) => setImmediate(resolve)); };

type Setup = {
  automatic?: boolean | null; consent?: number; platform?: string; env?: Record<string, string>;
  check?: () => Promise<unknown>; feed?: () => Promise<string>; confirmRestart?: () => Promise<boolean>;
};

const found = (version: string, isUpdateAvailable = true) => async () => ({ isUpdateAvailable, updateInfo: { version } });

async function desktop(setup: Setup = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'nex-release-updates-'));
  if (setup.automatic !== undefined && setup.automatic !== null) await updates.writePreferences(dir, { automaticChecks: setup.automatic });
  const calls = { checks: 0, downloads: 0, installs: 0, feeds: 0, windows: 0 };
  const dialogs: string[] = [];
  const states: UpdateState[] = [];
  const world = {
    check: setup.check ?? found('0.2.0'),
    download: async (): Promise<unknown> => [],
  };
  const autoUpdater = Object.assign(new EventEmitter(), {
    autoInstallOnAppQuit: true,
    checkForUpdates: () => { calls.checks += 1; return world.check(); },
    downloadUpdate: () => { calls.downloads += 1; return world.download(); },
    quitAndInstall: () => { calls.installs += 1; },
  });
  const controller = updates.createReleaseUpdateController({
    app: { getLocale: () => 'en-US', getPath: () => dir, getVersion: () => '0.1.9' },
    dialog: { showMessageBox: async (options: { message: string }) => { dialogs.push(options.message); return { response: setup.consent ?? 0 }; } },
    getWindow: () => null,
    loadUpdater: () => ({ autoUpdater }),
    fetchFeed: () => { calls.feeds += 1; return (setup.feed ?? (async () => 'version: 0.2.0\n'))(); },
    showWindow: async () => { calls.windows += 1; },
    confirmRestart: setup.confirmRestart,
    platform: setup.platform ?? 'darwin',
    env: setup.env ?? {},
  });
  controller.onStateChanged((state: UpdateState) => states.push(state));
  return { autoUpdater, calls, controller, dialogs, states, world };
}

test('only a higher version is newer', () => {
  const newer = updates.isNewerVersion;
  assert.equal(newer('0.1.10', '0.1.9'), true);
  assert.equal(newer('1.0.0', '0.9.9'), true);
  assert.equal(newer('0.1.9', '0.1.9'), false);
  assert.equal(newer('0.1.8', '0.1.9'), false);
  assert.equal(newer('0.2.0', '0.2.0-beta.2'), true);
  assert.equal(newer('0.2.0-beta.10', '0.2.0-beta.2'), true);
  assert.equal(newer('0.2.0-beta', '0.2.0'), false);
  assert.equal(newer('0.2.0+build', '0.2.0'), false);
  for (const wrong of [null, undefined, '', 'latest', '1.2', '9.9.9/../x']) assert.equal(newer(wrong, '0.1.9'), false);
});

for (const platform of ['darwin', 'linux']) {
  test(`without consent nothing is asked of GitHub (${platform})`, async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1_000_000 });
    const { calls, controller, dialogs } = await desktop({ automatic: null, consent: 1, platform });
    await controller.start();
    assert.deepEqual(dialogs, ['Check for updates automatically?']);
    t.mock.timers.tick(24 * HOUR);
    controller.checkIfStale();
    await settle();
    assert.equal(calls.checks + calls.feeds, 0);
    assert.equal(controller.state.status, 'none');
  });
}

test('switching the checks off also stops the first one', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1_000_000 });
  const { calls, controller } = await desktop({ automatic: true });
  await controller.start();
  await controller.setAutomaticChecks(false);
  t.mock.timers.tick(24 * HOUR);
  await settle();
  assert.equal(calls.checks, 0);
});

test('an automatic find becomes a state, without a dialog or a download', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1_000_000 });
  const { calls, controller, dialogs, states } = await desktop({ automatic: true });
  await controller.start();
  t.mock.timers.tick(14_000);
  assert.equal(calls.checks, 0);
  t.mock.timers.tick(1_000);
  await settle();
  assert.deepEqual(dialogs, []);
  assert.equal(calls.downloads, 0);
  assert.equal(states.length, 1);
  const { status, version, currentVersion, mode } = controller.state;
  assert.deepEqual({ status, version, currentVersion, mode }, { status: 'available', version: '0.2.0', currentVersion: '0.1.9', mode: 'in-app' });
  assert.deepEqual(JSON.parse(JSON.stringify(controller.state)), controller.state);
});

test('a stale check is repeated on wake, a fresh one is not, and a failed one sooner', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1_000_000 });
  const { calls, controller, dialogs, world } = await desktop({ automatic: true });
  await controller.start();
  controller.checkIfStale();
  assert.equal(calls.checks, 0, 'the first check waits for its time');
  t.mock.timers.tick(15_000);
  await settle();
  t.mock.timers.tick(HOUR - 1);
  controller.checkIfStale();
  assert.equal(calls.checks, 1);
  t.mock.timers.tick(1);
  world.check = async () => { throw new Error('offline'); };
  controller.checkIfStale();
  await settle();
  assert.equal(calls.checks, 2);
  assert.equal(controller.state.status, 'available', 'a failed check forgets nothing');
  t.mock.timers.tick(5 * 60 * 1000);
  controller.checkIfStale();
  await settle();
  assert.equal(calls.checks, 3);
  assert.deepEqual(dialogs, []);
});

test('an older or equal version is never offered', async () => {
  for (const version of ['0.1.8', '0.1.9']) {
    const { controller, dialogs } = await desktop({ check: found(version) });
    await controller.checkNow();
    assert.equal(controller.state.status, 'none');
    assert.deepEqual(dialogs, ['Nex Note is up to date']);
  }
});

test('a check by hand answers, shows the notice again and never stays stuck', async () => {
  const { calls, controller, dialogs, world } = await desktop({ check: async () => { throw new Error('offline'); } });
  await controller.checkNow();
  assert.deepEqual(dialogs, ['Update check failed']);
  world.check = found('0.2.0');
  await controller.checkNow();
  await controller.checkNow();
  assert.equal(dialogs.length, 1);
  assert.equal(calls.windows, 2);
  assert.equal(controller.state.attention, 2);
  assert.equal(calls.checks, 3);
});

test('a check that hangs ends', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1_000_000 });
  const { controller, dialogs, world } = await desktop({ check: () => new Promise(() => {}) });
  const first = controller.checkNow();
  t.mock.timers.tick(60_000);
  await first;
  assert.deepEqual(dialogs, ['Update check failed']);
  world.check = found('0.2.0');
  await controller.checkNow();
  assert.equal(controller.state.status, 'available');
});

test('a user who asks during an automatic check gets its answer', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1_000_000 });
  let answer: (value: unknown) => void = () => {};
  const { calls, controller, dialogs } = await desktop({ automatic: true, check: () => new Promise((resolve) => { answer = resolve; }) });
  await controller.start();
  t.mock.timers.tick(15_000);
  await controller.checkNow();
  answer({ isUpdateAvailable: false, updateInfo: { version: '0.1.9' } });
  await settle();
  assert.equal(calls.checks, 1);
  assert.deepEqual(dialogs, ['Nex Note is up to date']);
});

test('a failed download shows an error, and the retry works', async () => {
  const { autoUpdater, calls, controller, dialogs, states, world } = await desktop();
  assert.equal(await controller.download(), false, 'nothing to download yet');
  await controller.checkNow();
  world.download = async () => { throw new Error('connection lost'); };
  await controller.download();
  assert.equal(controller.state.status, 'error');
  world.download = async () => {
    autoUpdater.emit('download-progress', { percent: 41.7 });
    autoUpdater.emit('download-progress', { percent: 41.9 });
    assert.equal(await controller.download(), false, 'one download at a time');
    return [];
  };
  await controller.download();
  assert.equal(controller.state.status, 'ready');
  assert.deepEqual(states.filter((state) => state.percent === 41).length, 1);
  assert.equal(calls.downloads, 2);
  assert.equal(calls.installs, 0, 'nothing is installed without a click');
  assert.equal(autoUpdater.autoInstallOnAppQuit, true, 'quitting installs what the user has downloaded');
  assert.deepEqual(dialogs, []);
});

test('the restart waits for the page and happens once', async () => {
  let agrees = false;
  const { autoUpdater, calls, controller } = await desktop({ confirmRestart: async () => agrees });
  await controller.checkNow();
  assert.equal(await controller.restart(), false);
  await controller.download();
  assert.equal(await controller.restart(), false);
  assert.equal(calls.installs, 0);
  assert.equal(controller.state.status, 'ready');
  agrees = true;
  assert.equal(await controller.restart(), true);
  assert.equal(await controller.restart(), false);
  assert.equal(calls.installs, 1);
  autoUpdater.emit('error', new Error('signature'));
  assert.equal(controller.state.status, 'error');
  await controller.download();
  assert.equal(await controller.restart(), true);
});

test('a package manager installation is told, and offered no download', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1_000_000 });
  const { calls, controller, dialogs } = await desktop({ automatic: true, platform: 'linux', feed: async () => "version: '0.2.0'\nfiles: []\n" });
  await controller.start();
  t.mock.timers.tick(15_000);
  await settle();
  assert.equal(controller.state.status, 'available');
  assert.equal(controller.state.mode, 'package-manager');
  assert.equal(await controller.download(), false);
  assert.equal(await controller.restart(), false);
  assert.deepEqual({ ...calls }, { checks: 0, downloads: 0, installs: 0, feeds: 1, windows: 0 });
  assert.deepEqual(dialogs, []);

  const broken = await desktop({ platform: 'linux', feed: async () => '<html>' });
  await broken.controller.checkNow();
  assert.deepEqual(broken.dialogs, ['Update check failed']);
});

test('the window may only ask for the three actions, and only from the app itself', async () => {
  const handlers = new Map<string, (event: unknown, payload?: unknown) => unknown>();
  const ipcMain = { handle: (channel: string, handler: (event: unknown, payload?: unknown) => unknown) => handlers.set(channel, handler) };
  const own = { senderFrame: { url: 'http://127.0.0.1:3000/' } };
  const foreign = { senderFrame: { url: 'https://example.com/' } };
  const { calls, controller } = await desktop();
  let current: unknown = null;
  updates.registerReleaseUpdateIpc(ipcMain, () => current);
  const get = handlers.get(updates.CHANNELS.get)!;
  const act = handlers.get(updates.CHANNELS.act)!;
  assert.equal(get(own), null, 'the Developer App has nothing to show');
  assert.deepEqual(await act(own, 'check'), { ok: false });
  current = controller;
  assert.equal(get(foreign), null);
  assert.deepEqual(await act(foreign, 'check'), { ok: false });
  for (const action of ['quit', 'setAutomaticChecks', undefined, { action: 'check' }]) assert.deepEqual(await act(own, action), { ok: false });
  assert.equal(calls.checks, 0);
  assert.deepEqual(await act(own, 'check'), { ok: true });
  await settle();
  assert.equal((get(own) as UpdateState).status, 'available');
  assert.deepEqual(await act(own, 'restart'), { ok: false });
});

test('"Later" hides the notice until the next start, for a day, or until something newer', () => {
  const state: UpdateState = { status: 'available', version: '0.2.0', currentVersion: '0.1.9', percent: 0, mode: 'in-app', run: 1, attention: 0 };
  const now = 5_000_000;
  const later = parseDismissal(JSON.stringify(dismissUpdate(state, now)));
  assert.equal(showsUpdate(null, null, now), false);
  assert.equal(showsUpdate({ ...state, status: 'none' }, null, now), false);
  assert.equal(showsUpdate(state, null, now), true);
  assert.equal(showsUpdate(state, later, now), false);
  assert.equal(showsUpdate(state, later, now + UPDATE_DISMISSAL_MS - 1), false);
  assert.equal(showsUpdate(state, later, now + UPDATE_DISMISSAL_MS), true);
  assert.equal(showsUpdate({ ...state, run: 2 }, later, now), true);
  assert.equal(showsUpdate({ ...state, version: '0.2.1' }, later, now), true);
  assert.equal(showsUpdate({ ...state, attention: 1 }, later, now), true);
  assert.equal(showsUpdate({ ...state, status: 'downloading' }, later, now), true);
  for (const wrong of [null, '', '{', '{}', '{"version":"1"}']) assert.equal(parseDismissal(wrong), null);
  assert.equal(releasePageUrl('0.2.0'), 'https://github.com/hybridpicker/nex-note/releases/tag/v0.2.0');
});
