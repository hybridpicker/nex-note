/*
 * How long opening a file will take (FB16). The converter reports no progress, so the bar runs by a
 * guess: the size of the file, corrected by how long earlier files took on this device. Only kind,
 * size and time are kept, never a name.
 */

export type OpeningKind = 'musescore' | 'score' | 'midi' | 'picture';
export interface OpeningTime { kind: OpeningKind; bytes: number; ms: number }

const STORAGE_KEY = 'nex-note:opening-times';
const KEPT = 24;
const KINDS: OpeningKind[] = ['musescore', 'score', 'midi', 'picture'];

/** Measured with invented scores: MuseScore needs about 3 s to start and 2 s for a megabyte; then it is drawn. */
const FIRST_GUESS: Record<OpeningKind, { start: number; perMegabyte: number }> = {
  musescore: { start: 3500, perMegabyte: 4000 },
  score: { start: 400, perMegabyte: 1500 },
  midi: { start: 6000, perMegabyte: 20_000 },
  picture: { start: 45_000, perMegabyte: 5000 },
};

export function openingKind(filename: string, isPicture = false): OpeningKind {
  const extension = filename.toLowerCase().split('.').pop() ?? '';
  if (isPicture || extension === 'pdf') return 'picture';
  if (extension === 'mid' || extension === 'midi') return 'midi';
  return ['nxn', 'xml', 'musicxml', 'mxl'].includes(extension) ? 'score' : 'musescore';
}

const guess = (kind: OpeningKind, bytes: number) => FIRST_GUESS[kind].start + (FIRST_GUESS[kind].perMegabyte * bytes) / 1_000_000;

export function estimateOpening(kind: OpeningKind, bytes: number, history: readonly OpeningTime[]) {
  // The median: one file that hung does not spoil the guess for the next.
  const factors = history.filter((entry) => entry.kind === kind).slice(-7).map((entry) => entry.ms / guess(kind, entry.bytes)).sort((left, right) => left - right);
  const middle = factors.length === 0 ? 1 : (factors[Math.floor((factors.length - 1) / 2)]! + factors[Math.ceil((factors.length - 1) / 2)]!) / 2;
  return Math.round(guess(kind, bytes) * Math.min(20, Math.max(0.05, middle)));
}

/** 0 to below 1: it grows without end, slower and slower once the guess is used up. */
export function openingFraction(elapsedMs: number, estimateMs: number) {
  const share = Math.max(0, elapsedMs) / Math.max(1, estimateMs);
  return share <= 0.9 ? share : 0.9 + 0.08 * (1 - Math.exp(0.9 - share));
}

/** Seconds to show, in steps nobody has to watch; null when the guess is used up. */
export function remainingSeconds(elapsedMs: number, estimateMs: number) {
  const seconds = (estimateMs - elapsedMs) / 1000;
  if (seconds <= 0) return null;
  if (seconds > 60) return Math.ceil(seconds / 15) * 15;
  return seconds > 15 ? Math.ceil(seconds / 5) * 5 : Math.ceil(seconds);
}

export function readOpeningTimes(storage: Pick<Storage, 'getItem'> | null | undefined): OpeningTime[] {
  try {
    const value = JSON.parse(storage?.getItem(STORAGE_KEY) ?? '[]') as unknown;
    return Array.isArray(value) ? value.filter((entry): entry is OpeningTime => (
      KINDS.includes(entry?.kind) && Number.isFinite(entry.bytes) && entry.bytes >= 0 && Number.isFinite(entry.ms) && entry.ms > 0
    )) : [];
  } catch {
    return [];
  }
}

export function rememberOpeningTime(storage: Pick<Storage, 'getItem' | 'setItem'> | null | undefined, time: OpeningTime) {
  try {
    const entry = { kind: time.kind, bytes: Math.round(time.bytes), ms: Math.round(time.ms) };
    storage?.setItem(STORAGE_KEY, JSON.stringify([...readOpeningTimes(storage), entry].slice(-KEPT)));
  } catch {
    // Without storage the first guess stays.
  }
}
