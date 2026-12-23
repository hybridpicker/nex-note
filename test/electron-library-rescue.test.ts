import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { appPort, waitForFreePort, DEVELOPER_PORT, RELEASE_PORT } = require('../electron/app-origin.cjs');
const { snappyDecompress } = require('../electron/leveldb-reader.cjs');
const { createLibraryRescue } = require('../electron/library-rescue.cjs');

function varint(value: number) {
  const bytes: number[] = [];
  let rest = value;
  while (rest > 127) { bytes.push((rest % 128) | 128); rest = Math.floor(rest / 128); }
  return Buffer.from([...bytes, rest]);
}

/** One write batch as a LevelDB log holds it, split over its 32 KB blocks. */
function logFile(batches: Array<{ sequence: number; key: Buffer; value: Buffer | null }>) {
  const chunks: Buffer[] = [];
  let used = 0;
  for (const { sequence, key, value } of batches) {
    const header = Buffer.alloc(12);
    header.writeBigUInt64LE(BigInt(sequence));
    header.writeUInt32LE(1, 8);
    let data = Buffer.concat([
      header, Buffer.from([value ? 1 : 0]), varint(key.length), key, ...(value ? [varint(value.length), value] : []),
    ]);
    let first = true;
    do {
      if (32768 - used < 7) { chunks.push(Buffer.alloc(32768 - used)); used = 0; }
      const part = data.subarray(0, 32768 - used - 7);
      data = data.subarray(part.length);
      const last = data.length === 0;
      const head = Buffer.alloc(7);
      head.writeUInt16LE(part.length, 4);
      head[6] = first ? (last ? 1 : 2) : (last ? 4 : 3);
      chunks.push(head, part);
      used = (used + 7 + part.length) % 32768;
      first = false;
    } while (data.length > 0);
  }
  return Buffer.concat(chunks);
}

const storageKey = (origin: string) => Buffer.from(`_${origin}\0\x01nex-note:score-library`, 'latin1');
const latin1 = (value: unknown) => Buffer.from(`\x01${JSON.stringify(value)}`, 'latin1');
const utf16 = (value: unknown) => Buffer.concat([Buffer.from([0]), Buffer.from(JSON.stringify(value), 'utf16le')]);

function profile(file: Buffer) {
  const root = mkdtempSync(join(tmpdir(), 'nex-note-rescue-'));
  mkdirSync(join(root, 'Local Storage', 'leveldb'), { recursive: true });
  writeFileSync(join(root, 'Local Storage', 'leveldb', '000003.log'), file);
  return root;
}

test('the desktop app keeps its address from start to start', () => {
  assert.equal(appPort('release', {}), RELEASE_PORT);
  assert.equal(appPort('developer', {}), DEVELOPER_PORT);
  assert.notEqual(RELEASE_PORT, DEVELOPER_PORT);
  // Below what Linux (32768) and macOS (49152) hand out to other programs.
  assert.ok(RELEASE_PORT < 32768 && DEVELOPER_PORT < 32768);
  assert.equal(appPort('release', { NEX_NOTE_APP_PORT: '28001' }), 28001);
});

test('a port in use is waited for and then reported, never replaced', async () => {
  const server = createServer();
  await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  const { port } = server.address() as { port: number };
  assert.equal(await waitForFreePort(port, { timeoutMs: 50, intervalMs: 10 }), false);
  const waiting = waitForFreePort(port, { timeoutMs: 2000, intervalMs: 10 });
  server.close();
  assert.equal(await waiting, true);
});

test('the rescue finds the newest library of every former address and nothing else', async () => {
  const score = (id: string, updatedAt: number, size = 10) => ({ id, name: `${id}.musicxml`, xml: 'x'.repeat(size), updatedAt });
  const root = profile(logFile([
    { sequence: 1, key: storageKey('http://127.0.0.1:50001'), value: latin1([score('outdated', 1)]) },
    { sequence: 2, key: storageKey('http://127.0.0.1:50001'), value: latin1([score('large', 2, 90_000)]) },
    { sequence: 3, key: storageKey('http://127.0.0.1:50002'), value: utf16([{ ...score('unicode', 3), name: 'Übung → 2.musicxml' }]) },
    { sequence: 4, key: storageKey('http://127.0.0.1:50003'), value: latin1([score('deleted', 4)]) },
    { sequence: 5, key: storageKey('http://127.0.0.1:50003'), value: null },
    { sequence: 6, key: storageKey('http://127.0.0.1:27418'), value: latin1([score('in-use', 5)]) },
    { sequence: 7, key: storageKey('https://example.test'), value: latin1([score('foreign', 6)]) },
    { sequence: 8, key: storageKey('http://127.0.0.1:50004'), value: latin1([{ id: 'no-music', name: 'n', xml: '' }]) },
  ]));
  try {
    const rescue = createLibraryRescue({ userDataPath: root, currentPort: 27418 });
    const found = await rescue.collect();
    assert.deepEqual(found.map((entry: { id: string }) => entry.id), ['unicode', 'large']);
    assert.equal(found[0].name, 'Übung → 2.musicxml');
    assert.equal(found[1].xml.length, 90_000);
    assert.equal(existsSync(join(root, 'library-rescue.json')), false, 'not done before the library has the scores');
    await rescue.markDone();
    assert.deepEqual(await createLibraryRescue({ userDataPath: root, currentPort: 27418 }).collect(), []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('a profile without a former library, or a damaged one, gives an empty rescue', async () => {
  const root = profile(Buffer.from('not a database'));
  try {
    assert.deepEqual(await createLibraryRescue({ userDataPath: root, currentPort: 1 }).collect(), []);
    assert.deepEqual(await createLibraryRescue({ userDataPath: join(root, 'missing'), currentPort: 1 }).collect(), []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('snappy blocks with literals and overlapping copies unpack', () => {
  // "ab" as a literal, then copy 6 bytes from 2 back.
  assert.equal(snappyDecompress(Buffer.from([8, 0b000001_00, 0x61, 0x62, 0b000_010_01, 2])).toString(), 'abababab');
});
