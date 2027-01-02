// The order in which measures sound: repeats with first/second endings, and the jumps D.C., D.S.,
// To Coda and Fine. Shared by the playback timeline (hooks/usePlayback.ts) and the built-in MIDI renderer
// (lib/midi-export.ts), so the timeline that places the playhead and the MIDI that makes the
// sound unroll a score the same way.
import type { MeasureNode, PartNode } from '@/src/score-core/model/types';

type RepeatMeasure = Pick<MeasureNode, 'leftBarline' | 'rightBarline' | 'leftEnding' | 'rightEnding'> & Partial<Pick<MeasureNode, 'directions'>>;

function parseEndingNumbers(numberString: string | null | undefined): string[] {
  return String(numberString ?? '').split(',').map((entry) => entry.trim()).filter(Boolean);
}

function buildEndingNumberMap(measures: RepeatMeasure[]) {
  const activeEndings = new Set<string>();
  return measures.map((measure) => {
    const numbers = new Set<string>();
    const leftNumbers = parseEndingNumbers(measure.leftEnding?.number);
    const rightNumbers = parseEndingNumbers(measure.rightEnding?.number);

    if (measure.leftEnding?.type === 'start') {
      leftNumbers.forEach((number) => activeEndings.add(number));
    }
    activeEndings.forEach((number) => numbers.add(number));
    leftNumbers.forEach((number) => numbers.add(number));
    rightNumbers.forEach((number) => numbers.add(number));

    if (measure.rightEnding?.type === 'stop' || measure.rightEnding?.type === 'discontinue') {
      rightNumbers.forEach((number) => activeEndings.delete(number));
    }

    return numbers;
  });
}

function shouldIncludeMeasureForPass(endingNumbers: Set<string>, passNumber: number) {
  return endingNumbers.size === 0 || endingNumbers.has(String(passNumber));
}

export function hasRepeatStructure(measures: RepeatMeasure[] | null | undefined) {
  return Boolean(measures?.some((measure) => (
    measure.leftBarline === 'repeat-start'
    || measure.rightBarline === 'repeat-end'
    || measure.leftEnding
    || measure.rightEnding
  )));
}

/** What a text at the end of a repeat says about how often it is played: "x4", "4x", "(4 times)", "4 mal"; null where none does. */
function writtenRepeatCount(measure: RepeatMeasure | undefined) {
  if (measure?.rightBarline !== 'repeat-end') return null;
  for (const direction of measure.directions ?? []) {
    if (direction.kind !== 'words') continue;
    const found = /^\(?\s*(?:play\s+)?(?:[x×]\s*(\d{1,2})|(\d{1,2})\s*(?:[x×]|times|mal|fois|veces))\s*\.?\)?$/i.exec((direction.value ?? '').trim());
    const count = Number(found?.[1] ?? found?.[2]);
    if (count >= 2) return count;
  }
  return null;
}

/**
 * How often a repeat that ends here is played: twice, or as often as the endings around it say ("1.2." and "3." are
 * three times), or a text at its end ("x4").
 */
export function repeatCount(measures: RepeatMeasure[], index: number, endings = buildEndingNumberMap(measures)) {
  let count = 2;
  const take = (numbers: Set<string> | undefined) => { for (const number of numbers ?? []) if (Number(number) > count && Number(number) <= 99) count = Number(number); };
  if (!endings[index]?.size) return writtenRepeatCount(measures[index]) ?? count;
  for (let at = index; at >= 0 && endings[at]!.size; at -= 1) take(endings[at]);
  for (let at = index; at < endings.length && endings[at]!.size; at += 1) take(endings[at]);
  return count;
}

/** Measure indices in playback order, or null when the score has no repeats to unroll. */
export function buildPlaybackMeasureOrder(measures: RepeatMeasure[] | null | undefined): number[] | null {
  if (!measures?.length || !hasRepeatStructure(measures)) return null;
  const endings = buildEndingNumberMap(measures);
  const order: number[] = [];
  let start = 0;
  let pass = 1;
  /** The last repeat that was taken. The endings behind it belong to the pass that came to them. */
  let taken = -1;
  let index = 0;
  while (index < measures.length) {
    const measure = measures[index]!;
    if (index > taken) {
      if (measure.leftBarline === 'repeat-start') { start = index; pass = 1; }
      else if (pass > 1 && !endings[index]!.size) { start = taken + 1; pass = 1; }
    }
    if (shouldIncludeMeasureForPass(endings[index]!, pass)) {
      order.push(index);
      if (measure.rightBarline === 'repeat-end' && pass < repeatCount(measures, index, endings)) {
        taken = Math.max(taken, index);
        pass += 1;
        index = start;
        continue;
      }
    }
    index += 1;
  }
  return order.length ? order : null;
}

/** What a bar says about jumps. */
interface JumpMarks {
  segno?: boolean;
  coda?: boolean;
  toCoda?: boolean;
  fine?: boolean;
  jump?: 'capo' | 'segno';
  /** What the jump says about its end: "al Fine", "al Coda"; neither where it says nothing. */
  until?: 'fine' | 'coda';
  /** "D.S.: to B" is no jump but says where a pass after one goes on: the bar with that rehearsal mark. */
  afterJumpTo?: number;
}

/** The bar that "D.S.: to B" at `from` leads to: the next one behind it with the rehearsal mark B. */
function barAfterJump(parts: PartNode[], words: string, from: number) {
  const name = /^(?:d\. ?[sc]\.?|d[sc]|dal segno|da capo)\s*:\s*to\s+(.+)$/i.exec(words)?.[1]?.trim().toLowerCase();
  if (!name) return null;
  const bars = parts.flatMap((part) => part.staves.flatMap((staff) => staff.measures.flatMap((measure, index) => (
    index > from && measure.directions.some((direction) => direction.kind === 'rehearsal' && (direction.value ?? '').trim().toLowerCase() === name) ? [index] : []
  ))));
  return bars.length ? Math.min(...bars) : null;
}

function readJumpMarks(parts: PartNode[]): JumpMarks[] | null {
  const marks: JumpMarks[] = [];
  let found = false;
  for (const part of parts) {
    for (const staff of part.staves) {
      staff.measures.forEach((measure, index) => {
        for (const direction of measure.directions) {
          const at = () => (marks[index] ??= {});
          if (direction.kind === 'segno') at().segno = true;
          else if (direction.kind === 'coda') at().coda = true;
          else if (direction.kind === 'words') {
            const words = (direction.value ?? '').trim();
            const goesOn = barAfterJump(parts, words, index);
            if (goesOn != null) at().afterJumpTo = goesOn;
            else if (/^to coda\b/i.test(words)) at().toCoda = true;
            else if (/^fine\b/i.test(words)) at().fine = true;
            else if (/^(d\. ?c\.?|dc\b|da capo\b)/i.test(words)) at().jump = 'capo';
            else if (/^(d\. ?s\.?|ds\b|dal segno\b)/i.test(words)) at().jump = 'segno';
            else continue;
            const until = /\bal(?:la)?\s+(fine|coda)\b/i.exec(words)?.[1]?.toLowerCase();
            if (marks[index]?.jump && until) at().until = until as 'fine' | 'coda';
          } else continue;
          if (marks[index]?.jump) found = true;
        }
      });
    }
  }
  return found ? marks : null;
}

/** In a pass after a jump no repeat is taken and of the endings only the last one is played. */
function skippedAfterJump(measures: RepeatMeasure[]) {
  const endings = buildEndingNumberMap(measures);
  return endings.map((numbers, index) => {
    if (!numbers.size) return false;
    let from = index;
    let to = index;
    while (endings[from - 1]?.size) from -= 1;
    while (endings[to + 1]?.size) to += 1;
    const last = Math.max(...endings.slice(from, to + 1).flatMap((entry) => [...entry].map(Number)).filter(Number.isFinite));
    return !numbers.has(String(last));
  });
}

/** The order of a score that jumps (D.C., D.S.), or null when nothing jumps. */
export function buildJumpOrder(parts: PartNode[] | null | undefined): number[] | null {
  const measures = parts?.[0]?.staves[0]?.measures;
  const marks = parts && measures?.length ? readJumpMarks(parts) : null;
  if (!marks || !measures) return null;

  const base = buildPlaybackMeasureOrder(measures) ?? measures.map((_, index) => index);
  const skipped = skippedAfterJump(measures);
  const codas = measures.map((_, index) => index).filter((index) => marks[index]?.coda && !marks[index]?.toCoda);
  const taken = new Set<number>();
  const order: number[] = [];

  let position = 0;
  while (position < base.length) {
    const from = base[position]!;
    order.push(from);
    const jump = marks[from]?.jump;
    // A jump inside a repeat is obeyed when the repeat is over.
    if (!jump || taken.has(from) || base.lastIndexOf(from) !== position) {
      position += 1;
      continue;
    }
    taken.add(from);
    let target = jump === 'capo' ? 0 : -1;
    for (let index = 0; jump === 'segno' && index <= from; index += 1) if (marks[index]?.segno) target = index;
    if (target < 0) {
      position += 1;
      continue;
    }

    const coda = codas.filter((index) => index > from).pop() ?? codas[codas.length - 1];
    // Two coda signs and no "To Coda": the first one says where to leave.
    const signs = codas.filter((index) => index >= target && index < from);
    const until = marks[from]?.until;
    const leaves = (index: number) => until !== 'fine' && coda != null && coda > index
      && (marks[index]?.toCoda || (index === signs[0] && !marks.some((mark) => mark?.toCoda)));
    let next = base.length;
    for (let index = target; index < measures.length; index += 1) {
      if (skipped[index]) continue;
      order.push(index);
      if (marks[index]?.fine && until !== 'coda') break;
      if (leaves(index)) {
        next = base.indexOf(coda!);
        break;
      }
      if (index === from) {
        next = position + 1;
        break;
      }
      const goesOn = marks[index]?.afterJumpTo;
      if (goesOn != null && goesOn <= from) index = goesOn - 1;
    }
    position = next < 0 ? base.length : next;
  }
  return order;
}

/** Measure indices of a whole score in playback order, or null when it is played as written. */
export function buildScorePlaybackOrder(parts: PartNode[] | null | undefined): number[] | null {
  return buildJumpOrder(parts) ?? buildPlaybackMeasureOrder(parts?.[0]?.staves[0]?.measures);
}
