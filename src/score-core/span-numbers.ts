import type { DirectionNode, ScoreDocumentModel } from '@/src/score-core/model/types';

/** MusicXML tells spans that sound at once apart by a number from 1 to this. */
const LAST_NUMBER = 16;

type Span = { number: number; from: number; to: number; isFixed?: boolean; renumber: (number: number) => void };

const placeOf = (entry: { measureNumber: number; timestampNum?: number; timestampDen?: number }) => (
  entry.measureNumber * 1000 + (entry.timestampNum ?? 0) / Math.max(entry.timestampDen ?? 1, 1)
);

/**
 * Every new slur, tuplet, glissando and hairpin gets the next free number. Past the last one the file
 * format knows, a span takes the smallest number that nothing beside it in its part uses.
 */
export function settleSpanNumbers(document: ScoreDocumentModel) {
  const lists = [document.slurs, document.glissandos, document.tuplets];
  const directionsOf = (part: ScoreDocumentModel['score']['parts'][number]) => part.staves.flatMap((staff) => staff.measures.flatMap((measure) => measure.directions));
  const isHigh = (entry: { number?: number }) => (entry.number ?? 1) > LAST_NUMBER;
  if (!lists.some((list) => list.some(isHigh)) && !document.score.parts.some((part) => directionsOf(part).some(isHigh))) return;

  const places = new Map<string, { partId: string; at: number }>();
  for (const part of document.score.parts) for (const staff of part.staves) for (const measure of staff.measures) for (const voice of measure.voices) {
    for (const event of voice.events) places.set(event.id, { partId: part.id, at: placeOf(event) });
  }

  const settle = (spans: Span[]) => {
    for (const span of spans) {
      if (span.number <= LAST_NUMBER || span.isFixed) continue;
      const taken = new Set(spans.filter((other) => other !== span && other.from <= span.to && other.to >= span.from).map((other) => other.number));
      const free = Array.from({ length: LAST_NUMBER }, (_, index) => index + 1).find((number) => !taken.has(number));
      if (free == null) continue;
      span.number = free;
      span.renumber(free);
    }
  };

  const spanOf = (entry: { number: number }, first: string | undefined, last: string | undefined, partId: string): Span[] => {
    const [from, to] = [places.get(first ?? ''), places.get(last ?? '')];
    if ((from ?? to)?.partId !== partId) return [];
    return [{ number: entry.number, from: from?.at ?? -Infinity, to: to?.at ?? Infinity, renumber: (number) => { entry.number = number; } }];
  };
  for (const part of document.score.parts) {
    settle(document.slurs.flatMap((slur) => spanOf(slur, slur.startEventId, slur.stopEventId, part.id)));
    settle(document.glissandos.flatMap((line) => spanOf(line, line.startEventId, line.stopEventId, part.id)));
    settle(document.tuplets.flatMap((tuplet) => spanOf(tuplet, tuplet.eventIds[0], tuplet.eventIds.at(-1), part.id)));
    const byKind = new Map<string, Map<number, DirectionNode[]>>();
    const isFixed = new Set<string>();
    for (const written of directionsOf(part)) {
      // "cresc. - - -" of another program: the line begins inside the element of its words, which stays as it is.
      const inside = written.kind === 'words' ? /<dashes\b[^>]*\bnumber="(\d+)"/.exec(written.source?.xml ?? '')?.[1] : undefined;
      if (inside) isFixed.add(`dashes:${inside}`);
      const direction = inside ? { ...written, kind: 'dashes', number: Number(inside) } : written;
      if (direction.number == null) continue;
      const numbers = byKind.get(direction.kind) ?? new Map<number, DirectionNode[]>();
      byKind.set(direction.kind, numbers.set(direction.number, [...(numbers.get(direction.number) ?? []), direction]));
    }
    // A high number stands for one span; what shares a low one counts as one long span, to be safe.
    for (const [kind, numbers] of byKind) settle([...numbers].map(([number, directions]) => {
      const at = directions.map(placeOf);
      return { number, isFixed: isFixed.has(`${kind}:${number}`), from: Math.min(...at), to: Math.max(...at), renumber: (next: number) => directions.forEach((direction) => { direction.number = next; }) };
    }));
  }
}
