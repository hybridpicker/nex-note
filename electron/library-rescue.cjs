// Versions up to 0.1.0 served the app at another port on every start, so every start had a library of
// its own that no later start could see. The scores are still in the profile. This collects them once;
// the renderer stores them in the library and then reports back, and only then the rescue is marked done.

const fs = require('node:fs/promises');
const path = require('node:path');
const { readLevelDb } = require('./leveldb-reader.cjs');

const MARKER = 'library-rescue.json';
const LIBRARY_KEY = 'nex-note:score-library';
const KEY_PATTERN = /^_http:\/\/127\.0\.0\.1:(\d+)(?:\/)?(?:\^[^\0]*)?\0([\s\S]*)$/;

/** Chromium stores strings with one leading byte: 1 for Latin-1, 0 for UTF-16. */
function decodeStorageString(buffer) {
  return buffer[0] === 0 ? buffer.subarray(1).toString('utf16le') : buffer.subarray(1).toString('latin1');
}

function parseEntries(value) {
  try {
    const parsed = JSON.parse(decodeStorageString(value));
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((entry) => entry && typeof entry === 'object' && typeof entry.id === 'string'
      && (entry.xml || entry.nativeProject?.sourceMusicXml));
  } catch {
    return [];
  }
}

/** The scores of every former address, the newest first; `currentPort` is the library in use. */
async function collectFormerLibraries(userDataPath, currentPort) {
  const wantsLibrary = (key) => {
    const match = KEY_PATTERN.exec(key.toString('latin1'));
    return Boolean(match) && Number(match[1]) !== currentPort
      && decodeStorageString(Buffer.from(match[2], 'latin1')) === LIBRARY_KEY;
  };
  const found = await readLevelDb(path.join(userDataPath, 'Local Storage', 'leveldb'), wantsLibrary);
  return found.flatMap(({ value }) => parseEntries(value))
    .sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0));
}

function createLibraryRescue({ userDataPath, currentPort }) {
  const marker = path.join(userDataPath, MARKER);
  let collected = null;
  return {
    /** Resolves with the scores to add, empty once the rescue is done. */
    collect() {
      collected ??= fs.access(marker).then(
        () => [],
        () => collectFormerLibraries(userDataPath, currentPort),
      );
      return collected;
    },
    async markDone() {
      await fs.writeFile(marker, `${JSON.stringify({ version: 1, done: true })}\n`);
      collected = Promise.resolve([]);
    },
  };
}

module.exports = { collectFormerLibraries, createLibraryRescue };
