import type { ScoreBars } from './score-bars';
import { atStartOfBar, attributesBefore, openSpansBefore } from './score-bars';

/*
 * After an edit only the systems it touches are engraved again and put in the place of the old ones
 * (SP1 in docs/first-class-editor-ledger.md). The engraver breaks the lines from left to right, so a
 * system keeps its bars if they still fill the line and the bar behind them still does not fit. That is
 * checked on the new drawing itself: a slice of the score is engraved that holds the bar before the
 * systems, the systems, and the bar behind them. Whatever is not certain to come out the same as in a
 * drawing of the whole score is refused, and the caller draws the whole score.
 */

export interface SplicePlan {
  /** Bars counted from 0: the systems that are drawn again, and the slice around them. `to` is inclusive. */
  region: { from: number; to: number };
  slice: { from: number; to: number };
  /** The systems of the region, as numbers of the bars in them. */
  systems: number[][];
  firstSystem: number;
}

export interface SpliceOptions {
  /** On pages a page break in the score begins a new page and not only a new system. */
  pages: boolean;
}

const breaksLine = (text: string) => /<print\b[^>]*\bnew-(?:system|page)=["']yes["']/.test(text);
const breaksPage = (text: string) => /<print\b[^>]*\bnew-page=["']yes["']/.test(text);

/** Things that reach over the whole score, or that the slice would show differently. */
const NEEDS_WHOLE_SCORE = /<measure-style\b|<key\s[^>]*\bnumber=|<(?:segno|coda|rehearsal)\b[^>]*\bprint-object=/;

/** Which systems have to be drawn again for `after`, or why the whole score has to be. */
export function planSplice(before: ScoreBars, after: ScoreBars, systems: number[][], { pages }: SpliceOptions): SplicePlan | string {
  if (systems.length < 2) return 'one system';
  if (before.head !== after.head || before.tail !== after.tail || before.parts.length !== after.parts.length) return 'something outside the bars';
  const count = after.parts[0]?.bars.length ?? 0;
  let first = Number.POSITIVE_INFINITY;
  let last = Number.NEGATIVE_INFINITY;
  for (const [index, part] of after.parts.entries()) {
    const old = before.parts[index]!;
    if (part.open !== old.open || part.bars.length !== count || old.bars.length !== count) return 'the number of bars';
    for (const [bar, content] of part.bars.entries()) {
      const was = old.bars[bar]!;
      if (content === was || content.text === was.text) continue;
      // Clefs, keys and times hold on after the bar.
      if (content.attributes.join() !== was.attributes.join()) return 'clef, key or time';
      if (breaksLine(content.text) !== breaksLine(was.text) || breaksPage(content.text) !== breaksPage(was.text)) return 'a break';
      first = Math.min(first, bar);
      last = Math.max(last, bar);
    }
  }
  if (last < first) return 'nothing changed';
  if (after.parts.some((part) => part.bars.some((bar) => NEEDS_WHOLE_SCORE.test(bar.text)))) return 'a style over several bars';

  let from = systems.findIndex((system) => system.includes(first));
  const to = systems.findIndex((system) => system.includes(last));
  if (from < 0 || to < 0) return 'a bar without a system';
  const forced = (bar: number) => after.parts.some((part) => breaksLine(part.bars[bar]!.text));
  // The first bar of a line, made narrower, may fit on the line above.
  if (from > 0 && systems[from]![0] === first && !forced(first)) from -= 1;
  const drawn = systems.slice(from, to + 1);
  if (drawn.length > 4 || drawn.length * 2 > systems.length + 1) return 'most of the score';
  const region = { from: drawn[0]![0]!, to: drawn.at(-1)!.at(-1)! };
  if (drawn.flat().length !== region.to - region.from + 1) return 'bars out of order';
  if (pages) {
    for (const part of after.parts) {
      for (let bar = region.from + 1; bar <= region.to; bar += 1) if (breaksPage(part.bars[bar]!.text)) return 'a page break inside';
    }
  }

  for (const [index, part] of after.parts.entries()) {
    const old = before.parts[index]!;
    for (const edge of [region.from, region.to + 1]) {
      if (edge === 0 || edge === count) continue;
      const now = openSpansBefore(part, edge);
      const was = openSpansBefore(old, edge);
      if (now.size !== was.size || [...now].some((name) => !was.has(name))) return 'a line that begins or ends';
      // A tie is drawn in two halves that do not depend on each other. Anything else that goes over the
      // edge is shaped by both sides.
      if ([...now].some((name) => name !== 'tie')) return `over the edge: ${[...now].join(', ')}`;
      const inside = edge === region.from ? edge : edge - 1;
      if (now.size && part.bars[inside]!.text !== old.bars[inside]!.text) return 'a tie over the edge';
    }
  }
  return {
    region,
    slice: { from: Math.max(0, region.from - 1), to: Math.min(count - 1, region.to + 1) },
    systems: drawn,
    firstSystem: from,
  };
}

const NEW_SYSTEM = '<print new-system="yes"/>';

/** The slice as a MusicXML file of its own. */
export function sliceXml(score: ScoreBars, { region, slice }: SplicePlan, { pages }: SpliceOptions): string {
  const parts = score.parts.map((part) => {
    const bars = part.bars.slice(slice.from, slice.to + 1).map(({ text }, offset) => {
      const index = slice.from + offset;
      const breaks = (index === region.from && slice.from < region.from) || (pages && index > slice.from && breaksPage(text));
      const broken = breaks && !/<print\b[^>]*\bnew-system=["']yes["']/.test(text) ? atStartOfBar(text, NEW_SYSTEM) : text;
      return offset === 0 && index > 0 ? atStartOfBar(broken, attributesBefore(part, index)) : broken;
    });
    return `${part.open}${bars.join('')}</part>`;
  });
  return `${score.head}${parts.join('')}${score.tail}`;
}

/** The systems a slice has to come out with for the region to stand as before. */
export function expectedSystems({ region, slice, systems }: SplicePlan): number[][] {
  return [
    ...(slice.from < region.from ? [[slice.from]] : []),
    ...systems,
    ...(slice.to > region.to ? [[slice.to]] : []),
  ];
}
