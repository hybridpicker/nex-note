// Score files the user chose in the save dialog. The renderer never sees or sends a path: it gets an
// id for the chosen file and may write to that file again, also after a restart.

const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const FORMATS = ['musicxml', 'mxl', 'nxn'];
const filters = (text) => ({
  musicxml: { name: 'MusicXML', extensions: ['musicxml', 'xml'] },
  mxl: { name: text('packedFiles'), extensions: ['mxl'] },
  nxn: { name: text('projectFiles'), extensions: ['nxn'] },
});

function formatOf(filePath) {
  const extension = path.extname(filePath).slice(1).toLowerCase();
  if (extension === 'xml') return 'musicxml';
  return FORMATS.includes(extension) ? extension : null;
}

function safeBaseName(value) {
  const base = path.basename(typeof value === 'string' ? value : '').replace(/\.(musicxml|xml|mxl|nxn)$/i, '');
  return base.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_').trim().slice(0, 120) || 'score';
}

/** A crash or a full disk while writing must not damage the file that is there. */
async function writeWhole(filePath, data) {
  const temporary = path.join(path.dirname(filePath), `.${path.basename(filePath)}.${process.pid}.tmp`);
  try {
    await fs.writeFile(temporary, data);
    await fs.rename(temporary, filePath);
  } catch (error) {
    await fs.rm(temporary, { force: true }).catch(() => {});
    throw error;
  }
}

function createScoreFiles({ dialog, getWindow, userDataPath, documentsPath, text }) {
  const registry = path.join(userDataPath, 'score-files.json');
  let files = null;

  async function load() {
    if (files) return files;
    try {
      files = new Map(Object.entries(JSON.parse(await fs.readFile(registry, 'utf8'))));
    } catch {
      files = new Map();
    }
    return files;
  }

  return {
    async choose(payload) {
      const window = getWindow();
      if (!window) return { ok: false, reason: 'no-window' };
      const known = await load();
      const preferred = FORMATS.includes(payload?.format) ? payload.format : 'musicxml';
      const previous = known.get(payload?.fileId);
      const result = await dialog.showSaveDialog(window, {
        title: text('saveAsTitle'),
        defaultPath: path.join(previous ? path.dirname(previous) : documentsPath, `${safeBaseName(payload?.suggestedName)}.${preferred}`),
        filters: [preferred, ...FORMATS.filter((format) => format !== preferred)].map((format) => filters(text)[format]),
      });
      if (result.canceled || !result.filePath) return { ok: false, reason: 'canceled' };
      const filePath = formatOf(result.filePath) ? result.filePath : `${result.filePath}.${preferred}`;
      const fileId = [...known].find(([, value]) => value === filePath)?.[0] ?? randomUUID();
      known.set(fileId, filePath);
      await writeWhole(registry, JSON.stringify(Object.fromEntries(known)));
      return { ok: true, fileId, name: path.basename(filePath), format: formatOf(filePath) };
    },
    async write(payload) {
      const filePath = (await load()).get(payload?.fileId);
      if (!filePath) return { ok: false, reason: 'unknown-file' };
      const { data } = payload;
      if (typeof data !== 'string' && !(data instanceof Uint8Array)) return { ok: false, reason: 'no-data' };
      if (data.length === 0) return { ok: false, reason: 'no-data' };
      try {
        await writeWhole(filePath, data);
        return { ok: true };
      } catch (error) {
        return { ok: false, reason: error?.code === 'ENOENT' ? 'folder-missing' : (error?.code ?? 'failed') };
      }
    },
  };
}

module.exports = { createScoreFiles, formatOf, safeBaseName, writeWhole };
