const { contextBridge, ipcRenderer } = require('electron');

const validMenuCommandPattern = /^(file|edit|view|help):[A-Za-z0-9]+$/;

function markElectronDocument() {
  if (typeof document === 'undefined' || !document.documentElement) return;
  document.documentElement.classList.add('nex-note-electron');
  // Linux hides the native menu bar (tiling WM), so the in-app menus must stay visible.
  if (process.platform === 'linux') document.documentElement.classList.add('nex-note-linux');
  if (process.platform === 'win32') document.documentElement.classList.add('nex-note-windows');
}

markElectronDocument();
globalThis.addEventListener?.('DOMContentLoaded', markElectronDocument);

function isOpenFilePayload(payload) {
  return Boolean(payload)
    && typeof payload.name === 'string'
    && typeof payload.base64 === 'string'
    && (typeof payload.type === 'string' || typeof payload.type === 'undefined');
}

function isOpenFileBatchPayload(payload) {
  return Boolean(payload)
    && Array.isArray(payload.files)
    && payload.files.length > 0
    && (typeof payload.name === 'string' || typeof payload.name === 'undefined')
    && payload.files.every(isOpenFilePayload);
}

// AI provider keys in the OS keychain (electron/secure-keys.cjs). One provider per call; the
// renderer never receives every key at once.
const secureKeyProviders = new Set(['ollama', 'openai', 'claude', 'gemini']);
function secureKeyCall(channel, payload) {
  return ipcRenderer.invoke(channel, payload).catch(() => ({ ok: false, error: 'Secure key storage is not available.' }));
}
function secureKeyProvider(provider) {
  return secureKeyProviders.has(provider) ? provider : '';
}

contextBridge.exposeInMainWorld('nexNoteSecureKeys', {
  isAvailable() {
    return secureKeyCall('nex-note:secure-keys:available');
  },
  list() {
    return secureKeyCall('nex-note:secure-keys:list');
  },
  get(provider) {
    return secureKeyCall('nex-note:secure-keys:get', { provider: secureKeyProvider(provider) });
  },
  set(provider, key) {
    return secureKeyCall('nex-note:secure-keys:set', {
      provider: secureKeyProvider(provider),
      key: typeof key === 'string' ? key : '',
    });
  },
  delete(provider) {
    return secureKeyCall('nex-note:secure-keys:delete', { provider: secureKeyProvider(provider) });
  },
});

// Whether an agent such as Claude Desktop may work in the app (electron/agent-connection.cjs).
const agentAccessCall = (channel, payload) => ipcRenderer.invoke(channel, payload).catch(() => ({ ok: false, on: false }));
contextBridge.exposeInMainWorld('nexNoteAgentAccess', {
  get() {
    return agentAccessCall('nex-note:agent-access:get');
  },
  set(on) {
    return agentAccessCall('nex-note:agent-access:set', { on: on === true });
  },
  // A new chat in Claude Desktop with this text, not sent (electron/ask-claude.cjs).
  ask(text) {
    return agentAccessCall('nex-note:agent-access:ask', { text: String(text) });
  },
});

// Exports an agent asked for: into the Downloads folder, never over a file that is there (electron/agent-files.cjs).
const agentFileCall = (channel, payload) => ipcRenderer.invoke(channel, payload).catch(() => ({ ok: false, reason: 'failed' }));
contextBridge.exposeInMainWorld('nexNoteAgentFiles', {
  write(name, data) {
    return agentFileCall('nex-note:agent-files:write', { name: String(name), data });
  },
  pdf(name) {
    return agentFileCall('nex-note:agent-files:pdf', { name: String(name) });
  },
});

// The folder that keeps the libraries of several devices alike (electron/sync-folder.cjs).
const syncFolderCall = (action, payload) => ipcRenderer.invoke('nex-note:sync-folder', { action, ...payload });
contextBridge.exposeInMainWorld('nexNoteSyncFolder', {
  platform: process.platform,
  status() { return syncFolderCall('status'); },
  choose() { return syncFolderCall('choose'); },
  forget() { return syncFolderCall('forget'); },
  list() { return syncFolderCall('list'); },
  read(name) { return syncFolderCall('read', { name: String(name) }); },
  write(name, data) { return syncFolderCall('write', { name: String(name), data: String(data) }); },
});

// A newer Release and what the user does about it (electron/release-updates.cjs).
const updateActions = new Set(['download', 'restart', 'check']);
contextBridge.exposeInMainWorld('nexNoteReleaseUpdate', {
  get() {
    return ipcRenderer.invoke('nex-note:release-update:get').catch(() => null);
  },
  act(action) {
    if (!updateActions.has(action)) return Promise.resolve({ ok: false });
    return ipcRenderer.invoke('nex-note:release-update:act', action).catch(() => ({ ok: false }));
  },
  onState(callback) {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, state) => {
      if (state && typeof state.status === 'string') callback(state);
    };
    ipcRenderer.on('nex-note:release-update:state', listener);
    return () => ipcRenderer.removeListener('nex-note:release-update:state', listener);
  },
});

contextBridge.exposeInMainWorld('nexNoteElectron', {
  isElectron: true,
  onMenuCommand(callback) {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, commandId) => {
      if (typeof commandId === 'string' && validMenuCommandPattern.test(commandId)) {
        callback(commandId);
      }
    };
    ipcRenderer.on('nex-note:menu-command', listener);
    return () => ipcRenderer.removeListener('nex-note:menu-command', listener);
  },
  onOpenFile(callback) {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, payload) => {
      if (isOpenFilePayload(payload) || isOpenFileBatchPayload(payload)) {
        callback(payload);
      }
    };
    ipcRenderer.on('nex-note:open-file', listener);
    ipcRenderer.send('nex-note:open-file-ready');
    return () => ipcRenderer.removeListener('nex-note:open-file', listener);
  },
  /** `reading` as soon as a file is on its way, `unreadable` when the file could not be read. */
  onOpenFileNotice(callback) {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, notice) => {
      if (notice && typeof notice.name === 'string' && ['reading', 'unreadable'].includes(notice.state)) callback(notice);
    };
    ipcRenderer.on('nex-note:open-file-notice', listener);
    return () => ipcRenderer.removeListener('nex-note:open-file-notice', listener);
  },
  openFileDialog() {
    return ipcRenderer.invoke('nex-note:open-file-dialog');
  },
  listUserTemplates() {
    return ipcRenderer.invoke('nex-note:list-user-templates');
  },
  readUserTemplateSample(payload) {
    return ipcRenderer.invoke('nex-note:read-user-template-sample', payload);
  },
  formerLibraries() {
    return ipcRenderer.invoke('nex-note:former-libraries');
  },
  formerLibrariesStored() {
    return ipcRenderer.invoke('nex-note:former-libraries-stored');
  },
  onCloseRequest(callback) {
    if (typeof callback !== 'function') return () => {};
    const listener = async (_event, id) => {
      ipcRenderer.send('nex-note:close-seen', id);
      let close = false;
      try {
        close = (await callback()) === true;
      } finally {
        ipcRenderer.send('nex-note:close-answer', { id, close });
      }
    };
    ipcRenderer.on('nex-note:close-request', listener);
    ipcRenderer.send('nex-note:close-guard-ready');
    return () => ipcRenderer.removeListener('nex-note:close-request', listener);
  },
  chooseScoreFile(payload) {
    return ipcRenderer.invoke('nex-note:choose-score-file', {
      suggestedName: String(payload?.suggestedName || 'score'),
      format: String(payload?.format || ''),
      fileId: String(payload?.fileId || ''),
    });
  },
  writeScoreFile(fileId, data) {
    return ipcRenderer.invoke('nex-note:write-score-file', { fileId: String(fileId), data });
  },
  exportPdf(suggestedName) {
    return ipcRenderer.invoke('nex-note:export-pdf', { suggestedName: String(suggestedName || 'score') });
  },
  performNativeEditCommand(command) {
    return ipcRenderer.invoke('nex-note:native-edit-command', command);
  },
  updateMenuState(state) {
    if (!state || typeof state !== 'object') return;
    ipcRenderer.send('nex-note:update-menu-state', {
      hasScore: Boolean(state.hasScore),
      hasCoreDocument: Boolean(state.hasCoreDocument),
      canUndo: Boolean(state.canUndo),
      canRedo: Boolean(state.canRedo),
      hasSelection: Boolean(state.hasSelection),
      activeViewMode: typeof state.activeViewMode === 'string' ? state.activeViewMode : undefined,
      printView: Boolean(state.printView),
      locale: typeof state.locale === 'string' ? state.locale : undefined,
    });
  },
});
