// Per-part playback mixer state: volume, mute and solo. Pure functions so the scheduler and the UI
// share one definition of "audible" (DAW semantics: any solo silences every non-soloed part).
export interface MixerChannel {
  volume: number; // 0..MAX_CHANNEL_VOLUME, 1 = unity
  mute: boolean;
  solo: boolean;
}

export type MixerState = Record<string, MixerChannel>;

export const MAX_CHANNEL_VOLUME = 1.5;
export const DEFAULT_CHANNEL: MixerChannel = { volume: 1, mute: false, solo: false };

function clampVolume(volume: number) {
  if (!Number.isFinite(volume)) return 1;
  return Math.min(MAX_CHANNEL_VOLUME, Math.max(0, volume));
}

export function getChannel(state: MixerState, partId: string): MixerChannel {
  return state[partId] ?? DEFAULT_CHANNEL;
}

export function updateChannel(state: MixerState, partId: string, patch: Partial<MixerChannel>): MixerState {
  const next = { ...getChannel(state, partId), ...patch };
  next.volume = clampVolume(next.volume);
  return { ...state, [partId]: next };
}

/** The settings of these parts alone. */
export function ofParts(state: MixerState, partIds: readonly string[]): MixerState {
  return Object.fromEntries(Object.entries(state).filter(([partId]) => partIds.includes(partId)));
}

export function hasSolo(state: MixerState) {
  return Object.values(state).some((channel) => channel.solo);
}

/** Gain multiplier for notes of a part; 0 means the note must not be scheduled at all. */
export function channelGainFactor(state: MixerState, partId: string | null | undefined): number {
  if (!partId) return hasSolo(state) ? 0 : 1;
  const channel = getChannel(state, partId);
  if (channel.mute) return 0;
  if (hasSolo(state) && !channel.solo) return 0;
  return clampVolume(channel.volume);
}

const METER_FLOOR_DB = -48;

/** A gain as musicians read it: "0 dB", "−6 dB", "−∞ dB" for silence. */
export function formatDecibels(gain: number): string {
  if (gain <= 0.001) return '−∞ dB';
  const decibels = Math.round(20 * Math.log10(gain));
  return `${decibels < 0 ? '−' : decibels > 0 ? '+' : ''}${Math.abs(decibels)} dB`;
}

/** How far a level meter goes, 0 to 1, for a peak (1 = full scale). */
export function meterFill(peak: number): number {
  if (!(peak > 0)) return 0;
  return Math.min(1, Math.max(0, 1 - (20 * Math.log10(peak)) / METER_FLOOR_DB));
}

const MIXERS_KEY = 'nex-note:mixers';
const MIXERS_KEPT = 200;

function readMixers(): Array<[string, MixerState]> {
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(MIXERS_KEY) ?? '[]');
    return Array.isArray(stored) ? stored.filter((entry): entry is [string, MixerState] => Array.isArray(entry) && typeof entry[0] === 'string' && Boolean(entry[1]) && typeof entry[1] === 'object') : [];
  } catch {
    return [];
  }
}

/** The mixer as a score of the library was left; nothing is muted in a score that was never mixed. */
export function readMixer(scoreId: string | null): MixerState {
  const stored = scoreId ? readMixers().find(([id]) => id === scoreId)?.[1] : null;
  return Object.fromEntries(Object.entries(stored ?? {}).map(([partId, channel]) => [partId, {
    volume: clampVolume(Number(channel?.volume ?? 1)), mute: channel?.mute === true, solo: channel?.solo === true,
  }]));
}

/** Keeps the mixer of a score on this device, the last used scores first. */
export function keepMixer(scoreId: string, state: MixerState) {
  const mixed = Object.values(state).some((channel) => channel.mute || channel.solo || channel.volume !== 1);
  const before = readMixers();
  const others = before.filter(([id]) => id !== scoreId);
  if (!mixed && others.length === before.length) return;
  try {
    window.localStorage.setItem(MIXERS_KEY, JSON.stringify([...(mixed ? [[scoreId, state] as const] : []), ...others].slice(0, MIXERS_KEPT)));
  } catch {
    // A full or closed storage: the mixer lasts until the score is closed.
  }
}
