// The order in which measures sound: repeats with first/second endings, and the jumps D.C., D.S.,
// To Coda and Fine. Shared by the playback timeline (hooks/usePlayback.ts) and the built-in MIDI renderer
// (lib/midi-export.ts), so the timeline that places the playhead and the MIDI that makes the
// sound unroll a score the same way.
import type { MeasureNode, PartNode } from '@/src/score-core/model/types';

type RepeatMeasure = Pick<MeasureNode, 'leftBarline' | 'rightBarline' | 'leftEnding' | 'rightEnding'>;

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

/** Measure indices in playback order, or null when the score has no repeats to unroll. */
export function buildPlaybackMeasureOrder(measures: RepeatMeasure[] | null | undefined): number[] | null {
  if (!measures?.length || !hasRepeatStructure(measures)) return null;
  const endingNumbersByMeasure = buildEndingNumberMap(measures);
  const order: number[] = [];
  let repeatStartIndex = 0;
  let postRepeatPass: number | null = null;

  measures.forEach((measure, measureIndex) => {
    const endingNumbers = endingNumbersByMeasure[measureIndex] ?? new Set<string>();
    if (postRepeatPass != null && endingNumbers.size === 0) {
      postRepeatPass = null;
    }
    if (measure.leftBarline === 'repeat-start') {
      repeatStartIndex = measureIndex;
    }

    const currentPass = postRepeatPass ?? 1;
    if (shouldIncludeMeasureForPass(endingNumbers, currentPass)) {
      order.push(measureIndex);
    }

    if (measure.rightBarline === 'repeat-end') {
      for (let repeatedIndex = repeatStartIndex; repeatedIndex <= measureIndex; repeatedIndex += 1) {
        const repeatedEndingNumbers = endingNumbersByMeasure[repeatedIndex] ?? new Set<string>();
        if (shouldIncludeMeasureForPass(repeatedEndingNumbers, 2)) {
          order.push(repeatedIndex);
        }
      }
      repeatStartIndex = measureIndex + 1;
      postRepeatPass = 2;
    }
  });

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
            if (/^to coda\b/i.test(words)) at().toCoda = true;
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
    }
    position = next < 0 ? base.length : next;
  }
  return order;
}

/** Measure indices of a whole score in playback order, or null when it is played as written. */
export function buildScorePlaybackOrder(parts: PartNode[] | null | undefined): number[] | null {
  return buildJumpOrder(parts) ?? buildPlaybackMeasureOrder(parts?.[0]?.staves[0]?.measures);
}
