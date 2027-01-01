/** A mono WAV of 24 bits, as AmpBench writes it. */
export function wav24(samples: Float32Array, sampleRate: number) {
  const file = Buffer.alloc(44 + samples.length * 3);
  file.write('RIFF', 0); file.writeUInt32LE(36 + samples.length * 3, 4); file.write('WAVEfmt ', 8);
  file.writeUInt32LE(16, 16); file.writeUInt16LE(1, 20); file.writeUInt16LE(1, 22); file.writeUInt32LE(sampleRate, 24);
  file.writeUInt32LE(sampleRate * 3, 28); file.writeUInt16LE(3, 32); file.writeUInt16LE(24, 34);
  file.write('data', 36); file.writeUInt32LE(samples.length * 3, 40);
  samples.forEach((value, index) => file.writeIntLE(Math.round(Math.max(-1, Math.min(1, value)) * 8388607), 44 + index * 3, 3));
  return file;
}
