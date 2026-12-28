import type { DirectionNode, ScoreDocumentModel } from './types';

/**
 * A direction or chord symbol says more in the file than the document models: fonts, boxes, several texts
 * in one mark, the spelling of a chord. `source` keeps the element as it came. It is written back as long
 * as the document still says the same; `says` is what it said then.
 */
export function describeDirection(direction: DirectionNode) {
  return JSON.stringify([
    direction.kind, direction.value ?? null, direction.text ?? null, direction.number ?? null,
    direction.placement ?? null, direction.beatUnit ?? null, direction.beatUnitDots ?? 0,
  ]);
}

const QUARTERS: Record<string, number> = { breve: 8, whole: 4, half: 2, quarter: 1, eighth: 0.5, '16th': 0.25, '32nd': 0.125, '64th': 0.0625, '128th': 0.03125 };

/** Quarters a minute, the unit of playback, for a mark that counts another note ("♪ = 184" is 92). */
export function quarterTempo(direction: Pick<DirectionNode, 'value' | 'beatUnit' | 'beatUnitDots'>) {
  const count = Number.parseFloat((direction.value ?? '').match(/\d+(?:\.\d+)?/)?.[0] ?? '');
  if (!Number.isFinite(count) || count <= 0) return null;
  const unit = QUARTERS[direction.beatUnit ?? 'quarter'] ?? 1;
  return count * unit * (2 - 0.5 ** (direction.beatUnitDots ?? 0));
}

export interface NoteValueName { unit: string; dots: number }

/** How long a note value is, in quarters. */
export const quartersOf = ({ unit, dots }: NoteValueName) => (QUARTERS[unit] ?? 1) * (2 - 0.5 ** dots);

/** "♩ = ♪.": the first value, as it was, lasts as long as the second one from here on. */
export function metricModulation(from: NoteValueName, to: NoteValueName, before: number, words: string, place: Pick<DirectionNode, 'id' | 'measureNumber' | 'staffIndex' | 'timestampNum' | 'timestampDen'>): DirectionNode {
  const escaped = words.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const value = String(Math.round((before * quartersOf(to) / quartersOf(from)) * 1000) / 1000);
  const direction: DirectionNode = { ...place, kind: 'metronome', value, placement: 'above', ...(words ? { text: words } : {}) };
  const unit = (note: NoteValueName) => `<beat-unit>${note.unit}</beat-unit>${'<beat-unit-dot/>'.repeat(note.dots)}`;
  return { ...direction, source: {
    xml: `<direction placement="above">${words ? `<direction-type><words font-weight="bold">${escaped}</words></direction-type>` : ''}<direction-type><metronome parentheses="no">${unit(from)}${unit(to)}</metronome></direction-type><staff>${place.staffIndex ?? 1}</staff><sound tempo="${value}"/></direction>`,
    says: describeDirection(direction),
  } };
}

/** The tempo in force just before a place, in quarters a minute. */
export function tempoBefore(document: ScoreDocumentModel, measureNumber: number, onset: number) {
  let last: { measureNumber: number; onset: number; tempo: number } | null = null;
  for (const part of document.score.parts) for (const staff of part.staves) for (const measure of staff.measures) {
    if (measure.measureNumber > measureNumber) continue;
    for (const direction of measure.directions) {
      const tempo = direction.kind === 'metronome' ? quarterTempo(direction) : null;
      const at = (direction.timestampNum ?? 0) / Math.max(direction.timestampDen ?? 1, 1);
      if (!tempo || (measure.measureNumber === measureNumber && at >= onset)) continue;
      if (!last || measure.measureNumber > last.measureNumber || (measure.measureNumber === last.measureNumber && at >= last.onset)) last = { measureNumber: measure.measureNumber, onset: at, tempo };
    }
  }
  return last?.tempo ?? openingTempo(document) ?? 120;
}

/** The tempo a direction sets, in quarters a minute: a mark on the page, or only a word to the player of the file. */
export function tempoOf(direction: DirectionNode) {
  const tempo = direction.kind === 'metronome' ? quarterTempo(direction) : null;
  if (tempo) return tempo;
  const sound = Number.parseFloat(/<sound\b[^>]*\btempo="([^"]+)"/.exec(direction.source?.xml ?? '')?.[1] ?? '');
  return sound > 0 ? sound : null;
}

/** The tempo a score begins with, in quarters a minute, or null when it names none. */
export function openingTempo(document: ScoreDocumentModel | null | undefined) {
  for (const part of document?.score.parts ?? []) {
    for (const direction of part.staves.flatMap((staff) => staff.measures[0]?.directions ?? [])) {
      if (direction.timestampNum) continue;
      const tempo = tempoOf(direction);
      if (tempo) return tempo;
    }
  }
  return null;
}
