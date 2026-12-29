// Expression maps: how a sample library is told to play what the score says. A map has one slot for each
// articulation of the library, with the messages that switch to it. The map of a library is read from a
// Cubase file, taken from the built-in ones, or written by hand. See docs/midi-output.md.
import { DOMParser, type Element } from '@xmldom/xmldom';

/**
 * What a note asks for, from the least to the most telling. Of the slots that fit a note the one with
 * the most telling mark wins: a plucked staccato is plucked.
 */
export const PLAYING_MARKS = [
  'long', 'accent', 'tenuto', 'legato', 'con-sordino', 'sul-tasto', 'sul-ponticello', 'marcato', 'staccato', 'spiccato', 'staccatissimo',
  'tremolo', 'trill', 'trill-whole', 'trill-half', 'harmonic', 'col-legno', 'pizzicato', 'snap-pizzicato',
] as const;
export type PlayingMark = typeof PLAYING_MARKS[number];

export type SlotMessage =
  | { type: 'note'; key: number; velocity: number }
  | { type: 'cc'; controller: number; value: number }
  | { type: 'program'; program: number };

export interface ExpressionSlot {
  id: string;
  name: string;
  /** All of them must stand at the note. A slot without marks is never chosen. */
  marks: PlayingMark[];
  messages: SlotMessage[];
  /** 1 to 16 where the articulation has a channel of its own. */
  channel: number | null;
  /** Milliseconds the note is sent later, or earlier below 0: a slow attack is then on the beat. */
  offsetMs: number;
  velocityFactor: number;
  lengthFactor: number;
  minVelocity: number;
  maxVelocity: number;
  transpose: number;
}

export interface ExpressionMap {
  id: string;
  name: string;
  /** The controller that follows the dynamics and hairpins of the score (1 = modulation wheel); null for none. */
  dynamics: number | null;
  slots: ExpressionSlot[];
}

export const MAX_OFFSET_MS = 1000;

export function newSlot(id: string, name: string, marks: PlayingMark[] = [], messages: SlotMessage[] = []): ExpressionSlot {
  return { id, name, marks, messages, channel: null, offsetMs: 0, velocityFactor: 1, lengthFactor: 1, minVelocity: 1, maxVelocity: 127, transpose: 0 };
}

// ── Choosing a slot ─────────────────────────────────────────────────────────

const weight = (marks: readonly PlayingMark[]) => marks.reduce((sum, mark) => sum + 2 ** PLAYING_MARKS.indexOf(mark), 0);

/** What a library without the mark on the left has instead, the nearest first. */
const NEAREST: Partial<Record<PlayingMark, readonly PlayingMark[]>> = {
  staccato: ['spiccato', 'staccatissimo'],
  spiccato: ['staccato', 'staccatissimo'],
  staccatissimo: ['staccato', 'spiccato'],
  marcato: ['accent'],
  'snap-pizzicato': ['pizzicato'],
  'trill-half': ['trill', 'trill-whole'],
  'trill-whole': ['trill', 'trill-half'],
};

/** The slot that plays a note with these marks. */
export function slotFor(map: ExpressionMap, marks: Iterable<PlayingMark>): ExpressionSlot | null {
  const known = new Set<PlayingMark>(map.slots.flatMap((slot) => slot.marks));
  const asked = new Set<PlayingMark>(['long']);
  for (const mark of marks) {
    const nearest = known.has(mark) ? mark : NEAREST[mark]?.find((other) => known.has(other));
    if (nearest) asked.add(nearest);
  }
  let best: ExpressionSlot | null = null;
  for (const slot of map.slots) {
    if (!slot.marks.length || !slot.marks.every((mark) => asked.has(mark))) continue;
    if (!best || weight(slot.marks) > weight(best.marks)) best = slot;
  }
  return best ?? map.slots.find((slot) => slot.marks.length) ?? null;
}

/** How many milliseconds before the beat the earliest slot is sent. */
export const earliestMs = (map: ExpressionMap | null | undefined) => Math.max(0, ...(map?.slots ?? []).map((slot) => -slot.offsetMs));

// ── Names ───────────────────────────────────────────────────────────────────

const NAMES: ReadonlyArray<[RegExp, PlayingMark]> = [
  [/bart[oó]k|snap/, 'snap-pizzicato'],
  [/pizz|pluck/, 'pizzicato'],
  [/col ?l|legno/, 'col-legno'],
  [/harm|flageol/, 'harmonic'],
  [/\btrill?.*(\bhalf|\bht\b|minor|\bm(in)? ?2|semitone|\+ ?1\b)|\b(half|minor|ht|hts?)\b.*\btr(ill?)?s?\b/, 'trill-half'],
  [/\btrill?.*(\bwhole|\bwt\b|major|\bmaj ?2|\+ ?2\b)|\b(whole|major|wt)\b.*\btr(ill?)?s?\b/, 'trill-whole'],
  [/\btrills?\b|\btr\b/, 'trill'],
  [/trem|flutter|\bflz|frull/, 'tremolo'],
  [/staccatissimo|stcss/, 'staccatissimo'],
  [/spicc/, 'spiccato'],
  [/stacc|\bshorts?\b/, 'staccato'],
  [/marc/, 'marcato'],
  [/pont/, 'sul-ponticello'],
  [/tasto|flautando/, 'sul-tasto'],
  [/sord|\bmuted?\b/, 'con-sordino'],
  [/legato|\bleg\b|slur/, 'legato'],
  [/tenuto|\bten\b|portato/, 'tenuto'],
  [/accent|sforz|\bsfz/, 'accent'],
  [/\blongs?\b|sust|sost|\barco\b|natural|\bnat\b|\bord|normal|generic|\bopen\b/, 'long'],
];
/** Articulations with a rhythm or a line of their own: the notes of the score already say it. */
const NOT_FROM_THE_SCORE = /measured|sync|\bruns?\b|\brips?\b|\bfalls?\b|\bfx\b|effect|cresc|swell|gliss|portamento|cluster/;
/** Of these a name says one; the first that fits counts. */
const ONE_OF: ReadonlyArray<readonly PlayingMark[]> = [
  ['snap-pizzicato', 'pizzicato'],
  ['trill-half', 'trill-whole', 'trill'],
  ['staccatissimo', 'spiccato', 'staccato', 'marcato', 'accent', 'tenuto', 'long'],
];

/** The marks the name of an articulation stands for; none where it is not clear. */
export function marksOfName(name: string): PlayingMark[] {
  const text = name.toLowerCase().replace(/[_\-./()]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!text || NOT_FROM_THE_SCORE.test(text)) return [];
  let marks = NAMES.flatMap(([pattern, mark]) => (pattern.test(text) ? [mark] : []));
  for (const group of ONE_OF) {
    const first = marks.find((mark) => group.includes(mark));
    marks = marks.filter((mark) => mark === first || !group.includes(mark));
  }
  // "Long con sord." is what a muted note without a sign gets.
  return marks.length > 1 ? marks.filter((mark) => mark !== 'long') : marks;
}

/** Gives the slots their marks by name; of two that would get the same the first has it. */
export function assignByName(slots: ExpressionSlot[], otherNames: ReadonlyMap<string, readonly string[]> = new Map()): ExpressionSlot[] {
  const taken = new Set<number>();
  return slots.map((slot) => {
    const marks = [slot.name, ...(otherNames.get(slot.id) ?? [])].map(marksOfName).find((found) => found.length) ?? [];
    if (!marks.length || taken.has(weight(marks))) return { ...slot, marks: [] };
    taken.add(weight(marks));
    return { ...slot, marks };
  });
}

// ── Built-in maps ───────────────────────────────────────────────────────────

/**
 * Spitfire's Universal Articulation Controller Channel: one table for all its libraries, sent on
 * controller 32. The numbers are the v2 table in the maker's manuals (appendix "UACC"). The patch has to
 * be locked to UACC first.
 */
const UACC: ReadonlyArray<[number, string, PlayingMark[]]> = [
  [1, 'Long', ['long']], [2, 'Long – alternative', []], [7, 'Long – muted', ['con-sordino']], [8, 'Long – soft (flautando)', []],
  [10, 'Long – harmonic', ['harmonic']], [11, 'Long – tremolo / flutter', ['tremolo']], [12, 'Long – tremolo muted', ['con-sordino', 'tremolo']],
  [16, 'Long – vibrato', []], [17, 'Long – higher (sul tasto)', ['sul-tasto']], [18, 'Long – lower (sul pont.)', ['sul-ponticello']],
  [20, 'Legato', ['legato']], [26, 'Legato – muted', ['legato', 'con-sordino']], [31, 'Legato – slow (portamento)', []], [32, 'Legato – fast', []],
  [34, 'Legato – détaché', []], [40, 'Short', ['staccato']], [42, 'Short – very short (spiccato)', ['spiccato']], [43, 'Short – very short, soft', []],
  [44, 'Short – leisurely', []], [47, 'Short – muted', ['con-sordino', 'staccato']], [50, 'Short – tenuto', ['tenuto']], [52, 'Short – marcato', ['marcato']],
  [56, 'Short – plucked (pizz.)', ['pizzicato']], [57, 'Short – plucked hard (Bartók)', ['snap-pizzicato']], [58, 'Short – struck (col legno)', ['col-legno']],
  [70, 'Trill – minor 2nd', ['trill-half']], [71, 'Trill – major 2nd', ['trill-whole']],
];

export const BUILT_IN_MAPS: readonly ExpressionMap[] = [{
  id: 'builtin:spitfire-uacc',
  name: 'Spitfire Audio (UACC)',
  dynamics: 1,
  slots: UACC.map(([value, name, marks]) => newSlot(`uacc-${value}`, name, marks, [{ type: 'cc', controller: 32, value }])),
}];

export const isBuiltIn = (map: Pick<ExpressionMap, 'id'>) => map.id.startsWith('builtin:');

// ── Cubase files ────────────────────────────────────────────────────────────

const MAX_FILE_CHARACTERS = 8_000_000;

const elementsOf = (parent: Element) => Array.from(parent.childNodes).filter((node): node is Element => node.nodeType === 1);
const named = (parent: Element | undefined, name: string) => (parent ? elementsOf(parent).find((child) => child.getAttribute('name') === name) : undefined);
/** The objects of `<member name="…"><list>…`. */
const objectsOf = (parent: Element | undefined, name: string) => {
  const list = named(parent, name);
  return list ? elementsOf(list).filter((child) => child.tagName === 'list').flatMap(elementsOf).filter((child) => child.tagName === 'obj') : [];
};
const numberOf = (parent: Element | undefined, name: string, otherwise: number) => {
  const text = named(parent, name)?.getAttribute('value');
  const value = text == null || text === '' ? Number.NaN : Number(text);
  return Number.isFinite(value) ? value : otherwise;
};
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

function messageOf(event: Element): SlotMessage[] {
  const status = numberOf(event, 'status', 0) & 0xf0;
  const first = numberOf(event, 'data1', -1);
  const second = numberOf(event, 'data2', 0);
  if (first < 0 || first > 127) return [];
  if (status === 0x90) return [{ type: 'note', key: first, velocity: clamp(second, 1, 127) }];
  if (status === 0xb0) return [{ type: 'cc', controller: first, value: clamp(second, 0, 127) }];
  if (status === 0xc0) return [{ type: 'program', program: first }];
  return [];
}

/** Reads the expression map of a Cubase file (`.expressionmap`); null when the file is none. */
export function readCubaseExpressionMap(text: string, id: string): ExpressionMap | null {
  if (text.length > MAX_FILE_CHARACTERS || !text.includes('<InstrumentMap')) return null;
  let root: Element | null;
  try {
    root = new DOMParser({ onError: () => undefined }).parseFromString(text.replace(/^\uFEFF/, ''), 'text/xml').documentElement;
  } catch {
    return null;
  }
  if (root?.tagName !== 'InstrumentMap') return null;
  const visuals = new Map<string, string[]>();
  const slots = objectsOf(root, 'slots').filter((slot) => slot.getAttribute('class') === 'PSoundSlot').flatMap((slot, index) => {
    const action = named(slot, 'action');
    const changer = objectsOf(action, 'noteChanger')[0] ?? action;
    const signs = objectsOf(slot, 'sv').flatMap((sign) => ['description', 'text'].map((name) => named(sign, name)?.getAttribute('value')?.trim() ?? '')).filter(Boolean);
    const name = named(named(slot, 'name'), 's')?.getAttribute('value')?.trim() || signs[0] || '';
    const messages = objectsOf(action, 'midiMessages').flatMap(messageOf);
    const channel = numberOf(changer, 'channel', -1);
    // Cubase begins a map with an empty slot for "no articulation".
    if (!name && !messages.length && channel < 0) return [];
    const slotId = `slot-${index + 1}`;
    visuals.set(slotId, signs);
    return [{
      ...newSlot(slotId, name || `#${index + 1}`, [], messages),
      channel: channel >= 0 && channel < 16 ? channel + 1 : null,
      velocityFactor: clamp(numberOf(changer, 'velocityFact', 1), 0.01, 10),
      lengthFactor: clamp(numberOf(changer, 'lengthFact', 1), 0.01, 10),
      minVelocity: clamp(numberOf(changer, 'minVelocity', 1), 1, 127),
      maxVelocity: clamp(numberOf(changer, 'maxVelocity', 127), 1, 127),
      transpose: clamp(numberOf(changer, 'transpose', 0), -48, 48),
    }];
  });
  if (!slots.length) return null;
  return { id, name: named(root, 'name')?.getAttribute('value')?.trim() || 'Expression map', dynamics: 1, slots: assignByName(slots, visuals) };
}

// ── Kept on this device ─────────────────────────────────────────────────────

const MAPS_KEY = 'nex-note:expression-maps';

const inRange = (value: unknown, low: number, high: number, otherwise: number) => (typeof value === 'number' && Number.isFinite(value) ? clamp(value, low, high) : otherwise);

function storedMessage(value: unknown): SlotMessage[] {
  const message = value as Partial<Record<'type' | 'key' | 'velocity' | 'controller' | 'value' | 'program', unknown>> | null;
  if (message?.type === 'note') return [{ type: 'note', key: inRange(message.key, 0, 127, 0), velocity: inRange(message.velocity, 1, 127, 100) }];
  if (message?.type === 'cc') return [{ type: 'cc', controller: inRange(message.controller, 0, 127, 32), value: inRange(message.value, 0, 127, 0) }];
  if (message?.type === 'program') return [{ type: 'program', program: inRange(message.program, 0, 127, 0) }];
  return [];
}

function storedMap(value: unknown): ExpressionMap[] {
  const map = value as Partial<ExpressionMap> | null;
  if (typeof map?.id !== 'string' || typeof map.name !== 'string' || !Array.isArray(map.slots)) return [];
  const slots = (map.slots as Array<Partial<ExpressionSlot> | null>).flatMap((slot) => (typeof slot?.id !== 'string' || typeof slot.name !== 'string' ? [] : [{
    id: slot.id,
    name: slot.name,
    marks: Array.isArray(slot.marks) ? PLAYING_MARKS.filter((mark) => slot.marks!.includes(mark)) : [],
    messages: Array.isArray(slot.messages) ? slot.messages.flatMap(storedMessage) : [],
    channel: typeof slot.channel === 'number' ? inRange(slot.channel, 1, 16, 1) : null,
    offsetMs: inRange(slot.offsetMs, -MAX_OFFSET_MS, MAX_OFFSET_MS, 0),
    velocityFactor: inRange(slot.velocityFactor, 0.01, 10, 1),
    lengthFactor: inRange(slot.lengthFactor, 0.01, 10, 1),
    minVelocity: inRange(slot.minVelocity, 1, 127, 1),
    maxVelocity: inRange(slot.maxVelocity, 1, 127, 127),
    transpose: inRange(slot.transpose, -48, 48, 0),
  }]));
  return [{ id: map.id, name: map.name, dynamics: typeof map.dynamics === 'number' ? inRange(map.dynamics, 0, 119, 1) : null, slots }];
}

/** The maps of this device. A built-in map that was changed stands here under its own id. */
export function readExpressionMaps(): ExpressionMap[] {
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(MAPS_KEY) ?? '[]');
    return Array.isArray(stored) ? stored.flatMap(storedMap) : [];
  } catch {
    return [];
  }
}

/** False when the storage of the browser is full or closed; the maps then last until the app is closed. */
export function keepExpressionMaps(maps: readonly ExpressionMap[]): boolean {
  try {
    window.localStorage.setItem(MAPS_KEY, JSON.stringify(maps));
    return true;
  } catch {
    return false;
  }
}

/** The built-in maps, changed ones in their changed form, and then the user's own. */
export function allExpressionMaps(own: readonly ExpressionMap[]): ExpressionMap[] {
  return [...BUILT_IN_MAPS.map((map) => own.find((other) => other.id === map.id) ?? map), ...own.filter((map) => !isBuiltIn(map))];
}
