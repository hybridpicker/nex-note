import { isSupportedLocale, type Locale } from '@/lib/locales';
import { barlineKind } from '@/src/score-core/barlines';
import { readPartLayout, type PartLayout } from '@/src/layout/part-layout';
import { pageSetupProblem, type PageSetup } from '@/src/layout/page-setup';
import type { ArrangedGroup } from '@/src/score-core/family-groups';
import type { ArrangedPart } from '@/src/score-core/part-arrangement';
import { SOUND_CHOICES } from '@/lib/midi-instruments';
import type { NoteValueName } from '@/src/score-core/model/direction-source';
import { isNoteMark, type NoteMark } from '@/lib/note-marks';
import type { NoteEditOperation } from '@/lib/note-editor';
import type { ScoreClipboardPayload, ClipboardTargetOffset } from '@/src/shared/schemas/clipboard';
import { CommandValidationError } from '@/src/shared/errors/command-errors';
import { isWrittenAccidental, writtenAccidentalToAlter, type WrittenAccidental } from '@/src/shared/music/accidentals';

export const REMOVABLE_DIRECTION_KINDS = ['harmony', 'dynamics', 'wedge', 'words'] as const;
export type RemovableDirectionKind = typeof REMOVABLE_DIRECTION_KINDS[number];

export type NoteLocatorLike = {
  coreEntityId?: string | null;
  coreMeasureId?: string | null;
  corePartId?: string | null;
  step?: string;
  octave?: number;
  alter?: number;
  isRest?: boolean;
  measureNumber: number;
  staffIndex: number;
  voiceId: number;
  timestampNum: number;
  timestampDen: number;
};

export type LegacyScoreOperation =
  | { type: 'removeArticulations' }
  | { type: 'deleteRange'; corePartId?: string | null; range: { start: NoteLocatorLike; end: NoteLocatorLike } }
  | { type: 'clearMeasureVoice'; corePartId?: string | null; measureNumber: number; staffIndex: number; voiceId: number }
  | ({ type: 'replaceMidiPassage'; takeId: string; ticksPerQuarter: number; lengthTicks: number; notes: Array<{ midi: number; startTick: number; durationTicks: number }> } & NoteLocatorLike)
  | ({ type: 'editTupletUnit'; action: 'pitch' | 'chord' | 'rest'; step: string; alter: number; octave: number } & NoteLocatorLike)
  | ({ type: 'editRhythm'; operation: 'insert' | 'delete' | 'resize'; scope: 'voice' | 'instrument' | 'score'; endMeasureNumber: number; durationType: string; isDotted?: boolean } & NoteLocatorLike)
  | ({ type: 'rippleDelete' } & NoteLocatorLike)
  | { type: 'rippleDeleteRange'; range: { start: NoteLocatorLike; end: NoteLocatorLike } }
  | { type: 'setKey'; fifths: number; measureNumber?: number }
  | { type: 'transposeDocumentChromatic'; semitones: number }
  /** Two bars out of one, before this fraction of a whole note; and one out of a bar and the next. */
  | { type: 'splitMeasure'; measureNumber: number; timestampNum: number; timestampDen: number }
  | { type: 'joinMeasures'; measureNumber: number }
  | { type: 'transposeByInterval'; diatonic: number; chromatic?: number; keys?: boolean; chordSymbols?: boolean; eventIds?: string[] }
  | { type: 'setTempo'; bpm: number }
  | { type: 'setTitle'; title: string }
  | { type: 'setSubtitle'; subtitle: string }
  | { type: 'setArranger'; arranger: string }
  /** The author of the words, at the left above the music. */
  | { type: 'setLyricist'; lyricist: string }
  | { type: 'setCopyright'; copyright: string }
  | { type: 'setComposer'; composer: string }
  | { type: 'addStartRepeat'; measureNumber?: number }
  | { type: 'addEndRepeat'; measureNumber?: number }
  | { type: 'addVolta2' }
  | { type: 'setEnding'; measureNumber: number; number: string; /** `none` takes the bracket over this bar away. */ endingType: 'start' | 'stop' | 'discontinue' | 'none' }
  | { type: 'addChords'; chords: string }
  | { type: 'setHarmonyAt'; value: string; measureNumber: number; staffIndex?: number; timestampNum: number; timestampDen: number; corePartId?: string | null }
  | { type: 'fillSlashMeasure'; measureNumber: number; staffIndex?: number; voiceId?: number; stem?: 'none'; corePartId?: string | null }
  | ({ type: 'duplicateNote' } & NoteLocatorLike)
  | { type: 'setTimeSignature'; beats: number; beatType: number; beatGroups?: number[]; symbol?: 'common' | 'cut'; measureNumber?: number }
  | { type: 'setClef'; sign: 'G' | 'F' | 'C'; line: 1 | 2 | 3 | 4 | 5; /** 1 for 8va, -1 for 8vb, 2 and -2 for 15; without it the clef sounds where it stands. */ octaveChange?: number; measureNumber?: number; staffIndex?: number; corePartId?: string | null; /** Where inside the bar the clef begins; without it, at the start of the bar. */ timestampNum?: number; timestampDen?: number }
  | { type: 'removeClefChange'; measureNumber: number; staffIndex?: number; corePartId?: string | null; /** Only the change at this note of the bar; without it all of the bar. */ timestampNum?: number; timestampDen?: number }
  | { type: 'insertMeasureAfter'; measureNumber: number }
  | { type: 'insertMeasureBefore'; measureNumber: number }
  | { type: 'deleteMeasure'; measureNumber: number }
  | ({ type: 'addLyric'; text: string; syllabic?: 'single' | 'begin' | 'middle' | 'end' } & NoteLocatorLike)
  | ({ type: 'removeLyricLine'; verseNumber: number } & NoteLocatorLike)
  | ({ type: 'setNoteStyle'; notehead?: 'slash'; stem?: 'none' | 'up' | 'down'; hidden?: boolean } & NoteLocatorLike)
  | ({ type: 'toggleStemDirection' } & NoteLocatorLike)
  | ({ type: 'setNoteHidden'; hidden: boolean } & NoteLocatorLike)
  /** Steps above the middle line of the staff; null leaves the place to the engraver. */
  | ({ type: 'setRestPlace'; place: number | null } & NoteLocatorLike)
  /** `#RRGGBB`, or null for the black of the page. */
  | { type: 'setNoteColor'; eventIds: string[]; color: string | null }
  /** Bracket and number of the tuplets these notes are in; `null` leaves the bracket to the beam. */
  | { type: 'setTupletStyle'; eventIds: string[]; bracket?: boolean | null; showNumber?: 'actual' | 'both' | 'none' }
  | ({ type: 'setGuitarFret'; string: 1 | 2 | 3 | 4 | 5 | 6; fret: number; tuning?: string; techniques?: string[] } & NoteLocatorLike)
  | ({ type: 'toggleGuitarTechnique'; technique: string } & NoteLocatorLike)
  | ({ type: 'setArticulationPlacement'; articulation: string; placement?: 'above' | 'below' } & NoteLocatorLike)
  | ({ type: 'setSlurPlacement'; placement: 'above' | 'below'; stopLocator: NoteLocatorLike } & NoteLocatorLike)
  | { type: 'addRehearsalMark'; text: string; measureNumber: number }
  | { type: 'addRehearsalMarksEvery'; interval: number; startMeasureNumber?: number; endMeasureNumber?: number; style?: 'letters' | 'numbers' }
  /** With `system` the text stands once, over the top staff, and in every part. */
  | { type: 'addWords'; text: string; measureNumber: number; system?: boolean; placement?: 'above' | 'below'; corePartId?: string | null; staffIndex?: number; timestampNum?: number; timestampDen?: number }
  | { type: 'addExpressionText'; text: string; measureNumber: number; placement?: 'above' | 'below'; corePartId?: string | null; staffIndex?: number; timestampNum?: number; timestampDen?: number }
  | {
      type: 'addAnalysisAnnotation';
      text: string;
      analysisType?: 'schenkerian' | 'romanNumeral' | 'forteSet' | 'chordScale' | 'neoRiemannian' | 'form' | 'motivic' | 'other';
      measureNumber?: number;
      startMeasureNumber?: number;
      endMeasureNumber?: number;
      staffIndex?: number;
      placement?: 'above' | 'below';
    }
  | {
      type: 'addTechniqueInstruction';
      instrument: string;
      text: string;
      partId?: string;
      startMeasureNumber: number;
      endMeasureNumber: number;
      staffIndex?: number;
      placement?: 'above' | 'below';
    }
  | {
      type: 'addSyncPoint';
      measureNumber: number;
      timestampNum?: number;
      timestampDen?: number;
      timecode?: string;
      label: string;
      scoringIntent: string;
      staffIndex?: number;
      placement?: 'above' | 'below';
    }
  | {
      type: 'addOrchestrationNote';
      instruction: string;
      partId?: string;
      partName?: string;
      startMeasureNumber: number;
      endMeasureNumber: number;
      staffIndex?: number;
      placement?: 'above' | 'below';
    }
  /** Every mark of one kind, in the whole score or in some bars or one part. */
  | { type: 'removeDirections'; kind: RemovableDirectionKind; startMeasureNumber?: number; endMeasureNumber?: number; corePartId?: string | null }
  /** Written notes that playback leaves out, or plays again. With `notehead` only slashes. */
  | { type: 'setNotesSilent'; silent: boolean; notehead?: 'slash'; startMeasureNumber?: number; endMeasureNumber?: number; staffIndex?: number; corePartId?: string | null }
  /** `directionId` names one of several equal marks in a bar; without it the first with this text goes. */
  | { type: 'removeDirection'; text: string; measureNumber: number; staffIndex?: number; kind?: string; corePartId?: string | null; directionId?: string }
  /** New words for a text, rehearsal mark or expression that stands there; its place and its look stay. */
  | { type: 'setDirectionText'; directionId: string; text: string; measureNumber: number; corePartId?: string | null }
  | { type: 'setSystemBreak'; measureNumber: number; value?: boolean }
  | { type: 'setPageBreak'; measureNumber: number; value?: boolean }
  | { type: 'setMeasureLayoutHint'; measureNumber: number; hint: 'newSystem' | 'newPage' | 'staffSpacing' | 'collisionPolicy'; value: boolean | number | string; staffIndex?: number; partId?: string }
  | { type: 'setPartName'; partId: string; name: string }
  | { type: 'setPartAbbreviation'; partId: string; abbreviation: string }
  | { type: 'setInstrumentName'; partId: string; instrumentName: string }
  | { type: 'setPartTranspose'; partId: string; chromatic: number; diatonic?: number }
  /** Another instrument plays the part (`SOUND_CHOICES`); null gives it back the sound of its own. */
  | { type: 'setPartSound'; partId: string; soundId: string | null }
  /** Open strings of the tablature of a part, as MIDI keys from the lowest line up. The pitches stay. */
  | { type: 'setTabTuning'; partId: string; strings: number[] }
  /**
   * The instruments of the score as they are to be, from the top: existing parts by id, new ones by instrument,
   * and an existing part with an instrument is handed over to it. Parts that are not named are removed.
   */
  | { type: 'arrangeParts'; parts: ArrangedPart[]; groups?: ArrangedGroup[]; /** The language new parts are named in; English without it. */ language?: Locale }
  /** Whole bars of one staff, its voices or the notes of its chords, onto it and the staves below. */
  | { type: 'spreadStaff'; partId: string; staffIndex: number; startMeasureNumber: number; stopMeasureNumber: number }
  /** Whole bars of several staves onto the first of them. */
  | { type: 'joinStaves'; staves: Array<{ partId: string; staffIndex: number }>; startMeasureNumber: number; stopMeasureNumber: number; as: 'voices' | 'chords' }
  | { type: 'exchangeVoices'; partId: string; staffIndex: number; voices: [number, number]; startMeasureNumber: number; stopMeasureNumber: number }
  /** Moves chords to the staff above (-1) or below (1) in the same part; a beam then goes across both staves. */
  | { type: 'moveToStaff'; eventIds: string[]; direction: 1 | -1 }
  /** The layout of one part on its own; an empty one follows the score. */
  | { type: 'setPartLayout'; partId: string; layout: PartLayout }
  /** Paper, margins and staff size of the score, in millimetres. */
  | { type: 'setPageSetup'; setup: PageSetup }
  /** Writes every part as it sounds, or as its player reads it. */
  | { type: 'setConcertPitch'; enabled: boolean }
  | { type: 'fitRangeOctaves'; minMidi: number; maxMidi: number; staffIndex?: number; voiceId?: number; startMeasureNumber?: number; endMeasureNumber?: number }
  | { type: 'fitPartToInstrument'; instrument: 'voice' | 'flute' | 'violin' | 'clarinet-bb' | 'trumpet-bb' | 'alto-sax-eb' | 'cello'; partId?: string }
  | { type: 'applyPracticeProfile'; profile: 'rehearsal' | 'roomy' | 'compact'; startMeasureNumber?: number; endMeasureNumber?: number }
  | { type: 'transposeRangeChromatic'; semitones: number; range: { start: NoteLocatorLike; end: NoteLocatorLike } }
  | { type: 'clearRangeArticulations'; range: { start: NoteLocatorLike; end: NoteLocatorLike } }
  | { type: 'insertNoteAt'; coreMeasureId?: string | null; corePartId?: string | null; measureNumber: number; staffIndex: number; voiceId: number; timestampNum: number; timestampDen: number; step: string; octave: number; alter: number; writtenAccidental?: WrittenAccidental; durationType: string; isDotted?: boolean; asChord?: boolean; preserveOverflow?: boolean; notehead?: 'slash'; stem?: 'none'; guitar?: { string: 1 | 2 | 3 | 4 | 5 | 6; fret: number; tuning?: string; techniques?: string[] }; drumKey?: number }
  | { type: 'insertRestAt'; coreMeasureId?: string | null; corePartId?: string | null; measureNumber: number; staffIndex: number; voiceId: number; timestampNum: number; timestampDen: number; durationType: string; isDotted?: boolean }
  | ({ type: 'setLyricLine'; verseNumber: number; text: string; syllabic?: 'single' | 'begin' | 'middle' | 'end'; extend?: 'start' | 'stop' | 'continue' } & NoteLocatorLike)
  | {
      type: 'addTuplet';
      convertRange?: boolean;
      coreEntityId?: string | null;
      coreMeasureId?: string | null;
      corePartId?: string | null;
      measureNumber: number;
      staffIndex: number;
      voiceId: number;
      startTimestampNum: number;
      startTimestampDen: number;
      stopTimestampNum: number;
      stopTimestampDen: number;
      actualNotes: number;
      normalNotes: number;
      bracket?: boolean;
      showNumber?: 'actual' | 'both' | 'none';
    }
  | ({ type: 'addGraceNote'; slash?: boolean } & NoteLocatorLike)
  | ({ type: 'removeGraceNote' } & NoteLocatorLike)
  | ({ type: 'moveGraceNote'; direction: 'earlier' | 'later' } & NoteLocatorLike)
  | ({ type: 'setRhythmSpelling'; literal: boolean } & NoteLocatorLike)
  | { type: 'setAccidentalPolicy'; policy: 'none' | 'barline' | 'always' }
  /** One finger, or several with commas for a chord from its lowest note up; empty takes them away. */
  | ({ type: 'addFingering'; fingering: string } & NoteLocatorLike)
  | { type: 'setCapo'; partId: string; fret: number }
  | ({ type: 'addOrnament'; ornament: 'trill-mark' | 'mordent' | 'inverted-mordent' | 'turn' } & NoteLocatorLike)
  | {
      type: 'addWedge';
      kind: 'crescendo' | 'diminuendo';
      corePartId?: string;
      staffIndex: number;
      startMeasureNumber: number;
      startTimestampNum: number;
      startTimestampDen: number;
      stopMeasureNumber: number;
      stopTimestampNum: number;
      stopTimestampDen: number;
      placement?: 'above' | 'below';
    }
  | {
      /** Moves one end of a line or a slur to another beat; `spanId` names the start of the line, its words or the slur. */
      type: 'moveSpanEnd';
      kind: 'wedge' | 'octave-shift' | 'pedal' | 'words' | 'slur';
      spanId: string;
      end: 'start' | 'stop';
      measureNumber: number;
      timestampNum: number;
      timestampDen: number;
    }
  | {
      type: 'addPedalSpan';
      corePartId?: string;
      staffIndex: number;
      startMeasureNumber: number;
      startTimestampNum: number;
      startTimestampDen: number;
      stopMeasureNumber: number;
      stopTimestampNum: number;
      stopTimestampDen: number;
    }
  | {
      /** Words with a dashed line to where they end, for example "rit. - - -" or "cresc. - - -". */
      type: 'addTextLine';
      text: string;
      corePartId?: string;
      staffIndex: number;
      startMeasureNumber: number;
      startTimestampNum: number;
      startTimestampDen: number;
      stopMeasureNumber: number;
      stopTimestampNum: number;
      stopTimestampDen: number;
      placement?: 'above' | 'below';
      /** A change of tempo: it stands over the top staff and in every part. */
      system?: boolean;
    }
  | {
      type: 'addOttava';
      kind: '8va' | '8vb' | '15ma' | '15mb';
      corePartId?: string;
      staffIndex: number;
      startMeasureNumber: number;
      startTimestampNum: number;
      startTimestampDen: number;
      stopMeasureNumber: number;
      stopTimestampNum: number;
      stopTimestampDen: number;
      placement?: 'above' | 'below';
    }
  | {
      type: 'pasteContent';
      targetPartId: string;
      targetStaffIndex: number;
      targetOffset: ClipboardTargetOffset;
      clipboardData: ScoreClipboardPayload;
      mode: 'insert' | 'overwrite';
    }
  | ({ type: 'addFermata'; placement?: 'above' | 'below' } & NoteLocatorLike)
  | ({ type: 'removeFermata' } & NoteLocatorLike)
  /** An ornament, tremolo strokes or an arpeggio on a note or chord; the same mark again takes it away. A trill line goes on to the note at `until`. */
  | ({ type: 'toggleNoteMark'; mark: NoteMark; until?: { measureNumber: number; timestampNum: number; timestampDen: number } } & NoteLocatorLike)
  /** `join`: to the note before; `break`: before this note; `none`: off this note; `auto`: the groups of the meter in this bar. */
  | ({ type: 'setBeam'; mode: 'join' | 'break' | 'none' | 'auto' } & NoteLocatorLike)
  | ({ type: 'addTremolo'; lines: 1 | 2 | 3; tremoloType: 'single' | 'start' | 'stop' } & NoteLocatorLike)
  | {
      type: 'addGlissando';
      lineType?: 'solid' | 'dashed' | 'dotted' | 'wavy';
      text?: string;
      start: NoteLocatorLike;
      stop: NoteLocatorLike;
    }
  | ({ type: 'addArpeggio'; direction?: 'up' | 'down'; nonArpeggiate?: boolean } & NoteLocatorLike)
  | { type: 'addSegno'; measureNumber: number; staffIndex?: number; placement?: 'above' | 'below' }
  | { type: 'addCoda'; measureNumber: number; staffIndex?: number; placement?: 'above' | 'below' }
  /** `al`: where the jump leads to in the end. */
  | { type: 'addDacapo'; measureNumber: number; staffIndex?: number; al?: 'fine' | 'coda' }
  | { type: 'addDalsegno'; measureNumber: number; staffIndex?: number; al?: 'fine' | 'coda' }
  | { type: 'addFine'; measureNumber: number; staffIndex?: number }
  | { type: 'addToCoda'; measureNumber: number; staffIndex?: number }
  /** The sign that repeats the 1, 2 or 4 bars before (%), in the bars up to `endMeasureNumber`; 0 takes it away. */
  | { type: 'setMeasureRepeat'; measureNumber: number; endMeasureNumber?: number; repeatCount: number; corePartId?: string | null; staffIndex?: number }
  /** `bpm` counts `beatUnit` (a quarter without one); without a timestamp the mark stands at the start of the bar. */
  /** With `equals` a metric modulation: the old first value lasts as long as the new second one. */
  | { type: 'addTempoText'; text: string; measureNumber: number; bpm?: number; equals?: [NoteValueName, NoteValueName]; beatUnit?: string; beatUnitDots?: number; staffIndex?: number; timestampNum?: number; timestampDen?: number }
  | { type: 'setSwing'; ratio: number }
  | { type: 'setInstrumentChange'; measureNumber: number; instrumentName: string; partId?: string }
  | ({ type: 'setCueNote'; isCue: boolean } & NoteLocatorLike)
  | { type: 'setMultiMeasureRest'; measureNumber: number; enabled: boolean }
  | ({ type: 'addGuitarBend'; bendSemitones: number } & NoteLocatorLike)
  | ({ type: 'addGuitarTap' } & NoteLocatorLike);

export type ScoreCommandCategory = 'content' | 'notation' | 'structure' | 'attributes' | 'layoutHints';

export interface ScoreCommandTarget {
  scope: 'document' | 'part' | 'measure' | 'voice' | 'note';
  partId?: string;
  corePartId?: string;
  measureNumber?: number;
  staffIndex?: number;
  voiceId?: number;
  locator?: NoteLocatorLike;
  entityIds?: string[];
  range?: {
    start: NoteLocatorLike;
    end: NoteLocatorLike;
  };
}

export interface ScoreCommandEnvelopeMeta {
  schemaVersion?: 1;
  category?: ScoreCommandCategory;
  target?: ScoreCommandTarget;
  payload?: Record<string, unknown>;
}

export type ScoreCommand = (LegacyScoreOperation | NoteEditOperation) & ScoreCommandEnvelopeMeta;
export type ValidatedScoreCommand = ScoreCommand & Required<Pick<ScoreCommandEnvelopeMeta, 'schemaVersion' | 'category' | 'target' | 'payload'>>;

export interface ScorePartSummary {
  id: string;
  name: string;
  abbreviation?: string;
  instrumentName?: string;
  chromaticTranspose?: number;
  diatonicTranspose?: number;
}

export interface ScoreDocumentSummary {
  title?: string;
  subtitle?: string;
  arranger?: string;
  composer?: string;
  parts: ScorePartSummary[];
}

const NOTE_EDIT_TYPES = new Set([
  'changeNotePitch',
  'setAccidentalDisplay',
  'changeNoteDuration',
  'replaceWithRest',
  'deleteNote',
  'clearMeasureVoice',
  'rippleDelete',
  'rippleDeleteRange',
  'insertNote',
  'insertNoteAt',
  'insertRest',
  'insertRestAt',
  'setNoteStyle',
  'toggleStemDirection',
  'setNoteHidden',
  'setRestPlace',
  'setGuitarFret',
  'toggleGuitarTechnique',
  'toggleArticulation',
  'toggleNoteMark',
  'setBeam',
  'setArticulationPlacement',
  'clearArticulations',
  'addDynamic',
  'toggleTie',
  'setTiePlacement',
  'toggleSlur',
  'setSlurPlacement',
  'transposeChromatic',
  'setBarline',
  'addGraceNote',
  'removeGraceNote',
]);

function ensureRecord(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new CommandValidationError(`Invalid ${label}`, [`${label} must be an object`]);
  }
  return value as Record<string, unknown>;
}

function ensureString(record: Record<string, unknown>, key: string, issues: string[]) {
  if (typeof record[key] !== 'string' || !(record[key] as string).trim()) issues.push(`${key} must be a non-empty string`);
}

function ensureDrumKey(record: Record<string, unknown>, issues: string[]) {
  const key = record.drumKey;
  if (key != null && !(Number.isInteger(key) && Number(key) >= 27 && Number(key) <= 87)) issues.push('drumKey must be a General MIDI percussion key from 27 to 87');
}

function ensureText(record: Record<string, unknown>, key: string, issues: string[]) {
  if (typeof record[key] !== 'string') issues.push(`${key} must be a string`);
}

function ensureNumber(record: Record<string, unknown>, key: string, issues: string[], opts?: { min?: number; max?: number }) {
  const value = record[key];
  if (typeof value !== 'number' || Number.isNaN(value)) {
    issues.push(`${key} must be a number`);
    return;
  }
  if (opts?.min != null && value < opts.min) issues.push(`${key} must be >= ${opts.min}`);
  if (opts?.max != null && value > opts.max) issues.push(`${key} must be <= ${opts.max}`);
}

function ensureBoolean(record: Record<string, unknown>, key: string, issues: string[]) {
  if (record[key] != null && typeof record[key] !== 'boolean') issues.push(`${key} must be a boolean when provided`);
}

function ensureLocator(record: Record<string, unknown>, issues: string[]) {
  if (record.coreEntityId != null) ensureString(record, 'coreEntityId', issues);
  if (record.coreMeasureId != null) ensureString(record, 'coreMeasureId', issues);
  if (record.corePartId != null) ensureString(record, 'corePartId', issues);
  ensureNumber(record, 'measureNumber', issues, { min: 0 });
  ensureNumber(record, 'staffIndex', issues, { min: 1 });
  ensureNumber(record, 'voiceId', issues, { min: 1 });
  ensureNumber(record, 'timestampNum', issues, { min: 0 });
  ensureNumber(record, 'timestampDen', issues, { min: 1 });
}

function ensureRange(record: Record<string, unknown>, issues: string[]) {
  if (!record.range || typeof record.range !== 'object' || Array.isArray(record.range)) {
    issues.push('range must be an object');
    return;
  }
  const range = record.range as Record<string, unknown>;
  const start = range.start;
  const end = range.end;
  if (!start || typeof start !== 'object' || Array.isArray(start)) {
    issues.push('range.start must be an object');
  } else {
    ensureLocator(start as Record<string, unknown>, issues);
  }
  if (!end || typeof end !== 'object' || Array.isArray(end)) {
    issues.push('range.end must be an object');
  } else {
    ensureLocator(end as Record<string, unknown>, issues);
  }
}

function ensureClipboardTargetOffset(value: unknown, issues: string[]) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    issues.push('targetOffset must be an object');
    return;
  }
  ensureNumber(value as Record<string, unknown>, 'measureNumber', issues, { min: 1 });
  ensureNumber(value as Record<string, unknown>, 'timestampNum', issues, { min: 0 });
  ensureNumber(value as Record<string, unknown>, 'timestampDen', issues, { min: 1 });
}

function ensureClipboardData(value: unknown, issues: string[]) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    issues.push('clipboardData must be an object');
    return;
  }
  const record = value as Record<string, unknown>;
  if (record.kind !== 'score-content') issues.push('clipboardData.kind must be score-content');
  ensureNumber(record, 'version', issues, { min: 1, max: 1 });
  ensureNumber(record, 'durationDivisions', issues, { min: 1 });
  if (!Array.isArray(record.lanes)) issues.push('clipboardData.lanes must be an array');
  if (!Array.isArray(record.timeline)) issues.push('clipboardData.timeline must be an array');
  if (!Array.isArray(record.noteSpanners)) issues.push('clipboardData.noteSpanners must be an array');
  if (!Array.isArray(record.timedDirections)) issues.push('clipboardData.timedDirections must be an array');
}

function ensureMeasureSpan(record: Record<string, unknown>, issues: string[], opts?: { allowSingleMeasure?: boolean }) {
  if (opts?.allowSingleMeasure && record.measureNumber != null) {
    ensureNumber(record, 'measureNumber', issues, { min: 1 });
    if (record.startMeasureNumber != null) ensureNumber(record, 'startMeasureNumber', issues, { min: 1 });
    if (record.endMeasureNumber != null) ensureNumber(record, 'endMeasureNumber', issues, { min: 1 });
  } else {
    ensureNumber(record, 'startMeasureNumber', issues, { min: 1 });
    ensureNumber(record, 'endMeasureNumber', issues, { min: 1 });
  }
  const start = typeof record.startMeasureNumber === 'number' ? record.startMeasureNumber : record.measureNumber;
  const end = typeof record.endMeasureNumber === 'number' ? record.endMeasureNumber : record.measureNumber;
  if (typeof start === 'number' && typeof end === 'number' && end < start) {
    issues.push('endMeasureNumber must be >= startMeasureNumber');
  }
}

/** How far from the middle line a rest may stand, in steps. */
export const MOST_REST_PLACE = 20;

function getCategory(type: string): ScoreCommandCategory {
  if (['setKey', 'setTimeSignature', 'setClef', 'removeClefChange', 'setPartTranspose', 'setConcertPitch', 'setTabTuning'].includes(type)) return 'attributes';
  if (['setSystemBreak', 'setPageBreak', 'setMeasureLayoutHint', 'applyPracticeProfile'].includes(type)) return 'layoutHints';
  if (['insertMeasureAfter', 'insertMeasureBefore', 'deleteMeasure', 'splitMeasure', 'joinMeasures', 'addStartRepeat', 'addEndRepeat', 'addVolta2', 'setEnding', 'setMeasureRepeat'].includes(type)) return 'structure';
  if (['addSegno', 'addCoda', 'addDacapo', 'addDalsegno', 'addFine', 'addToCoda', 'addTempoText', 'setCueNote', 'setNoteHidden', 'setRestPlace', 'setNoteColor', 'setTupletStyle'].includes(type)) return 'notation';
  if (['setSwing'].includes(type)) return 'layoutHints';
  if (['setInstrumentChange', 'setMultiMeasureRest', 'setCapo', 'setPartSound', 'spreadStaff', 'joinStaves', 'exchangeVoices', 'moveToStaff'].includes(type)) return 'structure';
  if (['addGuitarBend', 'addGuitarTap'].includes(type)) return 'notation';
  if (['removeArticulations', 'toggleArticulation', 'setArticulationPlacement', 'clearArticulations', 'clearRangeArticulations', 'addDynamic', 'toggleTie', 'setTiePlacement', 'toggleSlur', 'setSlurPlacement', 'addWords', 'addExpressionText', 'addAnalysisAnnotation', 'addTechniqueInstruction', 'addSyncPoint', 'addOrchestrationNote', 'addRehearsalMark', 'addRehearsalMarksEvery', 'removeDirection', 'removeDirections', 'setDirectionText', 'setHarmonyAt', 'setNoteStyle', 'setNotesSilent', 'setAccidentalDisplay', 'toggleStemDirection', 'setGuitarFret', 'toggleGuitarTechnique', 'fillSlashMeasure', 'setLyricLine', 'removeLyricLine', 'addTuplet', 'addGraceNote', 'removeGraceNote', 'addFingering', 'addOrnament', 'addWedge', 'moveSpanEnd', 'addPedalSpan', 'addTextLine', 'addOttava', 'addFermata', 'removeFermata', 'addTremolo', 'addGlissando', 'addArpeggio', 'toggleNoteMark', 'setBeam'].includes(type)) return 'notation';
  return 'content';
}

function getTarget(command: Record<string, unknown>): ScoreCommandTarget {
  const target: ScoreCommandTarget = { scope: 'document' };
  if (Array.isArray(command.entityIds) && command.entityIds.every((value) => typeof value === 'string')) {
    target.entityIds = command.entityIds as string[];
  }
  if (command.range && typeof command.range === 'object' && !Array.isArray(command.range)) {
    const range = command.range as Record<string, unknown>;
    const start = range.start as Record<string, unknown> | undefined;
    const end = range.end as Record<string, unknown> | undefined;
    if (start && end) {
      const commandCorePartId = typeof command.corePartId === 'string' ? command.corePartId : undefined;
      target.range = {
        start: {
          corePartId: typeof start.corePartId === 'string' ? start.corePartId : commandCorePartId,
          measureNumber: Number(start.measureNumber),
          staffIndex: Number(start.staffIndex),
          voiceId: Number(start.voiceId),
          timestampNum: Number(start.timestampNum),
          timestampDen: Number(start.timestampDen),
        },
        end: {
          corePartId: typeof end.corePartId === 'string' ? end.corePartId : commandCorePartId,
          measureNumber: Number(end.measureNumber),
          staffIndex: Number(end.staffIndex),
          voiceId: Number(end.voiceId),
          timestampNum: Number(end.timestampNum),
          timestampDen: Number(end.timestampDen),
        },
      };
    }
  }
  if (target.range) return { ...target, scope: 'voice' };
  if (command.type === 'pasteContent') {
    return {
      ...target,
      scope: 'part',
      partId: String(command.targetPartId),
      staffIndex: Number(command.targetStaffIndex),
      measureNumber: Number((command.targetOffset as ClipboardTargetOffset | undefined)?.measureNumber ?? 0),
    };
  }
  if (command.type === 'clearMeasureVoice') {
    return {
      ...target,
      scope: 'voice',
      corePartId: typeof command.corePartId === 'string' ? command.corePartId : undefined,
      measureNumber: Number(command.measureNumber),
      staffIndex: Number(command.staffIndex),
      voiceId: Number(command.voiceId),
    };
  }
  if (typeof command.partId === 'string') return { ...target, scope: 'part', partId: command.partId };
  if (NOTE_EDIT_TYPES.has(String(command.type)) || command.type === 'duplicateNote' || command.type === 'addLyric' || command.type === 'setLyricLine' || command.type === 'removeLyricLine') {
    const locator = {
      coreEntityId: typeof command.coreEntityId === 'string' ? command.coreEntityId : undefined,
      measureNumber: Number(command.measureNumber),
      staffIndex: Number(command.staffIndex),
      voiceId: Number(command.voiceId),
      timestampNum: Number(command.timestampNum),
      timestampDen: Number(command.timestampDen),
    };
    return {
      ...target,
      scope: 'note',
      measureNumber: locator.measureNumber,
      staffIndex: locator.staffIndex,
      voiceId: locator.voiceId,
      locator,
    };
  }
  if (typeof command.startMeasureNumber === 'number') {
    return { ...target, scope: 'measure', measureNumber: command.startMeasureNumber, staffIndex: typeof command.staffIndex === 'number' ? command.staffIndex : undefined };
  }
  if (typeof command.measureNumber === 'number') {
    return { ...target, scope: 'measure', measureNumber: command.measureNumber, staffIndex: typeof command.staffIndex === 'number' ? command.staffIndex : undefined };
  }
  return target;
}

function getPayload(command: Record<string, unknown>) {
  const payload: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(command)) {
    if (['type', 'schemaVersion', 'category', 'target', 'payload'].includes(key)) continue;
    payload[key] = value;
  }
  return payload;
}

export function isNoteEditCommand(command: ScoreCommand): command is NoteEditOperation {
  return NOTE_EDIT_TYPES.has(command.type);
}

export function normalizeScoreCommand(input: unknown): ValidatedScoreCommand {
  const command = ensureRecord(input, 'command');
  const issues: string[] = [];
  ensureString(command, 'type', issues);
  const type = String(command.type ?? '');

  switch (type) {
    case 'removeArticulations':
    case 'addStartRepeat':
    case 'addVolta2':
      break;
    case 'deleteRange':
    case 'rippleDeleteRange':
    case 'clearRangeArticulations':
      if (command.corePartId != null) ensureString(command, 'corePartId', issues);
      ensureRange(command, issues);
      break;
    case 'clearMeasureVoice':
      if (command.corePartId != null) ensureString(command, 'corePartId', issues);
      ensureNumber(command, 'measureNumber', issues, { min: 1 });
      ensureNumber(command, 'staffIndex', issues, { min: 1 });
      ensureNumber(command, 'voiceId', issues, { min: 1 });
      break;
    case 'setKey':
      ensureNumber(command, 'fifths', issues, { min: -7, max: 7 });
      if (command.measureNumber != null) ensureNumber(command, 'measureNumber', issues, { min: 1 });
      break;
    case 'splitMeasure':
      ensureNumber(command, 'measureNumber', issues, { min: 1 });
      ensureNumber(command, 'timestampNum', issues, { min: 0 });
      ensureNumber(command, 'timestampDen', issues, { min: 1 });
      break;
    case 'joinMeasures':
      ensureNumber(command, 'measureNumber', issues, { min: 1 });
      break;
    case 'transposeByInterval':
      ensureNumber(command, 'diatonic', issues, { min: -28, max: 28 });
      if (command.chromatic != null) ensureNumber(command, 'chromatic', issues, { min: -48, max: 48 });
      break;
    case 'transposeDocumentChromatic':
      ensureNumber(command, 'semitones', issues, { min: -24, max: 24 });
      break;
    case 'setTempo':
      ensureNumber(command, 'bpm', issues, { min: 1, max: 400 });
      break;
    case 'setTitle':
      ensureText(command, 'title', issues);
      break;
    case 'setSubtitle':
      ensureText(command, 'subtitle', issues);
      break;
    case 'setCopyright':
      ensureText(command, 'copyright', issues);
      break;
    case 'setLyricist':
      ensureText(command, 'lyricist', issues);
      break;
    case 'setArranger':
      ensureText(command, 'arranger', issues);
      break;
    case 'setComposer':
      ensureText(command, 'composer', issues);
      break;
    case 'addEndRepeat':
      if (command.measureNumber != null) ensureNumber(command, 'measureNumber', issues, { min: 1 });
      break;
    case 'setEnding':
      ensureNumber(command, 'measureNumber', issues, { min: 1 });
      ensureString(command, 'number', issues);
      if (!['start', 'stop', 'discontinue', 'none'].includes(String(command.endingType ?? ''))) issues.push('endingType must be start, stop, discontinue, or none');
      break;
    case 'addChords':
      ensureString(command, 'chords', issues);
      break;
    case 'setHarmonyAt':
      ensureString(command, 'value', issues);
      ensureNumber(command, 'measureNumber', issues, { min: 1 });
      if (command.staffIndex != null) ensureNumber(command, 'staffIndex', issues, { min: 1 });
      ensureNumber(command, 'timestampNum', issues, { min: 0 });
      ensureNumber(command, 'timestampDen', issues, { min: 1 });
      break;
    case 'fillSlashMeasure':
      ensureNumber(command, 'measureNumber', issues, { min: 1 });
      if (command.staffIndex != null) ensureNumber(command, 'staffIndex', issues, { min: 1 });
      if (command.voiceId != null) ensureNumber(command, 'voiceId', issues, { min: 1 });
      if (command.stem != null && command.stem !== 'none') issues.push('stem must be none when provided');
      break;
    case 'duplicateNote':
    case 'addLyric':
    case 'setLyricLine':
    case 'removeLyricLine':
    case 'setNoteStyle':
    case 'setNoteHidden':
    case 'setRestPlace':
    case 'toggleStemDirection':
    case 'setGuitarFret':
    case 'toggleGuitarTechnique':
    case 'changeNotePitch':
    case 'setAccidentalDisplay':
    case 'changeNoteDuration':
    case 'replaceWithRest':
    case 'deleteNote':
    case 'rippleDelete':
    case 'toggleArticulation':
    case 'toggleNoteMark':
    case 'setBeam':
    case 'setArticulationPlacement':
    case 'clearArticulations':
    case 'addDynamic':
    case 'toggleTie':
    case 'setTiePlacement':
    case 'toggleSlur':
    case 'setSlurPlacement':
    case 'transposeChromatic':
      ensureLocator(command, issues);
      if (type === 'changeNotePitch') {
        ensureDrumKey(command, issues);
        ensureString(command, 'step', issues);
        ensureNumber(command, 'octave', issues, { min: 0, max: 9 });
        ensureNumber(command, 'alter', issues, { min: -2, max: 2 });
        if (command.writtenAccidental != null && !isWrittenAccidental(command.writtenAccidental)) {
          issues.push('writtenAccidental must be a supported standard accidental when provided');
        } else if (isWrittenAccidental(command.writtenAccidental) && command.alter !== writtenAccidentalToAlter(command.writtenAccidental)) {
          issues.push('writtenAccidental must match alter');
        }
        if (command.accidentalCautionary != null && typeof command.accidentalCautionary !== 'boolean') {
          issues.push('accidentalCautionary must be a boolean when provided');
        }
        if (command.accidentalEnclosure != null && !['none', 'round', 'square'].includes(String(command.accidentalEnclosure))) {
          issues.push('accidentalEnclosure must be none, round, or square when provided');
        }
        if (!command.writtenAccidental && (command.accidentalCautionary || (command.accidentalEnclosure != null && command.accidentalEnclosure !== 'none'))) {
          issues.push('accidental display metadata requires writtenAccidental');
        }
      } else if (type === 'setAccidentalDisplay') {
        if (typeof command.cautionary !== 'boolean') issues.push('cautionary must be a boolean');
        if (!['none', 'round', 'square'].includes(String(command.enclosure))) {
          issues.push('enclosure must be none, round, or square');
        }
      } else if (type === 'changeNoteDuration' || type === 'replaceWithRest') {
        ensureString(command, 'durationType', issues);
        ensureBoolean(command, 'isDotted', issues);
      }
      if (type === 'setBeam' && !['join', 'break', 'none', 'auto'].includes(String(command.mode))) issues.push('mode must be join, break, none or auto');
      if (type === 'toggleNoteMark' && !isNoteMark(command.mark)) issues.push('mark must be a known ornament, tremolo or arpeggio');
      if (type === 'toggleNoteMark' && command.until != null) {
        const until = command.until as Record<string, unknown>;
        if (command.mark !== 'trill-line') issues.push('until belongs to a trill-line');
        if (typeof until !== 'object' || ![until.measureNumber, until.timestampNum, until.timestampDen].every((value) => typeof value === 'number' && Number.isFinite(value)) || Number(until.timestampDen) <= 0) issues.push('until must name a bar and a time in it');
      }
      if (type === 'toggleArticulation' || type === 'setArticulationPlacement') {
        ensureString(command, 'articulation', issues);
      }
      if ((type === 'toggleArticulation' || type === 'setArticulationPlacement') && command.placement != null && !['above', 'below'].includes(String(command.placement))) {
        issues.push('placement must be above or below');
      }
      if (type === 'addDynamic') {
        ensureString(command, 'dynamic', issues);
        if (command.placement != null && !['above', 'below'].includes(String(command.placement))) {
          issues.push('placement must be above or below');
        }
      }
      if (type === 'setTiePlacement' && !['above', 'below'].includes(String(command.placement))) {
        issues.push('placement must be above or below');
      }
      if (type === 'setNoteStyle') {
        if (command.notehead != null && command.notehead !== 'slash') issues.push('notehead must be slash when provided');
        if (command.stem != null && !['none', 'up', 'down'].includes(String(command.stem))) issues.push('stem must be none, up, or down when provided');
      }
      if (type === 'setRestPlace' && command.place !== null) ensureNumber(command, 'place', issues, { min: -MOST_REST_PLACE, max: MOST_REST_PLACE });
      if (type === 'setGuitarFret') {
        ensureNumber(command, 'string', issues, { min: 1, max: 6 });
        ensureNumber(command, 'fret', issues, { min: 0, max: 24 });
        if (command.tuning != null && typeof command.tuning !== 'string') issues.push('tuning must be a string when provided');
        if (command.techniques != null && (!Array.isArray(command.techniques) || command.techniques.some((entry) => typeof entry !== 'string'))) {
          issues.push('techniques must be a string array when provided');
        }
      }
      if (type === 'toggleGuitarTechnique') {
        ensureString(command, 'technique', issues);
      }
      if (type === 'toggleSlur' && command.stopLocator != null) {
        const stopLocator = ensureRecord(command.stopLocator, 'stopLocator');
        ensureLocator(stopLocator, issues);
      }
      if (type === 'setSlurPlacement') {
        if (!['above', 'below'].includes(String(command.placement))) {
          issues.push('placement must be above or below');
        }
        const stopLocator = ensureRecord(command.stopLocator, 'stopLocator');
        ensureLocator(stopLocator, issues);
      }
      if (type === 'transposeChromatic') ensureNumber(command, 'semitones', issues, { min: -24, max: 24 });
      if (type === 'addLyric' || type === 'setLyricLine' || type === 'removeLyricLine') {
        // A melisma line ends on a note without a syllable: the text may be empty when `extend` is set.
        if (type !== 'removeLyricLine' && !(type === 'setLyricLine' && command.extend != null && command.text === '')) ensureString(command, 'text', issues);
        if (command.extend != null && !['start', 'stop', 'continue'].includes(String(command.extend))) {
          issues.push('extend must be start, stop, or continue');
        }
        if (command.syllabic != null && !['single', 'begin', 'middle', 'end'].includes(String(command.syllabic))) {
          issues.push('syllabic must be single, begin, middle, or end');
        }
        if (type === 'setLyricLine' || type === 'removeLyricLine') ensureNumber(command, 'verseNumber', issues, { min: 1, max: 32 });
      }
      break;
    case 'transposeRangeChromatic':
      ensureRange(command, issues);
      ensureNumber(command, 'semitones', issues, { min: -24, max: 24 });
      break;
    case 'insertNote':
    case 'insertNoteAt':
      ensureDrumKey(command, issues);
      if (command.coreMeasureId != null) ensureString(command, 'coreMeasureId', issues);
      if (command.corePartId != null) ensureString(command, 'corePartId', issues);
      ensureNumber(command, 'measureNumber', issues, { min: 0 });
      ensureNumber(command, 'staffIndex', issues, { min: 1 });
      ensureNumber(command, 'voiceId', issues, { min: 1 });
      ensureNumber(command, type === 'insertNoteAt' ? 'timestampNum' : 'afterTimestampNum', issues, { min: 0 });
      ensureNumber(command, type === 'insertNoteAt' ? 'timestampDen' : 'afterTimestampDen', issues, { min: 1 });
      ensureString(command, 'step', issues);
      ensureNumber(command, 'octave', issues, { min: 0, max: 9 });
      ensureNumber(command, 'alter', issues, { min: -2, max: 2 });
      if (command.writtenAccidental != null && !isWrittenAccidental(command.writtenAccidental)) {
        issues.push('writtenAccidental must be a supported standard accidental when provided');
      } else if (isWrittenAccidental(command.writtenAccidental) && command.alter !== writtenAccidentalToAlter(command.writtenAccidental)) {
        issues.push('writtenAccidental must match alter');
      }
      ensureString(command, 'durationType', issues);
      if (command.guitar != null) {
        const guitar = ensureRecord(command.guitar, 'guitar');
        ensureNumber(guitar, 'string', issues, { min: 1, max: 6 });
        ensureNumber(guitar, 'fret', issues, { min: 0, max: 24 });
        if (guitar.tuning != null && typeof guitar.tuning !== 'string') issues.push('guitar.tuning must be a string when provided');
        if (guitar.techniques != null && (!Array.isArray(guitar.techniques) || guitar.techniques.some((entry) => typeof entry !== 'string'))) {
          issues.push('guitar.techniques must be a string array when provided');
        }
      }
      break;
    case 'insertRest':
    case 'insertRestAt':
      if (command.coreMeasureId != null) ensureString(command, 'coreMeasureId', issues);
      if (command.corePartId != null) ensureString(command, 'corePartId', issues);
      ensureNumber(command, 'measureNumber', issues, { min: 0 });
      ensureNumber(command, 'staffIndex', issues, { min: 1 });
      ensureNumber(command, 'voiceId', issues, { min: 1 });
      ensureNumber(command, type === 'insertRestAt' ? 'timestampNum' : 'afterTimestampNum', issues, { min: 0 });
      ensureNumber(command, type === 'insertRestAt' ? 'timestampDen' : 'afterTimestampDen', issues, { min: 1 });
      ensureString(command, 'durationType', issues);
      break;
    case 'setBarline':
      ensureNumber(command, 'measureNumber', issues, { min: 1 });
      ensureString(command, 'barline', issues);
      if (command.barline !== 'regular' && !barlineKind(String(command.barline))) issues.push('barline must be a known kind of barline');
      if (command.side != null && command.side !== 'left') issues.push('side must be left when it is given');
      break;
    case 'setTimeSignature':
      if (command.beatGroups != null && (!Array.isArray(command.beatGroups)
        || command.beatGroups.length < 1
        || !command.beatGroups.every(group => Number.isInteger(group) && Number(group) > 0)
        || command.beatGroups.reduce((sum: number, group: number) => sum + group, 0) !== command.beats)) {
        issues.push('beatGroups must contain positive integers summing to beats');
      }
      if (command.symbol != null && command.symbol !== (command.beats === 4 && command.beatType === 4 ? 'common' : command.beats === 2 && command.beatType === 2 ? 'cut' : null)) issues.push('symbol must be common for 4/4 or cut for 2/2');
      ensureNumber(command, 'beats', issues, { min: 1, max: 32 });
      ensureNumber(command, 'beatType', issues, { min: 1, max: 32 });
      if (command.measureNumber != null) ensureNumber(command, 'measureNumber', issues, { min: 1 });
      break;
    case 'setClef':
      ensureString(command, 'sign', issues);
      ensureNumber(command, 'line', issues, { min: 1, max: 5 });
      if (command.octaveChange != null) ensureNumber(command, 'octaveChange', issues, { min: -2, max: 2 });
      if (command.measureNumber != null) ensureNumber(command, 'measureNumber', issues, { min: 1 });
      if (command.staffIndex != null) ensureNumber(command, 'staffIndex', issues, { min: 1 });
      if (command.timestampNum != null) ensureNumber(command, 'timestampNum', issues, { min: 0 });
      if (command.timestampNum != null) ensureNumber(command, 'timestampDen', issues, { min: 1 });
      break;
    case 'removeClefChange':
      ensureNumber(command, 'measureNumber', issues, { min: 1 });
      if (command.timestampNum != null) ensureNumber(command, 'timestampNum', issues, { min: 0 });
      if (command.timestampNum != null) ensureNumber(command, 'timestampDen', issues, { min: 1 });
      if (command.staffIndex != null) ensureNumber(command, 'staffIndex', issues, { min: 1 });
      break;
    case 'insertMeasureAfter':
    case 'insertMeasureBefore':
    case 'deleteMeasure':
      ensureNumber(command, 'measureNumber', issues, { min: 1 });
      break;
    case 'addRehearsalMark':
      ensureNumber(command, 'measureNumber', issues, { min: 1 });
      ensureString(command, 'text', issues);
      break;
    case 'addRehearsalMarksEvery':
      ensureNumber(command, 'interval', issues, { min: 1, max: 64 });
      if (command.startMeasureNumber != null) ensureNumber(command, 'startMeasureNumber', issues, { min: 1 });
      if (command.endMeasureNumber != null) ensureNumber(command, 'endMeasureNumber', issues, { min: 1 });
      if (command.style != null && !['letters', 'numbers'].includes(String(command.style))) issues.push('style must be letters or numbers');
      break;
    case 'addWords':
    case 'addExpressionText':
      ensureNumber(command, 'measureNumber', issues, { min: 1 });
      ensureString(command, 'text', issues);
      if (command.placement != null && !['above', 'below'].includes(String(command.placement))) issues.push('placement must be above or below');
      break;
    case 'addAnalysisAnnotation':
      ensureString(command, 'text', issues);
      ensureMeasureSpan(command, issues, { allowSingleMeasure: true });
      if (command.staffIndex != null) ensureNumber(command, 'staffIndex', issues, { min: 1 });
      if (command.analysisType != null && !['schenkerian', 'romanNumeral', 'forteSet', 'chordScale', 'neoRiemannian', 'form', 'motivic', 'other'].includes(String(command.analysisType))) {
        issues.push('analysisType must be a supported analysis label');
      }
      if (command.placement != null && !['above', 'below'].includes(String(command.placement))) issues.push('placement must be above or below');
      break;
    case 'addTechniqueInstruction':
      ensureString(command, 'instrument', issues);
      ensureString(command, 'text', issues);
      ensureMeasureSpan(command, issues);
      if (command.partId != null) ensureString(command, 'partId', issues);
      if (command.staffIndex != null) ensureNumber(command, 'staffIndex', issues, { min: 1 });
      if (command.placement != null && !['above', 'below'].includes(String(command.placement))) issues.push('placement must be above or below');
      break;
    case 'addSyncPoint':
      ensureNumber(command, 'measureNumber', issues, { min: 1 });
      if (command.timestampNum != null) ensureNumber(command, 'timestampNum', issues, { min: 0 });
      if (command.timestampDen != null) ensureNumber(command, 'timestampDen', issues, { min: 1 });
      if ((command.timestampNum == null) !== (command.timestampDen == null)) issues.push('timestampNum and timestampDen must be provided together');
      if (command.timecode != null) ensureString(command, 'timecode', issues);
      ensureString(command, 'label', issues);
      ensureString(command, 'scoringIntent', issues);
      if (command.staffIndex != null) ensureNumber(command, 'staffIndex', issues, { min: 1 });
      if (command.placement != null && !['above', 'below'].includes(String(command.placement))) issues.push('placement must be above or below');
      break;
    case 'addOrchestrationNote':
      ensureString(command, 'instruction', issues);
      ensureMeasureSpan(command, issues);
      if (command.partId != null) ensureString(command, 'partId', issues);
      if (command.partName != null) ensureString(command, 'partName', issues);
      if (command.staffIndex != null) ensureNumber(command, 'staffIndex', issues, { min: 1 });
      if (command.placement != null && !['above', 'below'].includes(String(command.placement))) issues.push('placement must be above or below');
      break;
    case 'removeDirections':
      if (!REMOVABLE_DIRECTION_KINDS.includes(command.kind as RemovableDirectionKind)) issues.push(`kind must be one of ${REMOVABLE_DIRECTION_KINDS.join(', ')}`);
      if (command.startMeasureNumber != null) ensureNumber(command, 'startMeasureNumber', issues, { min: 1 });
      if (command.endMeasureNumber != null) ensureNumber(command, 'endMeasureNumber', issues, { min: 1 });
      break;
    case 'setNotesSilent':
      ensureBoolean(command, 'silent', issues);
      if (command.notehead != null && command.notehead !== 'slash') issues.push('notehead must be slash when provided');
      if (command.startMeasureNumber != null) ensureNumber(command, 'startMeasureNumber', issues, { min: 1 });
      if (command.endMeasureNumber != null) ensureNumber(command, 'endMeasureNumber', issues, { min: 1 });
      if (command.staffIndex != null) ensureNumber(command, 'staffIndex', issues, { min: 1 });
      break;
    case 'removeDirection':
      ensureNumber(command, 'measureNumber', issues, { min: 1 });
      ensureString(command, 'text', issues);
      if (command.staffIndex != null) ensureNumber(command, 'staffIndex', issues, { min: 1 });
      if (command.kind != null) ensureString(command, 'kind', issues);
      if (command.directionId != null) ensureString(command, 'directionId', issues);
      break;
    case 'setDirectionText':
      ensureString(command, 'directionId', issues);
      ensureString(command, 'text', issues);
      ensureNumber(command, 'measureNumber', issues, { min: 1 });
      break;
    case 'moveSpanEnd':
      ensureString(command, 'spanId', issues);
      if (!['wedge', 'octave-shift', 'pedal', 'words', 'slur'].includes(String(command.kind))) issues.push('kind must be wedge, octave-shift, pedal, words or slur');
      if (!['start', 'stop'].includes(String(command.end))) issues.push('end must be start or stop');
      ensureNumber(command, 'measureNumber', issues, { min: 1 });
      ensureNumber(command, 'timestampNum', issues, { min: 0 });
      ensureNumber(command, 'timestampDen', issues, { min: 1 });
      break;
    case 'setSystemBreak':
    case 'setPageBreak':
      ensureNumber(command, 'measureNumber', issues, { min: 1 });
      ensureBoolean(command, 'value', issues);
      break;
    case 'setMeasureLayoutHint':
      ensureNumber(command, 'measureNumber', issues, { min: 1 });
      ensureString(command, 'hint', issues);
      if (!['newSystem', 'newPage', 'staffSpacing', 'collisionPolicy'].includes(String(command.hint))) issues.push('hint must be one of newSystem, newPage, staffSpacing, collisionPolicy');
      if (!['boolean', 'number', 'string'].includes(typeof command.value)) issues.push('value must be a boolean, number, or string');
      if (command.hint === 'collisionPolicy' && !['balanced', 'relaxed', 'open'].includes(String(command.value))) issues.push('collisionPolicy value must be balanced, relaxed, or open');
      if (command.staffIndex != null) ensureNumber(command, 'staffIndex', issues, { min: 1 });
      if (command.partId != null) ensureString(command, 'partId', issues);
      break;
    case 'setPartName':
      ensureString(command, 'partId', issues);
      ensureString(command, 'name', issues);
      break;
    case 'setPartAbbreviation':
      ensureString(command, 'partId', issues);
      ensureString(command, 'abbreviation', issues);
      break;
    case 'setInstrumentName':
      ensureString(command, 'partId', issues);
      ensureString(command, 'instrumentName', issues);
      break;
    case 'setPartTranspose':
      ensureString(command, 'partId', issues);
      ensureNumber(command, 'chromatic', issues, { min: -24, max: 24 });
      if (command.diatonic != null) ensureNumber(command, 'diatonic', issues, { min: -14, max: 14 });
      break;
    case 'setPartSound':
      ensureString(command, 'partId', issues);
      if (command.soundId !== null && !SOUND_CHOICES.some((choice) => choice.id === command.soundId)) issues.push(`soundId must be null or one of ${SOUND_CHOICES.map((choice) => choice.id).join(', ')}`);
      break;
    case 'setPartLayout':
      ensureString(command, 'partId', issues);
      if (!readPartLayout(command.layout)) issues.push('layout must name a page setup or bars');
      break;
    case 'setPageSetup': {
      const problem = command.setup && typeof command.setup === 'object' ? pageSetupProblem(command.setup as PageSetup) : 'setup is missing';
      if (problem) issues.push(problem);
      break;
    }
    case 'arrangeParts': {
      const parts = command.parts;
      if (!Array.isArray(parts) || parts.length === 0 || parts.length > 64) issues.push('parts must name 1 to 64 instruments');
      else if (parts.some((part) => !part || typeof part !== 'object' || (typeof part.partId !== 'string' && typeof part.instrumentId !== 'string'))) issues.push('every part needs a partId or an instrumentId');
      if (command.groups != null && (!Array.isArray(command.groups) || command.groups.some((group) => !group || !Number.isInteger(group.from) || !Number.isInteger(group.to) || !['bracket', 'brace', 'line', 'square'].includes(String(group.symbol))))) issues.push('groups must name a range of parts and a symbol');
      if (command.language != null && !isSupportedLocale(String(command.language))) issues.push('language must be one of the languages of the app');
      break;
    }
    case 'setCapo':
      ensureString(command, 'partId', issues);
      ensureNumber(command, 'fret', issues, { min: 0, max: 12 });
      break;
    case 'spreadStaff':
    case 'joinStaves':
    case 'exchangeVoices':
      ensureNumber(command, 'startMeasureNumber', issues, { min: 0 });
      ensureNumber(command, 'stopMeasureNumber', issues, { min: 0 });
      if (command.type !== 'joinStaves') {
        ensureString(command, 'partId', issues);
        ensureNumber(command, 'staffIndex', issues, { min: 1 });
        const { voices } = command;
        if (command.type === 'exchangeVoices' && !(Array.isArray(voices) && voices.length === 2 && voices[0] !== voices[1] && voices.every((voice) => [1, 2, 3, 4].includes(voice)))) issues.push('voices must name two different voices from 1 to 4');
      } else {
        if (!['voices', 'chords'].includes(String(command.as))) issues.push('as must be voices or chords');
        const { staves } = command;
        if (!Array.isArray(staves) || staves.length < 2 || staves.length > 64 || staves.some((staff) => !staff || typeof staff.partId !== 'string' || !Number.isInteger(staff.staffIndex))) issues.push('staves must name two or more staves by partId and staffIndex');
      }
      break;
    case 'setNoteColor':
      if (!Array.isArray(command.eventIds) || !command.eventIds.length || command.eventIds.some((id) => typeof id !== 'string')) issues.push('eventIds must name one or more notes');
      if (command.color !== null && !(typeof command.color === 'string' && /^#[0-9a-f]{6}$/i.test(command.color))) issues.push('color must be #RRGGBB, or null for black');
      break;
    case 'setTupletStyle':
      if (!Array.isArray(command.eventIds) || !command.eventIds.length || command.eventIds.some((id) => typeof id !== 'string')) issues.push('eventIds must name one or more notes');
      if (command.bracket != null && typeof command.bracket !== 'boolean') issues.push('bracket must be true, false, or null for automatic');
      if (command.showNumber != null && !['actual', 'both', 'none'].includes(String(command.showNumber))) issues.push('showNumber must be actual, both, or none');
      if (command.bracket === undefined && command.showNumber == null) issues.push('name bracket or showNumber');
      break;
    case 'moveToStaff':
      if (!Array.isArray(command.eventIds) || !command.eventIds.length || command.eventIds.some((id) => typeof id !== 'string')) issues.push('eventIds must name one or more notes');
      if (command.direction !== 1 && command.direction !== -1) issues.push('direction must be 1 (the staff below) or -1 (the staff above)');
      break;
    case 'setTabTuning': {
      ensureString(command, 'partId', issues);
      const strings = command.strings;
      if (!Array.isArray(strings) || strings.length < 3 || strings.length > 12 || strings.some((midi) => !Number.isInteger(midi) || midi < 0 || midi > 127)) {
        issues.push('strings must hold 3 to 12 MIDI keys.');
      }
      break;
    }
    case 'fitRangeOctaves':
      ensureNumber(command, 'minMidi', issues, { min: 0, max: 127 });
      ensureNumber(command, 'maxMidi', issues, { min: 0, max: 127 });
      if (command.staffIndex != null) ensureNumber(command, 'staffIndex', issues, { min: 1 });
      if (command.voiceId != null) ensureNumber(command, 'voiceId', issues, { min: 1 });
      if (command.startMeasureNumber != null) ensureNumber(command, 'startMeasureNumber', issues, { min: 1 });
      if (command.endMeasureNumber != null) ensureNumber(command, 'endMeasureNumber', issues, { min: 1 });
      break;
    case 'fitPartToInstrument':
      if (!['voice', 'flute', 'violin', 'clarinet-bb', 'trumpet-bb', 'alto-sax-eb', 'cello'].includes(String(command.instrument ?? ''))) {
        issues.push('instrument must be voice, flute, violin, clarinet-bb, trumpet-bb, alto-sax-eb, or cello');
      }
      if (command.partId != null) ensureString(command, 'partId', issues);
      break;
    case 'applyPracticeProfile':
      if (!['rehearsal', 'roomy', 'compact'].includes(String(command.profile ?? ''))) issues.push('profile must be rehearsal, roomy, or compact');
      if (command.startMeasureNumber != null) ensureNumber(command, 'startMeasureNumber', issues, { min: 1 });
      if (command.endMeasureNumber != null) ensureNumber(command, 'endMeasureNumber', issues, { min: 1 });
      break;
    case 'editTupletUnit':
      ensureLocator(command, issues);
      if (!['pitch', 'chord', 'rest'].includes(String(command.action))) issues.push('Invalid tuplet edit');
      if (!['C','D','E','F','G','A','B'].includes(String(command.step))) issues.push('Invalid tuplet pitch');
      ensureNumber(command, 'alter', issues, { min: -2, max: 2 });
      ensureNumber(command, 'octave', issues, { min: 0, max: 9 });
      break;
    case 'moveGraceNote':
      ensureLocator(command, issues);
      if (!['earlier', 'later'].includes(String(command.direction))) issues.push('Invalid grace order');
      break;
    case 'setRhythmSpelling':
      ensureLocator(command, issues);
      ensureBoolean(command, 'literal', issues);
      break;
    case 'setConcertPitch':
      ensureBoolean(command, 'enabled', issues);
      break;
    case 'setAccidentalPolicy':
      if (!['none', 'barline', 'always'].includes(String(command.policy))) issues.push('Invalid accidental policy');
      break;
    case 'replaceMidiPassage':
      ensureLocator(command, issues);
      ensureString(command, 'takeId', issues);
      ensureNumber(command, 'lengthTicks', issues, { min: 1, max: 65536 });
      if (![1,2,4,8].includes(Number(command.ticksPerQuarter))) issues.push('Invalid recording grid');
      if (!Array.isArray(command.notes) || command.notes.length < 1 || command.notes.length > 10000
        || !command.notes.every(n => n && Number.isInteger(n.midi) && n.midi >= 0 && n.midi <= 127 && Number.isInteger(n.startTick) && n.startTick >= 0 && Number.isInteger(n.durationTicks) && n.durationTicks > 0 && n.startTick + n.durationTicks <= Number(command.lengthTicks))) issues.push('Invalid recorded note sequence');
      break;
    case 'editRhythm':
      ensureLocator(command, issues);
      ensureNumber(command, 'endMeasureNumber', issues, { min: 1 });
      if (!['insert', 'delete', 'resize'].includes(String(command.operation))) issues.push('Invalid rhythm operation');
      if (!['voice', 'instrument', 'score'].includes(String(command.scope))) issues.push('Invalid rhythm scope');
      if (!['whole', 'half', 'quarter', 'eighth', '16th', '32nd', '64th', '128th'].includes(String(command.durationType))) issues.push('Invalid rhythm duration');
      break;
    case 'addTuplet':
      ensureNumber(command, 'measureNumber', issues, { min: 0 });
      ensureNumber(command, 'staffIndex', issues, { min: 1 });
      ensureNumber(command, 'voiceId', issues, { min: 1 });
      ensureNumber(command, 'startTimestampNum', issues, { min: 0 });
      ensureNumber(command, 'startTimestampDen', issues, { min: 1 });
      ensureNumber(command, 'stopTimestampNum', issues, { min: 0 });
      ensureNumber(command, 'stopTimestampDen', issues, { min: 1 });
      ensureNumber(command, 'actualNotes', issues, { min: 2, max: 32 });
      ensureNumber(command, 'normalNotes', issues, { min: 1, max: 32 });
      if (command.coreEntityId != null) ensureString(command, 'coreEntityId', issues);
      if (command.coreMeasureId != null) ensureString(command, 'coreMeasureId', issues);
      if (command.corePartId != null) ensureString(command, 'corePartId', issues);
      if (command.showNumber != null && !['actual', 'both', 'none'].includes(String(command.showNumber))) {
        issues.push('showNumber must be actual, both, or none');
      }
      break;
    case 'addGraceNote':
    case 'removeGraceNote':
    case 'addFingering':
    case 'addOrnament':
      ensureLocator(command, issues);
      if (type === 'addFingering' && typeof command.fingering !== 'string') issues.push('fingering must be a string');
      if (type === 'addOrnament' && !['trill-mark', 'mordent', 'inverted-mordent', 'turn'].includes(String(command.ornament ?? ''))) {
        issues.push('ornament must be trill-mark, mordent, inverted-mordent, or turn');
      }
      break;
    case 'addWedge':
      if (!['crescendo', 'diminuendo'].includes(String(command.kind ?? ''))) issues.push('kind must be crescendo or diminuendo');
      ensureNumber(command, 'staffIndex', issues, { min: 1 });
      ensureNumber(command, 'startMeasureNumber', issues, { min: 0 });
      ensureNumber(command, 'startTimestampNum', issues, { min: 0 });
      ensureNumber(command, 'startTimestampDen', issues, { min: 1 });
      ensureNumber(command, 'stopMeasureNumber', issues, { min: 1 });
      ensureNumber(command, 'stopTimestampNum', issues, { min: 0 });
      ensureNumber(command, 'stopTimestampDen', issues, { min: 1 });
      if (command.placement != null && !['above', 'below'].includes(String(command.placement))) issues.push('placement must be above or below');
      break;
    case 'addTextLine':
      ensureString(command, 'text', issues);
      if (command.placement != null && !['above', 'below'].includes(String(command.placement))) issues.push('placement must be above or below');
    // falls through
    case 'addPedalSpan':
      ensureNumber(command, 'staffIndex', issues, { min: 1 });
      ensureNumber(command, 'startMeasureNumber', issues, { min: 0 });
      ensureNumber(command, 'startTimestampNum', issues, { min: 0 });
      ensureNumber(command, 'startTimestampDen', issues, { min: 1 });
      ensureNumber(command, 'stopMeasureNumber', issues, { min: 1 });
      ensureNumber(command, 'stopTimestampNum', issues, { min: 0 });
      ensureNumber(command, 'stopTimestampDen', issues, { min: 1 });
      break;
    case 'addOttava':
      if (!['8va', '8vb', '15ma', '15mb'].includes(String(command.kind ?? ''))) issues.push('kind must be 8va, 8vb, 15ma or 15mb');
      ensureNumber(command, 'staffIndex', issues, { min: 1 });
      ensureNumber(command, 'startMeasureNumber', issues, { min: 0 });
      ensureNumber(command, 'startTimestampNum', issues, { min: 0 });
      ensureNumber(command, 'startTimestampDen', issues, { min: 1 });
      ensureNumber(command, 'stopMeasureNumber', issues, { min: 1 });
      ensureNumber(command, 'stopTimestampNum', issues, { min: 0 });
      ensureNumber(command, 'stopTimestampDen', issues, { min: 1 });
      if (command.placement != null && !['above', 'below'].includes(String(command.placement))) issues.push('placement must be above or below');
      break;
    case 'pasteContent':
      ensureString(command, 'targetPartId', issues);
      ensureNumber(command, 'targetStaffIndex', issues, { min: 1 });
      ensureClipboardTargetOffset(command.targetOffset, issues);
      ensureClipboardData(command.clipboardData, issues);
      if (!['insert', 'overwrite'].includes(String(command.mode ?? ''))) issues.push('mode must be insert or overwrite');
      break;
    case 'addFermata':
    case 'removeFermata':
      ensureLocator(command, issues);
      if (command.type === 'addFermata' && command.placement != null && !['above', 'below'].includes(String(command.placement))) {
        issues.push('placement must be above or below');
      }
      break;
    case 'addTremolo':
      ensureLocator(command, issues);
      if (![1, 2, 3].includes(command.lines as number)) issues.push('lines must be 1, 2, or 3');
      if (!['single', 'start', 'stop'].includes(String(command.tremoloType ?? ''))) issues.push('tremoloType must be single, start, or stop');
      break;
    case 'addGlissando':
      if (command.lineType != null && !['solid', 'dashed', 'dotted', 'wavy'].includes(String(command.lineType))) issues.push('lineType must be solid, dashed, dotted, or wavy');
      ensureLocator(command.start as Record<string, unknown>, issues);
      ensureLocator(command.stop as Record<string, unknown>, issues);
      break;
    case 'addArpeggio':
      ensureLocator(command, issues);
      if (command.direction != null && !['up', 'down'].includes(String(command.direction))) issues.push('direction must be up or down');
      break;
    case 'addSegno':
    case 'addCoda':
      ensureNumber(command, 'measureNumber', issues, { min: 1 });
      if (command.placement != null && !['above', 'below'].includes(String(command.placement))) issues.push('placement must be above or below');
      break;
    case 'addDacapo':
    case 'addDalsegno':
    case 'addFine':
    case 'addToCoda':
      ensureNumber(command, 'measureNumber', issues, { min: 1 });
      break;
    case 'setMeasureRepeat':
      ensureNumber(command, 'measureNumber', issues, { min: 1 });
      if (![0, 1, 2, 4].includes(command.repeatCount as number)) issues.push('repeatCount must be 1, 2 or 4, or 0 to take the sign away');
      if (command.endMeasureNumber != null) ensureNumber(command, 'endMeasureNumber', issues, { min: Number(command.measureNumber) || 1 });
      break;
    case 'addTempoText':
      if (command.equals != null && !(Array.isArray(command.equals) && command.equals.length === 2 && command.equals.every((note) => note && ['whole', 'half', 'quarter', 'eighth', '16th'].includes(note.unit) && [0, 1, 2].includes(note.dots)))) issues.push('equals must hold two note values, each {unit, dots}');
      ensureString(command, 'text', issues);
      ensureNumber(command, 'measureNumber', issues, { min: 1 });
      if (command.beatUnit != null && !['whole', 'half', 'quarter', 'eighth', '16th'].includes(String(command.beatUnit))) issues.push('beatUnit must be a note value from whole to 16th');
      if (command.beatUnitDots != null) ensureNumber(command, 'beatUnitDots', issues, { min: 0, max: 2 });
      if (command.timestampNum != null) ensureNumber(command, 'timestampNum', issues, { min: 0 });
      if (command.timestampDen != null) ensureNumber(command, 'timestampDen', issues, { min: 1 });
      break;
    case 'setSwing':
      ensureNumber(command, 'ratio', issues, { min: 0.5, max: 0.75 });
      break;
    case 'setInstrumentChange':
      ensureNumber(command, 'measureNumber', issues, { min: 1 });
      ensureString(command, 'instrumentName', issues);
      break;
    case 'setCueNote':
      ensureLocator(command, issues);
      break;
    case 'setMultiMeasureRest':
      ensureNumber(command, 'measureNumber', issues, { min: 1 });
      ensureBoolean(command, 'enabled', issues);
      break;
    case 'addGuitarBend':
      ensureLocator(command, issues);
      ensureNumber(command, 'bendSemitones', issues, { min: 1, max: 12 });
      break;
    case 'addGuitarTap':
      ensureLocator(command, issues);
      break;
    default:
      issues.push(`Unsupported command type: ${type}`);
  }

  if (issues.length) {
    throw new CommandValidationError(`Invalid command: ${type || 'unknown'}`, issues);
  }

  return {
    ...(command as unknown as ScoreCommand),
    schemaVersion: 1,
    category: getCategory(type),
    target: getTarget(command),
    payload: getPayload(command),
  };
}

export function normalizeScoreCommands(input: unknown[]): ValidatedScoreCommand[] {
  if (!Array.isArray(input)) {
    throw new CommandValidationError('Invalid commands payload', ['commands must be an array']);
  }
  return input.filter(Boolean).map(normalizeScoreCommand);
}
