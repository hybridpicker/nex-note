import { shownBarNumbers } from '@/src/score-core/bar-numbers';
import { ORNAMENT_WORDS, TECHNICAL_WORDS, countFraction } from '@/src/nex-note/agent/write-music';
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
  /** Tremolo, arpeggio and glissando, by the note they begin at. */
  signs: Map<string, string>;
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
  const signs = new Map<string, string>();
  const sign = (id: string | undefined, name: string) => { if (id) signs.set(id, signs.has(id) ? `${signs.get(id)} ${name}` : name); };
  document.tremolos.forEach((tremolo) => sign(tremolo.eventId, tremolo.type === 'single' ? `tremolo-${tremolo.lines}` : `tremolo-${tremolo.lines}-${tremolo.type}`));
  document.arpeggios.forEach((arpeggio) => sign(arpeggio.eventId, arpeggio.nonArpeggiate ? 'no-arpeggio' : `arpeggio${arpeggio.direction ? `-${arpeggio.direction}` : ''}`));
  document.glissandos.forEach((line) => sign(line.startEventId, (line.lineType ?? 'wavy') === 'wavy' ? 'glissando-wavy' : 'glissando'));
  return {
    signs,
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

/** Ornaments, bowing and trill lines, which the model keeps as elements of the file. */
function writtenSigns(event: TimedEvent) {
  const xml = (event.preservedXml?.notationChildren ?? []).join('');
  return [
    ...[...ORNAMENT_WORDS, ...TECHNICAL_WORDS].filter((name) => new RegExp(`<${name}[\\s/>]`).test(xml)),
    ...(/<wavy-line\b[^>]*type="start"/.test(xml) ? ['trill-line-start'] : []),
  ];
}
const fingerOf = (event: TimedEvent) => /<fingering\b[^>]*>([^<\s+]+)<\/fingering>/.exec((event.preservedXml?.notationChildren ?? []).join(''))?.[1];

/** The notes that begin together, as one entry: "2/4 quarter. C4+E4+G4 staccato". */
function describeTogether(events: TimedEvent[], marks: Marks, fermatas: ReadonlySet<string>, withIds: boolean) {
  const [first] = events;
  const dots = '.'.repeat(first.dotCount ?? (first.isDotted ? 1 : 0));
  const length = first.kind === 'rest' && first.measureRest ? 'whole-bar' : `${first.durationType ?? 'unknown'}${dots}`;
  const notes = events.filter((event): event is NoteEvent => event.kind === 'note');
  const frets = notes.flatMap((note) => (note.guitar ? `${note.guitar.string}/${note.guitar.fret}` : []));
  const has = (ids: ReadonlySet<string>) => events.some((event) => ids.has(event.id));
  const words = [
    countFraction(first.timestampNum, first.timestampDen),
    marks.grace.has(first.id) ? `grace ${length}` : length,
    notes.length ? notes.map((note) => `${pitchName(note)}${note.tieStart ? '~' : ''}`).join('+') : 'rest',
    marks.tuplets.has(first.id) ? `tuplet ${marks.tuplets.get(first.id)}` : '',
    events.some((event) => event.notehead === 'slash') ? 'slash-notehead' : '',
    events.every((event) => event.silent) ? 'silent' : '',
    frets.length ? `string/fret ${frets.join('+')}` : '',
    ...new Set(events.flatMap((event) => event.articulations ?? [])),
    ...new Set(events.flatMap((event) => [...writtenSigns(event), ...(marks.signs.get(event.id)?.split(' ') ?? [])])),
    ...(notes.some(fingerOf) ? [`fingering ${notes.map((note) => fingerOf(note) ?? '-').join('+')}`] : []),
    ...new Set(notes.flatMap((note) => note.guitar?.techniques ?? [])),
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

/** `gaps` also names the time in which the voice has nothing: without it the lengths would not add up. */
function describeVoice(events: TimedEvent[], marks: Marks, fermatas: ReadonlySet<string>, withIds: boolean, gaps = true) {
  if (events.every((event) => event.gap)) return '';
  const words: string[] = [];
  let group: TimedEvent[] = [];
  const close = () => { if (group.length) words.push(describeTogether(group, marks, fermatas, withIds)); group = []; };
  let reached = 0;
  for (const event of events) {
    const at = event.timestampNum / event.timestampDen;
    const [first] = group;
    const joins = first && event.kind === 'note' && first.kind === 'note' && event.isChord
      && first.timestampNum * event.timestampDen === event.timestampNum * first.timestampDen
      && marks.grace.has(first.id) === marks.grace.has(event.id);
    if (joins) { group.push(event); continue; }
    close();
    if (gaps && at > reached + 1e-6) words.push(`${countFraction(Math.round(reached * event.timestampDen), event.timestampDen)} gap ${countFraction(event.timestampNum - Math.round(reached * event.timestampDen), event.timestampDen)}`);
    if (event.gap) { if (gaps) words.push(`${countFraction(event.timestampNum, event.timestampDen)} gap ${countFraction(event.durationDivisions, event.timestampDen)}`); }
    else group = [event];
    reached = Math.max(reached, at + (marks.grace.has(event.id) ? 0 : event.durationDivisions / event.timestampDen));
  }
  close();
  return words.join(', ');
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
    .map((direction) => ({ at: direction.timestampDen ? countFraction(direction.timestampNum ?? 0, direction.timestampDen) : undefined, kind: direction.kind, text: direction.text, value: direction.value }))
    .filter((direction) => direction.text || direction.value);
  if (signs.length) setting.signs = signs;
  return setting;
}

/** A bar as the commands count it, and the number on the page where that is another one. */
export function barOf(document: ScoreDocumentModel) {
  const shown = shownBarNumbers(document);
  return (measureNumber: number) => ({ measureNumber, ...(shown ? { barOnThePage: shown.get(measureNumber) ?? measureNumber } : {}) });
}

/** The bars of `after` that read otherwise than in `before`, staff by staff. Notes, signs, keys and barlines count, ids do not. */
export function changedBars(before: ScoreDocumentModel, after: ScoreDocumentModel) {
  const read = (document: ScoreDocumentModel) => {
    const marks = collectMarks(document);
    return new Map(document.score.parts.flatMap((part) => part.staves.flatMap((staff) => staff.measures.map((measure) => [
      `${part.id} ${staff.staffIndex} ${measure.measureNumber}`,
      JSON.stringify([describeSetting(measure, staff.staffIndex), measure.voices.map((voice) => [voice.voiceId, describeVoice(voice.events, marks, document.fermataEventIds, false)]).filter(([, music]) => music)]),
    ] as const))));
  };
  const old = read(before);
  const bars = new Set<number>();
  const staves = new Set<string>();
  for (const [key, text] of read(after)) {
    if (old.get(key) === text) continue;
    const [part, staff, measureNumber] = key.split(/ (?=\d+ \d+$)| (?=\d+$)/);
    bars.add(Number(measureNumber));
    staves.add(`${part} ${staff}`);
  }
  return { bars: [...bars].sort((a, b) => a - b), staves };
}

/** What the user has marked, in the words of `get_measures`: only the marked notes of each bar, with their ids. */
export function describeSelection(document: ScoreDocumentModel, selection: unknown) {
  const ids = new Set((selection as { entityIds?: unknown } | null)?.entityIds as string[] | undefined ?? []);
  const marks = collectMarks(document);
  const bar = barOf(document);
  return document.score.parts.flatMap((part) => part.staves.flatMap((staff) => staff.measures.flatMap((measure) => measure.voices.flatMap((voice) => {
    const marked = voice.events.filter((event) => ids.has(event.id));
    if (!marked.length) return [];
    return [{
      ...bar(measure.measureNumber), corePartId: part.id, partName: part.name, staffIndex: staff.staffIndex, voiceId: voice.voiceId,
      wholeVoice: marked.length === voice.events.filter((event) => !event.gap).length,
      music: describeVoice(marked, marks, document.fermataEventIds, true, false),
    }];
  }))));
}

export interface ReadMeasuresRequest {
  startMeasureNumber: number;
  endMeasureNumber: number;
  /** Only this part: its id in the document or in the file. */
  partId?: string;
  /** With the ids that some commands take. */
  withIds?: boolean;
  /** Only these bars, and of them only these staves ("part id staffIndex"). */
  only?: { bars: readonly number[]; staves: ReadonlySet<string> };
}

/** The notes of some bars, in the words and positions that the score commands use. */
export function readMeasures(document: ScoreDocumentModel, request: ReadMeasuresRequest) {
  const parts = document.score.parts.filter((part) => !request.partId || part.id === request.partId || part.sourcePartId === request.partId);
  const marks = collectMarks(document);
  const bar = barOf(document);
  const numbers = (parts[0]?.staves[0]?.measures ?? []).map((measure) => measure.measureNumber);
  const wanted = numbers.filter((number) => number >= request.startMeasureNumber && number <= request.endMeasureNumber && (!request.only || request.only.bars.includes(number)));

  const measures: Array<Record<string, unknown>> = [];
  let characters = 0;
  let nextMeasureNumber: number | null = null;
  for (const measureNumber of wanted) {
    // The document keeps a chord symbol with every staff of its part; the page shows it once.
    const symbols = new Set<string>();
    const staves = parts.flatMap((part) => part.staves.flatMap((staff) => {
      const measure = staff.measures.find((candidate) => candidate.measureNumber === measureNumber);
      if (!measure || (request.only && !request.only.staves.has(`${part.id} ${staff.staffIndex}`))) return [];
      const voices: Record<string, string> = {};
      for (const voice of measure.voices) {
        const music = describeVoice(voice.events, marks, document.fermataEventIds, request.withIds === true);
        if (music) voices[voice.voiceId] = music;
      }
      const { signs, ...setting } = describeSetting(measure, staff.staffIndex) as { signs?: Array<{ at?: string; kind: string; value?: string }> };
      const shown = signs?.filter((direction) => {
        if (direction.kind !== 'harmony') return true;
        const symbol = `${part.id} ${direction.at} ${direction.value}`;
        return !symbols.has(symbol) && Boolean(symbols.add(symbol));
      });
      return [{ corePartId: part.id, staffIndex: staff.staffIndex, ...setting, ...(shown?.length ? { signs: shown } : {}), voices }];
    }));
    const entry = {
      // With a second number only when a musician counts otherwise: a pickup has none of its own.
      ...bar(measureNumber),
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
