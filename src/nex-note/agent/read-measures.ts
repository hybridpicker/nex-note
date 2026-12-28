import { shownBarNumbers } from '@/src/score-core/bar-numbers';
import type { MeasureNode, NoteEvent, ScoreDocumentModel, TimedEvent } from '@/src/score-core/model/types';

/** An answer longer than this stops at a bar and says where to read on. */
const MAX_CHARACTERS = 40_000;

const ACCIDENTALS: Record<number, string> = { [-2]: 'bb', [-1]: 'b', 1: '#', 2: '##' };

interface Marks {
  grace: Set<string>;
  tuplets: Map<string, string>;
  slurStarts: Set<string>;
  slurStops: Set<string>;
  lyrics: Map<string, string[]>;
}

function collectMarks(document: ScoreDocumentModel): Marks {
  const tuplets = new Map<string, string>();
  for (const tuplet of document.tuplets) {
    for (const id of tuplet.eventIds) tuplets.set(id, `${tuplet.actualNotes ?? '?'}:${tuplet.normalNotes ?? '?'}`);
  }
  const lyrics = new Map<string, string[]>();
  for (const line of [...document.lyricLines].sort((a, b) => a.verseNumber - b.verseNumber)) {
    if (!line.text) continue;
    const joined = line.syllabic === 'begin' || line.syllabic === 'middle' ? `${line.text}-` : line.text;
    lyrics.set(line.eventId, [...(lyrics.get(line.eventId) ?? []), line.verseNumber > 1 ? `${line.verseNumber}.${joined}` : joined]);
  }
  return {
    grace: new Set(document.graceNotes.map((grace) => grace.eventId)),
    tuplets,
    slurStarts: new Set(document.slurs.flatMap((slur) => slur.startEventId ?? [])),
    slurStops: new Set(document.slurs.flatMap((slur) => slur.stopEventId ?? [])),
    lyrics,
  };
}

function pitchName(event: NoteEvent) {
  const place = `${event.pitch.step}${ACCIDENTALS[event.pitch.alter] ?? ''}${event.pitch.octave}`;
  return event.unpitched ? `drum@${place}` : place;
}

/** The notes that begin together, as one entry: "2/4 quarter. C4+E4+G4 staccato". */
function describeTogether(events: TimedEvent[], marks: Marks, fermatas: ReadonlySet<string>, withIds: boolean) {
  const [first] = events;
  const dots = '.'.repeat(first.dotCount ?? (first.isDotted ? 1 : 0));
  const length = first.kind === 'rest' && first.measureRest ? 'whole-bar' : `${first.durationType ?? 'unknown'}${dots}`;
  const notes = events.filter((event): event is NoteEvent => event.kind === 'note');
  const frets = notes.flatMap((note) => (note.guitar ? `${note.guitar.string}/${note.guitar.fret}` : []));
  const has = (ids: ReadonlySet<string>) => events.some((event) => ids.has(event.id));
  const words = [
    `${first.timestampNum}/${first.timestampDen}`,
    marks.grace.has(first.id) ? `grace ${length}` : length,
    notes.length ? notes.map((note) => `${pitchName(note)}${note.tieStart ? '~' : ''}`).join('+') : 'rest',
    marks.tuplets.has(first.id) ? `tuplet ${marks.tuplets.get(first.id)}` : '',
    events.some((event) => event.notehead === 'slash') ? 'slash-notehead' : '',
    events.every((event) => event.silent) ? 'silent' : '',
    frets.length ? `string/fret ${frets.join('+')}` : '',
    ...new Set(events.flatMap((event) => event.articulations ?? [])),
    has(fermatas) ? 'fermata' : '',
    has(marks.slurStarts) ? 'slur-start' : '',
    has(marks.slurStops) ? 'slur-stop' : '',
    first.hidden ? 'hidden' : '',
  ].filter(Boolean);
  const lyrics = events.flatMap((event) => marks.lyrics.get(event.id) ?? []);
  if (lyrics.length) words.push(JSON.stringify(lyrics.join(' / ')));
  if (withIds) words.push(`[${events.map((event) => event.id).join(' ')}]`);
  return words.join(' ');
}

function describeVoice(events: TimedEvent[], marks: Marks, fermatas: ReadonlySet<string>, withIds: boolean) {
  const groups: TimedEvent[][] = [];
  for (const event of events) {
    if (event.gap) continue;
    const before = groups.at(-1);
    const joins = before && event.kind === 'note' && before[0].kind === 'note' && event.isChord
      && before[0].timestampNum * event.timestampDen === event.timestampNum * before[0].timestampDen
      && marks.grace.has(before[0].id) === marks.grace.has(event.id);
    if (joins) before.push(event);
    else groups.push([event]);
  }
  return groups.map((group) => describeTogether(group, marks, fermatas, withIds)).join(', ');
}

/** What changes in this bar: key, meter, clefs, repeats. */
function describeSetting(measure: MeasureNode, staffIndex: number) {
  const setting: Record<string, unknown> = {};
  for (const attributes of measure.attributes) {
    if (attributes.keyFifths !== undefined) setting.keyFifths = attributes.keyFifths;
    if (attributes.time) setting.time = `${attributes.time.beatGroups?.join('+') ?? attributes.time.beats}/${attributes.time.beatType}`;
    const clef = attributes.clefs.find((candidate) => candidate.staffIndex === staffIndex);
    if (clef?.sign) setting.clef = `${clef.sign}${clef.line ?? ''}${clef.octaveChange ? ` octave ${clef.octaveChange}` : ''}`;
  }
  if (measure.leftBarline) setting.leftBarline = measure.leftBarline;
  if (measure.rightBarline) setting.rightBarline = measure.rightBarline;
  if (measure.leftEnding) setting.endingStarts = measure.leftEnding.text ?? measure.leftEnding.number;
  if (measure.rightEnding) setting.endingEnds = measure.rightEnding.text ?? measure.rightEnding.number;
  if (measure.measureRepeat) setting.repeatsBarsBefore = measure.measureRepeat;
  const signs = measure.directions
    .map((direction) => ({ at: direction.timestampDen ? `${direction.timestampNum ?? 0}/${direction.timestampDen}` : undefined, kind: direction.kind, text: direction.text, value: direction.value }))
    .filter((direction) => direction.text || direction.value);
  if (signs.length) setting.signs = signs;
  return setting;
}

export interface ReadMeasuresRequest {
  startMeasureNumber: number;
  endMeasureNumber: number;
  /** Only this part: its id in the document or in the file. */
  partId?: string;
  /** With the ids that some commands take. */
  withIds?: boolean;
}

/** The notes of some bars, in the words and positions that the score commands use. */
export function readMeasures(document: ScoreDocumentModel, request: ReadMeasuresRequest) {
  const parts = document.score.parts.filter((part) => !request.partId || part.id === request.partId || part.sourcePartId === request.partId);
  const marks = collectMarks(document);
  const shown = shownBarNumbers(document);
  const numbers = (parts[0]?.staves[0]?.measures ?? []).map((measure) => measure.measureNumber);
  const wanted = numbers.filter((number) => number >= request.startMeasureNumber && number <= request.endMeasureNumber);

  const measures: Array<Record<string, unknown>> = [];
  let characters = 0;
  let nextMeasureNumber: number | null = null;
  for (const measureNumber of wanted) {
    const staves = parts.flatMap((part) => part.staves.flatMap((staff) => {
      const measure = staff.measures.find((candidate) => candidate.measureNumber === measureNumber);
      if (!measure) return [];
      const voices: Record<string, string> = {};
      for (const voice of measure.voices) {
        const music = describeVoice(voice.events, marks, document.fermataEventIds, request.withIds === true);
        if (music) voices[voice.voiceId] = music;
      }
      return [{ corePartId: part.id, staffIndex: staff.staffIndex, ...describeSetting(measure, staff.staffIndex), voices }];
    }));
    const entry = {
      measureNumber,
      // Only when a musician counts otherwise: a pickup has no number of its own.
      ...(shown ? { barOnThePage: shown.get(measureNumber) ?? measureNumber } : {}),
      staves,
    };
    characters += JSON.stringify(entry).length;
    if (measures.length > 0 && characters > MAX_CHARACTERS) {
      nextMeasureNumber = measureNumber;
      break;
    }
    measures.push(entry);
  }

  return {
    totalMeasures: numbers.length,
    parts: parts.map((part) => ({
      corePartId: part.id,
      partId: part.sourcePartId,
      name: part.name,
      staves: part.staves.map((staff) => staff.staffIndex),
      // The notes are as written; this is how far away they sound.
      ...(part.chromaticTranspose || part.transposeOctaveChange
        ? { soundsSemitonesAway: (part.chromaticTranspose ?? 0) + 12 * (part.transposeOctaveChange ?? 0) }
        : {}),
    })),
    measures,
    nextMeasureNumber,
  };
}
