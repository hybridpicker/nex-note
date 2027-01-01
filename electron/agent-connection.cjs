'use strict';

// The switch "AI agents may work in Nex Note" of the desktop app. While it is on,
// <userData>/agent-connection.json (mode 0600) holds the address of the app's own server and a random
// secret; the package for Claude Desktop (integrations/claude-desktop) reads both from there, and the
// server checks the secret against the same file (lib/local-agent-access.ts). Off means: no file.
// Each start of the app makes a new secret. It is never logged and never handed to the window.
//
// IPC (via ipcMain.handle, renderer side in electron/preload.cjs as window.nexNoteAgentAccess):
//   nex-note:agent-access:get           -> { ok, on, launcher? }
//   nex-note:agent-access:set  { on }   -> { ok, on, launcher? }
// `launcher` is the program that agents start (electron/agent-launcher.cjs), only while the switch is on.

const { randomBytes } = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const { isLocalAppSender } = require('./secure-keys.cjs');

const AGENT_CONNECTION_FILENAME = 'agent-connection.json';
const CHANNELS = Object.freeze({ get: 'nex-note:agent-access:get', set: 'nex-note:agent-access:set' });

/** `onChange` hears whether an agent is allowed: once the server starts, and after each use of the switch. */
function createAgentConnection({ userDataPath, fsImpl = fs, onChange = () => {}, writeLauncher = async () => null }) {
  const filePath = path.join(userDataPath, AGENT_CONNECTION_FILENAME);
  let serverUrl = null;
  let launcher = null;
  let queue = Promise.resolve();

  // One after the other, so two quick clicks end as the last one says.
  function exclusive(task) {
    const run = queue.then(task, task);
    queue = run.catch(() => {});
    return run;
  }

  async function isOn() {
    try {
      await fsImpl.access(filePath);
      return true;
    } catch {
      return false;
    }
  }

  const state = (on) => ({ ok: true, on, ...(on && launcher ? { launcher } : {}) });

  /** Without it the switch works all the same; only the settings have nothing to copy. */
  async function renewLauncher() {
    launcher = await Promise.resolve(writeLauncher(filePath)).catch(() => null);
  }

  async function write() {
    await fsImpl.mkdir(userDataPath, { recursive: true });
    const temp = `${filePath}.${process.pid}.tmp`;
    const connection = { version: 1, url: serverUrl, secret: randomBytes(32).toString('base64url') };
    await fsImpl.writeFile(temp, JSON.stringify(connection), { encoding: 'utf8', mode: 0o600 });
    await fsImpl.rename(temp, filePath);
  }

  return {
    filePath,
    isOn,
    /** Before the server starts: an allowed agent finds it at its address of today, with a new secret. */
    serverStarts(url) {
      return exclusive(async () => {
        serverUrl = url;
        const on = await isOn();
        if (on) { await write(); await renewLauncher(); }
        onChange(on);
      });
    },
    async get() {
      if (!serverUrl) return { ok: false, on: false };
      return state(await isOn());
    },
    set(on) {
      return exclusive(async () => {
        if (!serverUrl) return { ok: false, on: false };
        try {
          if (!on) await fsImpl.rm(filePath, { force: true });
          else if (!(await isOn())) { await write(); await renewLauncher(); }
          onChange(Boolean(on));
          return state(Boolean(on));
        } catch {
          return { ok: false, on: await isOn() };
        }
      });
    },
  };
}

function registerAgentConnectionIpc(ipcMain, connection, isTrustedSender = isLocalAppSender) {
  const guarded = (handler) => (event, payload) => (isTrustedSender(event) ? handler(payload) : { ok: false, on: false });
  ipcMain.handle(CHANNELS.get, guarded(() => connection.get()));
  ipcMain.handle(CHANNELS.set, guarded((payload) => connection.set(payload?.on === true)));
}

/**
 * Hears the app's own server (src/nex-note/server/live-windows.ts), which asks for a window when an agent needs one
 * and the user has closed the last. A window that is there stays as it is: it may still be loading.
 */
function createAgentWindowOpener({ isAllowed, hasWindow, openWindow }) {
  return async (message) => {
    if (message?.type !== 'nex-note:open-window' || !(await isAllowed()) || hasWindow()) return;
    await openWindow();
  };
}

module.exports = { AGENT_CONNECTION_FILENAME, CHANNELS, createAgentConnection, createAgentWindowOpener, registerAgentConnectionIpc };
