/** True when all notes start at the same time: the tones of a chord, or of voices that sound together. */
export function atOneOnset(notes: ReadonlyArray<{ measureNumber: number; timestampNum: number; timestampDen: number }>) {
  const first = notes[0];
  return first != null && notes.every((note) => (
    note.measureNumber === first.measureNumber && note.timestampNum * first.timestampDen === first.timestampNum * note.timestampDen
  ));
}
