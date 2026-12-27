import { getEffectiveMeasureTimingFromStaff } from './measure-timing';
import type { ScoreDocumentModel } from './model/types';

/*
 * A document counts its bars 1, 2, 3 …, and commands name a bar by that number. A musician does not count every bar:
 * a pickup has no number, and the second half of a divided bar has the number of the first (MuseScore: "Exclude from
 * bar count", which a pickup has from the start). What is shown or read goes through here.
 */

const known = new WeakMap<ScoreDocumentModel, ReadonlyMap<number, number> | null>();

/** Number of the document -> number a musician uses. Null when they are the same everywhere. */
export function shownBarNumbers(document: ScoreDocumentModel): ReadonlyMap<number, number> | null {
  const before = known.get(document);
  if (before !== undefined) return before;
  const staff = document.score.parts[0]?.staves[0];
  let shown: Map<number, number> | null = null;
  if (staff?.measures.some((measure) => measure.implicit)) {
    shown = new Map();
    let left = 0;
    /** How much of a bar the short bars before this one hold, as a share. */
    let filled = 0;
    staff.measures.forEach((measure, index) => {
      if (!measure.implicit) filled = 0;
      else if (index === 0) left = 1;
      else {
        const next = staff.measures[index + 1];
        const timing = getEffectiveMeasureTimingFromStaff(staff, { measureId: measure.id, measureNumber: measure.measureNumber });
        const full = timing?.timeSignature ? timing.timeSignature.beats / timing.timeSignature.beatType : 1;
        const share = (timing?.durationRatio ?? full) / full;
        // The first half of a divided bar counts; a short bar alone, or what fills the bar up, does not.
        const begins = filled === 0 && Boolean(next?.implicit);
        if (!begins) left += 1;
        filled = filled + share > 0.999 || (!begins && filled === 0) ? 0 : filled + share;
      }
      shown!.set(measure.measureNumber, measure.measureNumber - left);
    });
  }
  known.set(document, shown);
  return shown;
}

/** The number a musician gives a bar of the document. */
export function shownBar(document: ScoreDocumentModel | null | undefined, measureNumber: number): number {
  return (document && shownBarNumbers(document)?.get(measureNumber)) ?? measureNumber;
}

/** The bar of the document that a musician means by a number. */
export function barFromShown(document: ScoreDocumentModel | null | undefined, number: number): number {
  const shown = document && shownBarNumbers(document);
  if (!shown) return number;
  for (const [measureNumber, name] of shown) if (name === number) return measureNumber;
  return number + ([...shown].at(-1)?.[0] ?? 0) - ([...shown].at(-1)?.[1] ?? 0);
}

const ONE_BAR = String.raw`(?<![\p{L}])(?:takt|bar|measure|m\.|t\.|mesure|comp[aá]s)\s*\d+(?:\s*(?:-|–|—|bis|to|à|a|hasta)\s*\d+)?`;
const BARS = String.raw`(?<![\p{L}])(?:takten?|bars|measures|mm\.|mesures|compases)\s*\d+(?:\s*(?:-|–|—|,|bis|to|à|a|hasta|und|and|et|y)\s*\d+)*`;
const CHINESE = String.raw`第?\s*\d+(?:\s*(?:-|–|—|到|至)\s*\d+)?\s*小节`;
const NAMED_BARS = new RegExp(`(?:${BARS}|${ONE_BAR}|${CHINESE})(?![\\d/])`, 'giu');

/** Changes every bar number that a text names, as in "Takt 3" or "bars 2 to 5". */
export function renameBars(text: string, rename: (number: number) => number): string {
  return text.replace(NAMED_BARS, (named) => named.replace(/\d+/g, (number) => String(rename(Number(number)))));
}

const TAGS = /<part(?=[\s>])[^>]*>|<measure(?=[\s>])[^>]*>/g;
const NUMBER = /(\snumber\s*=\s*["'])([^"']*)(["'])/;

function changeBarNumbers(xml: string, change: (number: string, index: number, tag: string) => string) {
  let index = 0;
  return xml.replace(TAGS, (tag) => {
    if (tag.startsWith('<part')) { index = 0; return tag; }
    const at = index;
    index += 1;
    return NUMBER.test(tag)
      ? tag.replace(NUMBER, (_whole, open: string, number: string, close: string) => `${open}${change(number, at, tag)}${close}`)
      : tag.replace('<measure', `<measure number="${change('', at, tag)}"`);
  });
}

/**
 * A file may name its bars as it likes: "X1" for a bar that does not count, "2a", or two bars alike. The document finds a
 * bar by its number, so such a file is counted anew when it is opened; two bars of one number became one bar.
 */
export function withOrderlyBarNumbers(xml: string): string {
  let last = Number.NEGATIVE_INFINITY;
  let orderly = true;
  for (const [tag] of xml.matchAll(TAGS)) {
    if (tag.startsWith('<part')) { last = Number.NEGATIVE_INFINITY; continue; }
    const number = NUMBER.exec(tag)?.[2]?.trim() ?? '';
    if (!/^\d+$/.test(number) || Number(number) <= last) { orderly = false; break; }
    last = Number(number);
  }
  return orderly ? xml : changeBarNumbers(xml, (_number, index) => String(index + 1));
}

const PICKUP_AS_ONE = /<part(?=[\s>])[^>]*>\s*<measure(?=[^>]*\snumber\s*=\s*["']1["'])(?=[^>]*\simplicit\s*=\s*["']yes["'])/;

/** The music as a file for others: a pickup is bar 0, and the first full bar is bar 1. */
export function withBarNumbersOfFile(xml: string): string {
  return PICKUP_AS_ONE.test(xml) ? changeBarNumbers(xml, (number) => (/^\d+$/.test(number) ? String(Number(number) - 1) : number)) : xml;
}
