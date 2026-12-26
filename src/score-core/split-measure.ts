import { continuedXml } from './continued-note';
import { describeDuration, isRepresentableDuration } from './duration-utils';
import { getEffectiveMeasureTimingFromStaff } from './measure-timing';
import type { MeasureNode, ScoreDocumentModel, StaffNode, TimedEvent } from './model/types';

/*
 * One bar becomes two, and two become one (Tools > Measures in MuseScore): for a repeat inside a bar, or
 * the rest of a bar after an upbeat. Both halves are shorter than the time signature says, as a pickup is
 * (MusicXML `implicit`), and last as long as their music.
 */

export interface SplitHelpers {
  setDivisions: (staff: StaffNode, measureNumber: number, divisions: number) => void;
  rests: (staff: StaffNode, measure: MeasureNode, voiceId: number, start: number, length: number) => TimedEvent[];
  /** Rests of the bar written as its beats ask for. */
  respell: (staff: StaffNode, voiceId: number, measureNumber: number) => void;
  removeReferences: (eventIds: Set<string>) => void;
  shiftLayout: (measureNumber: number, delta: 1 | -1) => void;
  renumber: () => void;
}

const placesOf = (document: ScoreDocumentModel) => document.score.parts.flatMap((part) => part.staves.map((staff) => ({ part, staff })));
const timingOf = (staff: StaffNode, measureNumber: number) => getEffectiveMeasureTimingFromStaff(staff, { measureNumber });
const barOf = (staff: StaffNode, measureNumber: number) => staff.measures.find((measure) => measure.measureNumber === measureNumber);
const lasting = (event: TimedEvent, length: number, divisions: number): TimedEvent => {
  const value = describeDuration(length, divisions);
  return { ...structuredClone(event), durationDivisions: length, durationType: value.type, isDotted: value.dotted, dotCount: undefined, ...(event.kind === 'rest' ? { measureRest: undefined } : {}) } as TimedEvent;
};

/** Splits a bar before `at`, a fraction of a whole note from its start. Answers with the reason when it cannot. */
export function splitMeasure(document: ScoreDocumentModel, measureNumber: number, at: { num: number; den: number }, helpers: SplitHelpers): string | null {
  const places = placesOf(document).filter(({ staff }) => barOf(staff, measureNumber));
  if (!places.length) return 'There is no such bar.';
  for (const { staff } of places) {
    const divisions = timingOf(staff, measureNumber)?.divisions ?? 1;
    if ((at.num * divisions * 4) % at.den !== 0) helpers.setDivisions(staff, measureNumber, divisions * at.den);
  }
  const cuts = places.map(({ staff }) => {
    const timing = timingOf(staff, measureNumber)!;
    return { staff, measure: barOf(staff, measureNumber)!, divisions: timing.divisions, length: timing.durationDivisions, cut: Math.round((at.num * timing.divisions * 4) / at.den) };
  });
  if (cuts.some(({ cut, length }) => cut <= 0 || cut >= length)) return 'Select a note or rest inside the bar. The bar is split before it.';
  const crosses = (event: TimedEvent, cut: number) => event.timestampNum < cut && event.timestampNum + event.durationDivisions > cut;
  for (const { measure, cut, divisions, length } of cuts) {
    const events = measure.voices.flatMap((voice) => voice.events);
    const before = new Set(events.filter((event) => event.timestampNum < cut).map((event) => event.id));
    const here = new Set(events.map((event) => event.id));
    if (document.tuplets.some((tuplet) => {
      const own = tuplet.eventIds.filter((id) => here.has(id));
      return own.length > 0 && own.some((id) => before.has(id)) && (own.some((id) => !before.has(id)) || events.some((event) => own.includes(event.id) && crosses(event, cut)));
    })) return 'A bar cannot be split inside a tuplet.';
    if (events.some((event) => event.kind === 'note' && crosses(event, cut) && !(
      isRepresentableDuration(cut - event.timestampNum, divisions) && isRepresentableDuration(event.timestampNum + event.durationDivisions - cut, divisions)
    ))) return 'A note sounds across this beat and cannot be divided there. Choose another place.';
    if (!length) return 'There is no such bar.';
  }

  for (const { staff, measure, divisions, length, cut } of cuts) {
    const second: MeasureNode = {
      ...structuredClone(measure), id: `${measure.id}:split`, sourceMeasureNumber: null, implicit: true,
      attributes: [], clefChanges: undefined, print: undefined, leftBarline: undefined, leftEnding: undefined, measureRepeat: undefined, multiMeasureRest: undefined,
      voices: [], directions: [],
    };
    measure.implicit = true;
    measure.rightBarline = undefined;
    measure.rightEnding = undefined;
    measure.measureRepeat = undefined;
    measure.multiMeasureRest = undefined;
    const later = <T extends { timestampNum?: number }>(entry: T): T => ({ ...entry, timestampNum: (entry.timestampNum ?? 0) - cut });
    second.directions = measure.directions.filter((direction) => (direction.timestampNum ?? 0) >= cut).map(later);
    measure.directions = measure.directions.filter((direction) => (direction.timestampNum ?? 0) < cut);
    const clefs = measure.clefChanges?.map((clef) => ({ ...clef, onset: Math.round((clef.timestampNum * divisions * 4) / Math.max(clef.timestampDen, 1)) })) ?? [];
    const early = clefs.filter(({ onset }) => onset < cut).map(({ onset: _, ...clef }) => clef);
    measure.clefChanges = early.length ? early : undefined;
    const atCut = clefs.filter(({ onset }) => onset === cut).map(({ onset: _, timestampNum: _num, timestampDen: _den, ...clef }) => clef);
    if (atCut.length) second.attributes = [{ id: `${second.id}:attr`, clefs: atCut }];
    const rest = clefs.filter(({ onset }) => onset > cut).map(({ onset, ...clef }) => ({ ...clef, timestampNum: onset - cut, timestampDen: divisions * 4 }));
    second.clefChanges = rest.length ? rest : undefined;

    for (const voice of measure.voices) {
      const [first, last]: [TimedEvent[], TimedEvent[]] = [[], []];
      for (const event of voice.events) {
        const end = event.timestampNum + event.durationDivisions;
        if (!crosses(event, cut)) { (event.timestampNum < cut ? first : last).push(event.timestampNum < cut ? event : later(event)); continue; }
        if (event.kind === 'rest') {
          const hidden = event.hidden ? { hidden: true, gap: event.gap } : {};
          const pieces = (bar: MeasureNode, start: number, length_: number) => helpers.rests(staff, bar, voice.voiceId, start, length_).map((piece) => ({ ...piece, ...hidden }));
          first.push(...pieces(measure, event.timestampNum, cut - event.timestampNum));
          last.push(...pieces(second, 0, end - cut));
          continue;
        }
        first.push({ ...lasting(event, cut - event.timestampNum, divisions), tieStart: true } as TimedEvent);
        last.push({
          ...lasting(event, end - cut, divisions), id: `${event.id}:split`, timestampNum: 0,
          articulations: [], articulationPlacements: undefined, lyrics: [], preservedXml: continuedXml(event.preservedXml), writtenAccidental: undefined,
        } as TimedEvent);
      }
      second.voices.push({ ...voice, id: `${voice.id}:split`, events: last });
      voice.events = first;
    }
    // The music sets the length of a short bar, so one voice at least has to fill each half.
    for (const [bar, span] of [[measure, cut], [second, length - cut]] as const) {
      bar.voices = bar.voices.filter((voice, index) => voice.events.length > 0 || index === 0);
      const [voice] = bar.voices;
      if (voice && !voice.events.length) voice.events = helpers.rests(staff, bar, voice.voiceId, 0, span);
    }
    staff.measures.splice(staff.measures.indexOf(measure) + 1, 0, second);
  }
  helpers.shiftLayout(measureNumber, 1);
  helpers.renumber();
  return null;
}

/** Joins a bar with the one after it. Both together may last as long as the time signature allows. */
export function joinMeasures(document: ScoreDocumentModel, measureNumber: number, helpers: SplitHelpers): string | null {
  const places = placesOf(document);
  const bars = places.map(({ staff }) => ({ staff, measure: barOf(staff, measureNumber), second: barOf(staff, measureNumber + 1) }));
  if (!bars.length || bars.some(({ measure, second }) => !measure || !second)) return 'There is no bar after this one to join it with.';
  if (bars.some(({ second }) => second!.attributes.some((attribute) => attribute.time || attribute.keyFifths != null))) return 'The next bar begins with a new time or key signature. Bars cannot be joined across it.';
  if (bars.some(({ measure, second }) => JSON.stringify(measure!.transposition) !== JSON.stringify(second!.transposition))) return 'The player takes another instrument in the next bar. Bars cannot be joined across it.';
  const atSeam = bars.some(({ measure, second }) => measure!.rightEnding || second!.leftEnding
    || /repeat/.test(`${measure!.rightBarline ?? ''} ${second!.leftBarline ?? ''}`));
  if (atSeam) return 'A repeat or an ending stands between the two bars. Remove it first, or it would be lost.';
  const spans = bars.map(({ staff }) => ({ first: timingOf(staff, measureNumber)!, second: timingOf(staff, measureNumber + 1)! }));
  const full = spans.map(({ first }) => (first.timeSignature ? (first.timeSignature.beats * first.divisions * 4) / first.timeSignature.beatType : first.divisions * 4));
  if (spans.some(({ first, second }, index) => first.durationDivisions + second.durationDivisions * (first.divisions / second.divisions) > full[index]! + 1e-6)) {
    return 'The two bars together are longer than the time signature allows. Change the time signature first.';
  }

  const gone = new Set<string>();
  bars.forEach(({ staff, measure: found, second: next }, index) => {
    const [measure, second, { first: timing, second: after }] = [found!, next!, spans[index]!];
    const { divisions, durationDivisions: seam } = timing;
    const factor = divisions / after.divisions;
    const total = seam + after.durationDivisions * factor;
    const moved = <T extends { timestampNum?: number; timestampDen?: number }>(entry: T): T => ({ ...entry, timestampNum: (entry.timestampNum ?? 0) * factor + seam, timestampDen: divisions * 4 });
    for (const voiceId of new Set([...measure.voices, ...second.voices].map((voice) => voice.voiceId))) {
      let voice = measure.voices.find((entry) => entry.voiceId === voiceId);
      const following = second.voices.find((entry) => entry.voiceId === voiceId);
      const gap = (start: number, length: number) => helpers.rests(staff, measure, voiceId, start, length).map((rest) => ({ ...rest, hidden: true, gap: true }));
      if (!voice) {
        voice = { ...following!, events: gap(0, seam) };
        measure.voices.push(voice);
      }
      if (!following) { voice.events.push(...gap(seam, total - seam)); continue; }
      const events = following.events.map((event) => ({ ...moved(event), durationDivisions: event.durationDivisions * factor }));
      const ending = voice.events.filter((event) => event.kind === 'note' && event.durationDivisions > 0 && event.timestampNum + event.durationDivisions === seam);
      const starting = events.filter((event) => event.timestampNum === seam);
      const name = (event: TimedEvent) => (event.kind === 'note' ? `${event.pitch.step}${event.pitch.alter}${event.pitch.octave}` : '');
      const inTuplet = (event: TimedEvent) => document.tuplets.some((tuplet) => tuplet.eventIds.includes(event.id));
      const plain = (event: TimedEvent) => event.kind === 'note' && event.durationDivisions > 0 && !event.articulations?.length && !event.lyrics?.length && !inTuplet(event);
      // A note that was divided at the barline is one note again.
      const oneNote = ending.length > 0 && ending.length === starting.length && starting.every(plain)
        && ending.every((event) => event.tieStart && !inTuplet(event) && starting.some((other) => name(other) === name(event) && isRepresentableDuration(event.durationDivisions + other.durationDivisions, divisions)));
      if (oneNote) {
        for (const event of ending) {
          const rest = starting.find((other) => name(other) === name(event))!;
          Object.assign(event, lasting(event, event.durationDivisions + rest.durationDivisions, divisions), { tieStart: rest.tieStart });
          gone.add(rest.id);
        }
        voice.events.push(...events.filter((event) => !starting.includes(event)));
      } else voice.events.push(...events);
    }
    measure.directions.push(...second.directions.map(moved));
    const clefs = [
      ...(measure.clefChanges ?? []),
      ...second.attributes.flatMap((attribute) => attribute.clefs).map((clef) => ({ ...clef, timestampNum: seam, timestampDen: divisions * 4 })),
      ...(second.clefChanges ?? []).map((clef) => ({ ...clef, timestampNum: Math.round((clef.timestampNum * divisions * 4) / Math.max(clef.timestampDen, 1)) + seam, timestampDen: divisions * 4 })),
    ];
    measure.clefChanges = clefs.length ? clefs : undefined;
    measure.rightBarline = second.rightBarline;
    measure.rightEnding = second.rightEnding;
    measure.implicit = Math.abs(total - full[index]!) < 1e-6 ? undefined : true;
    staff.measures.splice(staff.measures.indexOf(second), 1);
  });
  helpers.shiftLayout(measureNumber + 1, -1);
  helpers.renumber();
  if (gone.size) helpers.removeReferences(gone);
  for (const { staff, measure } of bars) for (const voice of measure!.voices) helpers.respell(staff, voice.voiceId, measureNumber);
  return null;
}
