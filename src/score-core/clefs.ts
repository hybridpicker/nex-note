import type { ClefState, MeasureNode, StaffNode } from '@/src/score-core/model/types';

type Onset = { timestampNum?: number | null; timestampDen?: number | null };

/** A place in a bar as a fraction of a whole note. */
const placeOf = (onset: Onset | null | undefined) => (onset?.timestampNum ?? 0) / Math.max(onset?.timestampDen ?? 1, 1);

/** The clefs a bar states for a staff up to `until`, in the order they stand. */
function clefsUpTo(measure: MeasureNode, staffIndex: number, until: number): ClefState[] {
  return [
    ...measure.attributes.flatMap((attribute) => attribute.clefs ?? []),
    ...[...(measure.clefChanges ?? [])].sort((left, right) => placeOf(left) - placeOf(right)).filter((change) => placeOf(change) <= until + 1e-9),
  ].filter((clef) => clef.staffIndex === staffIndex && clef.sign);
}

/** The clef a note at `onset` of a bar is read in: the last one stated up to there. Without an onset, the clef the bar begins in. */
export function clefInForce(staff: StaffNode, measureNumber: number, onset?: Onset | null): ClefState | null {
  let found: ClefState | null = null;
  let foundIn = -Infinity;
  for (const measure of staff.measures) {
    if (measure.measureNumber > measureNumber || measure.measureNumber < foundIn) continue;
    const clef = clefsUpTo(measure, staff.staffIndex, measure.measureNumber === measureNumber ? placeOf(onset) : Infinity).at(-1);
    if (!clef) continue;
    found = clef;
    foundIn = measure.measureNumber;
  }
  return found;
}

export const isSameClef = (a: ClefState, b: ClefState) => a.sign === b.sign && a.line === b.line && (a.octaveChange ?? 0) === (b.octaveChange ?? 0);

/** Sets the clef from a note inside a bar on. The clef that holds there already leaves no change behind. */
export function setClefInsideBar(staff: StaffNode, measure: MeasureNode, clef: ClefState, onset: Onset) {
  const place = placeOf(onset);
  const others = (measure.clefChanges ?? []).filter((change) => Math.abs(placeOf(change) - place) > 1e-9);
  measure.clefChanges = others;
  const before = clefInForce(staff, measure.measureNumber, onset);
  const same = before && isSameClef(before, clef);
  measure.clefChanges = same ? others : [...others, { ...clef, timestampNum: onset.timestampNum ?? 0, timestampDen: onset.timestampDen ?? 1 }]
    .sort((left, right) => placeOf(left) - placeOf(right));
  if (measure.clefChanges.length === 0) delete measure.clefChanges;
}
