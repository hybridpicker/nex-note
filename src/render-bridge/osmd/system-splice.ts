import type { ScoreBars } from './score-bars';
import { atStartOfBar, attributesBefore, openSpansBefore } from './score-bars';

/*
 * After an edit only the systems it touches are engraved again and put in the place of the old ones
 * (SP1 in docs/first-class-editor-ledger.md). The engraver breaks the lines from left to right, so a
 * system keeps its bars if they still fill the line and the bar behind them still does not fit. That is
 * checked on the new drawing itself: a slice of the score is engraved that holds the bar before the
 * systems, the systems, and the bar behind them. Where the lines break elsewhere now, the score is
 * engraved on from there, slice by slice, up to a bar that begins a system as it did before: from there
 * on nothing has changed. Whatever is not certain to come out the same as in a drawing of the whole score is
 * refused, and the caller draws the whole score.
 */

export interface SplicePlan {
  /** Bars counted from 0: the systems that are drawn again, and the slice around them. `to` is inclusive. */
  region: { from: number; to: number };
  slice: { from: number; to: number };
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
  // Up to a break of the score a line may be squeezed (`line-fill-patches.ts`): the line above may take this one in.
  else if (from > 0 && systems[from + 1] && forced(systems[from + 1]![0]!) && !forced(systems[from]![0]!)) from -= 1;
  const drawn = systems.slice(from, to + 1);
  if (drawn.length > 4 || drawn.length * 2 > systems.length + 1) return 'most of the score';
  const region = { from: drawn[0]![0]!, to: drawn.at(-1)!.at(-1)! };
  if (drawn.flat().length !== region.to - region.from + 1) return 'bars out of order';
  if (pages) {
    for (const part of after.parts) {
      for (let bar = region.from + 1; bar <= region.to; bar += 1) if (breaksPage(part.bars[bar]!.text)) return 'a page break inside';
    }
  }

  const reason = overTheEdge(before, after, region.from, region.from) ?? overTheEdge(before, after, region.to + 1, region.to);
  if (reason) return reason;
  return { region, slice: { from: Math.max(0, region.from - 1), to: Math.min(count - 1, breakBehind(after, systems, to) ?? region.to + 1) }, firstSystem: from };
}

/** The bar with a break of the score that the line `system` may be squeezed up to: behind it, or behind the next line. */
function breakBehind(score: ScoreBars, systems: number[][], system: number) {
  return [systems[system + 1]?.[0], systems[system + 2]?.[0]]
    .find((bar) => bar !== undefined && score.parts.some((part) => breaksLine(part.bars[bar]!.text)));
}

/** Why the drawing cannot go on before the bar `edge`, where `inside` is the bar beside it that is drawn again. */
function overTheEdge(before: ScoreBars, after: ScoreBars, edge: number, inside: number) {
  if (edge === 0 || edge === after.parts[0]!.bars.length) return null;
  for (const [index, part] of after.parts.entries()) {
    const old = before.parts[index]!;
    const now = openSpansBefore(part, edge);
    const was = openSpansBefore(old, edge);
    if (now.size !== was.size || [...now].some((name) => !was.has(name))) return 'a line that begins or ends';
    // A tie is drawn in two halves that do not depend on each other. Anything else that goes over the
    // edge is shaped by both sides.
    if ([...now].some((name) => name !== 'tie')) return `over the edge: ${[...now].join(', ')}`;
    if (now.size && part.bars[inside]!.text !== old.bars[inside]!.text) return 'a tie over the edge';
  }
  return null;
}

/** The slice that begins with the line of `start`, for about so many lines. */
export function sliceFrom(score: ScoreBars, systems: number[][], start: number, lines: number, { pages }: SpliceOptions) {
  const first = systems.findIndex((system) => system.includes(start));
  const last = Math.min(first + lines, systems.length - 1);
  let to = breakBehind(score, systems, last) ?? systems[last]!.at(-1)!;
  // Behind a page break the lines begin anew: nothing needs to be engraved beyond it.
  if (pages) for (let bar = start + 1; bar < to; bar += 1) if (score.parts.some((part) => breaksPage(part.bars[bar]!.text))) to = bar;
  return { from: Math.max(0, start - 1), to };
}

/**
 * How many of the engraved lines from `start` on are as they will be on the page, and what follows: the
 * old system `joins`, or the line of the bar `next`, still to be engraved. The last line of a slice
 * is not full, unless the score ends there. Null when a line cannot be cut off anywhere.
 */
export function readLines(before: ScoreBars, after: ScoreBars, systems: number[][], { region }: Pick<SplicePlan, 'region'>, engraved: number[][], start: number):
  { from: number; count: number; joins: number | null; next: number } | null {
  const from = start > 0 ? 1 : 0;
  if (engraved[from]?.[0] !== start) return null;
  const end = after.parts[0]!.bars.length;
  const begins = new Map(systems.map((system, index) => [system[0]!, index]));
  let cut: { from: number; count: number; joins: null; next: number } | null = null;
  for (let line = from; line < engraved.length; line += 1) {
    const next = engraved[line]!.at(-1)! + 1;
    if (next === end) return { from, count: line + 1 - from, joins: systems.length, next };
    if (line === engraved.length - 1) break;
    if (next > region.to && begins.has(next) && !overTheEdge(before, after, next, next - 1)) return { from, count: line + 1 - from, joins: begins.get(next)!, next };
    if (after.parts.every((part) => [...openSpansBefore(part, next)].every((name) => name === 'tie'))) cut = { from, count: line + 1 - from, joins: null, next };
  }
  return cut;
}

const NEW_SYSTEM = '<print new-system="yes"/>';

/** The slice as a MusicXML file of its own. A line begins with the bar `start`; the one before it is there for the break. */
export function sliceXml(score: ScoreBars, slice: SplicePlan['slice'], start: number, { pages }: SpliceOptions): string {
  const parts = score.parts.map((part) => {
    const bars = part.bars.slice(slice.from, slice.to + 1).map(({ text }, offset) => {
      const index = slice.from + offset;
      const breaks = (index === start && slice.from < start) || (pages && index > slice.from && breaksPage(text));
      const broken = breaks && !/<print\b[^>]*\bnew-system=["']yes["']/.test(text) ? atStartOfBar(text, NEW_SYSTEM) : text;
      return offset === 0 && index > 0 ? atStartOfBar(broken, attributesBefore(part, index)) : broken;
    });
    return `${part.open}${bars.join('')}</part>`;
  });
  return `${score.head}${parts.join('')}${score.tail}`;
}
