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

const QUARTERS: Record<string, number> = { breve: 8, whole: 4, half: 2, quarter: 1, eighth: 0.5, '16th': 0.25, '32nd': 0.125, '64th': 0.0625 };

/** Quarters a minute, the unit of playback, for a mark that counts another note ("♪ = 184" is 92). */
export function quarterTempo(direction: Pick<DirectionNode, 'value' | 'beatUnit' | 'beatUnitDots'>) {
  const count = Number.parseFloat((direction.value ?? '').match(/\d+(?:\.\d+)?/)?.[0] ?? '');
  if (!Number.isFinite(count) || count <= 0) return null;
  const unit = QUARTERS[direction.beatUnit ?? 'quarter'] ?? 1;
  return count * unit * (2 - 0.5 ** (direction.beatUnitDots ?? 0));
}

/** The tempo a score begins with, in quarters a minute, or null when it names none. */
export function openingTempo(document: ScoreDocumentModel | null | undefined) {
  for (const part of document?.score.parts ?? []) {
    for (const direction of part.staves.flatMap((staff) => staff.measures[0]?.directions ?? [])) {
      if (direction.timestampNum) continue;
      const tempo = direction.kind === 'metronome' ? quarterTempo(direction) : null;
      if (tempo) return tempo;
      // A score may say how fast it is played without a mark on the page.
      const sound = Number.parseFloat(/<sound\b[^>]*\btempo="([^"]+)"/.exec(direction.source?.xml ?? '')?.[1] ?? '');
      if (sound > 0) return sound;
    }
  }
  return null;
}
