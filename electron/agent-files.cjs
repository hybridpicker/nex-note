'use strict';

// Files an agent exports (electron/agent-connection.cjs has the switch). They go to the Downloads folder and
// never replace a file that is there. The window names a file and never sees or sends a path.
//
// IPC (via ipcMain.handle, renderer side in electron/preload.cjs as window.nexNoteAgentFiles):
//   nex-note:agent-files:write  { name, data }  -> { ok, name } | { ok: false, reason }
//   nex-note:agent-files:pdf    { name }        -> the same, with the pages the window has ready for print

const fs = require('node:fs/promises');
const path = require('node:path');
const { isLocalAppSender } = require('./secure-keys.cjs');

const CHANNELS = Object.freeze({ write: 'nex-note:agent-files:write', pdf: 'nex-note:agent-files:pdf' });
const EXTENSIONS = new Set(['.musicxml', '.mxl', '.mid', '.wav', '.abc', '.zip', '.pdf']);
const MOST_COPIES = 200;

/** The name without anything a path or a file system could take amiss, or null for a type that is not exported. */
function safeFileName(value) {
  const base = path.basename(typeof value === 'string' ? value : '');
  const extension = path.extname(base).toLowerCase();
  if (!EXTENSIONS.has(extension)) return null;
  const stem = base.slice(0, -extension.length).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_').replace(/^[.\s]+/, '').trim().slice(0, 120);
  return { stem: stem || 'score', extension };
}

function createAgentFiles({ downloadsPath, isAllowed, printPdf, fsImpl = fs }) {
  async function store(name, data) {
    for (let copy = 1; copy <= MOST_COPIES; copy += 1) {
      const candidate = `${name.stem}${copy > 1 ? ` (${copy})` : ''}${name.extension}`;
      try {
        // wx: fails when the file exists, also when it appeared this very moment.
        await fsImpl.writeFile(path.join(downloadsPath(), candidate), data, { flag: 'wx' });
        return { ok: true, name: candidate };
      } catch (error) {
        if (error?.code !== 'EEXIST') return { ok: false, reason: error?.code ?? 'failed' };
      }
    }
    return { ok: false, reason: 'too-many-copies' };
  }

  return {
    async write(payload) {
      if (!(await isAllowed())) return { ok: false, reason: 'agent-off' };
      const name = safeFileName(payload?.name);
      if (!name) return { ok: false, reason: 'unknown-type' };
      const data = payload.data;
      if (!(data instanceof Uint8Array) || data.length === 0) return { ok: false, reason: 'no-data' };
      return store(name, data);
    },
    async pdf(payload) {
      if (!(await isAllowed())) return { ok: false, reason: 'agent-off' };
      const name = safeFileName(payload?.name);
      if (name?.extension !== '.pdf') return { ok: false, reason: 'unknown-type' };
      let data;
      try {
        data = await printPdf();
      } catch {
        return { ok: false, reason: 'print-failed' };
      }
      return data ? store(name, data) : { ok: false, reason: 'no-window' };
    },
  };
}

function registerAgentFilesIpc(ipcMain, files, isTrustedSender = isLocalAppSender) {
  const guarded = (handler) => (event, payload) => (isTrustedSender(event) ? handler(payload) : { ok: false, reason: 'not-allowed' });
  ipcMain.handle(CHANNELS.write, guarded((payload) => files.write(payload)));
  ipcMain.handle(CHANNELS.pdf, guarded((payload) => files.pdf(payload)));
}

module.exports = { CHANNELS, createAgentFiles, registerAgentFilesIpc, safeFileName };
