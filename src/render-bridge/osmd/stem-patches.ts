import type * as Engraver from 'opensheetmusicdisplay';

type EngraverModule = Pick<typeof Engraver, 'VexFlowMeasure' | 'MusicSheetCalculator' | 'StemDirectionType' | 'PlacementEnum'>;

const MIDDLE_LINE = 3;

/**
 * The note farthest from the middle line decides for all of a beam. Where the outermost ones are equally
 * far, the next ones inside do (`ChordLayout::computeAutoStemDirection` of MuseScore), and at last the stems go down.
 */
export function stemsOfBeam(lines: number[]): 'up' | 'down' {
  const places = [...new Set(lines)].sort((left, right) => left - right);
  for (let low = 0, high = places.length - 1; low <= high; low += 1, high -= 1) {
    const pull = places[low]! + places[high]! - 2 * MIDDLE_LINE;
    if (pull) return pull < 0 ? 'up' : 'down';
  }
  return 'down';
}

/** Most a beam may rise over its length in spaces, in quarters of a space: `BeamTremoloLayout::getMaxSlope` of MuseScore. */
const MOST_RISE: Array<[length: number, rise: number]> = [[3, 1], [5, 2], [7.5, 3], [10, 4], [15, 5], [20, 6]];

/**
 * How far a beam rises from its first note to its last, in spaces; `lines` are the notes nearest to it.
 * As in MuseScore a beam rises by no more than the interval of its ends and than its length allows, and
 * lies flat where a note between the ends reaches as far as they do; by a quarter of a space where only
 * the neighbour of the farther end does.
 */
export function riseOfBeam(lines: number[], length: number, stems: 'up' | 'down') {
  const [first, last] = [lines[0]!, lines.at(-1)!];
  if (first === last) return 0;
  const towardsBeam = (line: number) => (stems === 'up' ? line : -line);
  const end = Math.max(towardsBeam(first), towardsBeam(last));
  const inner = lines.slice(1, -1).map(towardsBeam);
  if (inner.some((line) => line > end)) return 0;
  const direction = Math.sign(last - first);
  const asFar = inner.filter((line) => line === end).length;
  if (asFar > 0) return asFar === 1 && (towardsBeam(first) === end ? inner[0] : inner.at(-1)) === end ? direction / 4 : 0;
  const most = MOST_RISE.find(([limit]) => length < limit)?.[1] ?? 7;
  return direction * Math.min(most, Math.round(2 * Math.abs(last - first))) / 4;
}

interface DrawnBeam {
  notes: DrawnNote[];
  stem_direction: number;
  render_options: { max_slope: number; min_slope: number };
  calculateSlope(): void;
}
interface DrawnTuplet { notes: DrawnNote[]; bracketed: boolean; draw(): void }

/** The slope the engraver looks for is given to it; how far the stems then reach stays its work. */
function limitRise(beam: DrawnBeam) {
  const calculate = beam.calculateSlope;
  beam.calculateSlope = function calculateSlopeWithinLimits() {
    const notes = this.notes.filter((note) => !note.isRest());
    const [first, last] = [this.notes[0]!, this.notes.at(-1)!];
    const width = last.getStemX() - first.getStemX();
    if (notes.length > 1 && width > 0) {
      const up = this.stem_direction === 1;
      const nearest = notes.map((note) => note.getKeyProps().map((key) => key.line)).map((lines) => (up ? Math.max(...lines) : Math.min(...lines)));
      const slope = -10 * riseOfBeam(nearest, width / 10, up ? 'up' : 'down') / width;
      // It tries slopes from the least to the most in twenty steps, so the two may not be the same.
      this.render_options.min_slope = slope - 1e-6;
      this.render_options.max_slope = slope + 1e-6;
    }
    calculate.call(this);
  };
}

/** The bracket ends with its notes and not half a space beside them, where the next bracket or a trill begins. */
function endWithNotes(tuplet: DrawnTuplet) {
  const draw = tuplet.draw;
  tuplet.draw = function drawOverItsNotes() {
    const notes = this.notes;
    const [first, last] = [notes[0]!, notes.at(-1)!];
    if (this.bracketed && first !== last) {
      this.notes = [
        Object.create(first, { getTieLeftX: { value: () => first.getTieLeftX() + BRACKET_OVERHANG } }) as DrawnNote,
        ...notes.slice(1, -1),
        Object.create(last, { getTieRightX: { value: () => last.getTieRightX() - BRACKET_OVERHANG } }) as DrawnNote,
      ];
    }
    try {
      draw.call(this);
    } finally {
      this.notes = notes;
    }
  };
}
const BRACKET_OVERHANG = 5;

interface DrawnNote {
  getStemX(): number;
  getTieLeftX(): number;
  getTieRightX(): number;
  getStemDirection(): number;
  setStemDirection(direction: number): unknown;
  getKeyProps(): Array<{ line: number }>;
  isRest(): boolean;
}
interface Entry { vfStaveNote?: DrawnNote; parentVoiceEntry: { IsGrace: boolean; WantedStemDirection: number; ParentVoice: unknown } }
interface SourceTuplet { PlacementFromXml?: boolean; tupletLabelNumberPlacement: number }
interface Measure {
  isTabMeasure?: boolean;
  beams: Record<string, Array<[unknown, Entry[]]>>;
  tuplets: Record<string, Array<[SourceTuplet, Entry[]]>>;
  vfbeams: Record<string, DrawnBeam[]>;
  vftuplets: Record<string, Array<DrawnTuplet | undefined>>;
}
interface VoiceEntry {
  IsGrace: boolean;
  ParentVoice: unknown;
  Notes: Array<{ isRest(): boolean; PrintObject: boolean }>;
  ParentSourceStaffEntry: { VoiceEntries: VoiceEntry[]; Link?: unknown; ParentStaff: { Voices: unknown[] } };
}

/**
 * - The engraver takes the average of a beam for its stems; the farthest note decides.
 * - A grace note counted as a second voice, so that the note behind it always had its stem up. So did a rest nobody sees.
 * - The left hand of a piano counted as a second voice, all stems down, when one of its notes stands on the upper staff
 *   before the first on its own.
 * - The bracket of a tuplet stands on the side of the stems, as in MuseScore, unless the file says where.
 * - A beam rises as little as in MuseScore; the engraver lets it rise by a quarter of its length.
 */
export function patchStems({ VexFlowMeasure, MusicSheetCalculator, StemDirectionType, PlacementEnum }: EngraverModule) {
  const measure = VexFlowMeasure.prototype as unknown as { finalizeBeams: (this: Measure) => void; finalizeTuplets: (this: Measure) => void };
  const beams = measure.finalizeBeams;
  measure.finalizeBeams = function finalizeBeamsByFarthestNote() {
    for (const [, entries] of this.isTabMeasure ? [] : Object.values(this.beams).flat()) {
      const free = entries.filter((entry) => entry.vfStaveNote && !entry.parentVoiceEntry.IsGrace);
      if (free.length < 2 || free.length !== entries.length || free.some((entry) => entry.parentVoiceEntry.WantedStemDirection !== StemDirectionType.Undefined)) continue;
      const lines = free.filter((entry) => !entry.vfStaveNote!.isRest()).flatMap((entry) => entry.vfStaveNote!.getKeyProps().map((key) => key.line));
      if (!lines.length) continue;
      const up = stemsOfBeam(lines) === 'up';
      for (const entry of free) {
        entry.parentVoiceEntry.WantedStemDirection = up ? StemDirectionType.Up : StemDirectionType.Down;
        entry.vfStaveNote!.setStemDirection(up ? 1 : -1);
      }
    }
    beams.call(this);
    if (!this.isTabMeasure) Object.values(this.vfbeams).flat().forEach(limitRise);
  };

  const tuplets = measure.finalizeTuplets;
  measure.finalizeTuplets = function finalizeTupletsAtTheirStems() {
    for (const [tuplet, entries] of this.isTabMeasure ? [] : Object.values(this.tuplets).flat()) {
      if (tuplet.PlacementFromXml) continue;
      const stems = entries.flatMap((entry) => (entry.vfStaveNote && !entry.vfStaveNote.isRest() ? [entry.vfStaveNote.getStemDirection()] : []));
      const down = stems.length > 0 && stems.filter((stem) => stem === -1).length > stems.length / 2;
      tuplet.tupletLabelNumberPlacement = down ? PlacementEnum.Below : PlacementEnum.Above;
    }
    tuplets.call(this);
    Object.values(this.vftuplets).flat().forEach((tuplet) => { if (tuplet) endWithNotes(tuplet); });
  };

  const calculator = MusicSheetCalculator.prototype as unknown as { calculateStemDirectionFromVoices: (entry: VoiceEntry) => void };
  const fromVoices = calculator.calculateStemDirectionFromVoices;
  calculator.calculateStemDirectionFromVoices = function stemsOfVoicesSeen(entry) {
    const { VoiceEntries, Link, ParentStaff } = entry.ParentSourceStaffEntry;
    const alone = VoiceEntries.every((other) => other === entry || (other.IsGrace && other.ParentVoice === entry.ParentVoice)
      || other.Notes.every((note) => note.isRest() && !note.PrintObject));
    // Where two voices sound together, the file for the engraver says which way the stems go (`pointStemsApart`).
    if (Link === undefined && !entry.IsGrace && alone && ParentStaff.Voices[0] === entry.ParentVoice) return;
    fromVoices.call(this, entry);
  };
}
