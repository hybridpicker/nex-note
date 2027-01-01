/** The sound of a take: the loudest channel, since an amp may send its signal on one of two. */
export interface TakeSound { samples: Float32Array; sampleRate: number }

const SECONDS_AT_MOST = 5 * 60;

/** Reads PCM (16, 24, 32 bit) and float WAV files. A file whose recording was cut off says a wrong length; what is there counts. */
export function readWav(file: ArrayBuffer): TakeSound {
  const view = new DataView(file);
  const word = (at: number) => (at + 4 <= view.byteLength ? String.fromCharCode(view.getUint8(at), view.getUint8(at + 1), view.getUint8(at + 2), view.getUint8(at + 3)) : '');
  if (!/^(RIFF|RF64)$/.test(word(0)) || word(8) !== 'WAVE') throw new Error('This is not a WAV file.');
  let format: { kind: number; channels: number; rate: number; bits: number } | null = null;
  for (let at = 12; at + 8 <= view.byteLength;) {
    const size = view.getUint32(at + 4, true);
    const start = at + 8;
    if (word(at) === 'fmt ' && start + 16 <= view.byteLength) {
      const kind = view.getUint16(start, true);
      format = {
        kind: kind === 0xfffe && start + 26 <= view.byteLength ? view.getUint16(start + 24, true) : kind,
        channels: view.getUint16(start + 2, true), rate: view.getUint32(start + 4, true), bits: view.getUint16(start + 14, true),
      };
    } else if (word(at) === 'data') {
      if (!format) break;
      return { samples: loudestChannel(view, start, Math.min(size, view.byteLength - start), format), sampleRate: format.rate };
    }
    at = start + size + (size % 2);
  }
  throw new Error('This WAV file holds no sound that could be read.');
}

function loudestChannel(view: DataView, start: number, size: number, { kind, channels, rate, bits }: { kind: number; channels: number; rate: number; bits: number }) {
  const bytes = bits / 8;
  const read = kind === 3 && bits === 32 ? (at: number) => view.getFloat32(at, true)
    : kind === 1 && bits === 16 ? (at: number) => view.getInt16(at, true) / 0x8000
      : kind === 1 && bits === 24 ? (at: number) => ((view.getInt8(at + 2) << 16) | view.getUint16(at, true)) / 0x800000
        : kind === 1 && bits === 32 ? (at: number) => view.getInt32(at, true) / 0x80000000 : null;
  if (!read || channels < 1 || channels > 32 || rate < 8_000 || rate > 400_000) throw new Error('This kind of WAV file cannot be read. Use PCM with 16, 24 or 32 bits.');
  const frames = Math.floor(size / (bytes * channels));
  if (frames / rate > SECONDS_AT_MOST) throw new Error('This take is longer than 5 minutes. Cut it into parts.');
  let best = new Float32Array(0);
  let loudest = -1;
  for (let channel = 0; channel < channels; channel += 1) {
    const samples = new Float32Array(frames);
    let power = 0;
    for (let frame = 0; frame < frames; frame += 1) {
      const value = read(start + (frame * channels + channel) * bytes);
      samples[frame] = value;
      power += value * value;
    }
    if (power > loudest) { loudest = power; best = samples; }
  }
  return best;
}
