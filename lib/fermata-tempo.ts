import type { ScoreDocumentModel } from '@/src/score-core/model/types';

/** MuseScore holds a fermata twice as long by halving the tempo. */
export const FERMATA_TEMPO_FACTOR = 0.5;

/**
 * How much slower than written a score starts: a fermata on the first note halves its tempo. The
 * tempo a listener chooses is compared with the written one.
 */
export function openingFermataFactor(core: ScoreDocumentModel | null | undefined) {
  if (!core || core.fermataEventIds.size === 0) return 1;
  const opens = core.score.parts.some((part) => part.staves.some((staff) => staff.measures[0]?.voices.some((voice) => (
    voice.events.some((event) => event.timestampNum === 0 && !event.hidden && event.durationDivisions > 0 && core.fermataEventIds.has(event.id))
  ))));
  return opens ? FERMATA_TEMPO_FACTOR : 1;
}
