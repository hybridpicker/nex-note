import type { PageSetup } from '@/src/layout/page-setup';
import type { PartLayout } from '@/src/layout/part-layout';
import type { AccidentalEnclosure, WrittenAccidental } from '@/src/shared/music/accidentals';

export interface ScoreDocumentModel {
  score: ScoreNode;
  metadata: ScoreMetadata;
  /** Paper, margins and staff size; without it the score takes the default page. */
  pageSetup?: PageSetup;
  /** Layouts of single parts, by `sourcePartId`. */
  partLayouts?: Record<string, PartLayout>;
  /** Set in the view of one part (`part-view.ts`), never in the score itself. */
  viewOfPart?: string;
  index: ScoreIndex;
  slurs: SlurSpan[];
  beams: BeamGroup[];
  tuplets: TupletSpan[];
  chordGroups: ChordGroup[];
  graceNotes: GraceNoteLink[];
  lyricLines: LyricLine[];
  layoutHints: LayoutHint[];
  tremolos: TremoloSpan[];
  glissandos: GlissandoLine[];
  arpeggios: ArpeggioMark[];
  fermataEventIds: Set<string>;
  /** Every part is written as it sounds (MusicXML `<concert-score/>`); see `concert-pitch.ts`. */
  concertPitch?: boolean;
  accidentalPolicy?: 'none' | 'barline' | 'always';
  swingRatio?: number; // e.g. 0.667 for triplet feel (first note's share of the swung pair)
  swingUnit?: 'eighth' | '16th';
  revision: number;
}

export interface ScoreMetadata {
  title?: string;
  subtitle?: string;
  arranger?: string;
  lyricist?: string;
  /** The line at the foot of the first page (MusicXML `<rights>`). */
  copyright?: string;
  composer?: string;
}

export interface ScoreNode {
  id: string;
  parts: PartNode[];
  /** Brackets and braces at the start of the systems (MusicXML `<part-group>`), outer ones first. */
  partGroups?: PartGroup[];
}

export interface PartGroup {
  /** `sourcePartId` of the first and the last part. */
  startPartId: string;
  endPartId: string;
  symbol?: 'bracket' | 'brace' | 'line' | 'square';
  /** Whether the barlines run through from staff to staff. */
  barlines?: boolean;
  name?: string;
  abbreviation?: string;
}

export interface PartNode {
  id: string;
  sourcePartId: string;
  name: string;
  abbreviation?: string;
  instrumentName?: string;
  /** Set when the instrument was chosen in the app (`lib/new-score.ts`); the file then gets its sound. */
  instrumentId?: string;
  /** The file gives the part the program of a voice: a "Bass" that sings, not one that is played. */
  sings?: boolean;
  /** Set when the part sounds like another instrument than the one it is named after (`<instrument-sound>`). */
  soundId?: string;
  chromaticTranspose?: number;
  diatonicTranspose?: number;
  /** MusicXML `<transpose><octave-change>`: whole octaves between written and sounding pitch. */
  transposeOctaveChange?: number;
  /** How the player reads this part while the score is in concert pitch (MusicXML `<for-part>`). */
  playerPart?: { chromatic: number; diatonic: number; octaveChange?: number; clef?: { sign: string; line: number } };
  /** Open strings of a tablature staff (`<staff-tuning>`) as MIDI keys, from the lowest line up. */
  tabTunings?: Array<{ staffIndex: number; strings: number[] }>;
  /** The drums of a percussion part (`<score-instrument>` with its `<midi-unpitched>`); set for no other part. */
  drums?: Array<{ id: string; name: string; key: number | null }>;
  /** Fret of the capo (`<capo>`): the part sounds this many semitones higher than it is written. */
  capo?: number;
  staves: StaffNode[];
}

export interface StaffNode {
  id: string;
  staffIndex: number;
  measures: MeasureNode[];
}

export interface EndingMark {
  number: string;
  type: 'start' | 'stop' | 'discontinue';
  /** What is printed instead of the number ("1.–3."). */
  text?: string;
}

export interface MeasureNode {
  id: string;
  measureNumber: number;
  sourceMeasureNumber?: number | null;
  implicit?: boolean;
  voices: VoiceNode[];
  directions: DirectionNode[];
  attributes: MeasureAttributes[];
  /** Clefs of this staff that begin inside the bar; `attributes` holds what stands at its start. */
  clefChanges?: Array<ClefState & { timestampNum: number; timestampDen: number }>;
  print?: {
    newSystem?: boolean;
    newPage?: boolean;
  };
  leftBarline?: string;
  rightBarline?: string;
  leftEnding?: EndingMark;
  rightEnding?: EndingMark;
  /** The bar stands under a sign that repeats this many bars before it: 1 is %. See `measure-repeat.ts`. */
  measureRepeat?: number;
  /** How the bar sounds against its written pitches where the player has taken another instrument than the part began with. */
  transposition?: { chromatic: number; diatonic?: number; octaveChange?: number };
  /** Empty bars collected into one rest from here on: how many, or true for all that follow. */
  multiMeasureRest?: boolean | number;
}

export interface VoiceNode {
  id: string;
  voiceId: number;
  events: TimedEvent[];
}

export type TimedEvent = NoteEvent | RestEvent;

export type GuitarTechniqueKind =
  | 'hammer-on'
  | 'hammer-on-stop'
  | 'pull-off'
  | 'pull-off-stop'
  | 'slide'
  | 'bend'
  | 'vibrato'
  | 'palm-mute'
  | 'let-ring'
  | 'dead-note'
  | 'harmonic'
  | 'pick-up'
  | 'pick-down'
  | 'tap';

export interface BaseTimedEvent {
  id: string;
  kind: 'note' | 'rest';
  measureNumber: number;
  staffIndex: number;
  voiceId: number;
  timestampNum: number;
  timestampDen: number;
  durationDivisions: number;
  durationType?: string;
  isDotted?: boolean;
  /** Augmentation dots when there are two or more (MusicXML `<dot/>` count). One dot is `isDotted`. */
  dotCount?: number;
  isChord: boolean;
  notehead?: 'slash';
  stem?: 'none' | 'up' | 'down';
  /** Not on the paper; the editor shows it in grey. */
  hidden?: boolean;
  /** A hidden rest that only fills a gap of the file. The editor does not show it. */
  gap?: boolean;
  /** `#RRGGBB`; without it a note is black. */
  color?: string;
  /** Written but not played, as rhythm slashes often are (MusicXML `dynamics="0"` on the note). */
  silent?: boolean;
  articulations?: string[];
  articulationPlacements?: Record<string, 'above' | 'below'>;
  tieStart?: boolean;
  tiePlacement?: 'above' | 'below';
  lyrics?: Array<{
    verseNumber?: number;
    text: string;
    syllabic?: 'single' | 'begin' | 'middle' | 'end';
  }>;
  /**
   * A drum note (MusicXML `<unpitched>`): `pitch` is its place on the staff, `at` the place it got its drum for
   * ("C5"), and `key` a drum a command asked for (General MIDI). See `drums.ts`.
   */
  unpitched?: { at?: string; key?: number };
  preservedXml?: {
    beforePitch?: string[];
    /** Serialized siblings that follow `<duration>` (for example `<instrument>`). */
    afterDuration?: string[];
    afterType?: string[];
    notationChildren?: string[];
    /** Attributes of `<note>` the model does not know (loudness, attack and release of the playback). */
    attributes?: Record<string, string>;
    /** A fermata or an articulation of a special form, by its tag; it is written while the note has that mark. */
    marks?: Record<string, string>;
  };
}

export interface NoteEvent extends BaseTimedEvent {
  kind: 'note';
  pitch: {
    step: string;
    alter: number;
    octave: number;
    /** A quarter tone (0.5 or -0.5) on top of `alter`. It is kept and drawn; the playback has none. */
    quarter?: number;
  };
  writtenAccidental?: WrittenAccidental;
  /** Pitch-neutral presentation metadata for an explicitly written accidental. */
  accidentalCautionary?: boolean;
  accidentalEnclosure?: Exclude<AccidentalEnclosure, 'none'>;
  guitar?: {
    string: 1 | 2 | 3 | 4 | 5 | 6;
    fret: number;
    tuning?: string;
    techniques?: GuitarTechniqueKind[];
    /** MusicXML `<bend-alter>` in semitones; a bend without it is a half step (1). */
    bendAlter?: number;
    /** The `<harmonic>` of an opened file that says more than `<natural/>`: artificial, with its pitches. */
    harmonic?: string;
  };
}

export interface RestEvent extends BaseTimedEvent {
  kind: 'rest';
  /** A rest for the whole bar (MusicXML `measure="yes"`), written with or without its `<type>`. */
  measureRest?: 'typed' | 'untyped';
  /** Where somebody put the rest: steps above the middle line of the staff. Without it the engraver finds the place. */
  place?: number;
}

export interface DirectionNode {
  id: string;
  kind: string;
  value?: string;
  /** The word of a tempo mark ("Allegro") that stands before the metronome number of this direction. */
  text?: string;
  /** The note a metronome mark counts (MusicXML `<beat-unit>`), when it is not a plain quarter. */
  beatUnit?: string;
  beatUnitDots?: number;
  /** The element of the file, see `direction-source.ts`. */
  source?: { xml: string; says: string };
  /** A text for everyone, written once over the top staff (MusicXML `system="only-top"`): every part shows it. */
  forSystem?: boolean;
  // Span-direction pairing number (used by wedge and octave-shift to match start/stop).
  number?: number;
  placement?: string;
  measureNumber: number;
  staffIndex?: number;
  timestampNum?: number;
  timestampDen?: number;
}

export type TimeSymbol = 'common' | 'cut';

export interface MeasureAttributes {
  id: string;
  divisions?: number;
  keyFifths?: number;
  /** Major, minor or a church mode, as the file names it. */
  keyMode?: string;
  time?: {
    beats: number;
    beatType: number;
    /** Additive numerator grouping, for example [3, 2] for 3+2/8. */
    beatGroups?: number[];
    /** Drawn as C (4/4) or as C with a stroke (2/2). */
    symbol?: TimeSymbol;
  };
  clefs: ClefState[];
}

export interface ClefState {
  staffIndex: number;
  sign?: string;
  line?: number;
  /** MusicXML clef-octave-change (-1 = 8vb, +1 = 8va); omitted when 0. */
  octaveChange?: number;
}

export interface ScoreIndex {
  measureIds: Record<number, string[]>;
  voiceIds: Record<string, string>;
  eventIds: Record<string, string>;
}

export interface SlurSpan {
  id: string;
  number: number;
  startEventId?: string;
  stopEventId?: string;
  placement?: string;
  lineType?: string;
}

export interface BeamGroup {
  id: string;
  number: number;
  eventIds: string[];
  /** A feathered beam: `accel` or `rit`. */
  fan?: string;
  hook?: 'forward' | 'backward';
}

export interface TupletSpan {
  id: string;
  number: number;
  eventIds: string[];
  actualNotes?: number;
  normalNotes?: number;
  bracket?: boolean;
  showNumber?: 'actual' | 'both' | 'none';
  placement?: 'above' | 'below';
}

export interface ChordGroup {
  id: string;
  measureNumber: number;
  staffIndex: number;
  voiceId: number;
  timestampNum: number;
  timestampDen: number;
  eventIds: string[];
}

export interface GraceNoteLink {
  id: string;
  eventId: string;
  slash?: boolean;
}

export interface LyricLine {
  id: string;
  verseNumber: number;
  eventId: string;
  /** Empty for an extender-only syllable that continues a melisma. */
  text: string;
  syllabic?: 'single' | 'begin' | 'middle' | 'end';
  /** Further syllables joined by an elision, in order (MusicXML `<elision>`, `<syllabic>`, `<text>`). */
  elisions?: Array<{ elision: string; syllabic?: 'single' | 'begin' | 'middle' | 'end'; text: string }>;
  /** Melisma extender line: MusicXML `<extend>` with its type, or `plain` without a type. */
  extend?: 'start' | 'stop' | 'continue' | 'plain';
}

export interface LayoutHint {
  id: string;
  scope: 'measure' | 'staff' | 'system' | 'page' | 'part';
  measureNumber: number;
  partId?: string;
  staffIndex?: number;
  kind: 'newSystem' | 'newPage' | 'staffSpacing' | 'collisionPolicy';
  value: boolean | number | string;
}

export interface TremoloSpan {
  id: string;
  eventId: string;
  lines: 1 | 2 | 3;
  type: 'single' | 'start' | 'stop';
}

export interface GlissandoLine {
  id: string;
  number: number;
  startEventId?: string;
  stopEventId?: string;
  lineType?: 'solid' | 'dashed' | 'dotted' | 'wavy';
  text?: string;
}

export interface ArpeggioMark {
  id: string;
  eventId: string;
  direction?: 'up' | 'down';
  nonArpeggiate?: boolean;
}
