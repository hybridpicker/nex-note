function readUint32(data: Uint8Array, offset: number) {
  return ((data[offset] << 24) >>> 0) + (data[offset + 1] << 16) + (data[offset + 2] << 8) + data[offset + 3];
}

function chunkTag(data: Uint8Array, offset: number) {
  return String.fromCharCode(data[offset], data[offset + 1], data[offset + 2], data[offset + 3]);
}

/**
 * A Standard MIDI File whose every chunk is present in full: the header, as many `MTrk` chunks
 * as it announces, and an end-of-track event at the end of each of them. A file cut off while
 * it was written fails this check even when a lenient parser still reads some notes from it.
 */
export function isCompleteStandardMidiFile(data: Uint8Array | null | undefined) {
  if (!data || data.length < 14 || chunkTag(data, 0) !== 'MThd') return false;
  const headerLength = readUint32(data, 4);
  if (headerLength < 6 || 8 + headerLength > data.length) return false;
  const trackCount = (data[10] << 8) + data[11];
  if (trackCount < 1) return false;
  let offset = 8 + headerLength;
  let tracks = 0;
  while (offset + 8 <= data.length) {
    const length = readUint32(data, offset + 4);
    const end = offset + 8 + length;
    if (end > data.length) return false;
    if (chunkTag(data, offset) === 'MTrk') {
      if (length < 3 || data[end - 3] !== 0xff || data[end - 2] !== 0x2f || data[end - 1] !== 0x00) return false;
      tracks++;
    }
    offset = end;
  }
  return offset === data.length && tracks === trackCount;
}
