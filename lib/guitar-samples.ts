// The electric guitar: recordings of a real one (Black And Green Guitars by Karoryfer, CC0), soft, medium and
// hard, with hammer-ons, staccato and the sound of letting go. scripts/build-guitar-samples.py makes the packs
// in public/instruments/electric-guitar. Only what a score needs is decoded; where a recording is missing, the
// electric guitar of FluidR3 plays.
import { startShapedSample, type NoteShape, type ShapedSound } from './string-techniques';

export const SAMPLED_GUITAR = 'electric_guitar_clean';
const ROOT = '/instruments/electric-guitar';
const LOWEST = 40;
const HIGHEST = 86;
/** The packs are two semitones apart; beyond the ends a string may be tuned this much lower or higher. */
const REACH = 3;
const RELEASE_SECONDS = 0.16;
const RELEASE_LEVEL = 0.06;
/** The left hand alone is weaker than the pick; the recordings are all on one level. */
const HAMMER_LEVEL = 0.8;

type Kind = 'p' | 'mf' | 'f' | 'hammer' | 'stac' | 'release';
type Pitches = Record<string, Record<string, readonly [from: number, length: number]>>;

/** One recording: the pitch of its pack, its name there, and how far the note is from it. */
export interface GuitarTake { pack: number; kind: Kind; turn: number; semitones: number }
interface Recording { buffer: AudioBuffer; onset: number }

export function kindOf(velocity: number, options: { hammered?: boolean; staccato?: boolean }): Kind {
  if (options.hammered) return 'hammer';
  if (options.staccato) return 'stac';
  const key = velocity * 127;
  return key < 56 ? 'p' : key < 86 ? 'mf' : 'f';
}

/** Null beyond the reach of a guitar. `turn` counts the notes of this kind, so that no two in a row are the same. */
export function guitarTake(midi: number, kind: Kind, turn: number): GuitarTake | null {
  if (midi < LOWEST - REACH || midi > HIGHEST + REACH) return null;
  const pack = Math.min(HIGHEST, Math.max(LOWEST, midi - (midi % 2)));
  return { pack, kind, turn, semitones: midi - pack };
}

let pitches: Promise<Pitches> | null = null;
const packs = new Map<number, Promise<ArrayBuffer>>();
const recordings = new Map<string, Recording>();
const loads = new Map<string, Promise<void>>();

async function read(url: string) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return response;
}

function kept<Key, Value>(map: Map<Key, Promise<Value>>, key: Key, load: () => Promise<Value>) {
  const known = map.get(key);
  if (known) return known;
  const promise = load();
  map.set(key, promise);
  // A failed load is tried again the next time.
  promise.catch(() => map.delete(key));
  return promise;
}

const nameIn = (pack: Pitches[string], { kind, turn }: Pick<GuitarTake, 'kind' | 'turn'>) => {
  const count = Object.keys(pack).filter((name) => name.replace(/\d+$/, '') === kind).length;
  return count ? `${kind}${(turn % count) + 1}` : null;
};
let known: Pitches | null = null;

/** Where the pick is heard: MP3 decoders put a different silence before it. */
function onsetOf(buffer: AudioBuffer) {
  const data = buffer.getChannelData(0);
  let peak = 0;
  for (let index = 0; index < data.length; index += 1) peak = Math.max(peak, Math.abs(data[index]!));
  let first = 0;
  while (first < data.length && Math.abs(data[first]!) <= peak * 0.1) first += 1;
  return Math.max(0, first / buffer.sampleRate - 0.002);
}

/** Has the recordings ready. Throws where the packs cannot be read. */
export async function loadGuitarTakes(ac: BaseAudioContext, takes: Iterable<GuitarTake>) {
  pitches ??= read(`${ROOT}/pitches.json`).then((response) => response.json() as Promise<Pitches>).catch((error) => { pitches = null; throw error; });
  known = await pitches;
  const wanted = new Map<string, { pack: number; name: string }>();
  for (const take of takes) {
    for (const each of [take, { kind: 'release' as const, turn: 0 }]) {
      const name = nameIn(known[take.pack] ?? {}, each);
      if (name) wanted.set(`${take.pack}/${name}`, { pack: take.pack, name });
    }
  }
  await Promise.all([...wanted].filter(([id]) => !recordings.has(id)).map(([id, { pack, name }]) => kept(loads, id, async () => {
    const data = await kept(packs, pack, async () => (await read(`${ROOT}/${pack}.bin`)).arrayBuffer());
    const [from, length] = known![pack]![name]!;
    const buffer = await ac.decodeAudioData(data.slice(from, from + length));
    recordings.set(id, { buffer, onset: onsetOf(buffer) });
  })));
}

function recordingOf(take: Pick<GuitarTake, 'pack' | 'kind' | 'turn'>) {
  const name = known?.[take.pack] ? nameIn(known[take.pack]!, take) : null;
  return name ? recordings.get(`${take.pack}/${name}`) : undefined;
}

export const hasGuitarTake = (take: GuitarTake) => Boolean(recordingOf(take));

export interface GuitarSound extends ShapedSound { buffer: AudioBuffer }

/** Plays a note of the guitar; null while its recording is not there. `seconds` is real time. */
export function startGuitarNote(ac: BaseAudioContext, take: GuitarTake, when: number, options: {
  gain: number; seconds: number; shape?: NoteShape; scale: number; destination: AudioNode;
}): GuitarSound | null {
  const recording = recordingOf(take);
  if (!recording) return null;
  const { shape, seconds } = options;
  const gain = options.gain * (take.kind === 'hammer' ? HAMMER_LEVEL : 1);
  const rate = 2 ** (take.semitones / 12);
  // The hammer-on is a recording of its own: nothing has to be cut off it.
  const played: NoteShape = take.kind === 'hammer' ? { ...shape, attack: undefined } : { ...shape };
  const note = startShapedSample(ac, recording.buffer, when, { ...options, gain, shape: played, rate, offset: recording.onset, release: RELEASE_SECONDS });
  const letGo = recordingOf({ ...take, kind: 'release', turn: 0 });
  // The finger leaves the string, the quieter the longer it has sounded.
  const release = letGo && take.kind !== 'stac' && !shape?.joined && !shape?.damp && !shape?.fades && shape?.seconds == null
    ? startShapedSample(ac, letGo.buffer, when + seconds, { ...options, gain: gain * RELEASE_LEVEL * Math.exp(-0.8 * seconds), seconds: 0.25, shape: {}, rate, offset: letGo.onset })
    : null;
  return {
    buffer: recording.buffer,
    connect: (target) => { note.connect(target); release?.connect(target); },
    disconnect: () => { note.disconnect(); release?.disconnect(); },
    stop: (at) => { note.stop(at); release?.stop(at); },
  };
}
