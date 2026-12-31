// The folder that keeps the libraries of several devices alike (lib/score-sync.ts decides what goes
// in it). The renderer never sees or sends a path: only the name of the folder, and plain file names.

const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { writeWhole } = require('./score-files.cjs');

const SUBFOLDER = 'Nex Note Sync';
const FILE = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.json$/;
/** iCloud Drive on older systems: `.name.icloud` stands for a file that is not on this Mac yet. */
const PLACEHOLDER = /^\.(.+)\.icloud$/;

function createSyncFolder({ dialog, getWindow, userDataPath, text, platform = process.platform, homePath = os.homedir() }) {
  const registry = path.join(userDataPath, 'sync-folder.json');
  let chosen;

  async function parent() {
    if (chosen === undefined) {
      try {
        chosen = JSON.parse(await fs.readFile(registry, 'utf8')).folder ?? null;
      } catch {
        chosen = null;
      }
    }
    return chosen;
  }

  async function folder() {
    const base = await parent();
    if (!base) throw new Error('no-folder');
    // Never make the chosen folder again: a disk or cloud service that is away would get a second one.
    await fs.access(base);
    if (path.basename(base) === SUBFOLDER) return base;
    const inside = path.join(base, SUBFOLDER);
    await fs.mkdir(inside, { recursive: true });
    return inside;
  }

  async function suggestedPath() {
    const cloud = path.join(homePath, 'Library', 'Mobile Documents', 'com~apple~CloudDocs');
    if (platform === 'darwin' && await fs.access(cloud).then(() => true, () => false)) return cloud;
    return homePath;
  }

  function fileIn(directory, name) {
    if (typeof name !== 'string' || !FILE.test(name)) throw new Error('bad-name');
    return path.join(directory, name);
  }

  return {
    async status() {
      const base = await parent();
      return { folder: base ? path.basename(base) : null };
    },
    async choose() {
      const window = getWindow();
      if (!window) return { ok: false };
      const result = await dialog.showOpenDialog(window, {
        title: text('syncFolderTitle'),
        buttonLabel: text('syncFolderChoose'),
        defaultPath: (await parent()) ?? await suggestedPath(),
        properties: ['openDirectory', 'createDirectory'],
      });
      if (result.canceled || !result.filePaths?.[0]) return { ok: false };
      chosen = result.filePaths[0];
      await writeWhole(registry, JSON.stringify({ folder: chosen }));
      return { ok: true, folder: path.basename(chosen) };
    },
    async forget() {
      chosen = null;
      await fs.rm(registry, { force: true });
    },
    async list() {
      const directory = await folder();
      const files = [];
      for (const name of await fs.readdir(directory)) {
        const waiting = PLACEHOLDER.exec(name)?.[1];
        if (waiting && FILE.test(waiting)) files.push({ name: waiting, stamp: 'pending', pending: true });
        if (!FILE.test(name)) continue;
        const stat = await fs.stat(path.join(directory, name)).catch(() => null);
        if (stat?.isFile()) files.push({ name, stamp: `${Math.round(stat.mtimeMs)}-${stat.size}` });
      }
      return files;
    },
    async read(name) {
      return fs.readFile(fileIn(await folder(), name), 'utf8');
    },
    async write(name, data) {
      if (typeof data !== 'string' || !data) throw new Error('no-data');
      await writeWhole(fileIn(await folder(), name), data);
    },
  };
}

function registerSyncFolderIpc(ipcMain, syncFolder) {
  ipcMain.handle('nex-note:sync-folder', (_event, call) => {
    switch (call?.action) {
      case 'status': return syncFolder.status();
      case 'choose': return syncFolder.choose();
      case 'forget': return syncFolder.forget();
      case 'list': return syncFolder.list();
      case 'read': return syncFolder.read(call.name);
      case 'write': return syncFolder.write(call.name, call.data);
      default: throw new Error('unknown');
    }
  });
}

module.exports = { createSyncFolder, registerSyncFolderIpc };
