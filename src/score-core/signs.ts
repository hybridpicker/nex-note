import { concertKey } from '@/src/score-core/part-key';
import type { MeasureNode, PartNode, ScoreDocumentModel } from '@/src/score-core/model/types';
import type { ScoreCommand } from '@/src/shared/schemas/score-command';

/*
 * The signs of the bars, for a click and the Delete key (WF151 of docs/first-class-editor-ledger.md): meter, key, clef,
 * repeats and endings are no directions. Each is named by its kind and the bar it is written in.
 */
export const SIGN_KINDS = ['time', 'key', 'clef', 'repeat-start', 'repeat-end', 'ending'] as const;
export type SignKind = (typeof SIGN_KINDS)[number];
export const isSignKind = (kind: string): kind is SignKind => (SIGN_KINDS as readonly string[]).includes(kind);

export interface Sign { kind: SignKind; measureNumber: number; text: string; /** Not written in this bar: it holds from an earlier one. */ repeated?: boolean }

const keyText = (fifths: number) => (fifths === 0 ? '♮' : `${Math.abs(fifths)}${fifths > 0 ? '♯' : '♭'}`);
const timeOf = (measure: MeasureNode) => measure.attributes.find((entry) => entry.time)?.time;
const keyOf = (measure: MeasureNode) => measure.attributes.find((entry) => entry.keyFifths != null)?.keyFifths;
const clefOf = (measure: MeasureNode, staffIndex: number) => measure.attributes.flatMap((entry) => entry.clefs).find((entry) => entry.staffIndex === staffIndex);

/** The sign that is drawn at the beginning or at the end of a bar: at the end stands what holds from the next bar on. */
export function signAt(part: PartNode, staffIndex: number, drawn: { kind: 'time' | 'key' | 'clef' | 'barline' | 'ending'; measureNumber: number; atEnd: boolean }): Sign | null {
  const measures = (part.staves.find((entry) => entry.staffIndex === staffIndex) ?? part.staves[0])?.measures ?? [];
  const at = measures.findIndex((measure) => measure.measureNumber === drawn.measureNumber);
  if (at < 0) return null;
  if (drawn.kind === 'ending') {
    let from = at;
    while (from >= 0 && !measures[from]!.leftEnding) from -= 1;
    const start = measures[from];
    return start ? { kind: 'ending', measureNumber: start.measureNumber, text: start.leftEnding!.text || `${start.leftEnding!.number}.` } : null;
  }
  if (drawn.kind === 'barline') {
    const [before, after] = drawn.atEnd ? [measures[at], measures[at + 1]] : [measures[at - 1], measures[at]];
    const signs: Sign[] = [
      ...(before?.rightBarline === 'repeat-end' ? [{ kind: 'repeat-end' as const, measureNumber: before.measureNumber, text: ':|' }] : []),
      ...(after?.leftBarline === 'repeat-start' ? [{ kind: 'repeat-start' as const, measureNumber: after.measureNumber, text: '|:' }] : []),
    ];
    return (drawn.atEnd ? signs[0] : signs.at(-1)) ?? null;
  }
  const bar = drawn.atEnd ? measures[at + 1] : measures[at];
  if (!bar) return null;
  const [time, key, clef] = [timeOf(bar), keyOf(bar), clefOf(bar, staffIndex)];
  const text = drawn.kind === 'time' ? time && `${time.beats}/${time.beatType}` : drawn.kind === 'key' ? key != null && keyText(key) : clef && `${clef.sign}${clef.line}`;
  return { kind: drawn.kind, measureNumber: bar.measureNumber, text: text || drawn.kind, ...(text ? {} : { repeated: true }) };
}

/** What takes a sign away, so that the music goes on with the one before it; or why it stays. */
export function commandsWithoutSign(document: ScoreDocumentModel, partId: string, staffIndex: number, kind: SignKind, measureNumber: number): ScoreCommand[] | string {
  const part = document.score.parts.find((entry) => entry.id === partId);
  const staff = part?.staves.find((entry) => entry.staffIndex === staffIndex) ?? part?.staves[0];
  const index = staff?.measures.findIndex((measure) => measure.measureNumber === measureNumber) ?? -1;
  if (!part || !staff || index < 0) return [];
  if (kind === 'repeat-start') return [{ type: 'setBarline', measureNumber, barline: 'regular', side: 'left' }];
  if (kind === 'repeat-end') return [{ type: 'setBarline', measureNumber, barline: 'regular' }];
  if (kind === 'ending') return [{ type: 'setEnding', measureNumber, number: staff.measures[index]!.leftEnding?.number || '1', endingType: 'none' }];
  const bar = staff.measures[index]!;
  if (!(kind === 'time' ? timeOf(bar) : kind === 'key' ? keyOf(bar) != null : clefOf(bar, staffIndex))) return 'This sign holds from an earlier bar. Click it where it changes to take it away.';
  const before = staff.measures.slice(0, index);
  if (kind === 'key') return [{ type: 'setKey', measureNumber, fifths: concertKey(before.map(keyOf).filter((key) => key != null).at(-1) ?? 0, part) }];
  if (index === 0) return 'The score needs a clef and a meter at its beginning. Choose another one instead.';
  if (kind === 'clef') return [{ type: 'removeClefChange', measureNumber, staffIndex, corePartId: part.id }];
  const time = before.map(timeOf).filter(Boolean).at(-1);
  return time ? [{
    type: 'setTimeSignature', measureNumber, beats: time.beats, beatType: time.beatType,
    ...(time.beatGroups ? { beatGroups: time.beatGroups } : {}), ...(time.symbol === 'common' || time.symbol === 'cut' ? { symbol: time.symbol } : {}),
  }] : [];
}
