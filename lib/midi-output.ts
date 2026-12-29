// Playback sent to other programs and devices as MIDI: which part goes where, and the player that hands
// the messages over at their time. The sound comes from there (a DAW with its libraries, a synthesizer);
// Nex Note keeps the clock. See docs/midi-output.md.
import type { ExpressionSlot } from './expression-map';

/** What Nex Note uses of a Web MIDI output. */
export interface MidiOutputPort {
  id: string;
  name?: string | null;
  manufacturer?: string | null;
  state?: string;
  send(data: number[], timestamp?: number): void;
}

/** Where a part plays. A part without a route plays with the sounds of Nex Note. */
export interface MidiRoute {
  portId: string;
  /** The id of a port can change with a restart of the other program; its name stays. */
  portName: string;
  /** 1 to 16. */
  channel: number;
  mapId?: string;
}

export type MidiRouting = Record<string, MidiRoute>;

export const outputName = (port: Pick<MidiOutputPort, 'name' | 'manufacturer'>) => (
  [port.manufacturer, port.name].filter(Boolean).join(' ').trim() || 'MIDI output'
);

/** The output a route means, or null while it is not there. */
export function findOutput<T extends Pick<MidiOutputPort, 'id' | 'name' | 'manufacturer' | 'state'>>(outputs: readonly T[], route: MidiRoute): T | null {
  const present = outputs.filter((output) => output.state !== 'disconnected');
  return present.find((output) => output.id === route.portId) ?? present.find((output) => outputName(output) === route.portName) ?? null;
}

const clampChannel = (value: unknown) => Math.min(16, Math.max(1, Math.round(Number(value)) || 1));

/** The channel a part gets at first: one after the other, drums on 10 as in General MIDI. */
export function defaultChannel(partIndex: number, drums: boolean) {
  if (drums) return 10;
  const melodic = partIndex % 15;
  return melodic < 9 ? melodic + 1 : melodic + 2;
}

// ── Kept with the score ─────────────────────────────────────────────────────

const ROUTING_KEY = 'nex-note:midi-routing';
const ROUTINGS_KEPT = 200;

function readRoutings(): Array<[string, unknown]> {
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(ROUTING_KEY) ?? '[]');
    return Array.isArray(stored) ? stored.filter((entry): entry is [string, unknown] => Array.isArray(entry) && typeof entry[0] === 'string') : [];
  } catch {
    return [];
  }
}

/** Where the parts of a score of the library play, as it was left on this device. */
export function readRouting(scoreId: string | null): MidiRouting {
  const stored = scoreId ? readRoutings().find(([id]) => id === scoreId)?.[1] : null;
  if (!stored || typeof stored !== 'object') return {};
  return Object.fromEntries(Object.entries(stored as Record<string, Partial<MidiRoute> | null>).flatMap(([partId, route]) => (
    typeof route?.portId === 'string' && typeof route.portName === 'string'
      ? [[partId, { portId: route.portId, portName: route.portName, channel: clampChannel(route.channel), ...(typeof route.mapId === 'string' ? { mapId: route.mapId } : {}) }]]
      : []
  )));
}

export function keepRouting(scoreId: string, routing: MidiRouting) {
  const before = readRoutings();
  const others = before.filter(([id]) => id !== scoreId);
  const used = Object.keys(routing).length > 0;
  if (!used && others.length === before.length) return;
  try {
    window.localStorage.setItem(ROUTING_KEY, JSON.stringify([...(used ? [[scoreId, routing] as const] : []), ...others].slice(0, ROUTINGS_KEPT)));
  } catch {
    // A full or closed storage: the routing lasts until the score is closed.
  }
}

// ── Echo ────────────────────────────────────────────────────────────────────

// A virtual cable has the same name on both ends. While Nex Note plays into it, what comes back must
// not be written into the score as if somebody had played it.
const ECHO_MS = 120;
const echoUntil = new Map<string, number>();

export function isMidiEcho(name: string, now = performance.now()) {
  return now < (echoUntil.get(name) ?? 0);
}

// ── The clock ───────────────────────────────────────────────────────────────

/**
 * Leads audio times to the clock of the MIDI messages. The playhead reads the time stamps of the audio output, which
 * on Linux wander by up to 45 ms during the first ten seconds: not to be seen, but a rhythm made of them limps. The
 * time of the audio context itself is steady and only moves in blocks of some 10 ms, so the reading that is least
 * behind is the right one. How long the output takes until it is heard is asked once, at the start.
 */
export function createMidiClock(kept = 24) {
  let offsets: number[] = [];
  let delayMs: number | null = null;
  const offsetMs = () => Math.min(...offsets);
  return {
    read(contextSeconds: number, nowMs: number) { offsets = [...offsets, nowMs - contextSeconds * 1000].slice(-kept); },
    /** Takes the delay of the output from what is heard now. */
    setHeard(audibleSeconds: number, nowMs: number) { delayMs = nowMs - audibleSeconds * 1000 - offsetMs(); },
    /** When an audio time is heard, or null before the first reading. */
    messageMs(audioSeconds: number) { return offsets.length && delayMs != null ? audioSeconds * 1000 + offsetMs() + delayMs : null; },
    clear() { offsets = []; delayMs = null; },
  };
}

// ── The player ──────────────────────────────────────────────────────────────

export interface MidiOutputNote {
  port: MidiOutputPort;
  part: string;
  /** 1 to 16. */
  channel: number;
  key: number;
  velocity: number;
  /** When it is to be heard, on the clock of `performance.now()`. */
  onMs: number;
  offMs: number;
  slot?: ExpressionSlot | null;
}

interface SoundingNote { port: MidiOutputPort; part: string; status: number; key: number; onMs: number; offMs: number }

/** How long before its time a message is handed to the system, which then keeps the time exactly. */
const HAND_OVER_MS = 80;
/** A sampler needs a moment to change the articulation before the note arrives. */
export const SWITCH_LEAD_MS = 10;
const SWITCH_LENGTH_MS = 5;
const SHORTEST_NOTE_MS = 15;

const byte = (value: number) => Math.min(127, Math.max(0, Math.round(value)));

export interface MidiOutputPlayer {
  note(note: MidiOutputNote): void;
  /** Sends a controller at once, if its value is another than the last one. */
  controller(port: MidiOutputPort, channel: number, controller: number, value: number): void;
  /** Hands over what is due. Called by the scheduler of the playback. */
  flush(): void;
  /** Ends the notes of a part, or everything, and forgets what was planned. */
  stop(part?: string): void;
}

export function createMidiOutputPlayer(now: () => number = () => performance.now()): MidiOutputPlayer {
  let planned: MidiOutputNote[] = [];
  let sounding: SoundingNote[] = [];
  /** The articulation each channel stands on, and when its last note began. */
  const slots = new Map<string, { slot: ExpressionSlot | null; lastOnMs: number }>();
  const controllers = new Map<string, number>();

  const send = (port: MidiOutputPort, data: number[], atMs: number) => {
    const time = now();
    try {
      if (atMs > time) port.send(data, atMs);
      else port.send(data);
      echoUntil.set(outputName(port), Math.max(atMs, time) + ECHO_MS);
    } catch {
      // The other program was closed. Its port is gone from the list with the next look at it.
    }
  };

  const endNote = (note: SoundingNote, atMs: number) => send(note.port, [0x80 | note.status, note.key, 0], Math.max(atMs, note.onMs + 1));

  const startNote = (note: MidiOutputNote) => {
    const slot = note.slot ?? null;
    const channel = slot?.channel ?? note.channel;
    const status = channel - 1;
    const key = byte(note.key + (slot?.transpose ?? 0));
    const channelKey = `${note.port.id}:${note.channel}`;
    const state = slots.get(channelKey) ?? { slot: null, lastOnMs: Number.NEGATIVE_INFINITY };
    let onMs = Math.max(note.onMs, now());
    if (slot && slot.id !== state.slot?.id && slot.messages.length) {
      // The note before must have begun with its own articulation.
      const switchAt = Math.max(onMs - SWITCH_LEAD_MS, state.lastOnMs + 1, now());
      for (const message of slot.messages) {
        if (message.type === 'note') {
          send(note.port, [0x90 | status, byte(message.key), Math.max(1, byte(message.velocity))], switchAt);
          send(note.port, [0x80 | status, byte(message.key), 0], switchAt + SWITCH_LENGTH_MS);
        } else if (message.type === 'cc') send(note.port, [0xb0 | status, byte(message.controller), byte(message.value)], switchAt);
        else send(note.port, [0xc0 | status, byte(message.program)], switchAt);
      }
      onMs = Math.max(onMs, switchAt + 1);
    }
    slots.set(channelKey, { slot: slot ?? state.slot, lastOnMs: onMs });
    // A key that still sounds is let go first, or its end would silence the new note.
    sounding = sounding.filter((other) => {
      if (other.port !== note.port || other.status !== status || other.key !== key) return true;
      endNote(other, onMs - 1);
      return false;
    });
    const velocity = slot ? Math.min(slot.maxVelocity, Math.max(slot.minVelocity, note.velocity * slot.velocityFactor)) : note.velocity;
    send(note.port, [0x90 | status, key, Math.max(1, byte(velocity))], onMs);
    sounding.push({ port: note.port, part: note.part, status, key, onMs, offMs: Math.max(onMs + SHORTEST_NOTE_MS, note.offMs) });
  };

  const endUntil = (untilMs: number) => {
    sounding = sounding.filter((note) => {
      if (note.offMs > untilMs) return true;
      endNote(note, note.offMs);
      return false;
    });
  };

  return {
    note(note) {
      // The offset moves the beginning alone. The end stays where the music has it, so a note that is sent
      // early overlaps the one before, as a legato patch expects it.
      const { offsetMs = 0, lengthFactor = 1 } = note.slot ?? {};
      planned.push({ ...note, onMs: note.onMs + offsetMs, offMs: note.onMs + (note.offMs - note.onMs) * lengthFactor });
    },
    controller(port, channel, controller, value) {
      const key = `${port.id}:${channel}:${controller}`;
      if (controllers.get(key) === byte(value)) return;
      controllers.set(key, byte(value));
      send(port, [0xb0 | (channel - 1), byte(controller), byte(value)], now());
    },
    flush() {
      const until = now() + HAND_OVER_MS;
      const due = planned.filter((note) => note.onMs <= until).sort((left, right) => left.onMs - right.onMs);
      if (due.length) planned = planned.filter((note) => note.onMs > until);
      for (const note of due) {
        endUntil(note.onMs);
        startNote(note);
      }
      endUntil(until);
    },
    stop(part) {
      const concerns = (note: { part: string }) => part == null || note.part === part;
      planned = planned.filter((note) => !concerns(note));
      const time = now();
      for (const note of sounding) if (concerns(note)) endNote(note, time);
      sounding = sounding.filter((note) => !concerns(note));
      if (part != null) return;
      // The other program may be set to something else before the next start.
      slots.clear();
      controllers.clear();
    },
  };
}
