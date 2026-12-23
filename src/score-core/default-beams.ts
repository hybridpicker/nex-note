/**
 * The groups in which notes are beamed when nobody has said otherwise, as MuseScore Studio 4 groups them
 * (checked against its export: `test/default-beams.test.ts`). Positions are quarters from the start of
 * the bar.
 */

export interface BeamableNote {
  onset: number;
  duration: number;
  /** Beams the note carries: eighth 1, 16th 2, 32nd 3, 64th 4; 0 for longer notes and rests. */
  level: number;
  tuplet?: string;
}

export interface BeamMeter {
  beats: number;
  beatType: number;
  /** Additive numerator, for example [3, 2] in 3+2/8. */
  beatGroups?: number[];
}

const every = (step: number, length: number) => Array.from({ length: Math.max(0, Math.ceil(length / step - 0.001) - 1) }, (_, index) => (index + 1) * step);

/** Where a new group begins: for eighths, and for notes shorter than that. */
export function beamBreaks(meter: BeamMeter | null): { eighths: number[]; shorter: number[] } {
  const { beats, beatType, beatGroups } = meter ?? { beats: 4, beatType: 4 };
  const length = (beats * 4) / beatType;
  const same = (breaks: number[]) => ({ eighths: breaks, shorter: breaks });
  if (beatGroups?.length) {
    let position = 0;
    return same(beatGroups.slice(0, -1).map((group) => { position += (group * 4) / beatType; return position; }));
  }
  if (beatType >= 8) {
    const beat = 4 / beatType;
    if (beats % 3 === 0) return same(every(beat * 3, length));
    // 5/8 is 3+2 and 7/8 is 3+2+2; what is even goes by twos.
    return beats % 2 ? same([beat * 3, ...every(beat * 2, length - beat * 3).map((position) => position + beat * 3)]) : beats <= 4 ? { eighths: [], shorter: every(1, length) } : same(every(beat * 4, length));
  }
  const shorter = every(1, length);
  if (beatType === 2) return { eighths: every(2, length), shorter };
  if (beats === 4) return { eighths: [2], shorter };
  if (beats === 5 || beats === 6) return { eighths: [3], shorter };
  return same(shorter);
}

/** Indexes of the notes of one voice in one bar, group by group; groups of one are left out. */
export function defaultBeamGroups(notes: BeamableNote[], meter: BeamMeter | null): number[][] {
  const breaks = beamBreaks(meter);
  const at = (positions: number[], onset: number) => positions.some((position) => Math.abs(position - onset) < 0.001);
  const groups: number[][] = [];
  let group: number[] = [];
  // Over quarters a beat with a value shorter than an eighth, note or rest, stands apart from its neighbours.
  const shortBeside = (onset: number) => (meter?.beatType ?? 4) === 4
    && notes.some((note) => !note.tuplet && note.duration < 0.499 && note.onset > onset - 1.001 && note.onset < onset + 0.999);
  notes.forEach((note, index) => {
    const previous = notes[index - 1];
    if (note.level === 0) { group = []; return; }
    const joins = group.length > 0 && previous && Math.abs(previous.onset + previous.duration - note.onset) < 0.001
      // The shorter of two neighbours decides, but over half notes the note itself; a tuplet counts as
      // shorter notes.
      && !at(note.level > 1 || (previous.level > 1 && meter?.beatType !== 2) || note.tuplet !== previous.tuplet || shortBeside(note.onset) ? breaks.shorter : breaks.eighths, note.onset);
    if (joins) group.push(index);
    else { group = [index]; groups.push(group); }
  });
  return groups.filter((entry) => entry.length > 1);
}
