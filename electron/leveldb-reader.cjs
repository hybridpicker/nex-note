// Reads a LevelDB folder without opening it as a database: no lock, no write, no dependency.
// Only what the library rescue needs: every live key and value of the tables (`*.ldb`) and of the
// write-ahead logs (`*.log`). Checksums are not verified; a damaged part is skipped, never fatal.

const fs = require('node:fs/promises');
const path = require('node:path');

const LOG_BLOCK_SIZE = 32 * 1024;
const TABLE_FOOTER_SIZE = 48;

function readVarint(buffer, start) {
  let value = 0;
  let factor = 1;
  let offset = start;
  for (;;) {
    if (offset >= buffer.length || offset - start > 9) throw new Error('Truncated varint');
    const byte = buffer[offset];
    offset += 1;
    value += (byte & 0x7f) * factor;
    if (byte < 0x80) return [value, offset];
    factor *= 128;
  }
}

function readSlice(buffer, start) {
  const [length, offset] = readVarint(buffer, start);
  if (offset + length > buffer.length) throw new Error('Truncated slice');
  return [buffer.subarray(offset, offset + length), offset + length];
}

function snappyDecompress(input) {
  const [length, start] = readVarint(input, 0);
  const output = Buffer.alloc(length);
  let from = start;
  let to = 0;
  while (from < input.length) {
    const tag = input[from];
    from += 1;
    if ((tag & 3) === 0) {
      let size = tag >> 2;
      if (size >= 60) {
        const bytes = size - 59;
        size = input.readUIntLE(from, bytes);
        from += bytes;
      }
      size += 1;
      input.copy(output, to, from, from + size);
      from += size;
      to += size;
      continue;
    }
    let size;
    let distance;
    if ((tag & 3) === 1) {
      size = ((tag >> 2) & 7) + 4;
      distance = ((tag >> 5) << 8) | input[from];
      from += 1;
    } else {
      const bytes = (tag & 3) === 2 ? 2 : 4;
      size = (tag >> 2) + 1;
      distance = input.readUIntLE(from, bytes);
      from += bytes;
    }
    if (distance === 0 || distance > to || to + size > length) throw new Error('Damaged block');
    // Source and target may overlap: byte by byte.
    for (let index = 0; index < size; index += 1, to += 1) output[to] = output[to - distance];
  }
  return output;
}

function readTableBlock(file, offset, size) {
  const raw = file.subarray(offset, offset + size);
  if (raw.length !== size) throw new Error('Truncated block');
  const type = file[offset + size];
  if (type === 0) return raw;
  if (type === 1) return snappyDecompress(raw);
  throw new Error(`Unknown block type ${type}`);
}

function* blockEntries(block) {
  const end = block.length - 4 - block.readUInt32LE(block.length - 4) * 4;
  let offset = 0;
  let key = Buffer.alloc(0);
  while (offset < end) {
    let shared;
    let fresh;
    let size;
    [shared, offset] = readVarint(block, offset);
    [fresh, offset] = readVarint(block, offset);
    [size, offset] = readVarint(block, offset);
    key = Buffer.concat([key.subarray(0, shared), block.subarray(offset, offset + fresh)]);
    offset += fresh;
    yield [key, block.subarray(offset, offset + size)];
    offset += size;
  }
}

function readTable(file, add) {
  const footer = file.subarray(file.length - TABLE_FOOTER_SIZE);
  let offset = 0;
  let indexOffset;
  let indexSize;
  [, offset] = readVarint(footer, offset);
  [, offset] = readVarint(footer, offset);
  [indexOffset, offset] = readVarint(footer, offset);
  [indexSize] = readVarint(footer, offset);
  for (const [, handle] of blockEntries(readTableBlock(file, indexOffset, indexSize))) {
    try {
      const [blockOffset, next] = readVarint(handle, 0);
      const [blockSize] = readVarint(handle, next);
      for (const [internalKey, value] of blockEntries(readTableBlock(file, blockOffset, blockSize))) {
        const trailer = internalKey.readBigUInt64LE(internalKey.length - 8);
        add(internalKey.subarray(0, -8), value, trailer >> 8n, (trailer & 0xffn) === 1n);
      }
    } catch {
      // The other blocks of the table are still good.
    }
  }
}

function* logRecords(file) {
  let parts = [];
  for (let start = 0; start < file.length; start += LOG_BLOCK_SIZE) {
    const block = file.subarray(start, start + LOG_BLOCK_SIZE);
    let offset = 0;
    while (offset + 7 <= block.length) {
      const size = block.readUInt16LE(offset + 4);
      const type = block[offset + 6];
      if (type === 0 || offset + 7 + size > block.length) break;
      const data = block.subarray(offset + 7, offset + 7 + size);
      offset += 7 + size;
      if (type === 1) { parts = []; yield data; }
      else if (type === 2) parts = [data];
      else if (parts.length > 0) {
        parts.push(data);
        if (type === 4) { const whole = Buffer.concat(parts); parts = []; yield whole; }
      }
    }
  }
}

function readLog(file, add) {
  for (const batch of logRecords(file)) {
    try {
      let sequence = batch.readBigUInt64LE(0);
      let offset = 12;
      while (offset < batch.length) {
        const live = batch[offset] === 1;
        let key;
        let value = null;
        [key, offset] = readSlice(batch, offset + 1);
        if (live) [value, offset] = readSlice(batch, offset);
        add(key, value, sequence, live);
        sequence += 1n;
      }
    } catch {
      // A batch cut off by a crash; the ones before it are complete.
    }
  }
}

/** Every live entry of the folder whose key `wants` accepts: `[{ key, value }]` as buffers. */
async function readLevelDb(directory, wants = () => true) {
  const latest = new Map();
  const add = (key, value, sequence, live) => {
    if (!wants(key)) return;
    const name = key.toString('latin1');
    const known = latest.get(name);
    if (known && known.sequence >= sequence) return;
    latest.set(name, { key: Buffer.from(key), value: live ? Buffer.from(value) : null, sequence });
  };
  let names;
  try {
    names = await fs.readdir(directory);
  } catch {
    return [];
  }
  for (const name of names.filter((entry) => /\.(ldb|sst|log)$/.test(entry)).sort()) {
    try {
      const file = await fs.readFile(path.join(directory, name));
      if (name.endsWith('.log')) readLog(file, add);
      else readTable(file, add);
    } catch {
      // Compacted away while reading, or damaged.
    }
  }
  return [...latest.values()].filter((entry) => entry.value).map(({ key, value }) => ({ key, value }));
}

module.exports = { readLevelDb, snappyDecompress };
