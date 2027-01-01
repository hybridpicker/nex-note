import { copyDocument } from '@/src/score-core/copy-document';
import { tupletsOfNotes } from '@/src/score-core/query/tuplets-of-notes';
import { settleSpanNumbers } from '@/src/score-core/span-numbers';
import { finishDrumNotes, neighbouringDrum } from '@/src/score-core/drums';
import { canonicalChordSymbol, chordSymbolProblem, harmonyRootName, NO_CHORD_PATTERN, parseHarmonyRoot, splitHarmonyBass } from '@/src/musicxml-adapter/chord-symbol';
import { forgetCapoOf } from '../capo';
import { continuedXml, continues } from '../continued-note';
import { bringRestsHome, homeStaffOf, moveToStaff, settleCrossedLanes, visitedBars } from '../cross-staff';
import { drumStaffAt } from '../drums';
import { transposeByInterval } from '../transpose-interval';
import { joinMeasures, splitMeasure, type SplitHelpers } from '../split-measure';
import { exchangeVoices, joinStaves, spreadStaff, type SpreadHelpers } from '../spread-staves';
import { clefInForce, isSameClef, setClefInsideBar } from '@/src/score-core/clefs';
import { dashesOf, isLine, isLineEnd, lineStop, moveSpanEndIn } from '@/src/score-core/span-ends';
import { isTabStaff, notationToTabPitch, tabToNotationPitch } from '@/src/score-core/guitar-octave';
import { chordSymbol, setConcertPitch } from '@/src/score-core/concert-pitch';
import { concertKey, keyInBar, respellingSteps, writtenKey } from '@/src/score-core/part-key';
import { readPartLayout } from '@/src/layout/part-layout';
import { barlineKind } from '@/src/score-core/barlines';
import { settleMeasureRepeats } from '@/src/score-core/measure-repeat';
import { arrangeParts, isForTheSystem, isSilentTempo } from '@/src/score-core/part-arrangement';
import { tuningForPart, tuningOfPart } from '@/src/score-core/tab-tuning';
import { ARTICULATION_MARKS, PLAYING_MARKS, type NoteMark } from '@/lib/note-marks';
import { eventIdsOfDocument, type EventIds } from '@/src/score-core/event-ids';
import { editBeam, rebuildBeams } from '@/src/score-core/beaming';
import { midiNoteToPitch } from '@/src/score-input/midi-input';
import { shownBar } from '@/src/score-core/bar-numbers';
import { describeDirection, metricModulation, openingTempo, tempoBefore, tempoOf } from '@/src/score-core/model/direction-source';
import { resolvePartInstrumentId, soundChoiceOf } from '@/lib/midi-instruments';
import { noteTypeToDivisions } from '@/lib/note-editor';
import { buildEffectiveMeasureTimingsFromStaff, getEffectiveMeasureTimingFromStaff, type EffectiveTimeSignature } from '@/src/score-core/measure-timing';
import { buildNotatableDurations, decomposeDurationDivisions, describeDuration, describeDurationStrict, isRepresentableDuration } from '@/src/score-core/duration-utils';
import type { DirectionNode, MeasureAttributes, MeasureNode, PartNode, StaffNode, ScoreDocumentModel, ScoreIndex, TimedEvent, VoiceNode } from '@/src/score-core/model/types';
import {
  chooseDistinctGuitarFingeringsForPitches,
  chooseGuitarFingeringForPitch,
  fretForMidiOnString,
  pitchToMidi,
  resolveGuitarFretPitch,
} from '@/src/score-input/guitar-fretboard';
import { timestampsEqual } from '@/src/shared/music/timestamp-match';
import type { ClipboardAbsoluteEvent, ClipboardTargetOffset, ClipboardTimedDirection, ScoreClipboardPayload } from '@/src/shared/schemas/clipboard';
import { partTransposition, transpositionIn, transposePitchByInterval } from '@/src/score-core/query/clipboard';
import { inputVoiceOf, storedVoiceFor } from '@/src/score-input/voice-mapping';
import { decomposeRestSpanDivisions, isRestSpelledForMeter, restChunksForMeter } from '@/src/score-core/rest-spelling';
import type { ValidatedScoreCommand } from '@/src/shared/schemas/score-command';
import { applyRhythmSpellingToDocument, type RhythmSpellingTarget } from '@/src/layout/rhythm-speller';

const CORE_SUPPORTED_COMMANDS = new Set([
  'setTitle',
  'setSubtitle',
  'setComposer',
  'setArranger',
  'setLyricist',
  'setCopyright',
  'setKey',
  'transposeDocumentChromatic',
  'transposeByInterval',
  'splitMeasure',
  'joinMeasures',
  'setTimeSignature',
  'setClef',
  'removeClefChange',
  'setPartName',
  'setPartAbbreviation',
  'setInstrumentName',
  'setPartTranspose',
  'setPartSound',
  'setTabTuning',
  'arrangeParts',
  'setCapo',
  'spreadStaff',
  'joinStaves',
  'exchangeVoices',
  'moveToStaff',
  'setPageSetup',
  'setConcertPitch',
  'setPartLayout',
  'fitRangeOctaves',
  'fitPartToInstrument',
  'applyPracticeProfile',
  'insertMeasureAfter',
  'insertMeasureBefore',
  'deleteMeasure',
  'changeNotePitch',
  'setAccidentalDisplay',
  'changeNoteDuration',
  'replaceWithRest',
  'deleteNote',
  'deleteRange',
  'clearMeasureVoice',
  'replaceMidiPassage',
  'editRhythm',
  'editTupletUnit',
  'rippleDelete',
  'rippleDeleteRange',
  'insertNote',
  'insertNoteAt',
  'insertRest',
  'insertRestAt',
  'setNoteStyle',
  'setNotesSilent',
  'toggleStemDirection',
  'setNoteHidden',
  'setRestPlace',
  'setNoteColor',
  'setTupletStyle',
  'setGuitarFret',
  'toggleGuitarTechnique',
  'fillSlashMeasure',
  'transposeChromatic',
  'transposeRangeChromatic',
  'toggleArticulation',
  'setArticulationPlacement',
  'clearArticulations',
  'clearRangeArticulations',
  'toggleTie',
  'setTiePlacement',
  'toggleSlur',
  'setSlurPlacement',
  'addDynamic',
  'setBarline',
  'addLyric',
  'removeLyricLine',
  'removeDirection',
  'removeDirections',
  'removeArticulations',
  'setTempo',
  'addStartRepeat',
  'addEndRepeat',
  'addVolta2',
  'setEnding',
  'addChords',
  'setHarmonyAt',
  'addRehearsalMark',
  'addRehearsalMarksEvery',
  'addWords',
  'addExpressionText',
  'addAnalysisAnnotation',
  'addTechniqueInstruction',
  'addSyncPoint',
  'addOrchestrationNote',
  'setSystemBreak',
  'setPageBreak',
  'setMeasureLayoutHint',
  'setLyricLine',
  'duplicateNote',
  'addTuplet',
  'setAccidentalPolicy',
  'setRhythmSpelling',
  'moveGraceNote',
  'addGraceNote',
  'removeGraceNote',
  'addFingering',
  'addOrnament',
  'addWedge',
  'moveSpanEnd',
  'setDirectionText',
  'addPedalSpan',
  'addTextLine',
  'addOttava',
  'pasteContent',
  'addFermata',
  'removeFermata',
  'addTremolo',
  'toggleNoteMark',
  'setBeam',
  'addGlissando',
  'addArpeggio',
  'addSegno',
  'addCoda',
  'addDacapo',
  'addDalsegno',
  'addFine',
  'addToCoda',
  'setMeasureRepeat',
  'addTempoText',
  'setSwing',
  'setInstrumentChange',
  'setCueNote',
  'setMultiMeasureRest',
  'addGuitarBend',
  'addGuitarTap',
]);

const RHYTHM_SPELLING_COMMANDS = new Set<ValidatedScoreCommand['type']>([
  'changeNoteDuration',
  'insertNote',
  'insertNoteAt',
  'insertRest',
  'insertRestAt',
]);

const STEP_ORDER = ['C', 'D', 'E', 'F', 'G', 'A', 'B'] as const;

function diatonicPitchIndex(step: string, octave: number): number {
  const idx = STEP_ORDER.indexOf(step.toUpperCase() as typeof STEP_ORDER[number]);
  return octave * 7 + (idx >= 0 ? idx : 0);
}

function clefMiddleLineDiatonicIndex(sign: string | undefined, line: number | undefined) {
  const normalizedSign = sign === 'F' || sign === 'C' || sign === 'G' ? sign : 'G';
  const anchor = normalizedSign === 'F'
    ? { step: 'F', octave: 3, defaultLine: 4 }
    : normalizedSign === 'C'
      ? { step: 'C', octave: 4, defaultLine: 3 }
      : { step: 'G', octave: 4, defaultLine: 2 };
  const clefLine = Number.isFinite(line) && line! >= 1 && line! <= 5 ? line! : anchor.defaultLine;
  const anchorIndex = diatonicPitchIndex(anchor.step, anchor.octave);
  return anchorIndex + 2 * (3 - clefLine);
}

function resolveMeasureClef(document: ScoreDocumentModel, event: TimedEvent) {
  const { measureNumber, staffIndex } = event;
  // The part the note is in: the staves of every part are counted from 1.
  const own = document.score.parts.filter((part) => part.staves.some((staff) => staff.staffIndex === staffIndex && staff.measures.some((measure) => (
    measure.measureNumber === measureNumber && measure.voices.some((voice) => voice.events.includes(event))
  ))));
  for (const part of own.length > 0 ? own : document.score.parts) {
    const staff = part.staves.find((entry) => entry.staffIndex === staffIndex);
    if (!staff) continue;
    const clef = clefInForce(staff, measureNumber, event);
    if (clef) return clef;
  }
  return { staffIndex, sign: 'G', line: 2, octaveChange: 0 };
}

function defaultStemDirection(document: ScoreDocumentModel, event: TimedEvent): 'up' | 'down' {
  if (event.kind !== 'note') return 'up';
  const clef = resolveMeasureClef(document, event);
  const middleLine = clefMiddleLineDiatonicIndex(clef.sign, clef.line) + 7 * (clef.octaveChange ?? 0);
  const pitch = diatonicPitchIndex(event.pitch.step, event.pitch.octave);
  return pitch < middleLine ? 'up' : 'down';
}

function setEventArticulationPlacement(
  event: TimedEvent,
  articulation: string,
  placement?: 'above' | 'below',
) {
  const nextPlacements = { ...(event.articulationPlacements ?? {}) };
  if (placement) nextPlacements[articulation] = placement;
  else delete nextPlacements[articulation];
  event.articulationPlacements = Object.keys(nextPlacements).length > 0 ? nextPlacements : undefined;
}

function clearEventArticulationPlacement(event: TimedEvent, articulation: string) {
  if (!event.articulationPlacements?.[articulation]) return;
  setEventArticulationPlacement(event, articulation, undefined);
}

function clearEventArticulations(document: ScoreDocumentModel, event: TimedEvent) {
  event.articulations = [];
  event.articulationPlacements = undefined;
  document.fermataEventIds.delete(event.id);
}

export function supportsCoreExecution(command: ValidatedScoreCommand) {
  return CORE_SUPPORTED_COMMANDS.has(command.type);
}

export type SelectionRemap = Record<string, string>;

export interface CoreCommandExecutionResult {
  coreDocument: ScoreDocumentModel;
  selectionRemap: SelectionRemap;
  diagnostics: Array<{ level: 'info' | 'warning' | 'error'; code: string; message: string }>;
}

function applyToMatchingMeasures(
  document: ScoreDocumentModel,
  measureNumber: number,
  callback: (args: { partIndex: number; staffIndex: number; measureIndex: number }) => void,
) {
  document.score.parts.forEach((part, partIndex) => {
    part.staves.forEach((staff, staffIndex) => {
      const measureIndex = staff.measures.findIndex((measure) => measure.measureNumber === measureNumber);
      if (measureIndex >= 0) callback({ partIndex, staffIndex, measureIndex });
    });
  });
}

function ensureMeasureAttributes(document: ScoreDocumentModel, partIndex: number, staffIndex: number, measureIndex: number) {
  const measure = document.score.parts[partIndex].staves[staffIndex].measures[measureIndex];
  if (measure.attributes.length === 0) {
    measure.attributes.push({
      id: `attr:${measure.id}:0`,
      clefs: [],
    });
  }
  return measure.attributes[0];
}


function rebuildScoreIndex(document: ScoreDocumentModel): ScoreIndex {
  const measureIds: Record<number, string[]> = {};
  const voiceIds: Record<string, string> = {};
  const eventIds: Record<string, string> = {};

  document.score.parts.forEach((part) => {
    part.staves.forEach((staff) => {
      staff.measures.forEach((measure) => {
        measureIds[measure.measureNumber] = [...(measureIds[measure.measureNumber] ?? []), measure.id];
        measure.voices.forEach((voice) => {
          voiceIds[`${measure.measureNumber}:${staff.staffIndex}:${voice.voiceId}`] = voice.id;
          voice.events.forEach((event) => {
            eventIds[`${measure.measureNumber}:${staff.staffIndex}:${voice.voiceId}:${event.timestampNum}/${event.timestampDen}`] = event.id;
          });
        });
      });
    });
  });

  return { measureIds, voiceIds, eventIds };
}


function cloneMeasureForInsertion(
  sourceMeasure: ScoreDocumentModel['score']['parts'][number]['staves'][number]['measures'][number],
  nextMeasureNumber: number,
  /** Ids already used in the staff: a bar id must be unique (timing and selection look bars up by id). */
  takenMeasureIds: ReadonlySet<string> = new Set(),
): ScoreDocumentModel['score']['parts'][number]['staves'][number]['measures'][number] {
  const baseId = `${sourceMeasure.id}:insert:${nextMeasureNumber}`;
  let id = baseId;
  for (let suffix = 2; takenMeasureIds.has(id); suffix += 1) id = `${baseId}:${suffix}`;
  return {
    ...copyDocument(sourceMeasure),
    id,
    measureNumber: nextMeasureNumber,
    sourceMeasureNumber: null,
    implicit: undefined,
    directions: [],
    voices: sourceMeasure.voices.map((voice) => ({
      ...copyDocument(voice),
      id: `${voice.id}:insert:${nextMeasureNumber}`,
      events: [],
    })),
    // A new bar is plain: repeats, endings, special barlines, breaks and measure repeats stay on
    // the source bar.
    leftBarline: undefined,
    rightBarline: undefined,
    leftEnding: undefined,
    rightEnding: undefined,
    print: undefined,
    measureRepeat: undefined,
    multiMeasureRest: undefined,
    attributes: sourceMeasure.attributes.map((attribute, index) => ({
      ...copyDocument(attribute),
      id: `${sourceMeasure.id}:attr:${nextMeasureNumber}:${index}`,
    })),
  };
}

/**
 * What a deleted bar says about divisions, key, time signature and clefs goes to the bar after it,
 * unless that bar says so itself: the music that follows keeps the state it was written in (K8).
 */
/** A line that reaches over a bar that goes keeps its end in the bar before, or its start in the bar behind. */
function keepLinesOfRemovedBar(staff: StaffNode, index: number) {
  const removed = staff.measures[index]!;
  const lines = removed.directions.filter(isLine);
  const nameOf = (direction: DirectionNode) => `${direction.kind}:${direction.number ?? 1}`;
  const before = staff.measures[index - 1];
  const behind = staff.measures[index + 1];
  const open = new Map<string, DirectionNode>();
  const ends: DirectionNode[] = [];
  for (const line of lines) {
    if (!isLineEnd(line)) open.set(nameOf(line), line);
    else if (!open.delete(nameOf(line))) ends.push(line);
  }
  if (before && ends.length) {
    const timing = resolveMeasureTiming(staff, before);
    before.directions.push(...ends.map((line) => ({ ...line, measureNumber: before.measureNumber, timestampNum: timing.durationDivisions, timestampDen: Math.max(timing.divisions * 4, 1) })));
  }
  if (behind && open.size) {
    // The words of a line stand in front of it and go along.
    const starts = removed.directions.filter((direction) => [...open.values()].some((line) => direction === line || (line.kind === 'dashes' && dashesOf(removed, direction) === line)));
    behind.directions.unshift(...starts.map((line) => ({ ...line, measureNumber: behind.measureNumber, timestampNum: 0, timestampDen: line.timestampDen ?? 1 })));
  }
}

/** An ending or a repeat that begins or ends with a bar that goes, begins or ends with its neighbour, unless the bar was all of it. */
function keepRepeatsOfRemovedBar(staff: StaffNode, index: number) {
  const removed = staff.measures[index]!;
  const before = staff.measures[index - 1];
  const behind = staff.measures[index + 1];
  if (removed.leftEnding && !removed.rightEnding && behind) behind.leftEnding ??= removed.leftEnding;
  if (removed.rightEnding && !removed.leftEnding && before) before.rightEnding ??= removed.rightEnding;
  const begins = removed.leftBarline === 'repeat-start';
  const ends = removed.rightBarline === 'repeat-end';
  if (begins && !ends && behind) behind.leftBarline = 'repeat-start';
  if (ends && !begins && before) before.rightBarline = 'repeat-end';
}

/** The tempo a score begins with holds for the bar that is the first one now, unless that names its own. */
function carryOpeningTempo(document: ScoreDocumentModel, removed: MeasureNode, following: MeasureNode) {
  const opens = (direction: DirectionNode) => !direction.timestampNum && tempoOf(direction) !== null;
  const own = document.score.parts.some((part) => part.staves.some((staff) => staff.measures.some((measure) => measure.measureNumber === following.measureNumber && measure.directions.some(opens))));
  if (!own) following.directions.unshift(...removed.directions.filter(opens).map((direction) => ({ ...direction, measureNumber: following.measureNumber })));
}

/** A new first bar is played at the tempo the score began with; a mark on the page stays over its music. */
function startAtTempo(document: ScoreDocumentModel, tempo: number) {
  const [first, second] = document.score.parts[0]?.staves[0]?.measures ?? [];
  if (!first || !second) return;
  for (const part of document.score.parts) for (const staff of part.staves) {
    const old = staff.measures[1];
    if (old) old.directions = old.directions.filter((direction) => direction.kind === 'metronome' || direction.timestampNum || tempoOf(direction) === null);
  }
  const direction: DirectionNode = { id: `direction:opening-tempo:${newIdPart()}`, kind: 'other', measureNumber: first.measureNumber, staffIndex: 1, timestampNum: 0, timestampDen: 1 };
  first.directions.unshift({ ...direction, source: { xml: `<direction placement="above"><direction-type><other-direction print-object="no"/></direction-type><staff>1</staff><sound tempo="${tempo}"/></direction>`, says: describeDirection(direction) } });
}

function carryAttributesToFollowingBar(
  removed: ScoreDocumentModel['score']['parts'][number]['staves'][number]['measures'][number],
  following: ScoreDocumentModel['score']['parts'][number]['staves'][number]['measures'][number],
) {
  if (!removed.attributes.length && !removed.clefChanges) return;
  const carried: MeasureAttributes = { id: `${following.id}:attr:carried`, clefs: [] };
  const own = following.attributes;
  for (const entry of removed.attributes) {
    if (entry.divisions != null) carried.divisions = entry.divisions;
    if (entry.keyFifths != null) { carried.keyFifths = entry.keyFifths; carried.keyMode = entry.keyMode; }
    if (entry.time) carried.time = copyDocument(entry.time);
    for (const clef of entry.clefs) {
      carried.clefs = carried.clefs.filter((candidate) => candidate.staffIndex !== clef.staffIndex).concat(copyDocument(clef));
    }
  }
  for (const { timestampNum: _num, timestampDen: _den, ...clef } of removed.clefChanges ?? []) {
    carried.clefs = carried.clefs.filter((candidate) => candidate.staffIndex !== clef.staffIndex).concat(clef);
  }
  if (own.some((entry) => entry.divisions != null)) delete carried.divisions;
  if (own.some((entry) => entry.keyFifths != null)) delete carried.keyFifths;
  if (own.some((entry) => entry.time)) delete carried.time;
  carried.clefs = carried.clefs.filter((clef) => !own.some((entry) => entry.clefs.some((candidate) => candidate.staffIndex === clef.staffIndex)));
  if (carried.divisions == null && carried.keyFifths == null && !carried.time && !carried.clefs.length) return;
  const first = own[0];
  if (!first) {
    following.attributes = [carried];
    return;
  }
  // One attributes block at the start of the bar: readers of `attributes[0]` (divisions)
  // see the bar's own values and the carried ones together.
  following.attributes = [{
    ...first,
    ...(carried.divisions != null ? { divisions: carried.divisions } : {}),
    ...(carried.keyFifths != null ? { keyFifths: carried.keyFifths, keyMode: carried.keyMode } : {}),
    ...(carried.time ? { time: carried.time } : {}),
    clefs: [...carried.clefs, ...first.clefs],
  }, ...own.slice(1)];
}

/** The breaks of the parts are kept by bar number and go with their bars; null for a bar that is gone. */
function movePartBreaks(document: ScoreDocumentModel, barOf: (measureNumber: number) => number | null) {
  if (!document.partLayouts) return;
  const moved = (bars: number[] | undefined) => bars && [...new Set(bars.map(barOf).filter((bar) => bar !== null))].sort((left, right) => left - right);
  document.partLayouts = Object.fromEntries(Object.entries(document.partLayouts).map(([partId, layout]) => [partId, {
    ...layout,
    ...(layout.systemBreaks ? { systemBreaks: moved(layout.systemBreaks) } : {}),
    ...(layout.pageBreaks ? { pageBreaks: moved(layout.pageBreaks) } : {}),
  }]));
}

/** Layout hints are keyed by measure number; shift those after an inserted or deleted bar. */
function shiftLayoutHintsAfterMeasure(document: ScoreDocumentModel, measureNumber: number, delta: 1 | -1) {
  movePartBreaks(document, (bar) => (delta === -1 && bar === measureNumber ? null : bar > measureNumber ? bar + delta : bar));
  document.layoutHints = document.layoutHints
    .filter((hint) => !(delta === -1 && hint.measureNumber === measureNumber))
    .map((hint) => (hint.measureNumber > measureNumber ? { ...hint, measureNumber: hint.measureNumber + delta } : hint));
}

function renumberMeasures(document: ScoreDocumentModel) {
  document.score.parts.forEach((part) => {
    part.staves.forEach((staff) => {
      staff.measures.forEach((measure, measureIndex) => {
        const nextMeasureNumber = measureIndex + 1;
        measure.measureNumber = nextMeasureNumber;
        measure.voices.forEach((voice) => {
          voice.events.forEach((event) => {
            event.measureNumber = nextMeasureNumber;
          });
        });
        measure.directions.forEach((direction) => {
          direction.measureNumber = nextMeasureNumber;
        });
      });
    });
  });
}

function getMeasureDivisions(measure: ScoreDocumentModel['score']['parts'][number]['staves'][number]['measures'][number]) {
  return measure.attributes[0]?.divisions ?? 1;
}

function timestampToDivisionsOffset(
  divisions: number,
  timestampNum: number,
  timestampDen: number,
) {
  return Math.max(0, Math.round((timestampNum / Math.max(timestampDen, 1)) * divisions * 4));
}

function getLocalMeasureDurationDivisions(measure: ScoreDocumentModel['score']['parts'][number]['staves'][number]['measures'][number]) {
  const divisions = getMeasureDivisions(measure);
  const time = measure.attributes.find((entry) => entry.time)?.time ?? measure.attributes[0]?.time;
  if (time?.beats && time?.beatType) {
    return Math.max(1, Math.round((time.beats * divisions * 4) / time.beatType));
  }
  return Math.max(
    1,
    measure.voices.reduce((max, voice) => (
      Math.max(
        max,
        voice.events.reduce((voiceMax, event) => Math.max(voiceMax, event.timestampNum + event.durationDivisions), 0),
      )
    ), divisions * 4),
  );
}

function resolveMeasureTiming(
  staff: ScoreDocumentModel['score']['parts'][number]['staves'][number],
  measure: ScoreDocumentModel['score']['parts'][number]['staves'][number]['measures'][number],
) {
  const effective = getEffectiveMeasureTimingFromStaff(staff, {
    measureNumber: measure.measureNumber,
  });
  if (effective) return effective;

  const divisions = getMeasureDivisions(measure);
  return {
    staff,
    measure,
    measureIndex: staff.measures.findIndex((entry) => entry.measureNumber === measure.measureNumber),
    divisions,
    timeSignature: null,
    durationDivisions: getLocalMeasureDurationDivisions(measure),
    durationRatio: 1,
  };
}

function requestedDurationDivisions(durationType: string, isDotted: boolean | undefined, divisions: number, dotCount?: number) {
  const baseDuration = noteTypeToDivisions(durationType, divisions);
  return Math.max(1, Math.round(baseDuration * (dotCount === 2 ? 1.75 : isDotted ? 1.5 : 1)));
}

function gcd(left: number, right: number): number {
  let a = Math.abs(Math.trunc(left));
  let b = Math.abs(Math.trunc(right));
  while (b !== 0) {
    const next = a % b;
    a = b;
    b = next;
  }
  return a || 1;
}

function lcm(left: number, right: number) {
  const a = Math.max(1, Math.trunc(left));
  const b = Math.max(1, Math.trunc(right));
  return (a / gcd(a, b)) * b;
}

function requiredDivisionsForDuration(durationType: string, isDotted: boolean | undefined, currentDivisions: number) {
  const quarters: Record<string, { num: number; den: number }> = {
    maxima: { num: 32, den: 1 },
    long: { num: 16, den: 1 },
    breve: { num: 8, den: 1 },
    whole: { num: 4, den: 1 },
    half: { num: 2, den: 1 },
    quarter: { num: 1, den: 1 },
    eighth: { num: 1, den: 2 },
    '16th': { num: 1, den: 4 },
    '32nd': { num: 1, den: 8 },
    '64th': { num: 1, den: 16 },
    '128th': { num: 1, den: 32 },
  };
  const duration = quarters[durationType] ?? quarters.quarter!;
  const dottedMultiplier = isDotted ? { num: 3, den: 2 } : { num: 1, den: 1 };
  const rawNum = duration.num * dottedMultiplier.num;
  const rawDen = duration.den * dottedMultiplier.den;
  const divisor = rawDen / gcd(rawNum, rawDen);
  return lcm(currentDivisions, divisor);
}

function dividedTupletUnitDuration(
  durationType: string | undefined,
  isDotted: boolean | undefined,
  normalNotes: number,
) {
  const quarterFractions: Record<string, { num: number; den: number }> = {
    maxima: { num: 32, den: 1 },
    long: { num: 16, den: 1 },
    breve: { num: 8, den: 1 },
    whole: { num: 4, den: 1 },
    half: { num: 2, den: 1 },
    quarter: { num: 1, den: 1 },
    eighth: { num: 1, den: 2 },
    '16th': { num: 1, den: 4 },
    '32nd': { num: 1, den: 8 },
    '64th': { num: 1, den: 16 },
    '128th': { num: 1, den: 32 },
  };
  const group = durationType ? quarterFractions[durationType] : undefined;
  if (!group || !Number.isInteger(normalNotes) || normalNotes < 1) return null;
  const groupNum = group.num * (isDotted ? 3 : 1);
  const groupDen = group.den * (isDotted ? 2 : 1) * normalNotes;

  for (const [type, fraction] of Object.entries(quarterFractions)) {
    for (const dotted of [false, true]) {
      const candidateNum = fraction.num * (dotted ? 3 : 1);
      const candidateDen = fraction.den * (dotted ? 2 : 1);
      if (candidateNum * groupDen === groupNum * candidateDen) {
        return { type, dotted };
      }
    }
  }
  return null;
}

function scaleMeasureTiming(
  measure: ScoreDocumentModel['score']['parts'][number]['staves'][number]['measures'][number],
  factor: number,
) {
  if (factor === 1) return;
  measure.voices.forEach((voice) => {
    voice.events.forEach((event) => {
      event.timestampNum *= factor;
      event.timestampDen *= factor;
      event.durationDivisions *= factor;
    });
  });
  measure.directions.forEach((direction) => {
    if (typeof direction.timestampNum === 'number') direction.timestampNum *= factor;
    if (typeof direction.timestampDen === 'number') direction.timestampDen *= factor;
  });
}

/**
 * The part each staff of the document being edited belongs to. MusicXML has one `<divisions>` per
 * part, so a staff never changes its division grid alone (F11 in note-entry-mastery-ledger: a
 * finer value in one staff of a grand staff exported the other staff's grid and corrupted onsets).
 */
const partOfStaff = new WeakMap<ScoreDocumentModel['score']['parts'][number]['staves'][number], ScoreDocumentModel['score']['parts'][number]>();

function registerStaffParts(document: ScoreDocumentModel) {
  for (const part of document.score.parts) for (const staff of part.staves) partOfStaff.set(staff, part);
}

/**
 * One division grid for a whole part. Music that moves over a barline is placed by its offset from the
 * start of the staff, so bars with different grids would put it in the wrong place and give it another
 * length. `atLeast` is a grid the part has to be able to write as well.
 */
function unifyPartDivisions(
  staff: ScoreDocumentModel['score']['parts'][number]['staves'][number],
  atLeast = 1,
) {
  const siblings = partOfStaff.get(staff)?.staves ?? [staff];
  const members = (siblings.includes(staff) ? siblings : [staff]).map((member) => ({
    member,
    timings: buildEffectiveMeasureTimingsFromStaff(member),
  }));
  const grids = new Set(members.flatMap(({ timings }) => timings.map((timing) => timing.divisions)));
  const grid = [...grids].reduce((left, right) => lcm(left, right), Math.max(1, atLeast));
  if (grids.size === 0 || (grids.size === 1 && grids.has(grid))) return;
  for (const { member, timings } of members) {
    timings.forEach(({ measure, divisions }, index) => {
      if (grid !== divisions) scaleMeasureTiming(measure, grid / divisions);
      if (index === 0 && measure.attributes.length === 0) measure.attributes = [{ id: `attr:${measure.id}:0`, clefs: [] }];
      measure.attributes.forEach((attribute, attributeIndex) => {
        if (index === 0 && attributeIndex === 0) attribute.divisions = grid;
        else if (attribute.divisions) attribute.divisions = undefined;
      });
    });
  }
}

function setStaffDivisionsAtMeasure(
  staff: ScoreDocumentModel['score']['parts'][number]['staves'][number],
  measureNumber: number,
  nextDivisions: number,
) {
  const timing = getEffectiveMeasureTimingFromStaff(staff, { measureNumber });
  if (!timing || nextDivisions <= timing.divisions || nextDivisions % timing.divisions !== 0) return;
  unifyPartDivisions(staff, nextDivisions);
}

function ensureStaffDivisionsForDuration(
  staff: ScoreDocumentModel['score']['parts'][number]['staves'][number],
  measureNumber: number,
  durationType: string,
  isDotted: boolean | undefined,
) {
  const timing = getEffectiveMeasureTimingFromStaff(staff, { measureNumber });
  if (!timing) return;
  const nextDivisions = requiredDivisionsForDuration(durationType, isDotted, timing.divisions);
  if (nextDivisions <= timing.divisions) return;

  setStaffDivisionsAtMeasure(staff, measureNumber, nextDivisions);
}

function clampInsertionOffsetToMeasure(
  rawOffset: number,
  measureDurationDivisions: number,
  requestedDuration: number,
) {
  const safeMeasureDuration = Math.max(1, measureDurationDivisions);
  const safeRequestedDuration = Math.max(1, Math.min(requestedDuration, safeMeasureDuration));
  const maxStart = Math.max(0, safeMeasureDuration - safeRequestedDuration);
  return Math.max(0, Math.min(rawOffset, maxStart));
}

function clampDurationToMeasure(
  measureDurationDivisions: number,
  startOffset: number,
  requestedDurationDivisions: number,
) {
  const remaining = Math.max(1, measureDurationDivisions - startOffset);
  return Math.max(1, Math.min(requestedDurationDivisions, remaining));
}

/** The part and measure a command or locator names, when it names one. */
function commandScope(command: object) {
  return command as { coreMeasureId?: string | null; corePartId?: string | null };
}

/**
 * The scope for the far end of a command that spans bars (a slur's last note, the stop of a line):
 * the same part, but not the bar id of the start, which would look the stop up in the first bar
 * (F54: a slur across a barline was not written).
 */
function commandPartScope(command: object) {
  return { corePartId: commandScope(command).corePartId ?? null };
}

function resolveVoiceScope(
  document: ScoreDocumentModel,
  scope?: { coreMeasureId?: string | null; corePartId?: string | null } | null,
) {
  const corePartId = scope?.corePartId
    ? document.score.parts.find((part) => commandTargetsPart(part, scope.corePartId))?.id ?? null
    : null;
  const coreMeasureId = scope?.coreMeasureId && document.score.parts.some((part) => (
    (!corePartId || part.id === corePartId)
    && part.staves.some((staff) => staff.measures.some((measure) => measure.id === scope.coreMeasureId))
  ))
    ? scope.coreMeasureId
    : null;
  return { coreMeasureId, corePartId };
}

function findVoice(
  document: ScoreDocumentModel,
  measureNumber: number,
  staffIndex: number,
  voiceId: number,
  scope?: { coreMeasureId?: string | null; corePartId?: string | null } | null,
) {
  const scoped = resolveVoiceScope(document, scope);
  for (const part of document.score.parts) {
    if (scoped.corePartId && part.id !== scoped.corePartId) continue;
    const staff = part.staves.find((entry) => entry.staffIndex === staffIndex);
    const measure = scoped.coreMeasureId
      ? staff?.measures.find((entry) => entry.id === scoped.coreMeasureId)
      : staff?.measures.find((entry) => entry.measureNumber === measureNumber);
    const voice = measure?.voices.find((entry) => entry.voiceId === voiceId);
    if (staff && measure && voice) return { part, staff, measure, voice };
  }
  return null;
}

/** The note a mark is meant for: at an onset with grace notes the main note, unless the command names a grace. */
function markedNote(voice: VoiceNode | undefined, at: { coreEntityId?: string | null; timestampNum: number; timestampDen: number }) {
  const there = (voice?.events ?? []).filter((event) => timestampsEqual(event.timestampNum, event.timestampDen, at.timestampNum, at.timestampDen));
  return there.find((event) => event.durationDivisions === 0 && event.id === at.coreEntityId) ?? there.find((event) => event.durationDivisions > 0) ?? there[0];
}

/** The first event at a place, a grace note before the main note included. */
function findEventIndex(voice: VoiceNode, timestampNum: number, timestampDen: number) {
  return voice.events.findIndex((event) => timestampsEqual(event.timestampNum, event.timestampDen, timestampNum, timestampDen));
}

/**
 * The event a mark belongs to: the main note of the place, not the grace note that begins with it.
 * A grace note is meant only when the command names it (MU26).
 */
function findMarkedEventIndex(voice: VoiceNode, at: { coreEntityId?: string | null; timestampNum: number; timestampDen: number }) {
  const here = voice.events.flatMap((event, index) => (timestampsEqual(event.timestampNum, event.timestampDen, at.timestampNum, at.timestampDen) ? [{ event, index }] : []));
  const isGrace = (event: TimedEvent) => event.kind === 'note' && event.durationDivisions === 0;
  return (here.find(({ event }) => isGrace(event) && event.id === at.coreEntityId) ?? here.find(({ event }) => !isGrace(event)) ?? here[0])?.index ?? -1;
}

function findCommandEventIndex(
  voice: VoiceNode,
  locator: {
    coreEntityId?: string | null;
    timestampNum: number;
    timestampDen: number;
    step?: string;
    octave?: number;
    alter?: number;
    isRest?: boolean;
  },
) {
  if (locator.coreEntityId) {
    const exactIndex = voice.events.findIndex((event) => (
      event.id === locator.coreEntityId
      && timestampsEqual(event.timestampNum, event.timestampDen, locator.timestampNum, locator.timestampDen)
    ));
    if (exactIndex >= 0) return exactIndex;

    const identityIndex = voice.events.findIndex((event) => event.id === locator.coreEntityId);
    if (identityIndex >= 0) return identityIndex;
  }
  const timestampMatches = voice.events
    .map((event, index) => ({ event, index }))
    .filter(({ event }) => timestampsEqual(event.timestampNum, event.timestampDen, locator.timestampNum, locator.timestampDen));
  if (locator.isRest) {
    const restMatch = timestampMatches.find(({ event }) => event.kind === 'rest');
    if (restMatch) return restMatch.index;
  }
  if (typeof locator.step === 'string' && typeof locator.octave === 'number' && typeof locator.alter === 'number') {
    const pitchMatch = timestampMatches.find(({ event }) => (
      event.kind === 'note'
      && event.pitch.step === locator.step
      && event.pitch.octave === locator.octave
      && event.pitch.alter === locator.alter
    ));
    if (pitchMatch) return pitchMatch.index;
  }
  if (locator.coreEntityId && timestampMatches.length !== 1) return -1;
  if (timestampMatches.length === 1) return timestampMatches[0]!.index;
  return findMarkedEventIndex(voice, locator);
}

const pitchMidiNumber = pitchToMidi;

function findPairedTabNotationEvent(
  part: ScoreDocumentModel['score']['parts'][number],
  sourceStaffIndex: number,
  measureNumber: number,
  voiceId: number,
  timestampNum: number,
  timestampDen: number,
) {
  const sourceIsTab = isTabStaff(part, sourceStaffIndex);
  const pairedStaves = part.staves
    .filter((staff) => staff.staffIndex !== sourceStaffIndex && isTabStaff(part, staff.staffIndex) !== sourceIsTab)
    .sort((left, right) => Math.abs(left.staffIndex - sourceStaffIndex) - Math.abs(right.staffIndex - sourceStaffIndex));

  for (const staff of pairedStaves) {
    const measure = staff.measures.find((entry) => entry.measureNumber === measureNumber);
    const voice = measure?.voices.find((entry) => entry.voiceId === voiceId);
    const event = voice?.events.find((entry) => (
      entry.kind === 'note'
      && timestampsEqual(entry.timestampNum, entry.timestampDen, timestampNum, timestampDen)
    ));
    if (measure && voice && event?.kind === 'note') {
      return { staff, measure, voice, event, isTab: isTabStaff(part, staff.staffIndex) };
    }
  }

  return null;
}

function findPairedTabNotationTimedEvent(
  part: ScoreDocumentModel['score']['parts'][number],
  sourceStaffIndex: number,
  measureNumber: number,
  voiceId: number,
  timestampNum: number,
  timestampDen: number,
  sourceEvent?: TimedEvent | null,
) {
  const sourceIsTab = isTabStaff(part, sourceStaffIndex);
  const pairedStaves = part.staves
    .filter((staff) => staff.staffIndex !== sourceStaffIndex && isTabStaff(part, staff.staffIndex) !== sourceIsTab)
    .sort((left, right) => Math.abs(left.staffIndex - sourceStaffIndex) - Math.abs(right.staffIndex - sourceStaffIndex));

  for (const staff of pairedStaves) {
    const measure = staff.measures.find((entry) => entry.measureNumber === measureNumber);
    const voice = measure?.voices.find((entry) => entry.voiceId === voiceId);
    const timestampEvents = voice?.events.filter((entry) => (
      timestampsEqual(entry.timestampNum, entry.timestampDen, timestampNum, timestampDen)
    )) ?? [];
    const expectedPitch = sourceEvent?.kind === 'note'
      ? pitchForPairedGuitarStaff(part, sourceStaffIndex, isTabStaff(part, staff.staffIndex), sourceEvent.pitch)
      : null;
    const exactPitchMatches = expectedPitch
      ? timestampEvents.filter((entry) => (
          entry.kind === 'note'
          && entry.pitch.step === expectedPitch.step
          && entry.pitch.alter === expectedPitch.alter
          && entry.pitch.octave === expectedPitch.octave
        ))
      : [];
    const event = exactPitchMatches.find((entry) => entry.isChord === sourceEvent?.isChord)
      ?? exactPitchMatches[0]
      ?? timestampEvents.find((entry) => entry.isChord === sourceEvent?.isChord)
      ?? timestampEvents[0];
    if (measure && voice && event) {
      return { staff, measure, voice, event, isTab: isTabStaff(part, staff.staffIndex) };
    }
  }

  return null;
}

function findPairedStaffVoice(
  part: ScoreDocumentModel['score']['parts'][number],
  sourceStaffIndex: number,
  measureNumber: number,
  voiceId: number,
) {
  const sourceIsTab = isTabStaff(part, sourceStaffIndex);
  const pairedStaves = part.staves
    .filter((staff) => staff.staffIndex !== sourceStaffIndex && isTabStaff(part, staff.staffIndex) !== sourceIsTab)
    .sort((left, right) => Math.abs(left.staffIndex - sourceStaffIndex) - Math.abs(right.staffIndex - sourceStaffIndex));

  for (const staff of pairedStaves) {
    const measure = staff.measures.find((entry) => entry.measureNumber === measureNumber);
    const voice = measure?.voices.find((entry) => entry.voiceId === voiceId);
    if (measure && voice) return { staff, measure, voice, isTab: isTabStaff(part, staff.staffIndex) };
  }

  return null;
}

function pitchForPairedGuitarStaff(
  part: ScoreDocumentModel['score']['parts'][number],
  sourceStaffIndex: number,
  pairedIsTab: boolean,
  pitch: { step: string; alter: number; octave: number },
) {
  const sourceIsTab = isTabStaff(part, sourceStaffIndex);
  if (pairedIsTab && !sourceIsTab) return notationToTabPitch(part, pitch);
  if (!pairedIsTab && sourceIsTab) return tabToNotationPitch(part, pitch);
  return pitch;
}

type CoreGuitarMetadata = NonNullable<Extract<TimedEvent, { kind: 'note' }>['guitar']>;
type CommandGuitarMetadata = {
  string: 1 | 2 | 3 | 4 | 5 | 6;
  fret: number;
  tuning?: string;
  techniques?: string[];
};

function resolveSyncedGuitarFingering(input: {
  part: PartNode;
  pitch: { step: string; alter?: number; octave: number };
  requested?: CoreGuitarMetadata | CommandGuitarMetadata;
  existing?: CoreGuitarMetadata;
  preferredFret?: number;
  /** Where the hand is before this note: used when the string of `existing` would need a jump of the hand. */
  handPosition?: number;
  /** In a chord a note keeps its string: `refingerTab` settles the chord as a whole. */
  inChord?: boolean;
}): CoreGuitarMetadata | undefined {
  if (input.requested) {
    const requested: CoreGuitarMetadata = {
      string: input.requested.string,
      fret: input.requested.fret,
    };
    if (input.requested.tuning) requested.tuning = input.requested.tuning;
    if (input.requested.techniques) requested.techniques = [...input.requested.techniques] as CoreGuitarMetadata['techniques'];
    return requested;
  }
  const tuning = tuningForPart(input.part, input.existing?.tuning);
  const onSameString = input.existing ? fretForMidiOnString(pitchToMidi(input.pitch), input.existing.string, tuning) : null;
  const jumps = Boolean(input.existing) && !input.inChord && input.preferredFret == null && (onSameString == null || Math.abs(onSameString - input.existing!.fret) > 4);
  const generated = chooseGuitarFingeringForPitch(
    input.pitch,
    tuning,
    jumps ? undefined : input.existing?.string,
    jumps ? input.handPosition : input.preferredFret,
  );
  if (!generated) return undefined;
  const resolved: CoreGuitarMetadata = {
    string: generated.string,
    fret: generated.fret,
  };
  if (input.existing?.tuning) resolved.tuning = input.existing.tuning;
  if (input.existing?.techniques) resolved.techniques = [...input.existing.techniques];
  return resolved;
}

function findPreviousGuitarHandPosition(voice: VoiceNode, insertionOffset: number) {
  const priorNotes = voice.events.filter((event): event is Extract<TimedEvent, { kind: 'note' }> => (
    event.kind === 'note'
    && event.timestampNum < insertionOffset
    && event.guitar != null
  ));
  if (priorNotes.length === 0) return undefined;
  const latestOffset = Math.max(...priorNotes.map((event) => event.timestampNum));
  const latestFrets = priorNotes
    .filter((event) => event.timestampNum === latestOffset)
    .map((event) => event.guitar!.fret)
    .sort((left, right) => left - right);
  if (latestFrets.length === 0) return undefined;
  return latestFrets[Math.floor((latestFrets.length - 1) / 2)];
}

function findSimultaneousEventIndices(voice: VoiceNode, timestampNum: number, timestampDen: number) {
  return voice.events.reduce<number[]>((indices, event, index) => {
    if (timestampsEqual(event.timestampNum, event.timestampDen, timestampNum, timestampDen)) {
      indices.push(index);
    }
    return indices;
  }, []);
}

function compareLocators(
  a: { measureNumber: number; staffIndex: number; voiceId: number; timestampNum: number; timestampDen: number },
  b: { measureNumber: number; staffIndex: number; voiceId: number; timestampNum: number; timestampDen: number },
) {
  return a.measureNumber - b.measureNumber
    || a.staffIndex - b.staffIndex
    || a.voiceId - b.voiceId
    || (a.timestampNum / Math.max(a.timestampDen, 1)) - (b.timestampNum / Math.max(b.timestampDen, 1));
}

function collectEventsInRange(
  document: ScoreDocumentModel,
  range: NonNullable<ValidatedScoreCommand['target']['range']>,
) {
  const start = compareLocators(range.start, range.end) <= 0 ? range.start : range.end;
  const end = start === range.start ? range.end : range.start;
  const corePartId = start.corePartId ?? end.corePartId ?? null;
  const collected: Array<EventVoiceContext & { eventIndex: number }> = [];

  document.score.parts.forEach((part) => {
    if (!commandTargetsPart(part, corePartId)) return;
    part.staves.forEach((staff) => {
      if (staff.staffIndex !== start.staffIndex) return;
      staff.measures.forEach((measure) => {
        if (measure.measureNumber < start.measureNumber || measure.measureNumber > end.measureNumber) return;
        measure.voices.forEach((voice) => {
          if (voice.voiceId !== start.voiceId) return;
          voice.events.forEach((event, eventIndex) => {
            const locator = {
              measureNumber: event.measureNumber,
              staffIndex: event.staffIndex,
              voiceId: event.voiceId,
              timestampNum: event.timestampNum,
              timestampDen: event.timestampDen,
            };
            if (compareLocators(locator, start) >= 0 && compareLocators(locator, end) <= 0) {
              collected.push({ part, staff, measure, voice, eventIndex });
            }
          });
        });
      });
    });
  });

  return collected;
}

function matchesLocator(
  event: TimedEvent,
  locator: { measureNumber: number; staffIndex: number; voiceId: number; timestampNum: number; timestampDen: number },
) {
  return event.measureNumber === locator.measureNumber
    && event.staffIndex === locator.staffIndex
    && event.voiceId === locator.voiceId
    && timestampsEqual(event.timestampNum, event.timestampDen, locator.timestampNum, locator.timestampDen);
}

function findNextNoteEvent(
  document: ScoreDocumentModel,
  locator: { measureNumber: number; staffIndex: number; voiceId: number; timestampNum: number; timestampDen: number },
  corePartId?: string | null,
) {
  const candidates: Array<{ event: TimedEvent; locator: typeof locator }> = [];

  document.score.parts.forEach((part) => {
    if (!commandTargetsPart(part, corePartId)) return;
    part.staves.forEach((staff) => {
      if (staff.staffIndex !== locator.staffIndex) return;
      staff.measures.forEach((measure) => {
        measure.voices.forEach((voice) => {
          if (voice.voiceId !== locator.voiceId) return;
          voice.events.forEach((event) => {
            candidates.push({
              event,
              locator: {
                measureNumber: event.measureNumber,
                staffIndex: event.staffIndex,
                voiceId: event.voiceId,
                timestampNum: event.timestampNum,
                timestampDen: event.timestampDen,
              },
            });
          });
        });
      });
    });
  });

  const sorted = candidates.sort((a, b) => compareLocators(a.locator, b.locator));
  const startIndex = sorted.findIndex(({ event }) => matchesLocator(event, locator));
  if (startIndex < 0) return null;

  for (let index = startIndex + 1; index < sorted.length; index += 1) {
    // The other notes of the same place, a chord or the main note behind a grace note, are not the next one.
    if (sorted[index].event.kind === 'note' && !matchesLocator(sorted[index].event, locator)) return sorted[index].event;
  }

  return null;
}

function ensureVoice(
  document: ScoreDocumentModel,
  measureNumber: number,
  staffIndex: number,
  voiceId: number,
  scope?: { coreMeasureId?: string | null; corePartId?: string | null } | null,
) {
  const scoped = resolveVoiceScope(document, scope);
  const found = findVoice(document, measureNumber, staffIndex, voiceId, scoped);
  if (found) return found;

  for (const part of document.score.parts) {
    if (scoped.corePartId && part.id !== scoped.corePartId) continue;
    const staff = part.staves.find((entry) => entry.staffIndex === staffIndex);
    const measure = scoped.coreMeasureId
      ? staff?.measures.find((entry) => entry.id === scoped.coreMeasureId)
      : staff?.measures.find((entry) => entry.measureNumber === measureNumber);
    if (!measure || !staff) continue;
    const voice: VoiceNode = {
      id: `${measure.id}:voice:${voiceId}`,
      voiceId,
      events: [],
    };
    measure.voices.push(voice);
    return { part, staff, measure, voice };
  }
  return null;
}

function durationTypeForBeatType(beatType: number | undefined) {
  if (beatType === 1) return 'whole';
  if (beatType === 2) return 'half';
  if (beatType === 8) return 'eighth';
  if (beatType === 16) return '16th';
  if (beatType === 32) return '32nd';
  if (beatType === 64) return '64th';
  return 'quarter';
}

function slashPitchForMeasure(
  staff: ScoreDocumentModel['score']['parts'][number]['staves'][number],
  measure: ScoreDocumentModel['score']['parts'][number]['staves'][number]['measures'][number],
  staffIndex: number,
) {
  // The clef in force, which an earlier bar may have set.
  const clef = clefInForce(staff, measure.measureNumber);
  const octaves = clef?.octaveChange ?? 0;
  if (clef?.sign === 'F') return { step: 'D', alter: 0, octave: 3 + octaves };
  if (clef?.sign === 'C') return { step: 'C', alter: 0, octave: 4 + octaves };
  return { step: 'B', alter: 0, octave: 4 + octaves };
}

/**
 * Whether a command addressed to `corePartId` targets `part`. Commands without a part keep their
 * score-wide meaning; with a part (core id "part:P1" or MusicXML id "P1") only that part changes.
 */
function commandTargetsPart(part: { id: string; sourcePartId?: string }, corePartId: string | null | undefined) {
  if (!corePartId) return true;
  const wanted = corePartId.replace(/^part:/, '');
  return part.id === corePartId || part.id.replace(/^part:/, '') === wanted || part.sourcePartId === wanted;
}

function fillMeasureWithSlashes(
  document: ScoreDocumentModel,
  command: Extract<ValidatedScoreCommand, { type: 'fillSlashMeasure' }>,
) {
  const targetVoiceId = command.voiceId ?? 1;
  document.score.parts.forEach((part) => {
    if (!commandTargetsPart(part, command.corePartId)) return;
    part.staves.forEach((staff) => {
      if (command.staffIndex != null && staff.staffIndex !== command.staffIndex) return;
      const measure = staff.measures.find((entry) => entry.measureNumber === command.measureNumber);
      if (!measure) return;
      const durationType = durationTypeForBeatType(resolveMeasureTiming(staff, measure).timeSignature?.beatType);
      ensureStaffDivisionsForDuration(staff, measure.measureNumber, durationType, false);
      const refreshedMeasure = staff.measures.find((entry) => entry.measureNumber === command.measureNumber) ?? measure;
      const timing = resolveMeasureTiming(staff, refreshedMeasure);
      const slashDuration = requestedDurationDivisions(durationType, false, timing.divisions);
      const pitch = slashPitchForMeasure(staff, refreshedMeasure, staff.staffIndex);
      let voice = refreshedMeasure.voices.find((entry) => entry.voiceId === targetVoiceId);
      if (!voice) {
        voice = { id: `${refreshedMeasure.id}:voice:${targetVoiceId}`, voiceId: targetVoiceId, events: [] };
        refreshedMeasure.voices.push(voice);
      }
      const events: TimedEvent[] = [];
      let offset = 0;
      let index = 0;
      while (offset < timing.durationDivisions) {
        const durationDivisions = Math.min(slashDuration, timing.durationDivisions - offset);
        const duration = describeDuration(durationDivisions, timing.divisions);
        events.push({
          id: `${refreshedMeasure.id}:slash:${targetVoiceId}:${offset}:${index}`,
          kind: 'note',
          measureNumber: refreshedMeasure.measureNumber,
          staffIndex: staff.staffIndex,
          voiceId: targetVoiceId,
          timestampNum: offset,
          timestampDen: Math.max(timing.divisions * 4, 1),
          durationDivisions,
          durationType: duration.type,
          isDotted: duration.dotted,
          isChord: false,
          notehead: 'slash',
          // It says "play the chords", not a pitch: silent, as MuseScore fills a bar.
          silent: true,
          stem: command.stem ?? 'none',
          articulations: [],
          tieStart: false,
          lyrics: [],
          pitch,
        });
        offset += durationDivisions;
        index += 1;
      }
      const replaced = new Set(voice.events.map((event) => event.id));
      voice.events = events;
      removeDeletedEventReferences(document, replaced);
    });
  });
}

/**
 * Strings and frets for the tablature after its tuning or its pitches change. Every note keeps its
 * string where the pitch is on it; else the chord is fingered anew. `semitones` moves the notes that
 * are looked up, not the notes themselves.
 */
function refingerTab(
  tabStaves: PartNode['staves'],
  tuning: Parameters<typeof chooseDistinctGuitarFingeringsForPitches>[1],
  semitones = 0,
  /** Only the chords with one of these notes. */
  touched?: ReadonlySet<string>,
): { unplayableBar: number } | { apply: () => void } {
  const chords = tabStaves.flatMap((staff) => staff.measures.flatMap((measure) => measure.voices.flatMap((voice) => {
    const byOnset = new Map<string, Array<Extract<TimedEvent, { kind: 'note' }>>>();
    voice.events.forEach((event, index) => {
      if (event.kind !== 'note' || !event.guitar) return;
      const key = event.durationDivisions === 0 ? `grace ${index}` : String(event.timestampNum);
      byOnset.set(key, [...(byOnset.get(key) ?? []), event]);
    });
    return [...byOnset.values()].filter((notes) => !touched || notes.some((note) => touched.has(note.id)))
      .map((notes) => ({ notes, measureNumber: measure.measureNumber }));
  })));
  const fingerings = chords.map(({ notes }) => {
    const pitches = notes.map(({ pitch }) => (semitones ? transposePitch(pitch.step, pitch.alter, pitch.octave, semitones) : pitch));
    const kept = notes.map((note, index) => ({ string: note.guitar!.string, fret: fretForMidiOnString(pitchMidiNumber(pitches[index]!), note.guitar!.string, tuning) }));
    const onePerString = !touched || new Set(kept.map((entry) => entry.string)).size === kept.length;
    if (onePerString && kept.every((entry) => entry.fret != null)) return kept as Array<{ string: CoreGuitarMetadata['string']; fret: number }>;
    return chooseDistinctGuitarFingeringsForPitches(pitches, tuning, notes.map((note) => note.guitar!.string));
  });
  const unplayable = fingerings.findIndex((entry) => !entry);
  if (unplayable >= 0) return { unplayableBar: chords[unplayable]!.measureNumber };
  return {
    apply: () => chords.forEach(({ notes }, index) => notes.forEach((note, member) => {
      note.guitar = { ...note.guitar!, ...fingerings[index]![member]! };
      delete note.guitar.tuning;
    })),
  };
}

/** Whether another note sounds with this one in its voice. */
function standsInChord(part: PartNode, note: Extract<TimedEvent, { kind: 'note' }>) {
  const voice = part.staves.find((staff) => staff.staffIndex === note.staffIndex)?.measures
    .find((measure) => measure.measureNumber === note.measureNumber)?.voices.find((entry) => entry.voiceId === note.voiceId);
  return note.durationDivisions > 0 && (voice?.events.some((event) => (
    event !== note && event.kind === 'note' && event.durationDivisions > 0 && event.timestampNum === note.timestampNum)) ?? false);
}

/** Fingers the chords of these notes anew where two notes would share a string, or one is not on its string. */
function settleTabChords(part: PartNode, notes: ReadonlySet<string>) {
  const tabStaves = part.staves.filter((staff) => isTabStaff(part, staff.staffIndex));
  const settled = refingerTab(tabStaves, tuningForPart(part), 0, notes);
  if ('apply' in settled) settled.apply();
  return settled;
}

function transposePitch(step: string, alter: number, octave: number, semitones: number, preferFlats = false) {
  const STEP_TO_SEMITONE: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const SEMITONE_TO_STEP_ALTER_SHARPS: Array<{ step: string; alter: number }> = [
    { step: 'C', alter: 0 }, { step: 'C', alter: 1 }, { step: 'D', alter: 0 }, { step: 'D', alter: 1 },
    { step: 'E', alter: 0 }, { step: 'F', alter: 0 }, { step: 'F', alter: 1 }, { step: 'G', alter: 0 },
    { step: 'G', alter: 1 }, { step: 'A', alter: 0 }, { step: 'A', alter: 1 }, { step: 'B', alter: 0 },
  ];
  const SEMITONE_TO_STEP_ALTER_FLATS: Array<{ step: string; alter: number }> = [
    { step: 'C', alter: 0 }, { step: 'D', alter: -1 }, { step: 'D', alter: 0 }, { step: 'E', alter: -1 },
    { step: 'E', alter: 0 }, { step: 'F', alter: 0 }, { step: 'G', alter: -1 }, { step: 'G', alter: 0 },
    { step: 'A', alter: -1 }, { step: 'A', alter: 0 }, { step: 'B', alter: -1 }, { step: 'B', alter: 0 },
  ];

  const midi = (STEP_TO_SEMITONE[step] ?? 0) + alter + octave * 12;
  const nextMidi = midi + semitones;
  const nextOctave = Math.floor(nextMidi / 12);
  const chroma = ((nextMidi % 12) + 12) % 12;
  const mapped = (preferFlats ? SEMITONE_TO_STEP_ALTER_FLATS : SEMITONE_TO_STEP_ALTER_SHARPS)[chroma];
  return { step: mapped.step, alter: mapped.alter, octave: nextOctave };
}

function transposeChordToken(token: string, semitones: number, preferFlats: boolean) {
  const root = NO_CHORD_PATTERN.test(token) ? null : parseHarmonyRoot(token);
  return root ? `${harmonyRootName(transposePitch(root.step, root.alter, 4, semitones, preferFlats))}${root.suffix}` : token;
}

function transposeHarmonyValue(value: string | undefined, semitones: number, preferFlats: boolean) {
  if (!value?.trim()) return value;
  const [rootPart, bassPart] = splitHarmonyBass(value);
  const nextRoot = transposeChordToken(rootPart.trim(), semitones, preferFlats);
  if (!bassPart) return nextRoot;
  const nextBass = transposeChordToken(bassPart.trim(), semitones, preferFlats);
  return `${nextRoot}/${nextBass}`;
}

function noteToMidi(step: string, alter: number, octave: number) {
  const stepToSemitone: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  return (stepToSemitone[step] ?? 0) + alter + (octave + 1) * 12;
}

function rehearsalLabel(index: number, style: 'letters' | 'numbers' = 'letters') {
  if (style === 'numbers') return String(index + 1);
  let current = index;
  let result = '';
  do {
    result = String.fromCharCode(65 + (current % 26)) + result;
    current = Math.floor(current / 26) - 1;
  } while (current >= 0);
  return result;
}

function shiftEventsAfter(voice: VoiceNode, fromOffset: number, byDuration: number) {
  voice.events.forEach((event) => {
    if (event.timestampNum >= fromOffset) {
      event.timestampNum += byDuration;
    }
  });
}

function constrainVoiceToMeasure(voice: VoiceNode, measureDurationDivisions: number, divisions = 1) {
  voice.events = voice.events
    .filter((event) => event.timestampNum < measureDurationDivisions)
    .map((event) => {
      const remaining = Math.max(1, measureDurationDivisions - event.timestampNum);
      if (event.durationDivisions <= remaining) return event;
      const duration = describeDuration(remaining, divisions);
      return {
        ...event,
        durationDivisions: remaining,
        durationType: duration.type,
        isDotted: duration.dotted,
      };
    });
}

function consumeVoiceEventsForDurationExpansion(
  document: ScoreDocumentModel,
  voice: VoiceNode,
  consumedStart: number,
  consumedEnd: number,
  divisions: number,
  protectedEventIds: Set<string>,
) {
  if (consumedEnd <= consumedStart) return;
  const deletedEventIds = new Set<string>();

  voice.events = voice.events.flatMap((event) => {
    if (protectedEventIds.has(event.id)) return [event];
    const eventStart = event.timestampNum;
    const eventEnd = eventStart + Math.max(event.durationDivisions, 0);
    const overlapsConsumedSpan = eventStart < consumedEnd && eventEnd > consumedStart;
    if (!overlapsConsumedSpan) return [event];

    if (eventEnd <= consumedEnd || eventStart >= consumedStart) {
      deletedEventIds.add(event.id);
      return [];
    }

    const nextDurationDivisions = eventEnd - consumedEnd;
    if (nextDurationDivisions <= 0) {
      deletedEventIds.add(event.id);
      return [];
    }
    const duration = describeDuration(nextDurationDivisions, divisions);
    return [{
      ...event,
      timestampNum: consumedEnd,
      durationDivisions: nextDurationDivisions,
      durationType: duration.type,
      isDotted: duration.dotted,
    }];
  });

  removeDeletedEventReferences(document, deletedEventIds);
}

const DURATION_ORDER = ['whole', 'half', 'quarter', 'eighth', '16th', '32nd', '64th', '128th'];

function applyDurationChangeToVoice(
  document: ScoreDocumentModel,
  input: {
    staff: ScoreDocumentModel['score']['parts'][number]['staves'][number];
    measure: ScoreDocumentModel['score']['parts'][number]['staves'][number]['measures'][number];
    voice: VoiceNode;
    voiceId: number;
    timestampNum: number;
    timestampDen: number;
    durationType: string;
    isDotted?: boolean;
    dotCount?: 2;
  },
) {
  // The second dot is a quarter of the value: the grid has to hold the value two steps shorter.
  const shorter = input.dotCount === 2 ? DURATION_ORDER[DURATION_ORDER.indexOf(input.durationType) + 2] : null;
  if (input.dotCount === 2 && !shorter) return 'double-dot' as const;
  ensureStaffDivisionsForDuration(input.staff, input.measure.measureNumber, shorter ?? input.durationType, shorter ? false : input.isDotted);
  const writeValue = (entry: TimedEvent, durationDivisions: number) => {
    entry.durationDivisions = durationDivisions;
    entry.durationType = input.durationType;
    entry.isDotted = input.dotCount === 2 || input.isDotted;
    if (input.dotCount === 2) entry.dotCount = 2;
    else delete entry.dotCount;
  };
  const timing = resolveMeasureTiming(input.staff, input.measure);
  const graceEventIds = new Set((document.graceNotes ?? []).map((link) => link.eventId));
  const simultaneousIndices = findSimultaneousEventIndices(input.voice, input.timestampNum, input.timestampDen)
    .filter((index) => !graceEventIds.has(input.voice.events[index]?.id ?? ''));
  const simultaneousEvents = simultaneousIndices.map((index) => input.voice.events[index]).filter(Boolean);
  const event = simultaneousEvents[0];
  if (!event) return false;
  const requestedDuration = requestedDurationDivisions(input.durationType, input.isDotted, timing.divisions, input.dotCount);
  const nextDurationDivisions = clampDurationToMeasure(timing.durationDivisions, event.timestampNum, requestedDuration);
  // Cut at the barline it would no longer be the value that was asked for.
  if (input.dotCount === 2 && nextDurationDivisions !== requestedDuration) return 'double-dot' as const;
  const previousDurationDivisions = simultaneousEvents.reduce((max, current) => (
    Math.max(max, current.durationDivisions)
  ), 0);
  // A unit of a tuplet changes its value inside the tuplet (MuseScore changeCRlen works in the
  // tuplet's own time): a shorter value keeps the ratio and leaves a rest unit for the freed time.
  // A longer value, or one that does not fit the ratio, is not written: the caller rejects it.
  const tuplet = document.tuplets.find((entry) => entry.eventIds.includes(event.id));
  if (tuplet) {
    if (event.durationType === input.durationType && Boolean(event.isDotted) === Boolean(input.isDotted) && (event.dotCount ?? 0) === (input.dotCount ?? 0)) return true;
    if (input.dotCount === 2) return 'tuplet-value' as const;
    // A unit of a tuplet inside a tuplet lives in two ratios at once; growing it used up units of the
    // outer tuplet and left the inner one with a single member (F49). Its value is not changed here.
    if (document.tuplets.filter((entry) => entry.eventIds.includes(event.id)).length > 1) return 'tuplet-value' as const;
    const actualNotes = tuplet.actualNotes ?? 3;
    const normalNotes = tuplet.normalNotes ?? 2;
    const scaled = (requestedDuration * normalNotes) / actualNotes;
    if (!Number.isInteger(scaled) || scaled <= 0) return 'tuplet-value' as const;
    if (scaled > previousDurationDivisions) {
      // Longer: only into rest units of the same tuplet that follow directly and are used up exactly.
      const unitEnd = event.timestampNum + previousDurationDivisions;
      const targetEnd = event.timestampNum + scaled;
      const followingRests = input.voice.events
        .filter((entry) => entry.kind === 'rest' && tuplet.eventIds.includes(entry.id) && entry.timestampNum >= unitEnd && entry.timestampNum < targetEnd)
        .sort((a, b) => a.timestampNum - b.timestampNum);
      let cursor = unitEnd;
      for (const rest of followingRests) {
        if (rest.timestampNum !== cursor) break;
        cursor += rest.durationDivisions;
      }
      if (cursor !== targetEnd) return 'tuplet-value' as const;
      const consumed = new Set(followingRests.map((entry) => entry.id));
      input.voice.events = input.voice.events.filter((entry) => !consumed.has(entry.id));
      tuplet.eventIds = tuplet.eventIds.filter((id) => !consumed.has(id));
      simultaneousEvents.forEach((entry) => writeValue(entry, scaled));
      return true;
    }
    const freed = previousDurationDivisions - scaled;
    const freedPlain = (freed * actualNotes) / normalNotes;
    if (freed <= 0 || !Number.isInteger(freedPlain) || !isRepresentableDuration(freedPlain, timing.divisions)) {
      return 'tuplet-value' as const;
    }
    simultaneousEvents.forEach((entry) => writeValue(entry, scaled));
    const freedValue = describeDuration(freedPlain, timing.divisions);
    const restUnit = {
      id: `${event.id}:unit-rest:${newIdPart()}`,
      kind: 'rest',
      measureNumber: event.measureNumber,
      staffIndex: event.staffIndex,
      voiceId: event.voiceId,
      timestampNum: event.timestampNum + scaled,
      timestampDen: event.timestampDen,
      durationDivisions: freed,
      durationType: freedValue.type,
      isDotted: freedValue.dotted,
      isChord: false,
    } as TimedEvent;
    input.voice.events.push(restUnit);
    input.voice.events.sort((a, b) => a.timestampNum - b.timestampNum || Number(a.isChord) - Number(b.isChord));
    const unitIds = new Set(simultaneousEvents.map((entry) => entry.id));
    const lastUnitIndex = tuplet.eventIds.reduce((last, id, index) => (unitIds.has(id) ? index : last), -1);
    tuplet.eventIds.splice(lastUnitIndex + 1, 0, restUnit.id);
    return true;
  }
  const delta = nextDurationDivisions - previousDurationDivisions;
  const fromOffset = event.timestampNum + previousDurationDivisions;
  simultaneousEvents.forEach((entry) => writeValue(entry, nextDurationDivisions));
  if (delta > 0) {
    consumeVoiceEventsForDurationExpansion(
      document,
      input.voice,
      fromOffset,
      event.timestampNum + nextDurationDivisions,
      timing.divisions,
      new Set(simultaneousEvents.map((entry) => entry.id)),
    );
    constrainVoiceToMeasure(input.voice, timing.durationDivisions, timing.divisions);
    input.voice.events.sort((a, b) => a.timestampNum - b.timestampNum || Number(a.isChord) - Number(b.isChord));
  } else if (delta < 0) {
    // A shorter value leaves its freed time as rests directly after the note; the following music
    // keeps its onsets (MuseScore Score::changeCRlen, "make shorter and fill with rest",
    // src/engraving/editing/cmd.cpp). The gap is filled below.
    input.voice.events.sort((a, b) => a.timestampNum - b.timestampNum || Number(a.isChord) - Number(b.isChord));
  }
  fillVoiceTimelineGaps(input.staff, input.voiceId, {
    startMeasureNumber: input.measure.measureNumber,
    endMeasureNumber: input.measure.measureNumber,
    preferExactTailRest: delta < 0 && simultaneousEvents.length > 1,
    keepMeasureRhythm: true,
  });
  return true;
}

function ensureMeasure(
  document: ScoreDocumentModel,
  measureNumber: number,
  staffIndex?: number,
  scope?: { corePartId?: string | null },
) {
  for (const part of document.score.parts) {
    if (!commandTargetsPart(part, scope?.corePartId)) continue;
    const staff = part.staves.find((entry) => entry.staffIndex === (staffIndex ?? 1));
    const measure = staff?.measures.find((entry) => entry.measureNumber === measureNumber);
    if (part && staff && measure) return { part, staff, measure };
  }
  return null;
}

function getMeasureKeyFifths(document: ScoreDocumentModel, measureNumber: number, staffIndex: number, ofPart?: ScoreDocumentModel['score']['parts'][number]) {
  for (const part of ofPart ? [ofPart] : document.score.parts) {
    const staff = part.staves.find((entry) => entry.staffIndex === staffIndex);
    if (!staff) continue;
    const measures = [...staff.measures]
      .filter((measure) => measure.measureNumber <= measureNumber)
      .sort((a, b) => b.measureNumber - a.measureNumber);
    for (const measure of measures) {
      const fifths = measure.attributes.find((attribute) => typeof attribute.keyFifths === 'number')?.keyFifths;
      if (typeof fifths === 'number') return fifths;
    }
  }
  return undefined;
}

function upsertLayoutHint(
  document: ScoreDocumentModel,
  input: {
    measureNumber: number;
    partId?: string;
    staffIndex?: number;
    kind: 'newSystem' | 'newPage' | 'staffSpacing' | 'collisionPolicy';
    value: boolean | number | string;
    scope?: 'measure' | 'staff' | 'system' | 'page' | 'part';
  },
) {
  const existing = document.layoutHints.find((hint) => (
    hint.measureNumber === input.measureNumber
    && hint.partId === input.partId
    && hint.staffIndex === input.staffIndex
    && hint.kind === input.kind
  ));
  if (existing) {
    existing.value = input.value;
    existing.scope = input.scope ?? existing.scope;
    return existing;
  }

  const created = {
    id: `layout:${input.partId ?? 'all'}:${input.staffIndex ?? 'all'}:${input.measureNumber}:${input.kind}`,
    scope: input.scope ?? 'measure',
    measureNumber: input.measureNumber,
    partId: input.partId,
    staffIndex: input.staffIndex,
    kind: input.kind,
    value: input.value,
  } as const;
  document.layoutHints.push(created);
  return created;
}

function upsertLyricLine(
  document: ScoreDocumentModel,
  eventId: string,
  verseNumber: number,
  text: string,
  syllabic?: 'single' | 'begin' | 'middle' | 'end',
  extend?: 'start' | 'stop' | 'continue',
) {
  const existing = document.lyricLines.find((line) => line.eventId === eventId && line.verseNumber === verseNumber);
  if (existing) {
    existing.text = text;
    existing.syllabic = syllabic;
    if (extend) existing.extend = extend;
    else delete existing.extend;
    return existing;
  }
  const created: ScoreDocumentModel['lyricLines'][number] = {
    id: `lyric:${eventId}:${verseNumber}`,
    eventId,
    verseNumber,
    text,
    syllabic,
    ...(extend ? { extend } : {}),
  };
  document.lyricLines.push(created);
  return created;
}

/** The line of a syllable goes with it: its end on a later note would stay in the file alone. */
function removeLineEnds(document: ScoreDocumentModel, staff: StaffNode, voiceId: number, from: TimedEvent, verseNumber: number) {
  const lineOf = (eventId: string) => document.lyricLines.find((line) => line.eventId === eventId && line.verseNumber === verseNumber);
  const extend = lineOf(from.id)?.extend;
  if (!extend || extend === 'stop') return;
  const events = staff.measures.flatMap((measure) => measure.voices.filter((voice) => voice.voiceId === voiceId).flatMap((voice) => voice.events));
  for (const event of events.slice(events.findIndex(({ id }) => id === from.id) + 1)) {
    const line = lineOf(event.id);
    if (!line) continue;
    if (line.text) return;
    event.lyrics = (event.lyrics ?? []).filter((lyric) => (lyric.verseNumber ?? 1) !== verseNumber);
    removeLyricLine(document, event.id, verseNumber);
    if (line.extend === 'stop') return;
  }
}
function removeLyricLine(
  document: ScoreDocumentModel,
  eventId: string,
  verseNumber: number,
) {
  document.lyricLines = document.lyricLines.filter((line) => !(line.eventId === eventId && line.verseNumber === verseNumber));
}

function removeDirection(
  document: ScoreDocumentModel,
  measureNumber: number,
  text: string,
  staffIndex?: number,
  kind?: string,
  corePartId?: string | null,
) {
  document.score.parts.forEach((part) => {
    if (corePartId && part.id !== corePartId) return;
    part.staves.forEach((staff) => {
      if (staffIndex != null && staff.staffIndex !== staffIndex) return;
      const measure = staff.measures.find((entry) => entry.measureNumber === measureNumber);
      if (!measure) return;
      const match = measure.directions.find((direction) =>
        direction.value === text
        && (kind ? direction.kind === kind : true)
        && (staffIndex != null ? direction.staffIndex === staffIndex : true));
      if (!match) return;
      measure.directions = measure.directions.filter((direction) => direction.id !== match.id);
      forgetCapoOf(part, match.value);
    });
  });
}

/** A staff has one pedal and one octave line at a time: a new one takes the place of the one that begins at the same beat. */
function replaceLineAt(document: ScoreDocumentModel, { part, measure }: { part: { id: string }; measure: MeasureNode }, kind: 'pedal' | 'octave-shift', command: { startTimestampNum: number; startTimestampDen: number; staffIndex: number }) {
  for (const direction of measure.directions) {
    if (direction.kind !== kind || isLineEnd(direction) || (direction.staffIndex ?? command.staffIndex) !== command.staffIndex) continue;
    if ((direction.timestampNum ?? 0) * command.startTimestampDen === command.startTimestampNum * (direction.timestampDen ?? 1)) removeDirectionById(document, direction.id, measure.measureNumber, part.id);
  }
}

/** Removes one direction; the start of a line, or the words in front of it, take the rest of the line along. */
function removeDirectionById(document: ScoreDocumentModel, directionId: string, measureNumber: number, corePartId?: string | null) {
  // A mark for everyone stands in the top part; the view of another part shows it under an id that names where it is from.
  const top = document.score.parts[0]!;
  const borrowed = corePartId && corePartId !== top.id && directionId.endsWith(`:${top.sourcePartId}`);
  if (borrowed && !document.score.parts.some((part) => part.id === corePartId && part.staves.some((staff) => staff.measures.some((measure) => measure.directions.some((direction) => direction.id === directionId))))) {
    removeDirectionById(document, directionId.slice(0, -top.sourcePartId.length - 1), measureNumber, top.id);
    return;
  }
  for (const part of document.score.parts) {
    if (corePartId && part.id !== corePartId) continue;
    for (const staff of part.staves) {
      const from = staff.measures.findIndex((entry) => entry.measureNumber === measureNumber && entry.directions.some((direction) => direction.id === directionId));
      if (from < 0) continue;
      const first = staff.measures[from]!;
      const removed = first.directions.find((direction) => direction.id === directionId)!;
      const line = isLine(removed) && !isLineEnd(removed) ? removed : dashesOf(first, removed);
      const stop = line ? lineStop(staff, line, from) : null;
      const going = new Set([removed, line, ...(stop ? [stop.direction, ...stop.onTheWay] : [])]);
      staff.measures.slice(from).filter((measure) => measure.directions.some((direction) => going.has(direction)))
        .forEach((measure) => { measure.directions = measure.directions.filter((direction) => !going.has(direction)); });
      forgetCapoOf(part, removed.value);
    }
  }
}

/** Other words in the same mark: where it stands, its font and its box stay as they are. */
function setDirectionText(document: ScoreDocumentModel, directionId: string, text: string, measureNumber: number, corePartId?: string | null): boolean {
  const top = document.score.parts[0]!;
  const id = corePartId && corePartId !== top.id && directionId.endsWith(`:${top.sourcePartId}`) ? directionId.slice(0, -top.sourcePartId.length - 1) : null;
  for (const [wanted, partId] of [[directionId, corePartId], [id, top.id]] as const) {
    for (const part of document.score.parts) {
      if (!wanted || (partId && part.id !== partId)) continue;
      const direction = part.staves.flatMap((staff) => staff.measures.filter((measure) => measure.measureNumber === measureNumber))
        .flatMap((measure) => measure.directions).find((entry) => entry.id === wanted);
      if (!direction || !text || !['words', 'rehearsal'].includes(direction.kind)) continue;
      const kept = direction.source?.says === describeDirection(direction) ? direction.source!.xml : null;
      forgetCapoOf(part, direction.value);
      direction.value = text;
      delete direction.source;
      const texts = kept?.match(/<(words|rehearsal)\b[^>]*>[^<]*<\/\1>/g) ?? [];
      if (texts.length === 1 && !/<sound\b/.test(kept!)) {
        const escaped = text.replace(/&/g, '&amp;').replace(/</g, '&lt;');
        direction.source = { xml: kept!.replace(texts[0]!, texts[0]!.replace(/>[^<]*</, () => `>${escaped}<`)), says: describeDirection(direction) };
      }
      return true;
    }
  }
  return false;
}

function addVisibleTextDirection(input: {
  document: ScoreDocumentModel;
  measureNumber: number;
  text: string;
  idKind: string;
  placement?: string;
  staffIndex?: number;
  partId?: string;
  timestampNum?: number;
  timestampDen?: number;
}) {
  input.document.score.parts.forEach((part) => {
    if (input.partId && part.sourcePartId !== input.partId && part.id !== input.partId) return;
    part.staves.forEach((staff) => {
      if (input.staffIndex != null && staff.staffIndex !== input.staffIndex) return;
      const measure = staff.measures.find((entry) => entry.measureNumber === input.measureNumber);
      if (!measure) return;
      const timestampNum = input.timestampNum ?? 0;
      const timestampDen = input.timestampDen ?? Math.max((measure.attributes[0]?.divisions ?? 1) * 4, 1);
      measure.directions.push({
        id: `${measure.id}:${input.idKind}:${staff.staffIndex}:${timestampNum}:${input.text}`,
        kind: 'words',
        value: input.text,
        placement: input.placement ?? 'above',
        measureNumber: input.measureNumber,
        staffIndex: staff.staffIndex,
        timestampNum,
        timestampDen,
      });
    });
  });
}

function semanticRangeLabel(startMeasureNumber: number, endMeasureNumber: number) {
  return startMeasureNumber === endMeasureNumber
    ? `m.${startMeasureNumber}`
    : `m.${startMeasureNumber}-${endMeasureNumber}`;
}

function analysisTypeLabel(type?: string) {
  if (type === 'romanNumeral') return 'Roman numeral';
  if (type === 'forteSet') return 'Forte set';
  if (type === 'chordScale') return 'Chord-scale';
  if (type === 'neoRiemannian') return 'Neo-Riemannian';
  if (type === 'schenkerian') return 'Schenkerian';
  if (type === 'motivic') return 'Motivic';
  if (type === 'form') return 'Form';
  return 'Analysis';
}

type InstrumentProfile = {
  instrumentName: string;
  /** From the written to the sounding pitch, as in MusicXML. The range is what sounds. */
  chromaticTranspose?: number;
  diatonicTranspose?: number;
  minMidi: number;
  maxMidi: number;
};

const INSTRUMENT_PROFILES: Record<string, InstrumentProfile> = {
  voice: { instrumentName: 'Voice', minMidi: 55, maxMidi: 79 },
  flute: { instrumentName: 'Flute', minMidi: 60, maxMidi: 96 },
  violin: { instrumentName: 'Violin', minMidi: 55, maxMidi: 103 },
  'clarinet-bb': { instrumentName: 'Clarinet in Bb', chromaticTranspose: -2, diatonicTranspose: -1, minMidi: 50, maxMidi: 91 },
  'trumpet-bb': { instrumentName: 'Trumpet in Bb', chromaticTranspose: -2, diatonicTranspose: -1, minMidi: 54, maxMidi: 82 },
  'alto-sax-eb': { instrumentName: 'Alto Sax in Eb', chromaticTranspose: -9, diatonicTranspose: -5, minMidi: 49, maxMidi: 81 },
  cello: { instrumentName: 'Cello', minMidi: 36, maxMidi: 76 },
};

/** The finger of one note; the other technical marks of the note stay. */
function setFingering(event: TimedEvent, finger: string) {
  const written = finger.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const fragments = (event.preservedXml?.notationChildren ?? []).map((fragment) => (
    fragment.startsWith('<technical') ? fragment.replace(/<fingering\b[^>]*?(?:\/>|>[^<]*<\/fingering>)/g, '') : fragment
  )).filter((fragment) => !/^<technical\b[^>]*>\s*<\/technical>$/.test(fragment));
  if (written) {
    const index = fragments.findIndex((fragment) => fragment.startsWith('<technical'));
    if (index < 0) fragments.push(`<technical><fingering>${written}</fingering></technical>`);
    else fragments[index] = fragments[index]!.replace(/<\/technical>$/, `<fingering>${written}</fingering></technical>`);
  }
  event.preservedXml = { ...event.preservedXml, notationChildren: fragments };
}

function ensureNotationFragment(event: TimedEvent, containerTag: string, innerXml: string) {
  const fragments = [...(event.preservedXml?.notationChildren ?? [])].filter((fragment) => !fragment.includes(`<${containerTag}>`));
  fragments.push(`<${containerTag}>${innerXml}</${containerTag}>`);
  event.preservedXml = {
    ...event.preservedXml,
    notationChildren: fragments,
  };
}

/** Where the last note or rest of a bar begins: a jump is obeyed at the end of its bar and stands there. */
function lastOnsetOf(measure: MeasureNode) {
  const last = measure.voices.flatMap((voice) => voice.events).filter((event) => event.durationDivisions > 0)
    .reduce<TimedEvent | null>((late, event) => (late && late.timestampNum / late.timestampDen >= event.timestampNum / event.timestampDen ? late : event), null);
  return last && last.timestampNum > 0 ? { timestampNum: last.timestampNum, timestampDen: last.timestampDen } : {};
}

const TECHNICAL_ELEMENT = /<(down-bow|up-bow|snap-pizzicato|stopped|open-string)\b[^>]*?(?:\/>|>[^<]*<\/\1>)/g;
const ORNAMENT_ELEMENT = /<(trill-mark|mordent|inverted-mordent|turn|inverted-turn)\b[^>]*?(?:\/>|>[^<]*<\/\1>)/g;

/** Sets a mark on a note or chord, in the place of another of its kind, or removes the same one. */
/** MusicXML numbers the lines that are open at the same time from 1 to 6. */
const freeGlissandoNumber = (document: ScoreDocumentModel) => (document.glissandos.length % 6) + 1;

const WAVY_LINE = (type: 'start' | 'stop') => new RegExp(`<wavy-line\\b(?=[^>]*\\btype="${type}")[^>]*?(?:/>|></wavy-line>)`, 'g');

/** Rewrites the ornaments of a note; the element goes when nothing is left in it. */
function changeOrnaments(event: TimedEvent, change: (inner: string) => string) {
  const fragments = event.preservedXml?.notationChildren ?? [];
  const isOrnaments = (fragment: string) => /^\s*<ornaments[\s/>]/.test(fragment);
  const inner = change(fragments.filter(isOrnaments).map((fragment) => fragment.replace(/^\s*<ornaments[^>]*>|<\/ornaments>\s*$/g, '')).join('')).trim();
  event.preservedXml = {
    ...event.preservedXml,
    notationChildren: [...fragments.filter((fragment) => !isOrnaments(fragment)), ...(inner ? [`<ornaments>${inner}</ornaments>`] : [])],
  };
}

/** Takes away the trill line that begins at a note, with its end. */
function removeTrillLine(lane: TimedEvent[], event: TimedEvent) {
  const written = (note: TimedEvent) => (note.preservedXml?.notationChildren ?? []).join('');
  if (!WAVY_LINE('start').test(written(event))) return false;
  changeOrnaments(event, (inner) => inner.replace(WAVY_LINE('start'), ''));
  for (const note of lane.slice(lane.indexOf(event))) {
    if (note !== event && WAVY_LINE('start').test(written(note))) break;
    if (!WAVY_LINE('stop').test(written(note))) continue;
    changeOrnaments(note, (inner) => inner.replace(WAVY_LINE('stop'), ''));
    break;
  }
  return true;
}

/** Sets a trill with its line from one note to another, or takes the line away that begins there. */
function toggleTrillLine(lane: TimedEvent[], first: TimedEvent, last: TimedEvent) {
  const had = removeTrillLine(lane, first);
  if (!had) {
    const written = (note: TimedEvent) => (note.preservedXml?.notationChildren ?? []).join('');
    const [from, to] = [lane.indexOf(first), lane.indexOf(last)];
    // Two lines do not run at once: one that reaches into the new one goes, and a trill under it with its sign.
    lane.slice(0, to + 1).forEach((note, index) => {
      if (!WAVY_LINE('start').test(written(note))) return;
      const end = lane.findIndex((other, at) => at >= index && WAVY_LINE('stop').test(written(other)));
      // One that a file left open, or that ends in another voice, stays as it is.
      if (index < from && end < from) return;
      removeTrillLine(lane, note);
      if (index > from) changeOrnaments(note, (inner) => inner.replace(/<trill-mark\b[^>]*?(?:\/>|><\/trill-mark>)/g, ''));
    });
  }
  changeOrnaments(first, (inner) => `${had ? '' : '<trill-mark/>'}${inner.replace(ORNAMENT_ELEMENT, '')}${had ? '' : '<wavy-line type="start" number="1"/>'}`);
  if (!had) changeOrnaments(last, (inner) => `${inner}<wavy-line type="stop" number="1"/>`);
}

const SCALE_ORNAMENTS: readonly string[] = ['trill-mark', 'mordent', 'inverted-mordent', 'turn', 'inverted-turn'];

/** Whether a note or its chord has this mark, so that the same command would take it away. */
export function hasNoteMark(document: ScoreDocumentModel, chord: readonly TimedEvent[], event: TimedEvent, mark: NoteMark) {
  const ids = new Set(chord.map((note) => note.id));
  if (mark.startsWith('tremolo-')) return document.tremolos.some((tremolo) => tremolo.eventId === event.id && tremolo.type === 'single' && tremolo.lines === Number(mark.slice(-1)));
  if (mark.startsWith('arpeggio')) return document.arpeggios.some((arpeggio) => arpeggio.eventId === event.id && !arpeggio.nonArpeggiate && arpeggio.direction === (mark === 'arpeggio' ? undefined : mark === 'arpeggio-up' ? 'up' : 'down'));
  if (mark === 'glissando' || mark === 'glissando-wavy') return document.glissandos.some((line) => line.startEventId != null && ids.has(line.startEventId) && (line.lineType ?? 'wavy') === (mark === 'glissando' ? 'solid' : 'wavy'));
  if (ARTICULATION_MARKS.includes(mark)) return chord.some((note) => note.kind === 'note' && Boolean(note.articulations?.includes(mark)));
  return (event.preservedXml?.notationChildren ?? []).some((fragment) => new RegExp(`<${mark}[\\s/>]`).test(fragment));
}

function toggleNoteMark(document: ScoreDocumentModel, voice: VoiceNode, event: TimedEvent, mark: NoteMark, next: TimedEvent | null) {
  const chord = voice.events.filter((other) => other.kind === 'note' && other.timestampNum === event.timestampNum && (other.durationDivisions === 0) === (event.durationDivisions === 0));
  if (mark.startsWith('tremolo-')) {
    const lines = Number(mark.slice(-1));
    const before = document.tremolos.find((tremolo) => tremolo.eventId === event.id);
    document.tremolos = document.tremolos.filter((tremolo) => tremolo.eventId !== event.id);
    if (before?.type !== 'single' || before.lines !== lines) document.tremolos.push({ id: `tremolo:${event.id}`, eventId: event.id, lines: lines as 1 | 2 | 3, type: 'single' });
    return;
  }
  if (mark.startsWith('arpeggio')) {
    const direction = mark === 'arpeggio' ? undefined : mark === 'arpeggio-up' ? 'up' as const : 'down' as const;
    const before = document.arpeggios.find((arpeggio) => arpeggio.eventId === event.id);
    const ids = new Set(chord.map((note) => note.id));
    document.arpeggios = document.arpeggios.filter((arpeggio) => !ids.has(arpeggio.eventId));
    // MusicXML writes the sign at every note of the chord.
    if (!before || before.nonArpeggiate || before.direction !== direction) {
      for (const id of ids) document.arpeggios.push({ id: `arpeggio:${id}`, eventId: id, direction });
    }
    return;
  }
  if (mark === 'glissando' || mark === 'glissando-wavy') {
    const lineType = mark === 'glissando' ? 'solid' as const : 'wavy' as const;
    const ids = new Set<string | undefined>(chord.map((note) => note.id));
    const before = document.glissandos.find((line) => ids.has(line.startEventId));
    document.glissandos = document.glissandos.filter((line) => !ids.has(line.startEventId));
    if (!next || (before && (before.lineType ?? 'wavy') === lineType)) return;
    document.glissandos.push({
      id: `gliss:${event.id}:${next.id}`,
      number: freeGlissandoNumber(document),
      startEventId: event.id,
      stopEventId: next.id,
      lineType,
    });
    return;
  }
  if (ARTICULATION_MARKS.includes(mark)) {
    // Wherever it stands in the chord it is the chord's: one of a kind before the next note, one after the note.
    const others = mark === 'breath-mark' || mark === 'caesura' ? ['breath-mark', 'caesura'] : ['scoop', 'plop', 'doit', 'falloff'];
    const had = chord.some((note) => note.kind === 'note' && note.articulations?.includes(mark));
    for (const note of chord) note.articulations = (note.articulations ?? []).filter((name) => !others.includes(name));
    if (!had) event.articulations = [...event.articulations ?? [], mark];
    return;
  }
  const technical = (PLAYING_MARKS as readonly string[]).includes(mark);
  const container = technical ? 'technical' : 'ornaments';
  const element = technical ? TECHNICAL_ELEMENT : ORNAMENT_ELEMENT;
  const fragments = event.preservedXml?.notationChildren ?? [];
  const isOrnaments = (fragment: string) => new RegExp(`^\\s*<${container}[\\s/>]`).test(fragment);
  const old = fragments.filter(isOrnaments);
  const had = old.some((fragment) => new RegExp(`<${mark}[\\s/>]`).test(fragment));
  const kept = old
    .map((fragment) => fragment.replace(new RegExp(`^\\s*<${container}[^>]*>|</${container}>\\s*$`, 'g'), '').replace(element, '').replace(/<accidental-mark\b[^>]*>[^<]*<\/accidental-mark>/g, ''))
    .join('').trim();
  const inner = `${had ? '' : `<${mark}/>`}${had ? kept.replace(/<wavy-line\b[^>]*\/>/g, '') : kept}`;
  event.preservedXml = {
    ...event.preservedXml,
    notationChildren: [...fragments.filter((fragment) => !isOrnaments(fragment)), ...(inner ? [`<${container}>${inner}</${container}>`] : [])],
  };
}

function buildInsertedEvent(
  measure: ScoreDocumentModel['score']['parts'][number]['staves'][number]['measures'][number],
  command: Extract<ValidatedScoreCommand, { type: 'insertNote' | 'insertRest' | 'insertNoteAt' | 'insertRestAt' }>,
  insertionOffset: number,
  divisions: number,
  measureDurationDivisions: number,
): TimedEvent {
  const durationDivisions = clampDurationToMeasure(
    measureDurationDivisions,
    insertionOffset,
    requestedDurationDivisions(command.durationType, command.isDotted, divisions),
  );
  const guitar = 'guitar' in command && command.guitar
    ? copyDocument(command.guitar) as Extract<TimedEvent, { kind: 'note' }>['guitar']
    : undefined;
  const eventCount = measure.voices.reduce((sum, voice) => sum + voice.events.length, 0);
  const idBase = `${measure.id}:event:${command.voiceId}:${insertionOffset}:${Date.now()}:${eventCount}`;
  const existingIds = new Set(measure.voices.flatMap(voice => voice.events.map(event => event.id)));
  let id = idBase;
  for (let suffix = 1; existingIds.has(id); suffix += 1) id = `${idBase}:${suffix}`;
  const common = {
    id,
    kind: command.type === 'insertNote' ? 'note' as const : 'rest' as const,
    measureNumber: measure.measureNumber,
    staffIndex: command.staffIndex,
    voiceId: command.voiceId,
    timestampNum: insertionOffset,
    timestampDen: Math.max(divisions * 4, 1),
    durationDivisions,
    durationType: command.durationType,
    isDotted: command.isDotted,
    isChord: Boolean('asChord' in command && command.asChord),
    notehead: 'notehead' in command && command.notehead === 'slash' ? 'slash' as const : undefined,
    stem: 'stem' in command && command.stem === 'none' ? 'none' as const : undefined,
    articulations: [],
    tieStart: false,
    lyrics: [],
  };

  if (command.type === 'insertNote' || command.type === 'insertNoteAt') {
    return {
      ...common,
      kind: 'note',
      pitch: {
        step: command.step,
        alter: command.alter,
        octave: command.octave,
      },
      writtenAccidental: command.writtenAccidental,
      guitar,
      ...('drumKey' in command && command.drumKey != null ? { unpitched: { key: command.drumKey } } : {}),
    };
  }

  return {
    ...common,
    kind: 'rest',
  };
}

/** Counts the rests of one batch; with the revision of the document their ids are the same on every run. */
const restIds = { revision: 0, serial: 0 };
/** A position alone does not tell two events apart: it means another place once the part counts finer. */
const newIdPart = () => `${restIds.revision}.${restIds.serial += 1}`;

function buildRestEventFromSpan(
  measure: ScoreDocumentModel['score']['parts'][number]['staves'][number]['measures'][number],
  divisions: number,
  staffIndex: number,
  voiceId: number,
  insertionOffset: number,
  durationDivisions: number,
): TimedEvent {
  const duration = describeDuration(durationDivisions, divisions);
  return {
    id: `${measure.id}:event:${voiceId}:${insertionOffset}:rest:${newIdPart()}`,
    kind: 'rest',
    measureNumber: measure.measureNumber,
    staffIndex,
    voiceId,
    timestampNum: insertionOffset,
    timestampDen: Math.max(divisions * 4, 1),
    durationDivisions,
    durationType: duration.type,
    isDotted: duration.dotted,
    isChord: false,
    articulations: [],
    tieStart: false,
    lyrics: [],
  };
}

/**
 * What a value written on a unit of a tuplet does to the tuplet (MuseScore `Score::setNoteRest`): it
 * counts in the tuplet's own time, takes the units it covers and leaves rests for what it cut. Null
 * when it does not end inside the tuplet, or the unit lies in two tuplets at once.
 */
function planValueInsideTuplet(
  document: ScoreDocumentModel,
  staff: ScoreDocumentModel['score']['parts'][number]['staves'][number],
  measure: ScoreDocumentModel['score']['parts'][number]['staves'][number]['measures'][number],
  voice: VoiceNode,
  root: TimedEvent,
  durationType: string,
  isDotted: boolean | undefined,
) {
  const spans = document.tuplets.filter((tuplet) => tuplet.eventIds.includes(root.id));
  if (spans.length !== 1) return null;
  const tuplet = spans[0]!;
  const actual = tuplet.actualNotes ?? 3;
  const normal = tuplet.normalNotes ?? 2;
  const units = voice.events.filter((event) => tuplet.eventIds.includes(event.id));
  if (units.length !== tuplet.eventIds.length) return null;
  const { divisions: before } = resolveMeasureTiming(staff, measure);

  // The part may have to count finer to hold the value and the rests after it.
  for (const factor of [1, 2, 4, 8]) {
    if (factor > 1) unifyPartDivisions(staff, before * factor);
    const { divisions } = resolveMeasureTiming(staff, measure);
    const values = buildNotatableDurations(divisions, { tuplet: { actualNotes: actual, normalNotes: normal } });
    const duration = values.find((candidate) => candidate.type === durationType && candidate.dotted === Boolean(isDotted))?.value;
    if (!duration) continue;
    if (root.timestampNum + duration > Math.max(...units.map((event) => event.timestampNum + event.durationDivisions))) return null;
    const stop = root.timestampNum + duration;
    const covered = voice.events.filter((event) => event.timestampNum >= root.timestampNum && event.timestampNum < stop && event.durationDivisions > 0);
    let freed = Math.max(stop, ...covered.map((event) => event.timestampNum + event.durationDivisions)) - stop;
    const rests: Array<{ duration: number; type: string; dotted: boolean }> = [];
    while (freed > 0) {
      const value = values.find((candidate) => candidate.value <= freed);
      if (!value) break;
      rests.unshift({ duration: value.value, type: value.type, dotted: value.dotted });
      freed -= value.value;
    }
    if (freed === 0) return { tuplet, duration, freedFrom: stop, rests, coveredIds: covered.map((event) => event.id) };
  }
  return null;
}

function buildRestEventsForSpan(
  measure: ScoreDocumentModel['score']['parts'][number]['staves'][number]['measures'][number],
  divisions: number,
  staffIndex: number,
  voiceId: number,
  startOffset: number,
  durationDivisions: number,
  preferredChunkDivisions: number,
  /** Meter of the bar; rests follow its beat grid (compound x/8 meters beat in dotted quarters). */
  timeSignature?: EffectiveTimeSignature | null,
  /** False for one rest that is there already, or where one note was: a dotted value stays dotted. */
  joined = true,
) {
  const rests: TimedEvent[] = [];
  let offset = startOffset;
  const chunks = decomposeRestSpanDivisions(
    durationDivisions,
    divisions,
    Math.max(1, preferredChunkDivisions),
    startOffset,
    timeSignature,
    joined,
  );

  for (const nextDuration of chunks) {
    rests.push(buildRestEventFromSpan(measure, divisions, staffIndex, voiceId, offset, nextDuration));
    offset += nextDuration;
  }

  return rests;
}

type EventVoiceContext = NonNullable<ReturnType<typeof findVoice>>;

const wavyLines = (note: TimedEvent) => (note.preservedXml?.notationChildren ?? []).filter((fragment) => fragment.includes('<wavy-line')).join('');

/** The wavy lines of a voice: where each begins and ends, and the beginnings and ends without the other. */
function readTrillLines(lane: readonly TimedEvent[]) {
  const ends = new Map<string, TimedEvent>();
  const alone = new Map<TimedEvent, 'start' | 'stop'>();
  let open: TimedEvent | null = null;
  for (const note of lane) {
    const written = wavyLines(note);
    if (!written) continue;
    const [starts, stops] = [WAVY_LINE('start').test(written), WAVY_LINE('stop').test(written)];
    if (stops && open) { ends.set(open.id, note); open = null; }
    else if (stops && starts) { ends.set(note.id, note); continue; }
    else if (stops) alone.set(note, 'stop');
    if (!starts) continue;
    if (open) alone.set(open, 'start');
    open = note;
  }
  if (open) alone.set(open, 'start');
  return { ends, alone };
}

/**
 * A trill line whose last note went ends at the note before it, one whose first note went is gone, and
 * half a line that was pasted is none. What a file left open stays open.
 */
function repairTrillLines(nextDocument: ScoreDocumentModel, previousDocument: ScoreDocumentModel) {
  const lanesOf = (document: ScoreDocumentModel) => {
    const lanes = new Map<string, TimedEvent[]>();
    for (const part of document.score.parts) for (const staff of part.staves) for (const measure of staff.measures) for (const voice of measure.voices) {
      const key = `${part.id}:${staff.staffIndex}:${voice.voiceId}`;
      const lane = lanes.get(key) ?? [];
      if (!lanes.has(key)) lanes.set(key, lane);
      for (const event of voice.events) if (event.kind === 'note') lane.push(event);
    }
    return lanes;
  };
  let before: Map<string, TimedEvent[]> | null = null;
  for (const [key, lane] of lanesOf(nextDocument)) {
    if (!lane.some((note) => wavyLines(note))) continue;
    const { alone } = readTrillLines(lane);
    if (!alone.size) continue;
    before ??= lanesOf(previousDocument);
    const oldLane = before.get(key) ?? [];
    const old = readTrillLines(oldLane);
    const wasAlone = new Set([...old.alone].map(([note, half]) => `${note.id}:${half}`));
    const places = new Map(lane.map((note, index) => [note.id, index]));
    for (const [note, half] of alone) {
      if (wasAlone.has(`${note.id}:${half}`)) continue;
      const oldEnd = half === 'start' ? old.ends.get(note.id) : undefined;
      const until = oldEnd ? oldLane.findLastIndex((entry) => entry.measureNumber === oldEnd.measureNumber && entry.timestampNum / entry.timestampDen === oldEnd.timestampNum / oldEnd.timestampDen) : -1;
      // Another note of the last chord, or the nearest one before it that is still there.
      const end = oldLane.slice(0, until + 1).findLast((entry) => entry.durationDivisions > 0 && (places.get(entry.id) ?? -1) >= places.get(note.id)!);
      const number = /<wavy-line\b(?=[^>]*\btype="start")[^>]*\bnumber="(\d+)"/.exec(wavyLines(note))?.[1] ?? '1';
      if (end) changeOrnaments(lane[places.get(end.id)!]!, (inner) => `${inner}<wavy-line type="stop" number="${number}"/>`);
      else changeOrnaments(note, (inner) => inner.replace(WAVY_LINE(half), ''));
    }
  }
}

function deleteTimedEvent(document: ScoreDocumentModel, context: EventVoiceContext, event: TimedEvent) {
  const index = context.voice.events.indexOf(event);
  if (index < 0) return;
  // Grace notes share the onset but are not chord tones: deleting the main note of a grace leaves
  // a rest, not the grace note alone in a gap.
  const graceEventIds = new Set((document.graceNotes ?? []).map((link) => link.eventId));
  const remainingTones = context.voice.events.filter(entry => (
    entry !== event && entry.kind === 'note' && !graceEventIds.has(entry.id)
    && timestampsEqual(entry.timestampNum, entry.timestampDen, event.timestampNum, event.timestampDen)
  ));
  const inTuplet = document.tuplets.some((tuplet) => tuplet.eventIds.includes(event.id));
  if (graceEventIds.has(event.id)) {
    context.voice.events.splice(index, 1);
  } else if (inTuplet && event.kind === 'rest') {
    // A rest unit of a tuplet is already what Delete leaves behind.
    return;
  } else if (inTuplet && remainingTones.length === 0) {
    // The unit stays a unit of its tuplet, as a rest of the same value and identity.
    const { id, measureNumber, staffIndex, voiceId, timestampNum, timestampDen, durationDivisions, durationType, isDotted } = event;
    context.voice.events.splice(index, 1, {
      id, kind: 'rest', measureNumber, staffIndex, voiceId, timestampNum, timestampDen, durationDivisions, durationType, isDotted,
      isChord: false,
    } as TimedEvent);
    // The rest keeps the id: drop what belongs to a note, keep the tuplet membership.
    document.slurs = document.slurs.filter((slur) => slur.startEventId !== id && slur.stopEventId !== id);
    document.graceNotes = document.graceNotes.filter((link) => link.eventId !== id);
    document.lyricLines = document.lyricLines.filter((line) => line.eventId !== id);
    document.fermataEventIds.delete(id);
    return;
  } else if (event.kind === 'note' && remainingTones.length > 0) {
    context.voice.events.splice(index, 1);
    if (!event.isChord) remainingTones[0]!.isChord = false;
  } else {
    const timing = resolveMeasureTiming(context.staff, context.measure);
    // One value leaves one rest of that value, wherever it begins.
    const rests = isRepresentableDuration(event.durationDivisions, timing.divisions)
      ? [buildRestEventFromSpan(context.measure, timing.divisions, event.staffIndex, event.voiceId, event.timestampNum, event.durationDivisions)]
      : buildRestEventsForSpan(
          context.measure, timing.divisions, event.staffIndex, event.voiceId,
          event.timestampNum, event.durationDivisions, event.durationDivisions,
          timing.timeSignature, false,
        );
    context.voice.events.splice(index, 1, ...rests);
  }
  removeDeletedEventReferences(document, new Set([event.id]));
}

/** One rest for the whole bar, in every meter, where a voice has nothing but rests. */
function restWholeBar(document: ScoreDocumentModel, staff: StaffNode, measure: MeasureNode, voice: VoiceNode, timing = resolveMeasureTiming(staff, measure)) {
  if (voice.events.some((event) => event.kind !== 'rest' || event.hidden || (event.lyrics?.length ?? 0) > 0)) return;
  const { divisions, durationDivisions } = timing;
  // A short bar at the start or the end of the score keeps the length it has.
  const length = voice.events.length ? voice.events.reduce((sum, event) => sum + event.durationDivisions, 0) : durationDivisions;
  if (length !== durationDivisions) return;
  removeDeletedEventReferences(document, new Set(voice.events.map((event) => event.id)));
  const { durationType: _type, isDotted: _dotted, dotCount: _dots, ...rest } = buildRestEventFromSpan(measure, divisions, staff.staffIndex, voice.voiceId, 0, durationDivisions);
  voice.events = [{ ...rest, kind: 'rest', measureRest: 'untyped' } as TimedEvent];
}

function deleteEventAndPairedGuitarNote(document: ScoreDocumentModel, context: EventVoiceContext, event: TimedEvent) {
  // Resolve the matching tone before mutating either chord. A positional
  // fallback is useful for entry, but must never delete a different pitch.
  const paired = event.kind === 'note' ? findPairedTabNotationTimedEvent(
    context.part, context.staff.staffIndex, event.measureNumber, event.voiceId,
    event.timestampNum, event.timestampDen, event,
  ) : null;
  const expectedPitch = event.kind === 'note' && paired
    ? pitchForPairedGuitarStaff(context.part, context.staff.staffIndex, paired.isTab, event.pitch)
    : null;
  deleteTimedEvent(document, context, event);
  if (paired?.event.kind === 'note' && expectedPitch
    && pitchMidiNumber(paired.event.pitch) === pitchMidiNumber(expectedPitch)) {
    deleteTimedEvent(document, { ...paired, part: context.part }, paired.event);
  }
}

function mirrorGuitarInsertionToPairedStaff(input: {
  part: ScoreDocumentModel['score']['parts'][number];
  sourceStaffIndex: number;
  command: Extract<ValidatedScoreCommand, { type: 'insertNoteAt' | 'insertNote' }>;
  sourceInserted: TimedEvent;
}) {
  if (input.sourceInserted.kind !== 'note') return;
  const paired = findPairedStaffVoice(
    input.part,
    input.sourceStaffIndex,
    input.command.measureNumber,
    input.command.voiceId,
  );
  if (!paired) return;

  const sourceIsTab = isTabStaff(input.part, input.sourceStaffIndex);
  const pairedPitch = paired.isTab
    ? notationToTabPitch(input.part, input.sourceInserted.pitch)
    : sourceIsTab
      ? tabToNotationPitch(input.part, input.sourceInserted.pitch)
      : input.sourceInserted.pitch;

  ensureStaffDivisionsForDuration(paired.staff, paired.measure.measureNumber, input.command.durationType, input.command.isDotted);
  const pairedTiming = resolveMeasureTiming(paired.staff, paired.measure);
  const pairedInsertionOffset = timestampToDivisionsOffset(
    pairedTiming.divisions,
    input.sourceInserted.timestampNum,
    input.sourceInserted.timestampDen,
  );
  const preferredFret = paired.isTab
    ? findPreviousGuitarHandPosition(paired.voice, pairedInsertionOffset)
    : undefined;

  let guitar = paired.isTab
    ? resolveSyncedGuitarFingering({
      part: input.part,
      pitch: pairedPitch,
      requested: 'guitar' in input.command ? input.command.guitar : undefined,
      preferredFret,
    })
    : undefined;

  if (paired.isTab && 'asChord' in input.command && input.command.asChord && !input.command.guitar) {
    const existingChordNotes = paired.voice.events.filter((event): event is Extract<TimedEvent, { kind: 'note' }> => (
      event.kind === 'note'
      && event.timestampNum === pairedInsertionOffset
    ));
    const tuning = tuningForPart(input.part, existingChordNotes.find((event) => event.guitar?.tuning)?.guitar?.tuning);
    const fingerings = chooseDistinctGuitarFingeringsForPitches(
      [...existingChordNotes.map((event) => event.pitch), pairedPitch],
      tuning,
      [...existingChordNotes.map((event) => event.guitar?.string), undefined],
      preferredFret,
    );
    if (!fingerings) return;
    existingChordNotes.forEach((event, index) => {
      const fingering = fingerings[index]!;
      event.guitar = {
        ...event.guitar,
        string: fingering.string,
        fret: fingering.fret,
      };
    });
    const newFingering = fingerings[fingerings.length - 1]!;
    guitar = { string: newFingering.string, fret: newFingering.fret };
  }
  if (paired.isTab && !guitar) return;
  const pairedDuration = requestedDurationDivisions(input.command.durationType, input.command.isDotted, pairedTiming.divisions);
  const pairedCommand = {
    ...input.command,
    staffIndex: paired.staff.staffIndex,
    step: pairedPitch.step,
    alter: pairedPitch.alter ?? 0,
    octave: pairedPitch.octave,
    guitar,
  };

  if ('asChord' in input.command && input.command.asChord) {
    const hasRhythmicRoot = paired.voice.events.some((event) => (
      !event.isChord
      && event.kind === 'note'
      && event.timestampNum === pairedInsertionOffset
    ));
    const duplicatePitch = paired.voice.events.some((event) => (
      event.kind === 'note'
      && event.timestampNum === pairedInsertionOffset
      && event.pitch.step === pairedPitch.step
      && event.pitch.alter === (pairedPitch.alter ?? 0)
      && event.pitch.octave === pairedPitch.octave
    ));
    if (!hasRhythmicRoot || duplicatePitch) return;

    paired.voice.events.push(buildInsertedEvent(
      paired.measure,
      pairedCommand,
      pairedInsertionOffset,
      pairedTiming.divisions,
      pairedTiming.durationDivisions,
    ));
    paired.voice.events.sort((a, b) => (
      a.timestampNum - b.timestampNum
      || Number(a.isChord) - Number(b.isChord)
    ));
    return;
  }

  const pairedRestIndex = paired.voice.events.findIndex((event) => (
    !event.isChord
    && event.kind === 'rest'
    && event.timestampNum === pairedInsertionOffset
    && event.timestampNum + event.durationDivisions >= pairedInsertionOffset + pairedDuration
  ));
  const pairedRest = pairedRestIndex >= 0 ? paired.voice.events[pairedRestIndex] ?? null : null;
  if (!pairedRest) return;

  const inserted = buildInsertedEvent(
    paired.measure,
    pairedCommand,
    pairedInsertionOffset,
    pairedTiming.divisions,
    pairedTiming.durationDivisions,
  );
  paired.voice.events.splice(pairedRestIndex, 1);
  const leadingDuration = pairedInsertionOffset - pairedRest.timestampNum;
  const trailingOffset = pairedInsertionOffset + inserted.durationDivisions;
  const trailingDuration = (pairedRest.timestampNum + pairedRest.durationDivisions) - trailingOffset;

  if (leadingDuration > 0) {
    paired.voice.events.push(...buildRestEventsForSpan(
      paired.measure,
      pairedTiming.divisions,
      paired.staff.staffIndex,
      input.command.voiceId,
      pairedRest.timestampNum,
      leadingDuration,
      inserted.durationDivisions,
      pairedTiming.timeSignature,
    ));
  }
  paired.voice.events.push(inserted);
  if (trailingDuration > 0) {
    paired.voice.events.push(...buildRestEventsForSpan(
      paired.measure,
      pairedTiming.divisions,
      paired.staff.staffIndex,
      input.command.voiceId,
      trailingOffset,
      trailingDuration,
      inserted.durationDivisions,
      pairedTiming.timeSignature,
    ));
  }

  paired.voice.events = coalesceAdjacentRestsInMeasure(
    paired.measure,
    pairedTiming.divisions,
    paired.staff.staffIndex,
    input.command.voiceId,
    paired.voice.events,
    undefined,
    pairedTiming.timeSignature,
  ).sort((a, b) => (
    a.timestampNum - b.timestampNum
    || Number(a.isChord) - Number(b.isChord)
  ));
}

type StaffTimelineEntry = {
  measure: ScoreDocumentModel['score']['parts'][number]['staves'][number]['measures'][number];
  startOffset: number;
  durationDivisions: number;
  divisions: number;
};

type AbsoluteVoiceEvent = {
  event: TimedEvent;
  absStart: number;
  divisions: number;
};

type AbsoluteTimedDirection = {
  direction: ScoreDocumentModel['score']['parts'][number]['staves'][number]['measures'][number]['directions'][number];
  absStart: number;
  /** At the end of its bar, as the end of a line: not at the beginning of the next one. */
  atEnd?: boolean;
};

type AbsoluteClef = { clef: MeasureAttributes['clefs'][number]; absStart: number };

type TimeSignatureRebarSnapshot = {
  clefs: AbsoluteClef[];
  partId: string;
  staffIndex: number;
  voices: Array<{
    voiceId: number;
    events: AbsoluteVoiceEvent[];
  }>;
  directions: AbsoluteTimedDirection[];
  minimumDurationDivisions: number;
  /** Jumps that wait for the new bars, and the last bar of the new meter. */
  jumps: Array<{ measure: MeasureNode; direction: DirectionNode }>;
  lastMeasureNumber: number;
};

type EventFragmentIdentity = {
  firstFragmentId: string;
  lastFragmentId: string;
  fragmentIds: string[];
};

type EventFragmentIdentityMap = Map<string, EventFragmentIdentity>;
type ClipboardLaneMapping = {
  sourceStaffIndex: number;
  sourceVoiceId: number;
  targetStaffIndex: number;
  targetVoiceId: number;
};
type ClipboardEventIdentity = {
  selectionEventId: string;
  slurStartEventId: string;
  slurStopEventId: string;
};

function getOrCreateVoiceForMeasure(
  measure: ScoreDocumentModel['score']['parts'][number]['staves'][number]['measures'][number],
  voiceId: number,
) {
  const existing = measure.voices.find((voice) => voice.voiceId === voiceId);
  if (existing) return existing;
  const voice: VoiceNode = {
    id: `${measure.id}:voice:${voiceId}`,
    voiceId,
    events: [],
  };
  measure.voices.push(voice);
  return voice;
}

function buildStaffTimeline(
  staff: ScoreDocumentModel['score']['parts'][number]['staves'][number],
): StaffTimelineEntry[] {
  let startOffset = 0;
  // Read in one pass. Asking for the bars one by one looks back through the staff for each of them.
  const timings = new Map<number, ReturnType<typeof buildEffectiveMeasureTimingsFromStaff>[number]>();
  for (const timing of buildEffectiveMeasureTimingsFromStaff(staff)) if (!timings.has(timing.measure.measureNumber)) timings.set(timing.measure.measureNumber, timing);
  return staff.measures.map((measure) => {
    const timing = timings.get(measure.measureNumber)!;
    const entry = {
      measure,
      startOffset,
      durationDivisions: timing.durationDivisions,
      divisions: timing.divisions,
    };
    startOffset += timing.durationDivisions;
    return entry;
  });
}

function getTimelineEntryForMeasure(
  timeline: StaffTimelineEntry[],
  measureNumber: number,
) {
  return timeline.find((entry) => entry.measure.measureNumber === measureNumber) ?? null;
}

function getTimelineEntryForAbsoluteOffset(
  timeline: StaffTimelineEntry[],
  absOffset: number,
) {
  // The bars follow on each other: the last one that begins at or before the place holds it.
  let low = 0;
  let high = timeline.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (timeline[middle]!.startOffset <= absOffset) low = middle + 1;
    else high = middle;
  }
  const entry = timeline[low - 1];
  return entry && absOffset < entry.startOffset + entry.durationDivisions ? entry : timeline[timeline.length - 1] ?? null;
}

function sortAbsoluteVoiceEvents(events: AbsoluteVoiceEvent[]) {
  return events.sort((left, right) => (
    left.absStart - right.absStart
    || Number(right.event.durationDivisions === 0) - Number(left.event.durationDivisions === 0)
    || Number(left.event.isChord) - Number(right.event.isChord)
  ));
}

function followSelectionRemap(selectionRemap: SelectionRemap, eventId: string) {
  let nextEventId = eventId;
  const seen = new Set<string>();
  while (selectionRemap[nextEventId] && !seen.has(nextEventId)) {
    seen.add(nextEventId);
    nextEventId = selectionRemap[nextEventId]!;
  }
  return nextEventId;
}

function findPartStaff(
  document: ScoreDocumentModel,
  partId: string,
  staffIndex: number,
) {
  const part = document.score.parts.find((entry) => entry.id === partId || entry.sourcePartId === partId) ?? null;
  const staff = part?.staves.find((entry) => entry.staffIndex === staffIndex) ?? null;
  return part && staff ? { part, staff } : null;
}

function buildTargetAbsoluteOffset(
  staff: ScoreDocumentModel['score']['parts'][number]['staves'][number],
  targetOffset: ClipboardTargetOffset,
) {
  const timeline = buildStaffTimeline(staff);
  const measureEntry = getTimelineEntryForMeasure(timeline, targetOffset.measureNumber);
  if (!measureEntry) return null;
  return measureEntry.startOffset + timestampToDivisionsOffset(
    measureEntry.divisions,
    targetOffset.timestampNum,
    targetOffset.timestampDen,
  );
}

/**
 * Where each copied lane lands. Staves keep their distance from the first copied staff
 * (a grand-staff bar pasted on the upper staff fills both staves); lanes below the last
 * staff of the target part join that staff as further voices. A lane keeps its input voice (1-4) and is written in
 * the voice numbering the target staff already uses (voice 5 on a MuseScore left hand), so
 * a paste overwrites the destination voice instead of adding a parallel one.
 */
function resolveClipboardLaneMappings(
  document: ScoreDocumentModel,
  targetPart: ScoreDocumentModel['score']['parts'][number],
  targetStaffIndex: number,
  clipboardData: ScoreClipboardPayload,
) {
  const lanes = [...clipboardData.lanes].sort((left, right) => (
    left.sourceStaffIndex - right.sourceStaffIndex
    || left.sourceVoiceId - right.sourceVoiceId
  ));
  if (lanes.length === 0) return [] satisfies ClipboardLaneMapping[];
  const firstSourceStaffIndex = Math.min(...lanes.map((lane) => lane.sourceStaffIndex));
  const lastTargetStaffIndex = Math.max(
    targetStaffIndex,
    ...targetPart.staves.map((staff) => staff.staffIndex),
  );
  const assigned = new Set<string>();
  const mappings: ClipboardLaneMapping[] = [];

  for (const lane of lanes) {
    const offsetStaffIndex = targetStaffIndex + (lane.sourceStaffIndex - firstSourceStaffIndex);
    // Pasted on the left hand, the left hand of the copy has no staff there and is left out, as in MuseScore; both hands
    // on one staff were unreadable. An instrument with a single staff takes them as further voices (a piano bar on a flute).
    if (offsetStaffIndex > lastTargetStaffIndex && targetPart.staves.length > 1) continue;
    const laneTargetStaffIndex = Math.min(offsetStaffIndex, lastTargetStaffIndex);
    if (!targetPart.staves.some((staff) => staff.staffIndex === laneTargetStaffIndex)) continue;
    const location = { corePartId: targetPart.id, staffIndex: laneTargetStaffIndex };
    const preferredInput = inputVoiceOf(lane.sourceVoiceId);
    // Notes of the left hand that stand on the staff of the right one stay in the voice of the left hand.
    const home = homeStaffOf(lane.sourceVoiceId);
    const crossing = targetPart.staves.length > 1 && home !== lane.sourceStaffIndex
      && lanes.some((other) => other.sourceVoiceId === lane.sourceVoiceId && other.sourceStaffIndex === home);
    const homeTarget = targetStaffIndex + (home - firstSourceStaffIndex);
    if (crossing && targetPart.staves.some((staff) => staff.staffIndex === homeTarget)) {
      const voiceId = storedVoiceFor(document, { corePartId: targetPart.id, staffIndex: homeTarget }, preferredInput);
      if (!assigned.has(`${laneTargetStaffIndex}:${voiceId}`)) {
        assigned.add(`${laneTargetStaffIndex}:${voiceId}`);
        mappings.push({ ...lane, targetStaffIndex: laneTargetStaffIndex, targetVoiceId: voiceId });
        continue;
      }
    }
    // Two copied lanes that share an input voice (voices 1 and 5 on one staff) take the
    // next free input voice instead of merging into one.
    const inputCandidates = [preferredInput, 1, 2, 3, 4].filter((voice, index, all) => all.indexOf(voice) === index);
    const targetVoiceId = inputCandidates
      .map((inputVoice) => storedVoiceFor(document, location, inputVoice))
      .find((voiceId) => !assigned.has(`${laneTargetStaffIndex}:${voiceId}`));
    if (targetVoiceId == null) continue;
    assigned.add(`${laneTargetStaffIndex}:${targetVoiceId}`);
    mappings.push({ ...lane, targetStaffIndex: laneTargetStaffIndex, targetVoiceId });
  }

  return mappings;
}

function cloneClipboardLaneEvents(
  clipboardEvents: ClipboardAbsoluteEvent[],
  mapping: ClipboardLaneMapping,
  targetStaffIndex: number,
  targetAbsoluteOffset: number,
  identityMap: Map<string, ClipboardEventIdentity>,
  revision: number,
) {
  return clipboardEvents
    .filter((entry) => (
      entry.sourceStaffIndex === mapping.sourceStaffIndex
      && entry.sourceVoiceId === mapping.sourceVoiceId
    ))
    .map((entry, index) => {
      const nextEvent = copyDocument(entry.event);
      const nextId = `paste:${revision}:${targetAbsoluteOffset}:${targetStaffIndex}:${mapping.targetVoiceId}:${entry.absStart}:${index}:${entry.event.id}`;
      nextEvent.id = nextId;
      nextEvent.staffIndex = targetStaffIndex;
      nextEvent.voiceId = mapping.targetVoiceId;
      identityMap.set(entry.event.id, {
        selectionEventId: nextId,
        slurStartEventId: nextId,
        slurStopEventId: nextId,
      });
      return {
        event: nextEvent,
        absStart: targetAbsoluteOffset + entry.absStart,
        divisions: entry.event.timestampDen > 0 ? Math.max(1, Math.round(entry.event.timestampDen / 4)) : 1,
      };
    });
}

function overwriteAbsoluteTimelineEvents(
  events: AbsoluteVoiceEvent[],
  overwriteStart: number,
  overwriteEnd: number,
) {
  const nextEvents: AbsoluteVoiceEvent[] = [];
  const deletedEventIds = new Set<string>();

  for (const entry of events) {
    const eventEnd = entry.absStart + entry.event.durationDivisions;
    if (eventEnd <= overwriteStart || entry.absStart >= overwriteEnd) {
      nextEvents.push(entry);
      continue;
    }

    const leadingDuration = Math.max(0, overwriteStart - entry.absStart);
    const trailingDuration = Math.max(0, eventEnd - overwriteEnd);
    // What sounds before the paste is shortened, a chord with all its tones; what would sound on after it is cut
    // and leaves rests, as in MuseScore: a note there would begin where nobody wrote one.
    const keepLeading = leadingDuration > 0;
    const keepTrailing = trailingDuration > 0 && entry.event.kind === 'rest';

    if (keepLeading) {
      nextEvents.push({
        event: cloneTimedEventWithDuration(entry.event, leadingDuration, entry.divisions, {
          tieStart: false,
        }),
        absStart: entry.absStart,
        divisions: entry.divisions,
      });
    }

    if (keepTrailing) {
      nextEvents.push({
        event: cloneTimedEventWithDuration(entry.event, trailingDuration, entry.divisions, {
          id: `${entry.event.id}:overwrite-tail:${newIdPart()}`,
          tieStart: false,
        }),
        absStart: overwriteEnd,
        divisions: entry.divisions,
      });
    }

    if (!keepLeading) deletedEventIds.add(entry.event.id);
  }

  return {
    events: sortAbsoluteVoiceEvents(nextEvents),
    deletedEventIds,
  };
}

function buildDocumentEventIdSet(document: ScoreDocumentModel) {
  return new Set(
    document.score.parts.flatMap((part) => part.staves)
      .flatMap((staff) => staff.measures)
      .flatMap((measure) => measure.voices)
      .flatMap((voice) => voice.events)
      .map((event) => event.id),
  );
}

function nextDirectionSpanNumber(
  document: ScoreDocumentModel,
  kind: string,
) {
  const numbers = document.score.parts.flatMap((part) => part.staves)
    .flatMap((staff) => staff.measures)
    .flatMap((measure) => measure.directions)
    .filter((direction) => direction.kind === kind && direction.number != null)
    .map((direction) => direction.number!);
  return numbers.length > 0 ? Math.max(...numbers) + 1 : 1;
}

function pasteClipboardTimedDirections(
  document: ScoreDocumentModel,
  staff: ScoreDocumentModel['score']['parts'][number]['staves'][number],
  targetAbsoluteOffset: number,
  timedDirections: ClipboardTimedDirection[],
  /** How much music the paste replaces. */
  overwritten: number,
) {
  if (timedDirections.length === 0) return;

  const timeline = buildStaffTimeline(staff);
  // Copied chord symbols take the place of those over the replaced music, a dynamic that of the one at its note.
  const hasHarmony = timedDirections.some((entry) => entry.direction.kind === 'harmony');
  const dynamics = new Set(timedDirections.filter((entry) => entry.direction.kind === 'dynamics').map((entry) => entry.absStart));
  if (overwritten > 0) for (const entry of timeline) {
    const offsetOf = (direction: DirectionNode) => entry.startOffset - targetAbsoluteOffset
      + (direction.timestampNum ?? 0) * entry.divisions * 4 / (direction.timestampDen || 1);
    entry.measure.directions = entry.measure.directions.filter((direction) => {
      if (direction.staffIndex != null && direction.staffIndex !== staff.staffIndex) return true;
      const offset = offsetOf(direction);
      if (direction.kind === 'harmony') return !(hasHarmony && offset >= 0 && offset < overwritten);
      return !(direction.kind === 'dynamics' && dynamics.has(offset));
    });
  }
  const remappedNumbers = new Map<string, number>();

  timedDirections
    .slice()
    .sort((left, right) => left.absStart - right.absStart)
    .forEach((entry, index) => {
      const absoluteOffset = targetAbsoluteOffset + entry.absStart;
      // A line that ends at a barline ends in the bar before it, as the copied one does.
      const endsLine = isLineEnd(entry.direction);
      const timelineEntry = getTimelineEntryForAbsoluteOffset(timeline, endsLine ? Math.max(absoluteOffset - 1, 0) : absoluteOffset);
      if (!timelineEntry) return;

      const direction = copyDocument(entry.direction);
      direction.id = `paste:${staff.staffIndex}:direction:${direction.kind}:${absoluteOffset}:${index}`;
      direction.measureNumber = timelineEntry.measure.measureNumber;
      direction.staffIndex = staff.staffIndex;
      direction.timestampNum = absoluteOffset - timelineEntry.startOffset;
      direction.timestampDen = Math.max(timelineEntry.divisions * 4, 1);

      if (direction.number != null && isLine(direction)) {
        const key = `${entry.sourceStaffIndex}:${direction.kind}:${direction.number}`;
        if (!remappedNumbers.has(key)) {
          remappedNumbers.set(key, nextDirectionSpanNumber(document, direction.kind));
        }
        direction.number = remappedNumbers.get(key)!;
      }

      timelineEntry.measure.directions.push(direction);
    });
}

function pasteClipboardSlurs(
  document: ScoreDocumentModel,
  noteSpanners: ScoreClipboardPayload['noteSpanners'],
  identityMap: Map<string, ClipboardEventIdentity>,
) {
  if (noteSpanners.length === 0) return;

  const knownEventIds = buildDocumentEventIdSet(document);
  let nextNumber = document.slurs.length > 0
    ? Math.max(...document.slurs.map((slur) => slur.number).filter(Number.isFinite)) + 1
    : 1;

  noteSpanners.forEach((slur) => {
    const startEventId = slur.startEventId ? identityMap.get(slur.startEventId)?.slurStartEventId : undefined;
    const stopEventId = slur.stopEventId ? identityMap.get(slur.stopEventId)?.slurStopEventId : undefined;
    if (!startEventId || !stopEventId) return;
    if (!knownEventIds.has(startEventId) || !knownEventIds.has(stopEventId)) return;

    document.slurs.push({
      ...slur,
      id: `slur:paste:${nextNumber}:${startEventId}:${stopEventId}`,
      number: nextNumber,
      startEventId,
      stopEventId,
    });
    nextNumber += 1;
  });
}

/** What hangs on the copied notes hangs on the pasted ones: at the first part of a note split by a barline, or at its end. */
function pasteClipboardMarks(
  document: ScoreDocumentModel,
  marks: ScoreClipboardPayload['marks'],
  identityMap: Map<string, ClipboardEventIdentity>,
) {
  if (!marks) return;
  const first = (id: string | undefined) => (id ? identityMap.get(id)?.selectionEventId : undefined);
  const last = (id: string | undefined) => (id ? identityMap.get(id)?.slurStopEventId : undefined);
  const add = <T extends { id: string; eventId: string }>(list: T[], copied: T[]) => copied.forEach((mark) => {
    const eventId = first(mark.eventId);
    if (eventId) list.push({ ...mark, id: `${mark.id}:paste:${eventId}`, eventId });
  });
  add(document.lyricLines, marks.lyricLines);
  add(document.tremolos, marks.tremolos);
  add(document.arpeggios, marks.arpeggios);
  for (const line of marks.glissandos) {
    const startEventId = last(line.startEventId);
    const stopEventId = first(line.stopEventId);
    const number = Math.max(0, ...document.glissandos.map((entry) => entry.number)) + 1;
    if (startEventId && stopEventId) document.glissandos.push({ ...line, id: `glissando:paste:${number}:${startEventId}`, number, startEventId, stopEventId });
  }
  for (const id of marks.fermataEventIds) {
    const eventId = last(id);
    if (eventId) document.fermataEventIds.add(eventId);
  }
}

/**
 * Gives the notes of a copy their strings and frets: those they had, where the pitch is still on
 * them, else new ones near the hand. With `linked` the tablature gets a copy of what goes into the
 * notation staff, in the same voices. False when a chord cannot be played.
 */
function fingerClipboard(part: PartNode, tabStaffIndex: number, clip: ScoreClipboardPayload, lanes: ClipboardLaneMapping[], linked: boolean) {
  const tuning = tuningForPart(part);
  // No staff of a file has such a number.
  const twinStaff = (staffIndex: number) => -1 - staffIndex;
  const twinId = (id: string) => `${id}:tab`;
  // Files of MuseScore have the tablature in voice 5, under voice 1 of the notation: a second voice 1 would double it.
  const tabVoices = [...new Set(part.staves.find((staff) => staff.staffIndex === tabStaffIndex)?.measures.flatMap((measure) => measure.voices.map((voice) => voice.voiceId)) ?? [])];
  const twinVoice = (voiceId: number) => (tabVoices.includes(voiceId) ? voiceId : tabVoices.find((voice) => inputVoiceOf(voice) === inputVoiceOf(voiceId)) ?? voiceId);
  for (const lane of lanes.filter((mapping) => linked || mapping.targetStaffIndex === tabStaffIndex)) {
    const entries = clip.timeline.filter((entry) => entry.sourceStaffIndex === lane.sourceStaffIndex && entry.sourceVoiceId === lane.sourceVoiceId);
    const written = linked ? copyDocument(entries).map((entry) => {
      const { preservedXml: _preserved, ...event } = entry.event;
      return { ...entry, sourceStaffIndex: twinStaff(entry.sourceStaffIndex), event: { ...event, id: twinId(event.id), articulations: [], lyrics: [] } };
    }) : entries;
    let hand: number | undefined;
    const chords = new Map<string, Array<Extract<TimedEvent, { kind: 'note' }>>>();
    written.forEach(({ absStart, event }, index) => {
      if (event.kind !== 'note') return;
      const key = event.durationDivisions === 0 ? `grace ${index}` : String(absStart);
      chords.set(key, [...(chords.get(key) ?? []), event]);
    });
    for (const notes of chords.values()) {
      if (linked) for (const note of notes) note.pitch = notationToTabPitch(part, note.pitch);
      const had = notes.map((note) => clip.fingerings?.[linked ? note.id.slice(0, -':tab'.length) : note.id]);
      const kept = notes.map((note, index) => (had[index] ? fretForMidiOnString(pitchMidiNumber(note.pitch), had[index]!.string, tuning) : null));
      const stays = kept.every((fret) => fret != null) && new Set(had.map((entry) => entry!.string)).size === notes.length;
      const fingering = stays
        ? had.map((entry, index) => ({ string: entry!.string, fret: kept[index]! }))
        : chooseDistinctGuitarFingeringsForPitches(notes.map((note) => note.pitch), tuning, had.map((entry) => entry?.string), hand);
      if (!fingering) return false;
      notes.forEach((note, index) => {
        note.guitar = { ...(had[index]?.techniques ? { techniques: had[index]!.techniques } : {}), ...fingering[index]! };
      });
      const fretted = fingering.map((entry) => entry.fret).filter((fret) => fret > 0);
      if (fretted.length > 0) hand = Math.min(...fretted);
    }
    if (!linked) continue;
    clip.timeline.push(...written);
    const ids = new Set(entries.map((entry) => entry.event.id));
    for (const tuplet of [...(clip.tuplets ?? [])]) {
      if (tuplet.eventIds.some((id) => ids.has(id))) clip.tuplets!.push({ ...tuplet, id: twinId(tuplet.id), eventIds: tuplet.eventIds.map(twinId) });
    }
    for (const grace of [...(clip.graceNotes ?? [])]) {
      if (ids.has(grace.eventId)) clip.graceNotes!.push({ ...grace, id: twinId(grace.id), eventId: twinId(grace.eventId) });
    }
    lanes.push({ sourceStaffIndex: twinStaff(lane.sourceStaffIndex), sourceVoiceId: lane.sourceVoiceId, targetStaffIndex: tabStaffIndex, targetVoiceId: twinVoice(lane.targetVoiceId) });
  }
  return true;
}

function cloneTimedEventWithDuration(
  event: TimedEvent,
  durationDivisions: number,
  divisions: number,
  overrides?: Partial<TimedEvent>,
): TimedEvent {
  const duration = describeDuration(durationDivisions, divisions);
  const clone = copyDocument(event) as TimedEvent;
  clone.durationDivisions = durationDivisions;
  clone.durationType = duration.type;
  clone.isDotted = duration.dotted;
  return {
    ...clone,
    ...overrides,
  } as TimedEvent;
}

function flattenVoiceEventsToAbsoluteTimeline(
  staff: ScoreDocumentModel['score']['parts'][number]['staves'][number],
  voiceId: number,
  /** For callers that only read the events, or hand them to `rewriteVoiceFromAbsoluteTimeline`, which copies them. */
  shared = false,
) {
  const timeline = buildStaffTimeline(staff);
  const events: AbsoluteVoiceEvent[] = [];

  for (const entry of timeline) {
    const voice = entry.measure.voices.find((candidate) => candidate.voiceId === voiceId);
    if (!voice) continue;
    for (const event of voice.events) {
      events.push({
        event: shared ? event : copyDocument(event),
        absStart: entry.startOffset + event.timestampNum,
        divisions: entry.divisions,
      });
    }
  }

  return events.sort((a, b) => (
    a.absStart - b.absStart
    || Number(a.event.isChord) - Number(b.event.isChord)
  ));
}

function dropTrailingRestOnlyMeasures(
  staff: ScoreDocumentModel['score']['parts'][number]['staves'][number],
  events: AbsoluteVoiceEvent[],
) {
  let lastNoteMeasureNumber: number | null = null;
  const timeline = buildStaffTimeline(staff);

  for (const entry of events) {
    if (entry.event.kind !== 'note') continue;
    const timelineEntry = getTimelineEntryForAbsoluteOffset(timeline, entry.absStart);
    if (!timelineEntry) continue;
    lastNoteMeasureNumber = Math.max(lastNoteMeasureNumber ?? timelineEntry.measure.measureNumber, timelineEntry.measure.measureNumber);
  }

  if (lastNoteMeasureNumber == null) return events;

  return events.filter((entry) => {
    if (entry.event.kind !== 'rest') return true;
    const timelineEntry = getTimelineEntryForAbsoluteOffset(timeline, entry.absStart);
    return !timelineEntry || timelineEntry.measure.measureNumber <= lastNoteMeasureNumber;
  });
}

function dropRestOnlyTimelineForOverflowEstimate(
  staff: ScoreDocumentModel['score']['parts'][number]['staves'][number],
  events: AbsoluteVoiceEvent[],
) {
  return events.some((entry) => entry.event.kind === 'note')
    ? dropTrailingRestOnlyMeasures(staff, events)
    : events.filter((entry) => entry.event.kind !== 'rest');
}

function pruneTrailingRestOnlyMeasuresForVoice(
  staff: ScoreDocumentModel['score']['parts'][number]['staves'][number],
  voiceId: number,
  options?: { keepMeasureNumber?: number },
) {
  let lastNoteMeasureNumber: number | null = null;

  for (const measure of staff.measures) {
    const voice = measure.voices.find((entry) => entry.voiceId === voiceId);
    if (voice?.events.some((event) => event.kind === 'note')) {
      lastNoteMeasureNumber = Math.max(lastNoteMeasureNumber ?? measure.measureNumber, measure.measureNumber);
    }
  }

  if (lastNoteMeasureNumber == null) return;

  for (const measure of staff.measures) {
    if (measure.measureNumber <= lastNoteMeasureNumber) continue;
    // A rest value just written in this bar is the user's rhythm, not filler.
    if (measure.measureNumber === options?.keepMeasureNumber) continue;
    // The staff's main voice keeps a whole-bar rest (voice 5 on a left-hand staff); only a
    // secondary voice may disappear from a bar.
    if (voiceId === 1 || voiceId <= Math.min(...measure.voices.map((entry) => entry.voiceId))) {
      const timing = resolveMeasureTiming(staff, measure);
      const voice = getOrCreateVoiceForMeasure(measure, voiceId);
      voice.events = buildRestEventsForSpan(
        measure,
        timing.divisions,
        staff.staffIndex,
        voiceId,
        0,
        timing.durationDivisions,
        timing.durationDivisions,
        timing.timeSignature,
      );
      continue;
    }
    measure.voices = measure.voices
      .map((voice) => voice.voiceId === voiceId
        ? {
          ...voice,
          events: voice.events.filter((event) => event.kind !== 'rest'),
        }
        : voice)
      .filter((voice) => voice.events.length > 0);
  }
}

function buildRestTimelineFragments(
  entry: AbsoluteVoiceEvent,
  absStart: number,
  durationDivisions: number,
  options?: { splitDotted?: boolean },
) {
  const duration = describeDuration(durationDivisions, entry.divisions);
  const isRepresentable = isRepresentableDuration(durationDivisions, entry.divisions);
  const beatDivisions = Math.max(entry.divisions, 1);
  const localStart = absStart % beatDivisions;
  const crossesBeatBoundary = localStart !== 0 && durationDivisions > beatDivisions - localStart;
  const chunkDurations = (!isRepresentable || crossesBeatBoundary || (options?.splitDotted && duration.dotted))
    ? decomposeDurationDivisions(durationDivisions, entry.divisions, Math.max(1, entry.divisions), absStart)
    : [durationDivisions];
  const fragments: AbsoluteVoiceEvent[] = [];
  let cursor = absStart;

  chunkDurations.forEach((nextDuration) => {
    fragments.push({
      event: cloneTimedEventWithDuration(entry.event, nextDuration, entry.divisions, {
        id: `${entry.event.id}:rest-fragment:${newIdPart()}`,
      }),
      absStart: cursor,
      divisions: entry.divisions,
    });
    cursor += nextDuration;
  });

  return fragments;
}

function estimateAbsoluteInsertTimelineEnd(
  events: AbsoluteVoiceEvent[],
  insertionAbsoluteOffset: number,
  insertedDurationDivisions: number,
  absorbedRestDivisions: number,
) {
  const absorbEnd = insertionAbsoluteOffset + absorbedRestDivisions;
  const shiftByDivisions = Math.max(insertedDurationDivisions - absorbedRestDivisions, 0);

  return events.reduce((max, entry) => {
    const eventEnd = entry.absStart + entry.event.durationDivisions;
    if (
      entry.event.kind === 'rest'
      && !entry.event.isChord
      && eventEnd > insertionAbsoluteOffset
      && entry.absStart < absorbEnd
    ) {
      const leadingDuration = Math.max(0, insertionAbsoluteOffset - entry.absStart);
      const trailingDuration = Math.max(0, eventEnd - absorbEnd);
      if (leadingDuration > 0) {
        max = Math.max(max, entry.absStart + leadingDuration);
      }
      if (trailingDuration > 0) {
        max = Math.max(max, absorbEnd + trailingDuration);
      }
      return max;
    }
    if (entry.absStart >= absorbEnd) {
      return Math.max(max, eventEnd + shiftByDivisions);
    }
    if (!entry.event.isChord && eventEnd > insertionAbsoluteOffset) {
      return Math.max(max, insertionAbsoluteOffset + shiftByDivisions + (eventEnd - insertionAbsoluteOffset));
    }
    return Math.max(max, eventEnd);
  }, insertionAbsoluteOffset + insertedDurationDivisions);
}

function computeContiguousRestAbsorption(
  events: AbsoluteVoiceEvent[],
  insertionAbsoluteOffset: number,
  requestedDurationDivisions: number,
) {
  let cursor = insertionAbsoluteOffset;
  let remaining = Math.max(requestedDurationDivisions, 0);

  for (const entry of events) {
    if (remaining <= 0) break;
    if (entry.event.isChord || entry.event.kind !== 'rest') {
      if (entry.absStart <= cursor && entry.absStart + entry.event.durationDivisions > cursor) break;
      if (entry.absStart === cursor) break;
      continue;
    }

    const eventEnd = entry.absStart + entry.event.durationDivisions;
    if (eventEnd <= cursor) continue;
    if (entry.absStart > cursor) break;

    const available = eventEnd - cursor;
    if (available <= 0) continue;

    const absorbed = Math.min(remaining, available);
    cursor += absorbed;
    remaining -= absorbed;
  }

  return Math.max(requestedDurationDivisions - remaining, 0);
}

/**
 * A new bar holds a whole-bar rest in the staff's first voice. An empty <measure> has no duration
 * and nothing to select or enter into.
 */
function buildAppendedBar(
  staff: ScoreDocumentModel['score']['parts'][number]['staves'][number],
  reference: ScoreDocumentModel['score']['parts'][number]['staves'][number]['measures'][number],
  measureNumber: number,
) {
  const inserted = cloneMeasureForInsertion(reference, measureNumber, new Set(staff.measures.map((measure) => measure.id)));
  // The new bar is written in the state in force at the reference bar and says nothing about it
  // itself: a repeated time signature or clef is drawn again by other programs.
  inserted.attributes = [];
  const timing = resolveMeasureTiming(staff, reference);
  // A pickup is shorter than its time signature; the bar built from it is a whole bar.
  const barDivisions = timing.timeSignature
    ? Math.max(1, Math.round((timing.timeSignature.beats * timing.divisions * 4) / timing.timeSignature.beatType))
    : timing.durationDivisions;
  const firstVoice = [...inserted.voices].sort((a, b) => a.voiceId - b.voiceId)[0];
  if (firstVoice) {
    firstVoice.events = buildRestEventsForSpan(
      inserted,
      timing.divisions,
      staff.staffIndex,
      firstVoice.voiceId,
      0,
      barDivisions,
      barDivisions,
      timing.timeSignature,
    );
    inserted.voices = [firstVoice];
  }
  return inserted;
}

/** Voice 2, 3 or 4 of a bar with rests alone beside another voice: rests nobody needs. */
function isSilentExtraVoice(measure: MeasureNode, voice: VoiceNode) {
  return voice.voiceId > 1 && voice.events.length > 0 && voice.events.every((event) => event.kind === 'rest')
    && measure.voices.some((other) => other !== voice && other.events.length > 0);
}

/** Takes a voice out of a bar, in the tablature of the same music too. MuseScore deletes the rests of these voices the same way. */
function takeVoiceOut(document: ScoreDocumentModel, part: PartNode, staff: PartNode['staves'][number], measure: MeasureNode, voice: VoiceNode) {
  const paired = findPairedStaffVoice(part, staff.staffIndex, measure.measureNumber, voice.voiceId);
  const removed = new Set(voice.events.map((event) => event.id));
  measure.voices = measure.voices.filter((other) => other !== voice);
  if (paired?.voice.events.every((event) => event.kind === 'rest')) {
    paired.voice.events.forEach((event) => removed.add(event.id));
    const bar = part.staves.find((other) => other.staffIndex === paired.staff.staffIndex)?.measures.find((entry) => entry.measureNumber === measure.measureNumber);
    if (bar) bar.voices = bar.voices.filter((other) => other !== paired.voice);
  }
  removeDeletedEventReferences(document, removed);
}

/** A bar appended after the last one takes the final barline over: it stands at the end of the music. */
function moveFinalBarline(last: MeasureNode, appended: MeasureNode) {
  if (last.rightBarline !== 'final') return;
  appended.rightBarline = 'final';
  last.rightBarline = undefined;
}

function ensureStaffTimelineDuration(
  document: ScoreDocumentModel,
  partId: string,
  staffIndex: number,
  minimumDurationDivisions: number,
) {
  while (true) {
    const part = document.score.parts.find((entry) => entry.id === partId) ?? null;
    const staff = part?.staves.find((entry) => entry.staffIndex === staffIndex) ?? null;
    if (!part || !staff) return;

    const totalDuration = buildStaffTimeline(staff)
      .reduce((sum, entry) => sum + entry.durationDivisions, 0);
    if (totalDuration >= minimumDurationDivisions) return;

    document.score.parts.forEach((candidatePart) => {
      candidatePart.staves.forEach((candidateStaff) => {
        const reference = candidateStaff.measures[candidateStaff.measures.length - 1];
        if (!reference) return;
        const appended = buildAppendedBar(candidateStaff, reference, reference.measureNumber + 1);
        moveFinalBarline(reference, appended);
        candidateStaff.measures.push(appended);
      });
    });
    renumberMeasures(document);
  }
}

function buildInsertedOverflowFragments(
  staff: ScoreDocumentModel['score']['parts'][number]['staves'][number],
  command: Extract<ValidatedScoreCommand, { type: 'insertNoteAt' | 'insertRestAt' }>,
  insertionAbsoluteOffset: number,
  requestedDurationDivisions: number,
  newId: EventIds,
) {
  const timeline = buildStaffTimeline(staff);
  const inserted: AbsoluteVoiceEvent[] = [];
  let cursor = insertionAbsoluteOffset;
  let remaining = requestedDurationDivisions;
  let fragmentIndex = 0;

  while (remaining > 0) {
    const entry = getTimelineEntryForAbsoluteOffset(timeline, cursor);
    if (!entry) break;
    const localOffset = cursor - entry.startOffset;
    const available = Math.max(1, entry.durationDivisions - localOffset);
    const fragmentDuration = Math.min(remaining, available);
    const duration = describeDuration(fragmentDuration, entry.divisions);
    const tieStart = command.type === 'insertNoteAt' && remaining > fragmentDuration;
    const guitar = 'guitar' in command && command.guitar
      ? copyDocument(command.guitar) as Extract<TimedEvent, { kind: 'note' }>['guitar']
      : undefined;
    const common = {
      id: newId(`${entry.measure.id}:event:${command.voiceId}:${localOffset}:overflow:${fragmentIndex}`),
      measureNumber: entry.measure.measureNumber,
      staffIndex: command.staffIndex,
      voiceId: command.voiceId,
      timestampNum: localOffset,
      timestampDen: Math.max(entry.divisions * 4, 1),
      durationDivisions: fragmentDuration,
      durationType: duration.type,
      isDotted: duration.dotted,
      isChord: Boolean('asChord' in command && command.asChord),
      notehead: 'notehead' in command && command.notehead === 'slash' ? 'slash' as const : undefined,
      stem: 'stem' in command && command.stem === 'none' ? 'none' as const : undefined,
      articulations: [],
      tieStart,
      lyrics: [],
    };

    const event: TimedEvent = command.type === 'insertNoteAt'
      ? {
        ...common,
        kind: 'note',
        pitch: {
          step: command.step,
          alter: command.alter,
          octave: command.octave,
        },
        writtenAccidental: fragmentIndex === 0 ? command.writtenAccidental : undefined,
        guitar,
        ...(command.drumKey != null ? { unpitched: { key: command.drumKey } } : {}),
      }
      : {
        ...common,
        kind: 'rest',
      };

    inserted.push({
      event,
      absStart: cursor,
      divisions: entry.divisions,
    });
    cursor += fragmentDuration;
    remaining -= fragmentDuration;
    fragmentIndex += 1;
  }

  return inserted;
}

function buildTupletEventIdSet(document: ScoreDocumentModel) {
  return new Set(document.tuplets.flatMap((tuplet) => tuplet.eventIds));
}

/**
 * A chord tone needs a note to join. `insertNoteAt` with `asChord` at an onset where the voice has
 * no note (a rest, an empty voice) is an ordinary insert, and a chord tone takes the value of the
 * note it joins: notes of one chord share one duration in MusicXML.
 */
function resolveChordToneInsert(document: ScoreDocumentModel, command: ValidatedScoreCommand): ValidatedScoreCommand {
  if (command.type !== 'insertNoteAt' || !command.asChord) return command;
  const found = findVoice(document, command.measureNumber, command.staffIndex, command.voiceId, command);
  if (!found) return { ...command, asChord: false };
  const timing = resolveMeasureTiming(found.staff, found.measure);
  const offset = timestampToDivisionsOffset(timing.divisions, command.timestampNum, command.timestampDen);
  const anchor = found.voice.events.find((event) => (
    event.kind === 'note'
    && !event.isChord
    && event.durationDivisions > 0
    && timestampToDivisionsOffset(timing.divisions, event.timestampNum, event.timestampDen) === offset
  ));
  if (!anchor) return { ...command, asChord: false };
  if (
    anchor.durationType
    && (anchor.dotCount ?? 0) < 2
    && notatedValueMatchesDuration(anchor, timing.divisions)
    && (anchor.durationType !== command.durationType || Boolean(anchor.isDotted) !== Boolean(command.isDotted))
  ) {
    return { ...command, durationType: anchor.durationType, isDotted: Boolean(anchor.isDotted) };
  }
  return command;
}

/** A chord tone lasts as long as its chord and belongs to the same tuplet, whatever value was asked for. */
function joinChord(document: ScoreDocumentModel, voice: VoiceNode, tone: TimedEvent) {
  const root = voice.events.find((event) => (
    event.kind === 'note' && !event.isChord && event.durationDivisions > 0 && event.timestampNum * tone.timestampDen === tone.timestampNum * event.timestampDen
  ));
  if (!root) return;
  tone.durationDivisions = root.durationDivisions;
  tone.durationType = root.durationType;
  tone.isDotted = root.isDotted;
  if (root.dotCount != null) tone.dotCount = root.dotCount;
  for (const tuplet of document.tuplets) {
    if (tuplet.eventIds.includes(root.id)) addToneToTuplet(tuplet, voice, tone);
  }
}

/** Behind the tones the chord has already: the last one carries the end of the tuplet in the file (MU27). */
function addToneToTuplet(tuplet: ScoreDocumentModel['tuplets'][number], voice: VoiceNode, tone: TimedEvent) {
  const isTone = (id: string) => voice.events.some((event) => event.id === id && event.timestampNum * tone.timestampDen === tone.timestampNum * event.timestampDen);
  tuplet.eventIds.splice(tuplet.eventIds.findLastIndex(isTone) + 1, 0, tone.id);
}

/** Tuplets that run over a barline: MusicXML and MuseScore cannot write one, so an edit must not make one. */
function tupletsOverBarline(document: ScoreDocumentModel) {
  const broken = new Set<string>();
  if (document.tuplets.length === 0) return broken;
  const tupletsOf = new Map<string, string[]>();
  for (const tuplet of document.tuplets) for (const id of tuplet.eventIds) tupletsOf.set(id, [...(tupletsOf.get(id) ?? []), tuplet.id]);
  const barOf = new Map<string, string>();
  for (const part of document.score.parts) for (const staff of part.staves) {
    let lengths: Map<string, number> | null = null;
    for (const measure of staff.measures) for (const voice of measure.voices) for (const event of voice.events) {
      const tuplets = tupletsOf.get(event.id);
      if (!tuplets) continue;
      lengths ??= new Map(buildEffectiveMeasureTimingsFromStaff(staff).map((timing) => [timing.measure.id, timing.durationDivisions]));
      const overflows = event.timestampNum + event.durationDivisions > (lengths.get(measure.id) ?? Infinity);
      // By its number: a tuplet may go from staff to staff (cross-staff.ts).
      const bar = String(measure.measureNumber);
      for (const id of tuplets) {
        if (overflows || (barOf.get(id) ?? bar) !== bar) broken.add(id);
        barOf.set(id, bar);
      }
    }
  }
  return broken;
}

function notatedValueMatchesDuration(event: TimedEvent, divisions: number) {
  const dots = event.dotCount ?? (event.isDotted ? 1 : 0);
  return buildNotatableDurations(divisions, { maxDots: 2 }).some((candidate) => (
    candidate.type === event.durationType
    && candidate.dotCount === dots
    && candidate.value === event.durationDivisions
  ));
}

/**
 * Keeps the notated value of every event this batch created or changed in step with its stored
 * duration. A command that shortens a note to the bar end or adds a chord tone can leave the
 * requested type behind ("whole" lasting a quarter). One value gets its type and dots; a note
 * that is not one value is handed to the rhythm speller, which ties single values, and such a
 * rest is split on the meter's rest grid. Untouched events (imported spellings) are left alone.
 */
/** A rest typed over a whole-bar rest is the same silence: the bar keeps the rest it had. */
function keepSilentBars(nextDocument: ScoreDocumentModel, previousDocument: ScoreDocumentModel, restsTyped: boolean) {
  for (const part of nextDocument.score.parts) {
    const previousPart = previousDocument.score.parts.find((entry) => entry.id === part.id);
    for (const staff of part.staves) {
      const previousMeasures = new Map(previousPart?.staves.find((entry) => entry.staffIndex === staff.staffIndex)
        ?.measures.map((measure) => [measure.id, measure]));
      for (const measure of staff.measures) {
        for (const voice of measure.voices) {
          const [first] = voice.events;
          if (!first || (voice.events.length > 1 && !restsTyped) || voice.events.some((event) => event.timestampDen !== first.timestampDen) || (first.kind === 'rest' && first.measureRest)) continue;
          if (voice.events.some((event) => event.kind !== 'rest' || event.isChord || event.hidden)) continue;
          const previousEvents = previousMeasures.get(measure.id)?.voices.find((entry) => entry.voiceId === voice.voiceId)?.events;
          const [rest] = previousEvents ?? [];
          if (previousEvents?.length !== 1 || rest?.kind !== 'rest' || !rest.measureRest) continue;
          const filled = voice.events.reduce((sum, event) => sum + event.durationDivisions / event.timestampDen, 0);
          if (Math.abs(filled - rest.durationDivisions / rest.timestampDen) > 1e-9) continue;
          // The edit may have put the bar on a finer grid, so time comes from the new events.
          voice.events = [{
            ...first,
            durationDivisions: voice.events.reduce((sum, event) => sum + event.durationDivisions, 0),
            durationType: rest.durationType,
            isDotted: rest.isDotted,
            measureRest: rest.measureRest,
          } as TimedEvent];
        }
      }
    }
  }
}

function syncNotatedValuesToDurations(
  nextDocument: ScoreDocumentModel,
  previousDocument: ScoreDocumentModel,
  rhythmSpellingTargets: RhythmSpellingTarget[],
) {
  const previous = new Map<string, { event: TimedEvent; measureId: string }>();
  for (const part of previousDocument.score.parts) for (const staff of part.staves) for (const measure of staff.measures) {
    for (const voice of measure.voices) for (const event of voice.events) previous.set(event.id, { event, measureId: measure.id });
  }
  const skippedEventIds = new Set([
    ...buildTupletEventIdSet(nextDocument),
    ...(nextDocument.graceNotes ?? []).map((link) => link.eventId),
  ]);
  for (const part of nextDocument.score.parts) {
    for (const staff of part.staves) {
      for (const measure of staff.measures) {
        let timing: ReturnType<typeof resolveMeasureTiming> | null = null;
        for (const voice of measure.voices) {
          let restsSplit = false;
          const events = voice.events.flatMap((event) => {
            // A gap is time without music; it has no value to write.
            if (event.durationDivisions <= 0 || !event.durationType || (event.hidden && event.gap) || skippedEventIds.has(event.id)) return [event];
            const before = previous.get(event.id);
            const old = before?.measureId === measure.id ? before.event : null;
            // An event that moved to another bar may now be read on another division grid.
            if (
              old
              // The same length, also when the edit put the bar on a finer grid.
              && old.durationDivisions * event.timestampDen === event.durationDivisions * old.timestampDen
              && old.durationType === event.durationType
              && Boolean(old.isDotted) === Boolean(event.isDotted)
              && (old.dotCount ?? 0) === (event.dotCount ?? 0)
            ) return [event];
            timing ??= resolveMeasureTiming(staff, measure);
            if (notatedValueMatchesDuration(event, timing.divisions)) return [event];
            const single = describeDurationStrict(event.durationDivisions, timing.divisions);
            if (single) {
              event.durationType = single.type;
              event.isDotted = single.dotted;
              delete event.dotCount;
              return [event];
            }
            if (event.kind === 'rest' && !event.isChord) {
              restsSplit = true;
              const offset = timestampToDivisionsOffset(timing.divisions, event.timestampNum, event.timestampDen);
              const rests = buildRestEventsForSpan(
                measure,
                timing.divisions,
                staff.staffIndex,
                voice.voiceId,
                offset,
                event.durationDivisions,
                event.durationDivisions,
                timing.timeSignature,
              );
              // The first fragment keeps the identity of the rest (selection, references).
              if (rests[0]) rests[0] = { ...rests[0], id: event.id };
              return rests;
            }
            rhythmSpellingTargets.push({
              partId: part.id,
              measureNumber: measure.measureNumber,
              staffIndex: staff.staffIndex,
              voiceId: voice.voiceId,
              timestampNum: event.timestampNum,
              timestampDen: event.timestampDen,
            });
            return [event];
          });
          if (restsSplit) voice.events = events;
        }
      }
    }
  }
}

/** One value that the rests of the bar would not be written with: somebody chose it. */
function isRestBesideBeats(event: TimedEvent, timing: ReturnType<typeof resolveMeasureTiming>) {
  return event.kind === 'rest' && !event.isChord
    && isRepresentableDuration(event.durationDivisions, timing.divisions)
    && !isRestSpelledForMeter(event.durationDivisions, timing.divisions, event.timestampNum, timing.timeSignature);
}

const REST_VALUE_COMMANDS = new Set<ValidatedScoreCommand['type']>(['replaceWithRest', 'insertRest', 'insertRestAt', 'changeNoteDuration']);

/**
 * Rests that an edit left over (the rest of a cut rest, the gap behind a shorter note) show the beats of
 * the bar. A rest whose value the user named keeps it, wherever it begins, and so does every rest the
 * edit did not touch and the rest that takes the place of one deleted note.
 */
function spellLeftoverRests(
  nextDocument: ScoreDocumentModel,
  previousDocument: ScoreDocumentModel,
  commands: readonly ValidatedScoreCommand[],
  keep: ReadonlySet<string>,
) {
  const same = (a: TimedEvent, b: TimedEvent) => (
    a.timestampNum * b.timestampDen === b.timestampNum * a.timestampDen
    && a.durationDivisions * b.timestampDen === b.durationDivisions * a.timestampDen
  );
  // Asked only for a rest beside the beats, which few edits leave: this runs on every edit of a long score.
  const stoodThere = (measure: MeasureNode, voiceId: number, rest: TimedEvent) => previousDocument.score.parts.some((part) => (
    part.staves.some((staff) => staff.measures.find((entry) => entry.id === measure.id)?.voices
      .find((voice) => voice.voiceId === voiceId)?.events.some((event) => !event.isChord && same(event, rest)))
  ));
  const named = commands.filter((command) => REST_VALUE_COMMANDS.has(command.type)) as unknown as Array<RhythmSpellingTarget & { corePartId?: string | null }>;
  const tupletEventIds = buildTupletEventIdSet(nextDocument);
  let newId: ReturnType<typeof eventIdsOfDocument> | null = null;
  for (const part of nextDocument.score.parts) for (const staff of part.staves) for (const measure of staff.measures) {
    let timing: ReturnType<typeof resolveMeasureTiming> | null = null;
    for (const voice of measure.voices) {
      const respelled = new Map<string, TimedEvent[]>();
      for (const event of voice.events) {
        if (event.kind !== 'rest' || event.isChord || event.measureRest || event.durationDivisions <= 0 || tupletEventIds.has(event.id) || keep.has(event.id)) continue;
        if (named.some((command) => (
          (!command.corePartId || command.corePartId === part.id)
          && command.measureNumber === measure.measureNumber
          && command.staffIndex === staff.staffIndex
          && command.voiceId === voice.voiceId
          && command.timestampNum * event.timestampDen === event.timestampNum * command.timestampDen
        ))) continue;
        timing ??= resolveMeasureTiming(staff, measure);
        if (event.timestampDen !== Math.max(timing.divisions * 4, 1) || !isRepresentableDuration(event.durationDivisions, timing.divisions)) continue;
        const chunks = restChunksForMeter(event.durationDivisions, event.timestampNum, timing.divisions, timing.timeSignature);
        if (chunks.length < 2 || stoodThere(measure, voice.voiceId, event)) continue;
        let offset = event.timestampNum;
        respelled.set(event.id, chunks.map((durationDivisions, index) => {
          const value = describeDuration(durationDivisions, timing!.divisions);
          newId ??= eventIdsOfDocument(nextDocument);
          const rest: TimedEvent = {
            ...event,
            id: index === 0 ? event.id : newId(`${event.id}:beats:${index}`),
            timestampNum: offset,
            durationDivisions,
            durationType: value.type,
            isDotted: value.dotted,
          };
          offset += durationDivisions;
          return rest;
        }));
      }
      if (respelled.size) voice.events = voice.events.flatMap((event) => respelled.get(event.id) ?? [event]);
    }
  }
}

function buildTimelineFragmentsForEvent(
  staff: ScoreDocumentModel['score']['parts'][number]['staves'][number],
  entry: AbsoluteVoiceEvent,
  fragmentIdMap: EventFragmentIdentityMap,
  newId: EventIds,
  splitUnrepresentable = false,
) {
  const timeline = buildStaffTimeline(staff);
  const fragments: AbsoluteVoiceEvent[] = [];
  let cursor = entry.absStart;
  let remaining = Math.max(0, entry.event.durationDivisions);
  let fragmentIndex = 0;
  const fragmentIds: string[] = [];

  while (remaining > 0) {
    const timelineEntry = getTimelineEntryForAbsoluteOffset(timeline, cursor);
    if (!timelineEntry) break;
    const localOffset = cursor - timelineEntry.startOffset;
    const available = Math.max(1, timelineEntry.durationDivisions - localOffset);
    const availableDuration = Math.min(remaining, available);
    const fragmentDuration = splitUnrepresentable && !isRepresentableDuration(availableDuration, timelineEntry.divisions)
      ? decomposeDurationDivisions(availableDuration, timelineEntry.divisions, 0, localOffset)[0]!
      : availableDuration;
    const isFirst = fragmentIndex === 0;
    const hasNextFragment = remaining > fragmentDuration;
    const fragmentId = isFirst ? entry.event.id : newId(`${entry.event.id}:fragment:${fragmentIndex}`);
    const overrides: Partial<TimedEvent> = {
      id: fragmentId,
      articulations: isFirst ? [...(entry.event.articulations ?? [])] : [],
      articulationPlacements: isFirst ? copyDocument(entry.event.articulationPlacements) : undefined,
      lyrics: isFirst ? copyDocument(entry.event.lyrics ?? []) : [],
      preservedXml: isFirst ? copyDocument(entry.event.preservedXml) : continuedXml(entry.event.preservedXml),
    };

    if (entry.event.kind === 'note') {
      overrides.tieStart = hasNextFragment ? true : Boolean(entry.event.tieStart);
    } else {
      overrides.tieStart = false;
    }

    fragments.push({
      event: cloneTimedEventWithDuration(entry.event, fragmentDuration, timelineEntry.divisions, overrides),
      absStart: cursor,
      divisions: timelineEntry.divisions,
    });
    fragmentIds.push(fragmentId);
    cursor += fragmentDuration;
    remaining -= fragmentDuration;
    fragmentIndex += 1;
  }

  if (fragmentIds.length > 1) {
    fragmentIdMap.set(entry.event.id, {
      firstFragmentId: fragmentIds[0]!,
      lastFragmentId: fragmentIds[fragmentIds.length - 1]!,
      fragmentIds,
    });
  }

  return fragments.length > 0 ? fragments : [entry];
}

function repairIdentitySpans(
  document: ScoreDocumentModel,
  fragmentIdMap: EventFragmentIdentityMap,
) {
  if (fragmentIdMap.size === 0) return;

  document.slurs = document.slurs
    .map((slur) => ({
      ...slur,
      startEventId: slur.startEventId ? fragmentIdMap.get(slur.startEventId)?.firstFragmentId ?? slur.startEventId : slur.startEventId,
      stopEventId: slur.stopEventId ? fragmentIdMap.get(slur.stopEventId)?.lastFragmentId ?? slur.stopEventId : slur.stopEventId,
    }));

  document.graceNotes = document.graceNotes
    .map((graceNote) => ({
      ...graceNote,
      eventId: fragmentIdMap.get(graceNote.eventId)?.firstFragmentId ?? graceNote.eventId,
    }));

  document.lyricLines = document.lyricLines
    .map((line) => ({
      ...line,
      eventId: fragmentIdMap.get(line.eventId)?.firstFragmentId ?? line.eventId,
    }));

  document.chordGroups = document.chordGroups
    .map((group) => ({
      ...group,
      eventIds: group.eventIds.map((eventId) => fragmentIdMap.get(eventId)?.firstFragmentId ?? eventId),
    }));
}

function remapCollapsedEventReferences(
  document: ScoreDocumentModel,
  eventIdMap: Map<string, string>,
) {
  if (eventIdMap.size === 0) return;

  document.slurs = document.slurs
    .map((slur) => ({
      ...slur,
      startEventId: slur.startEventId ? eventIdMap.get(slur.startEventId) ?? slur.startEventId : slur.startEventId,
      stopEventId: slur.stopEventId ? eventIdMap.get(slur.stopEventId) ?? slur.stopEventId : slur.stopEventId,
    }));

  document.graceNotes = document.graceNotes
    .map((graceNote) => ({
      ...graceNote,
      eventId: eventIdMap.get(graceNote.eventId) ?? graceNote.eventId,
    }));

  document.lyricLines = document.lyricLines
    .map((line) => ({
      ...line,
      eventId: eventIdMap.get(line.eventId) ?? line.eventId,
    }));

  document.chordGroups = document.chordGroups
    .map((group) => ({
      ...group,
      eventIds: [...new Set(group.eventIds.map((eventId) => eventIdMap.get(eventId) ?? eventId))],
    }))
    .filter((group) => group.eventIds.length > 1);

  document.tuplets = document.tuplets
    .map((tuplet) => ({
      ...tuplet,
      eventIds: [...new Set(tuplet.eventIds.map((eventId) => eventIdMap.get(eventId) ?? eventId))],
    }));
}

function removeDeletedEventReferences(
  document: ScoreDocumentModel,
  deletedEventIds: Set<string>,
) {
  if (deletedEventIds.size === 0) return;

  document.slurs = document.slurs.filter((slur) => (
    !slur.startEventId
    || !slur.stopEventId
    || (!deletedEventIds.has(slur.startEventId) && !deletedEventIds.has(slur.stopEventId))
  ));
  document.graceNotes = document.graceNotes.filter((graceNote) => !deletedEventIds.has(graceNote.eventId));
  document.lyricLines = document.lyricLines.filter((line) => !deletedEventIds.has(line.eventId));
  const isGone = (eventId: string | undefined) => eventId != null && deletedEventIds.has(eventId);
  document.glissandos = document.glissandos.filter((line) => !isGone(line.startEventId) && !isGone(line.stopEventId));
  document.tremolos = document.tremolos.filter((tremolo) => !isGone(tremolo.eventId));
  document.arpeggios = document.arpeggios.filter((arpeggio) => !isGone(arpeggio.eventId));
  document.chordGroups = document.chordGroups
    .map((group) => ({
      ...group,
      eventIds: group.eventIds.filter((eventId) => !deletedEventIds.has(eventId)),
    }))
    .filter((group) => group.eventIds.length > 1);
  document.tuplets = document.tuplets
    .filter((tuplet) => !tuplet.eventIds.some((eventId) => deletedEventIds.has(eventId)));
}

type TieContinuityEventRef = {
  event: TimedEvent;
  measureNumber: number;
  staffIndex: number;
  voiceId: number;
  partId: string;
};

function compareTieContinuityRefs(left: TieContinuityEventRef, right: TieContinuityEventRef) {
  return left.measureNumber - right.measureNumber
    || left.event.timestampNum - right.event.timestampNum
    || left.event.timestampDen - right.event.timestampDen
    || Number(left.event.isChord) - Number(right.event.isChord);
}

function sameTiePitch(left: TimedEvent | null | undefined, right: TimedEvent | null | undefined) {
  return left?.kind === 'note'
    && right?.kind === 'note'
    && left.pitch.step === right.pitch.step
    && left.pitch.alter === right.pitch.alter
    && left.pitch.octave === right.pitch.octave;
}

function hasIncomingTie(staff: ScoreDocumentModel['score']['parts'][number]['staves'][number], voiceId: number, targets: TimedEvent[]) {
  const events = staff.measures.flatMap(measure => measure.voices.filter(voice => voice.voiceId === voiceId).flatMap(voice => voice.events))
    .filter(event => event.durationDivisions > 0)
    .sort((a, b) => a.measureNumber - b.measureNumber || a.timestampNum / a.timestampDen - b.timestampNum / b.timestampDen);
  return targets.some(target => {
    if (target.kind !== 'note') return false;
    const earlier = events.filter(event => event.measureNumber < target.measureNumber || (event.measureNumber === target.measureNumber && event.timestampNum / event.timestampDen < target.timestampNum / target.timestampDen));
    const previous = earlier.at(-1);
    return previous && earlier.some(event => event.measureNumber === previous.measureNumber
      && timestampsEqual(event.timestampNum, event.timestampDen, previous.timestampNum, previous.timestampDen)
      && event.tieStart && sameTiePitch(event, target));
  });
}

function tieContinuesAtNextCoreOnset(refs: TieContinuityEventRef[], current: TieContinuityEventRef) {
  if (current.event.kind !== 'note') return false;
  const laterNotes = refs
    .filter((ref) => (
      ref.event.kind === 'note'
      && compareTieContinuityRefs(ref, current) > 0
      && (
        ref.measureNumber !== current.measureNumber
        || !timestampsEqual(
          ref.event.timestampNum,
          ref.event.timestampDen,
          current.event.timestampNum,
          current.event.timestampDen,
        )
      )
    ))
    .sort(compareTieContinuityRefs);
  const next = laterNotes[0];
  if (!next) return false;
  return laterNotes
    .filter((ref) => (
      ref.measureNumber === next.measureNumber
      && ref.event.timestampNum === next.event.timestampNum
      && ref.event.timestampDen === next.event.timestampDen
    ))
    .some((ref) => sameTiePitch(current.event, ref.event));
}

type TimedTieContinuityEventRef = TieContinuityEventRef & {
  absStart: number;
  absEnd: number;
  measureIndex: number;
  measureEnd: number;
};

// Offsets come from rounded division arithmetic (tuplets), so anything closer
// than one division counts as the same position.
const TIE_CONTINUITY_TOLERANCE_DIVISIONS = 0.999;

function isSoundingTieContinuityRef(ref: TimedTieContinuityEventRef) {
  // Grace notes carry no duration, so `durationDivisions > 0` skips them.
  return (ref.event.kind === 'note' || ref.event.kind === 'rest')
    && ref.event.durationDivisions > 0;
}

/**
 * A tie start survives only when the next sounding event of the voice (note
 * or rest, grace notes skipped) is a note of the same pitch that begins where
 * the tied note ends. Rests, gaps and inserted empty bars therefore break the
 * tie, while chord ties and ties across a barline keep working.
 */
function tieContinuesAtNextSoundingEvent(
  ordered: TimedTieContinuityEventRef[],
  currentIndex: number,
) {
  const current = ordered[currentIndex]!;
  if (current.event.kind !== 'note') return false;
  let nextIndex = currentIndex + 1;
  while (
    nextIndex < ordered.length
    && (
      !isSoundingTieContinuityRef(ordered[nextIndex]!)
      || ordered[nextIndex]!.absStart <= current.absStart + TIE_CONTINUITY_TOLERANCE_DIVISIONS / 2
    )
  ) {
    nextIndex += 1;
  }
  const next = ordered[nextIndex];
  if (!next) return false;
  const startsAtTiedEnd = Math.abs(next.absStart - current.absEnd) < TIE_CONTINUITY_TOLERANCE_DIVISIONS
    // An overfull bar still ties into the downbeat of the following bar.
    || (
      next.measureIndex === current.measureIndex + 1
      && Math.abs(next.absStart - current.measureEnd) < TIE_CONTINUITY_TOLERANCE_DIVISIONS
      && current.absEnd > current.measureEnd
    );
  if (!startsAtTiedEnd) return false;
  for (let index = nextIndex; index < ordered.length; index += 1) {
    const candidate = ordered[index]!;
    if (Math.abs(candidate.absStart - next.absStart) >= TIE_CONTINUITY_TOLERANCE_DIVISIONS / 2) break;
    if (isSoundingTieContinuityRef(candidate) && sameTiePitch(current.event, candidate.event)) return true;
  }
  return false;
}

function pruneDanglingTieStarts(document: ScoreDocumentModel) {
  const byVoice = new Map<string, TimedTieContinuityEventRef[]>();

  for (const part of document.score.parts) {
    for (const staff of part.staves) {
      const timeline = buildStaffTimeline(staff);
      timeline.forEach((entry, measureIndex) => {
        const { measure } = entry;
        for (const voice of measure.voices) {
          const key = `${part.id}:${staff.staffIndex}:${voice.voiceId}`;
          const refs = byVoice.get(key) ?? [];
          for (const event of voice.events) {
            const absStart = entry.startOffset
              + (event.timestampNum / Math.max(event.timestampDen, 1)) * entry.divisions * 4;
            refs.push({
              event,
              measureNumber: measure.measureNumber,
              staffIndex: staff.staffIndex,
              voiceId: voice.voiceId,
              partId: part.id,
              absStart,
              absEnd: absStart + Math.max(0, event.durationDivisions),
              measureIndex,
              measureEnd: entry.startOffset + entry.durationDivisions,
            });
          }
          byVoice.set(key, refs);
        }
      });
    }
  }

  for (const refs of byVoice.values()) {
    const ordered = refs.sort((left, right) => (
      left.absStart - right.absStart || compareTieContinuityRefs(left, right)
    ));
    ordered.forEach((ref, index) => {
      if (ref.event.kind !== 'note') {
        ref.event.tieStart = false;
        return;
      }
      if (!ref.event.tieStart) return;
      const continues = ref.event.durationDivisions > 0
        ? tieContinuesAtNextSoundingEvent(ordered, index)
        // Grace notes keep the previous rule: the next later note onset.
        : tieContinuesAtNextCoreOnset(ordered, ref);
      if (!continues) ref.event.tieStart = false;
    });
  }
}

function normalizeVoiceTimelineAcrossMeasures(
  document: ScoreDocumentModel,
  staff: ScoreDocumentModel['score']['parts'][number]['staves'][number],
  voiceId: number,
  input: {
    startMeasureNumber: number;
    endMeasureNumber: number;
  },
) {
  const timeline = buildStaffTimeline(staff);
  const tupletEventIds = buildTupletEventIdSet(document);
  const fragmentIdMap: EventFragmentIdentityMap = new Map();
  const newId = eventIdsOfDocument(document);
  let changed = false;

  const nextEvents = flattenVoiceEventsToAbsoluteTimeline(staff, voiceId)
    .flatMap((entry) => {
      const timelineEntry = getTimelineEntryForAbsoluteOffset(timeline, entry.absStart);
      if (!timelineEntry) return [entry];
      if (
        timelineEntry.measure.measureNumber < input.startMeasureNumber
        || timelineEntry.measure.measureNumber > input.endMeasureNumber
      ) {
        return [entry];
      }

      const localOffset = entry.absStart - timelineEntry.startOffset;
      const localEnd = localOffset + entry.event.durationDivisions;
      if (localEnd <= timelineEntry.durationDivisions) return [entry];

      if (tupletEventIds.has(entry.event.id)) {
        return [entry];
      }

      changed = true;
      return buildTimelineFragmentsForEvent(staff, entry, fragmentIdMap, newId);
    });

  if (!changed) return { changed: false, fragmentIdMap };

  rewriteVoiceFromAbsoluteTimeline(staff, voiceId, nextEvents);
  repairIdentitySpans(document, fragmentIdMap);

  return { changed: true, fragmentIdMap };
}

/**
 * Whether the marks of a staff follow when this voice moves from an offset on. They belong to the first
 * voice that has notes there: writing a second voice moves nothing, and so no mark either.
 */
function marksFollowVoice(staff: ScoreDocumentModel['score']['parts'][number]['staves'][number], voiceId: number, from: number) {
  const moving = buildStaffTimeline(staff).flatMap((entry) => entry.measure.voices
    .filter((voice) => voice.events.some((event) => event.kind === 'note' && entry.startOffset + event.timestampNum + event.durationDivisions > from))
    .map((voice) => voice.voiceId));
  return moving.length > 0 && Math.min(...moving) === voiceId;
}

/** Every clef of the staff after the first one with its time: the music after it is read in it wherever it moves to. */
function clefTimeline(staff: PartNode['staves'][number]): AbsoluteClef[] {
  return buildStaffTimeline(staff).flatMap(({ measure, startOffset, divisions }, index) => [
    ...(index ? measure.attributes.flatMap((entry) => entry.clefs) : [])
      .filter((clef) => clef.staffIndex === staff.staffIndex).map((clef) => ({ clef, absStart: startOffset })),
    ...(measure.clefChanges ?? []).map(({ timestampNum, timestampDen, ...clef }) => (
      { clef, absStart: startOffset + Math.round((timestampNum * divisions * 4) / Math.max(timestampDen, 1)) })),
  ]);
}

function writeClefs(staff: PartNode['staves'][number], clefs: AbsoluteClef[]) {
  if (!clefs.length) return;
  const timeline = buildStaffTimeline(staff);
  timeline.forEach(({ measure }, index) => {
    delete measure.clefChanges;
    if (!index) return;
    measure.attributes = measure.attributes.flatMap((entry) => {
      const others = entry.clefs.filter((clef) => clef.staffIndex !== staff.staffIndex);
      if (others.length === entry.clefs.length) return [entry];
      const { id: _id, clefs: _clefs, ...more } = entry;
      return others.length || Object.values(more).some((value) => value != null) ? [{ ...entry, clefs: others }] : [];
    });
  });
  for (const { clef, absStart } of clefs) {
    const place = getTimelineEntryForAbsoluteOffset(timeline, absStart);
    if (!place) continue;
    const { measure, startOffset, divisions } = place;
    const timestampNum = absStart - startOffset;
    if (timestampNum > 0) {
      const timestampDen = Math.max(divisions * 4, 1);
      measure.clefChanges = [...(measure.clefChanges ?? []).filter((other) => other.timestampNum !== timestampNum), { ...clef, timestampNum, timestampDen }];
      continue;
    }
    if (!measure.attributes.length) measure.attributes = [{ id: `attr:${measure.id}:0`, clefs: [] }];
    const holder = measure.attributes.find((entry) => entry.clefs.some((other) => other.staffIndex === staff.staffIndex)) ?? measure.attributes[0]!;
    holder.clefs = [...holder.clefs.filter((other) => other.staffIndex !== staff.staffIndex), clef];
  }
}

/** Marks that belong to the notes of their staff, chord symbols and texts among them; what is for all staves keeps its beat. */
const movesWithMusic = (measure: MeasureNode, direction: DirectionNode) => isLine(direction) || direction.kind === 'dynamics' || direction.kind === 'harmony'
  || (direction.kind === 'words' && (!isForTheSystem(direction) || dashesOf(measure, direction) !== null));

/** Where a mark stands in the staff, in divisions: a command may have given its place as another fraction than the file does. */
const absolutePlaceOf = (entry: StaffTimelineEntry, direction: DirectionNode) => entry.startOffset
  + Math.round((direction.timestampNum ?? 0) * entry.divisions * 4 / (direction.timestampDen || entry.divisions * 4));

/**
 * Marks of deleted music go with it, as in MuseScore: dynamics, texts and chord symbols where nothing sounds any more, and
 * lines that begin and end there. What is for all staves stays, and so does a mark over another voice that goes on.
 */
function takeOutMarksOfSilence(document: ScoreDocumentModel, part: PartNode, staff: PartNode['staves'][number], deleted: Array<{ measureNumber: number; event: TimedEvent }>) {
  const timeline = buildStaffTimeline(staff);
  const entryOf = (measureNumber: number) => getTimelineEntryForMeasure(timeline, measureNumber)!;
  const placeOf = (entry: StaffTimelineEntry, at: { timestampNum: number; timestampDen: number }) => entry.startOffset + at.timestampNum * entry.divisions * 4 / Math.max(at.timestampDen, 1);
  const spans = deleted.map(({ measureNumber, event }) => {
    const start = placeOf(entryOf(measureNumber), event);
    return { start, end: start + event.durationDivisions };
  });
  const [from, to] = [Math.min(...spans.map((span) => span.start)), Math.max(...spans.map((span) => span.end))];
  const sounds = (at: number) => timeline.some((entry) => entry.startOffset <= at && at < entry.startOffset + entry.durationDivisions
    && entry.measure.voices.some((voice) => voice.events.some((event) => event.kind === 'note' && placeOf(entry, event) <= at + 1e-6 && at < placeOf(entry, event) + event.durationDivisions - 1e-6)));
  timeline.forEach((entry, index) => {
    if (entry.startOffset + entry.durationDivisions <= from || entry.startOffset >= to) return;
    for (const direction of [...entry.measure.directions]) {
      const at = absolutePlaceOf(entry, direction);
      if (at < from || at >= to || !movesWithMusic(entry.measure, direction) || isLineEnd(direction) || !entry.measure.directions.includes(direction) || sounds(at)) continue;
      const line = isLine(direction) ? direction : dashesOf(entry.measure, direction);
      const stop = line && lineStop(staff, line, index);
      if (line && (!stop || absolutePlaceOf(entryOf(stop.measure.measureNumber), stop.direction) > to)) continue;
      removeDirectionById(document, direction.id, entry.measure.measureNumber, part.id);
    }
  });
}

function rewriteTimedDirectionsAfterAbsoluteInsert(
  staff: ScoreDocumentModel['score']['parts'][number]['staves'][number],
  /** null: the whole staff moves. */
  voiceId: number | null,
  insertionAbsoluteOffset: number,
  insertedDurationDivisions: number,
  absorbedRestDivisions: number,
) {
  const shiftByDivisions = Math.max(insertedDurationDivisions - absorbedRestDivisions, 0);
  if (shiftByDivisions <= 0 || (voiceId !== null && !marksFollowVoice(staff, voiceId, insertionAbsoluteOffset))) return;

  const absorbEnd = insertionAbsoluteOffset + absorbedRestDivisions;
  const timeline = buildStaffTimeline(staff);
  writeClefs(staff, clefTimeline(staff).map((entry) => (entry.absStart < absorbEnd ? entry : { ...entry, absStart: entry.absStart + shiftByDivisions })));
  const updates: Array<{
    sourceMeasureId: string;
    targetMeasureId: string;
    directionId: string;
    measureNumber: number;
    timestampNum: number;
    timestampDen: number;
  }> = [];

  for (const entry of timeline) {
    for (const direction of [...entry.measure.directions]) {
      if (!movesWithMusic(entry.measure, direction)) continue;
      if (direction.staffIndex != null && direction.staffIndex !== staff.staffIndex) continue;

      const absoluteOffset = absolutePlaceOf(entry, direction);
      if (absoluteOffset < absorbEnd) continue;

      const nextAbsoluteOffset = absoluteOffset + shiftByDivisions;
      const nextEntry = getTimelineEntryForAbsoluteOffset(timeline, nextAbsoluteOffset);
      if (!nextEntry) continue;

      updates.push({
        sourceMeasureId: entry.measure.id,
        targetMeasureId: nextEntry.measure.id,
        directionId: direction.id,
        measureNumber: nextEntry.measure.measureNumber,
        timestampNum: nextAbsoluteOffset - nextEntry.startOffset,
        timestampDen: Math.max(nextEntry.divisions * 4, 1),
      });
    }
  }

  for (const update of updates) {
    const sourceEntry = timeline.find((entry) => entry.measure.id === update.sourceMeasureId);
    const targetEntry = timeline.find((entry) => entry.measure.id === update.targetMeasureId);
    const direction = sourceEntry?.measure.directions.find((candidate) => candidate.id === update.directionId);
    if (!sourceEntry || !targetEntry || !direction) continue;
    direction.measureNumber = update.measureNumber;
    direction.timestampNum = update.timestampNum;
    direction.timestampDen = update.timestampDen;
    if (sourceEntry.measure.id !== targetEntry.measure.id) {
      sourceEntry.measure.directions = sourceEntry.measure.directions.filter((candidate) => candidate.id !== direction.id);
      targetEntry.measure.directions.push(direction);
    }
  }
}

function rewriteTimedDirectionsAfterAbsoluteDelete(
  staff: ScoreDocumentModel['score']['parts'][number]['staves'][number],
  voiceId: number,
  removedIntervals: Array<{ start: number; end: number }>,
) {
  if (removedIntervals.length === 0 || !marksFollowVoice(staff, voiceId, removedIntervals[0]!.start)) return;

  const timeline = buildStaffTimeline(staff);
  const updates: Array<{
    sourceMeasureId: string;
    targetMeasureId: string;
    directionId: string;
    measureNumber: number;
    timestampNum: number;
    timestampDen: number;
  }> = [];

  const removedDurationBefore = (absOffset: number) => removedIntervals.reduce((sum, interval) => {
    if (absOffset <= interval.start) return sum;
    return sum + Math.max(0, Math.min(absOffset, interval.end) - interval.start);
  }, 0);
  writeClefs(staff, clefTimeline(staff).map((entry) => ({ ...entry, absStart: entry.absStart - removedDurationBefore(entry.absStart) })));
  // Of several chord symbols that come to one place the last one counts.
  const chordsMovedTo = new Map(timeline.flatMap((entry) => entry.measure.directions
    .filter((direction) => direction.kind === 'harmony' && (direction.staffIndex ?? staff.staffIndex) === staff.staffIndex)
    .map((direction) => absolutePlaceOf(entry, direction))
    .map((place): [number, number] => [place - removedDurationBefore(place), place])
    .sort((left, right) => left[1] - right[1])));

  for (const entry of timeline) {
    for (const direction of [...entry.measure.directions]) {
      if (!movesWithMusic(entry.measure, direction)) continue;
      if (direction.staffIndex != null && direction.staffIndex !== staff.staffIndex) continue;

      const absoluteOffset = absolutePlaceOf(entry, direction);
      const nextAbsoluteOffset = absoluteOffset - removedDurationBefore(absoluteOffset);
      const nextEntry = getTimelineEntryForAbsoluteOffset(timeline, nextAbsoluteOffset);
      if (!nextEntry) continue;

      // The chord of a note that goes, goes with it where the chord behind it takes its place.
      if (direction.kind === 'harmony' && chordsMovedTo.has(nextAbsoluteOffset) && absoluteOffset !== chordsMovedTo.get(nextAbsoluteOffset)) {
        entry.measure.directions = entry.measure.directions.filter((candidate) => candidate !== direction);
        continue;
      }

      updates.push({
        sourceMeasureId: entry.measure.id,
        targetMeasureId: nextEntry.measure.id,
        directionId: direction.id,
        measureNumber: nextEntry.measure.measureNumber,
        timestampNum: nextAbsoluteOffset - nextEntry.startOffset,
        timestampDen: Math.max(nextEntry.divisions * 4, 1),
      });
    }
  }

  for (const update of updates) {
    const sourceEntry = timeline.find((entry) => entry.measure.id === update.sourceMeasureId);
    const targetEntry = timeline.find((entry) => entry.measure.id === update.targetMeasureId);
    const direction = sourceEntry?.measure.directions.find((candidate) => candidate.id === update.directionId);
    if (!sourceEntry || !targetEntry || !direction) continue;
    direction.measureNumber = update.measureNumber;
    direction.timestampNum = update.timestampNum;
    direction.timestampDen = update.timestampDen;
    if (sourceEntry.measure.id !== targetEntry.measure.id) {
      sourceEntry.measure.directions = sourceEntry.measure.directions.filter((candidate) => candidate.id !== direction.id);
      targetEntry.measure.directions.push(direction);
    }
  }
}

function transformAbsoluteInsertTimelineEvents(
  events: AbsoluteVoiceEvent[],
  insertionAbsoluteOffset: number,
  insertedDurationDivisions: number,
  absorbedRestDivisions: number,
  options?: { splitDottedRestFragments?: boolean },
) {
  const absorbEnd = insertionAbsoluteOffset + absorbedRestDivisions;
  const shiftByDivisions = Math.max(insertedDurationDivisions - absorbedRestDivisions, 0);
  const transformed: AbsoluteVoiceEvent[] = [];

  for (const entry of events) {
    const eventEnd = entry.absStart + entry.event.durationDivisions;

    if (
      entry.event.kind === 'rest'
      && !entry.event.isChord
      && eventEnd > insertionAbsoluteOffset
      && entry.absStart < absorbEnd
    ) {
      const leadingDuration = Math.max(0, insertionAbsoluteOffset - entry.absStart);
      const trailingDuration = Math.max(0, eventEnd - absorbEnd);

      if (leadingDuration > 0) {
        transformed.push(...buildRestTimelineFragments(entry, entry.absStart, leadingDuration, {
          splitDotted: options?.splitDottedRestFragments,
        }));
      }

      if (trailingDuration > 0) {
        transformed.push(...buildRestTimelineFragments(entry, absorbEnd, trailingDuration, {
          splitDotted: options?.splitDottedRestFragments,
        }));
      }
      continue;
    }

    if (entry.absStart >= absorbEnd) {
      transformed.push({
        event: copyDocument(entry.event),
        absStart: entry.absStart + shiftByDivisions,
        divisions: entry.divisions,
      });
      continue;
    }

    if (!entry.event.isChord && eventEnd > insertionAbsoluteOffset) {
      const leadingDuration = insertionAbsoluteOffset - entry.absStart;
      const trailingDuration = eventEnd - insertionAbsoluteOffset;

      if (leadingDuration > 0) {
        transformed.push({
          event: cloneTimedEventWithDuration(
            entry.event,
            leadingDuration,
            entry.divisions,
            entry.event.kind === 'note'
              ? { tieStart: shiftByDivisions === 0 && trailingDuration > 0 }
              : undefined,
          ),
          absStart: entry.absStart,
          divisions: entry.divisions,
        });
      }

      if (trailingDuration > 0) {
        transformed.push({
          event: cloneTimedEventWithDuration(entry.event, trailingDuration, entry.divisions, {
            articulations: [],
            lyrics: [],
            preservedXml: continuedXml(entry.event.preservedXml),
            tieStart: entry.event.kind === 'note' ? Boolean(entry.event.tieStart) : false,
          }),
          absStart: insertionAbsoluteOffset + shiftByDivisions,
          divisions: entry.divisions,
        });
      }
      continue;
    }

    transformed.push({
      event: copyDocument(entry.event),
      absStart: entry.absStart,
      divisions: entry.divisions,
    });
  }

  return transformed.sort((a, b) => (
    a.absStart - b.absStart
    || Number(a.event.isChord) - Number(b.event.isChord)
  ));
}

function rewriteVoiceFromAbsoluteTimeline(
  staff: ScoreDocumentModel['score']['parts'][number]['staves'][number],
  voiceId: number,
  absoluteEvents: AbsoluteVoiceEvent[],
) {
  const timeline = buildStaffTimeline(staff);

  for (const entry of timeline) {
    const existing = entry.measure.voices.find((voice) => voice.voiceId === voiceId);
    if (existing) existing.events = [];
  }

  const timelineEnd = timeline.reduce((sum, entry) => sum + entry.durationDivisions, 0);
  for (const absoluteEvent of absoluteEvents) {
    // Silence pushed past the last bar is no music: it would otherwise be piled into the last
    // bar beyond its end, and the file reopens without it.
    if (absoluteEvent.event.kind === 'rest' && timeline.length > 0 && absoluteEvent.absStart >= timelineEnd) continue;
    const timelineEntry = getTimelineEntryForAbsoluteOffset(timeline, absoluteEvent.absStart);
    if (!timelineEntry) continue;

    const localOffset = absoluteEvent.absStart - timelineEntry.startOffset;
    const voice = getOrCreateVoiceForMeasure(timelineEntry.measure, voiceId);
    const event = copyDocument(absoluteEvent.event);
    event.measureNumber = timelineEntry.measure.measureNumber;
    event.staffIndex = staff.staffIndex;
    event.voiceId = voiceId;
    event.timestampNum = localOffset;
    event.timestampDen = Math.max(timelineEntry.divisions * 4, 1);
    voice.events.push(event);
  }

  for (const entry of timeline) {
    const voice = getOrCreateVoiceForMeasure(entry.measure, voiceId);
    voice.events.sort((a, b) => (
      a.timestampNum - b.timestampNum
      || Number(a.isChord) - Number(b.isChord)
    ));
  }
}

function snapshotStaffForTimeSignatureRebar(
  partId: string,
  staff: ScoreDocumentModel['score']['parts'][number]['staves'][number],
): TimeSignatureRebarSnapshot {
  const voiceIds = new Set<number>(
    staff.measures.flatMap((measure) => measure.voices.map((voice) => voice.voiceId)),
  );
  const timeline = buildStaffTimeline(staff);
  const directions = timeline.flatMap((entry) => entry.measure.directions.map((direction) => ({
    direction: copyDocument(direction),
    absStart: entry.startOffset + Math.max(0, direction.timestampNum ?? 0),
    atEnd: (direction.timestampNum ?? 0) >= entry.durationDivisions,
  })));
  const voices = [...voiceIds].map((voiceId) => ({
    voiceId,
    events: flattenVoiceEventsToAbsoluteTimeline(staff, voiceId),
  }));
  const minimumDurationDivisions = voices.reduce((maximum, voice) => (
    Math.max(
      maximum,
      ...voice.events.map((entry) => entry.absStart + entry.event.durationDivisions),
    )
  ), timeline.reduce((sum, entry) => sum + entry.durationDivisions, 0));

  return {
    partId,
    staffIndex: staff.staffIndex,
    voices,
    clefs: clefTimeline(staff),
    directions,
    minimumDurationDivisions,
    jumps: [],
    lastMeasureNumber: staff.measures.length,
  };
}

function rewriteTimedDirectionsFromAbsoluteTimeline(
  staff: ScoreDocumentModel['score']['parts'][number]['staves'][number],
  directions: AbsoluteTimedDirection[],
) {
  const timeline = buildStaffTimeline(staff);
  timeline.forEach((entry) => {
    entry.measure.directions = [];
  });

  directions.forEach((absoluteDirection) => {
    const timelineEntry = (absoluteDirection.atEnd ? timeline.find((entry) => entry.startOffset + entry.durationDivisions === absoluteDirection.absStart) : null)
      ?? getTimelineEntryForAbsoluteOffset(timeline, absoluteDirection.absStart);
    if (!timelineEntry) return;
    const direction = copyDocument(absoluteDirection.direction);
    direction.measureNumber = timelineEntry.measure.measureNumber;
    direction.staffIndex = staff.staffIndex;
    direction.timestampNum = absoluteDirection.absStart - timelineEntry.startOffset;
    direction.timestampDen = Math.max(timelineEntry.divisions * 4, 1);
    timelineEntry.measure.directions.push(direction);
  });
}

/** What a bar bears as a whole, taken off for the time the bars are divided anew. */
interface BarMarks {
  start: number;
  end: number;
  left: Partial<Pick<MeasureNode, 'leftBarline' | 'leftEnding' | 'print' | 'multiMeasureRest'>>;
  right: Partial<Pick<MeasureNode, 'rightBarline' | 'rightEnding'>>;
  keyFifths?: number;
  keyMode?: string;
  jumps: DirectionNode[];
  /** Each bar says it for itself, so that every new bar takes it from the music it holds. */
  transposition?: MeasureNode['transposition'];
}

const isEndOfBarJump = (direction: DirectionNode) => direction.kind === 'words' && /^(D\.?\s?[CS]\b|Fine$|To Coda$)/i.test(direction.value ?? '');
const isStartOfBarJump = (direction: DirectionNode) => direction.kind === 'segno' || direction.kind === 'coda';

function takeBarMarks({ measure, startOffset, durationDivisions }: StaffTimelineEntry, first: boolean): BarMarks {
  const marks: BarMarks = { start: startOffset, end: startOffset + durationDivisions, left: {}, right: {}, jumps: [], transposition: measure.transposition };
  for (const key of ['rightBarline', 'rightEnding'] as const) {
    if (measure[key] === undefined) continue;
    Object.assign(marks.right, { [key]: measure[key] });
    delete measure[key];
  }
  marks.jumps = measure.directions.filter((direction) => isEndOfBarJump(direction) || (!first && isStartOfBarJump(direction)));
  measure.directions = measure.directions.filter((direction) => !marks.jumps.includes(direction));
  if (first) return marks;
  for (const key of ['leftBarline', 'leftEnding', 'print', 'multiMeasureRest'] as const) {
    if (measure[key] === undefined) continue;
    Object.assign(marks.left, { [key]: measure[key] });
    delete measure[key];
  }
  const keyed = measure.attributes.find((entry) => entry.keyFifths != null);
  if (keyed) {
    marks.keyFifths = keyed.keyFifths;
    marks.keyMode = keyed.keyMode;
    measure.attributes.forEach((entry) => { delete entry.keyFifths; });
  }
  return marks;
}

/**
 * The meter from before, typed over a change, takes the change away; and the next sign goes when it says the same as this one.
 * Where no sign stood, the meter that holds already is written as asked: later changes before it end there.
 */
function leaveOutRepeatedMeter(staff: PartNode['staves'][number], measureNumber: number, hadSign: boolean) {
  const index = staff.measures.findIndex((measure) => measure.measureNumber === measureNumber);
  const timeOf = (measure: MeasureNode | undefined) => measure?.attributes.find((entry) => entry.time)?.time;
  const same = (a: MeasureAttributes['time'], b: MeasureAttributes['time']) => Boolean(a && b) && a!.beats === b!.beats && a!.beatType === b!.beatType
    && a!.symbol === b!.symbol && (a!.beatGroups ?? []).join('+') === (b!.beatGroups ?? []).join('+');
  const written = timeOf(staff.measures[index]);
  const before = staff.measures.slice(0, Math.max(index, 0)).map(timeOf).filter(Boolean).at(-1);
  const next = staff.measures.slice(index + 1).find((measure) => timeOf(measure));
  for (const measure of [hadSign && index > 0 && same(before, written) ? staff.measures[index] : null, next && same(written, timeOf(next)) ? next : null]) {
    measure?.attributes.forEach((entry) => { delete entry.time; });
    if (measure) dropEmptyAttributes(measure);
  }
}

/** The same for a key: `hadSign` as above. */
function leaveOutRepeatedKey(staff: PartNode['staves'][number], measureNumber: number, hadSign: boolean) {
  const index = staff.measures.findIndex((measure) => measure.measureNumber === measureNumber);
  const keyOf = (measure: MeasureNode) => measure.attributes.find((entry) => entry.keyFifths != null)?.keyFifths;
  const written = index < 0 ? undefined : keyOf(staff.measures[index]!);
  if (written == null) return;
  const before = staff.measures.slice(0, index).map(keyOf).filter((key) => key != null).at(-1) ?? 0;
  const next = staff.measures.slice(index + 1).find((measure) => keyOf(measure) != null);
  for (const measure of [hadSign && index > 0 && before === written ? staff.measures[index] : null, next && keyOf(next) === written ? next : null]) {
    measure?.attributes.forEach((entry) => { delete entry.keyFifths; });
    if (measure) dropEmptyAttributes(measure);
  }
}

/** A bar that says nothing about key, meter or clef any more has no attributes at all. */
function dropEmptyAttributes(measure: MeasureNode) {
  measure.attributes = measure.attributes.filter(({ id: _id, clefs, ...more }) => clefs.length > 0 || Object.values(more).some((value) => value != null));
}

/** Takes away the bracket of the ending that lies over this bar, from its start to its end. */
function removeEndingOver(staff: PartNode['staves'][number], measureNumber: number) {
  const { measures } = staff;
  const at = measures.findIndex((measure) => measure.measureNumber === measureNumber);
  let from = at;
  while (from >= 0 && !measures[from]!.leftEnding) from -= 1;
  if (from < 0) return;
  let to = from;
  while (to < measures.length && !measures[to]!.rightEnding && !(to + 1 < measures.length && measures[to + 1]!.leftEnding)) to += 1;
  if (to < at) return;
  delete measures[from]!.leftEnding;
  if (measures[to]) delete measures[to]!.rightEnding;
}

/**
 * Divides the music from one bar on into bars of another meter, as far as the next time signature, where the old
 * bars go on. Repeats, endings, keys, breaks and jumps go with the music they stood at: to the bar that begins or
 * ends there, or else to the nearest barline.
 */
function rebarForMeter(document: ScoreDocumentModel, targetMeasure: number, writeMeter: () => void): TimeSignatureRebarSnapshot[] {
  const staves = document.score.parts.flatMap((part) => part.staves.map((staff) => ({ part, staff })));
  const firstIndex = staves[0]?.staff.measures.findIndex((measure) => measure.measureNumber === targetMeasure) ?? -1;
  if (firstIndex < 0) { writeMeter(); return []; }
  const nextMeter = staves[0]!.staff.measures.findIndex((measure, index) => index > firstIndex && measure.attributes.some((entry) => entry.time));
  const oldEnd = nextMeter < 0 ? staves[0]!.staff.measures.length : nextMeter;
  const before = staves.map(({ part, staff }) => {
    const timeline = buildStaffTimeline(staff);
    const marks = timeline.slice(firstIndex, oldEnd).map((entry, index) => takeBarMarks(entry, index === 0));
    return { part, staff, marks, sectionEnd: timeline[oldEnd]?.startOffset ?? null, snapshot: snapshotStaffForTimeSignatureRebar(part.id, staff) };
  });
  writeMeter();

  // As many bars as the longest staff needs; the last one is filled up with rests.
  const lengths = before.map(({ staff, sectionEnd, snapshot }) => {
    const timeline = buildStaffTimeline(staff);
    const need = sectionEnd ?? snapshot.minimumDurationDivisions;
    const { timeSignature, divisions } = resolveMeasureTiming(staff, staff.measures[oldEnd - 1]!);
    const bar = timeSignature ? Math.max(1, Math.round((timeSignature.beats * divisions * 4) / timeSignature.beatType)) : divisions * 4;
    let count = timeline.slice(firstIndex, oldEnd).findIndex((entry) => entry.startOffset + entry.durationDivisions >= need) + 1;
    const last = timeline[oldEnd - 1]!;
    if (!count) count = oldEnd - firstIndex + Math.ceil((need - last.startOffset - last.durationDivisions) / bar);
    return count;
  });
  const count = Math.max(1, ...lengths);
  const added = count - (oldEnd - firstIndex);
  for (const { staff } of before) {
    const reference = staff.measures[oldEnd - 1]!;
    for (let index = 0; index < added; index += 1) {
      staff.measures.splice(oldEnd + index, 0, buildAppendedBar(staff, reference, reference.measureNumber + index + 1));
    }
    if (added < 0) staff.measures.splice(oldEnd + added, -added);
  }
  renumberMeasures(document);

  let barOf: (measureNumber: number) => number = (measureNumber) => measureNumber;
  const snapshots = before.map(({ staff, marks, sectionEnd, snapshot }, staffPosition) => {
    const timeline = buildStaffTimeline(staff);
    const bars = timeline.slice(firstIndex, firstIndex + count);
    const nearest = (offset: number) => bars.reduce((best, bar, index) => (
      Math.abs(bar.startOffset - offset) < Math.abs(bars[best]!.startOffset - offset) ? index : best), 0);
    const nearestEnd = (offset: number, atLeast: number) => Math.max(atLeast, bars.reduce((best, bar, index) => (
      Math.abs(bar.startOffset + bar.durationDivisions - offset) < Math.abs(bars[best]!.startOffset + bars[best]!.durationDivisions - offset) ? index : best), 0));
    if (staffPosition === 0) {
      const places = marks.map((mark) => bars[nearest(mark.start)]!.measure.measureNumber);
      barOf = (measureNumber) => {
        const index = measureNumber - targetMeasure;
        return index < 0 ? measureNumber : places[index] ?? measureNumber + added;
      };
    }
    marks.forEach((mark, index) => {
      const at = index ? nearest(mark.start) : 0;
      // What ends with the last bar ends with it still, also where rests fill that bar.
      const until = index === marks.length - 1 ? bars.length - 1 : nearestEnd(mark.end, at);
      const startBar = bars[at]!.measure;
      Object.assign(startBar, mark.left);
      if (mark.keyFifths != null) {
        if (!startBar.attributes.length) startBar.attributes = [{ id: `attr:${startBar.id}:0`, clefs: [] }];
        startBar.attributes[0]!.keyFifths = mark.keyFifths;
        if (mark.keyMode) startBar.attributes[0]!.keyMode = mark.keyMode;
      }
      Object.assign(bars[until]!.measure, mark.right);
      for (const jump of mark.jumps) {
        const measure = isEndOfBarJump(jump) ? bars[until]!.measure : startBar;
        snapshot.jumps.push({ measure, direction: jump });
      }
    });
    if (marks.some((mark) => mark.transposition)) {
      for (const bar of bars) {
        const { transposition } = marks.findLast((mark) => mark.start <= bar.startOffset) ?? marks[0]!;
        if (transposition) bar.measure.transposition = { ...transposition };
        else delete bar.measure.transposition;
      }
    }
    if (sectionEnd !== null) {
      const shift = timeline[firstIndex + count]!.startOffset - sectionEnd;
      const move = <T extends { absStart: number }>(entry: T): T => (entry.absStart >= sectionEnd ? { ...entry, absStart: entry.absStart + shift } : entry);
      snapshot.voices = snapshot.voices.map((voice) => ({ ...voice, events: voice.events.map(move) }));
      snapshot.directions = snapshot.directions.map(move);
      snapshot.clefs = snapshot.clefs.map(move);
      snapshot.minimumDurationDivisions += shift;
    }
    snapshot.lastMeasureNumber = targetMeasure + count - 1;
    return snapshot;
  });
  document.layoutHints = document.layoutHints.map((hint) => ({ ...hint, measureNumber: barOf(hint.measureNumber) }));
  movePartBreaks(document, barOf);
  rebarTimeSignatureSnapshots(document, snapshots);
  for (const { jumps } of snapshots) {
    for (const { measure, direction } of jumps) {
      const place = isEndOfBarJump(direction) ? lastOnsetOf(measure) : { timestampNum: undefined, timestampDen: undefined };
      measure.directions.push({ ...direction, measureNumber: measure.measureNumber, ...place });
    }
  }
  return snapshots;
}

function rebarTimeSignatureSnapshots(
  document: ScoreDocumentModel,
  snapshots: TimeSignatureRebarSnapshot[],
) {
  snapshots.forEach((snapshot) => {
    ensureStaffTimelineDuration(
      document,
      snapshot.partId,
      snapshot.staffIndex,
      snapshot.minimumDurationDivisions,
    );

    const part = document.score.parts.find((entry) => entry.id === snapshot.partId);
    const staff = part?.staves.find((entry) => entry.staffIndex === snapshot.staffIndex);
    if (!staff) return;

    snapshot.voices.forEach(({ voiceId, events }) => {
      rewriteVoiceFromAbsoluteTimeline(staff, voiceId, events);
      const firstMeasureNumber = staff.measures[0]?.measureNumber ?? 1;
      const lastMeasureNumber = staff.measures.at(-1)?.measureNumber ?? firstMeasureNumber;
      normalizeVoiceTimelineAcrossMeasures(document, staff, voiceId, {
        startMeasureNumber: firstMeasureNumber,
        endMeasureNumber: lastMeasureNumber,
      });
      fillVoiceTimelineGaps(staff, voiceId, {
        startMeasureNumber: firstMeasureNumber,
        endMeasureNumber: lastMeasureNumber,
      });
    });

    rewriteTimedDirectionsFromAbsoluteTimeline(staff, snapshot.directions);
    writeClefs(staff, snapshot.clefs);
  });
}

function remapSelectionRemapTargets(
  selectionRemap: SelectionRemap,
  eventIdMap: Map<string, string>,
) {
  if (eventIdMap.size === 0) return selectionRemap;

  const remapTarget = (eventId: string) => {
    let nextEventId = eventId;
    const seen = new Set<string>();
    while (eventIdMap.has(nextEventId) && !seen.has(nextEventId)) {
      seen.add(nextEventId);
      nextEventId = eventIdMap.get(nextEventId)!;
    }
    return nextEventId;
  };

  return Object.fromEntries(
    Object.entries(selectionRemap).map(([oldEventId, nextEventId]) => [oldEventId, remapTarget(nextEventId)]),
  );
}

function mergeSelectionRemaps(
  base: SelectionRemap,
  next: SelectionRemap,
) {
  const merged: SelectionRemap = { ...base };

  Object.entries(merged).forEach(([oldEventId, nextEventId]) => {
    if (next[nextEventId]) {
      merged[oldEventId] = next[nextEventId]!;
    }
  });

  Object.entries(next).forEach(([oldEventId, nextEventId]) => {
    merged[oldEventId] = nextEventId;
  });

  return merged;
}


function collapseTiedFragmentsAcrossMeasures(
  document: ScoreDocumentModel,
  staff: ScoreDocumentModel['score']['parts'][number]['staves'][number],
  voiceId: number,
  selectionRemap: SelectionRemap,
  /** Limit the merge to tied pairs inside this span; music outside it keeps its spelling. */
  range?: { startAbs: number; endAbs: number },
) {
  const timeline = buildStaffTimeline(staff);
  const tupletEventIds = buildTupletEventIdSet(document);
  const collapsedIdMap = new Map<string, string>();
  const flattened = dropTrailingRestOnlyMeasures(staff, flattenVoiceEventsToAbsoluteTimeline(staff, voiceId, true));
  const collapsed: AbsoluteVoiceEvent[] = [];
  let changed = false;

  const hasForeignAttachments = (event: TimedEvent, before: TimedEvent) => (
    (event.articulations?.length ?? 0) > 0
    || (event.lyrics?.length ?? 0) > 0
    || !continues(event, before)
  );

  // Onsets that carry chord tones. A tied pair is one note written twice only when neither side is a
  // chord: merging the principal notes would leave the chord tones of the second onset without their
  // note, as separate events in an overfull bar (F24).
  const chordOnsets = new Set(flattened.filter((entry) => entry.event.isChord).map((entry) => entry.absStart));

  for (const entry of flattened) {
    const previous = collapsed[collapsed.length - 1];
    const previousTimelineEntry = previous ? getTimelineEntryForAbsoluteOffset(timeline, previous.absStart) : null;
    const mergedDuration = previous ? previous.event.durationDivisions + entry.event.durationDivisions : 0;
    const availableInMeasure = previous && previousTimelineEntry
      ? previousTimelineEntry.startOffset + previousTimelineEntry.durationDivisions - previous.absStart
      : 0;

    const canCollapse = Boolean(
      previous
      && previous.event.kind === 'note'
      && entry.event.kind === 'note'
      && !previous.event.isChord
      && !entry.event.isChord
      && previous.event.voiceId === entry.event.voiceId
      && previous.event.pitch.step === entry.event.pitch.step
      && previous.event.pitch.alter === entry.event.pitch.alter
      && previous.event.pitch.octave === entry.event.pitch.octave
      && previous.event.tieStart
      && previous.absStart + previous.event.durationDivisions === entry.absStart
      && !chordOnsets.has(previous.absStart)
      && !chordOnsets.has(entry.absStart)
      && (!range || (previous.absStart >= range.startAbs && entry.absStart < range.endAbs))
      && !tupletEventIds.has(previous.event.id)
      && !tupletEventIds.has(entry.event.id)
      && !hasForeignAttachments(entry.event, previous.event)
      && mergedDuration <= availableInMeasure
      && isRepresentableDuration(mergedDuration, previousTimelineEntry?.divisions ?? previous.divisions)
    );

    if (!canCollapse || !previous) {
      collapsed.push({ ...entry });
      continue;
    }

    previous.event = cloneTimedEventWithDuration(
      previous.event,
      mergedDuration,
      previousTimelineEntry?.divisions ?? previous.divisions,
      { tieStart: Boolean(entry.event.tieStart) },
    );
    collapsedIdMap.set(entry.event.id, previous.event.id);
    changed = true;
  }

  if (!changed) return selectionRemap;

  rewriteVoiceFromAbsoluteTimeline(staff, voiceId, collapsed);
  // The flattened timeline leaves out trailing bars that hold only rests; give them their rests back.
  const firstMeasureNumber = staff.measures[0]?.measureNumber ?? 1;
  fillVoiceTimelineGaps(staff, voiceId, {
    startMeasureNumber: firstMeasureNumber,
    endMeasureNumber: staff.measures[staff.measures.length - 1]?.measureNumber ?? firstMeasureNumber,
  });
  remapCollapsedEventReferences(document, collapsedIdMap);
  return remapSelectionRemapTargets(selectionRemap, collapsedIdMap);
}

/** A tie to a note that goes ends there: it would else run to the next note of the same pitch that takes the place. */
function endTiesInto(staff: ScoreDocumentModel['score']['parts'][number]['staves'][number], voiceId: number, gone: Set<string>) {
  const timeline = flattenVoiceEventsToAbsoluteTimeline(staff, voiceId, true);
  for (const { event, absStart } of timeline) {
    if (event.kind !== 'note' || !event.tieStart || gone.has(event.id)) continue;
    const end = absStart + event.durationDivisions;
    const next = timeline.filter((entry) => Math.abs(entry.absStart - end) < 1e-6 && sameTiePitch(event, entry.event));
    if (next.length > 0 && next.every((entry) => gone.has(entry.event.id))) event.tieStart = false;
  }
}

function removeAndPullVoiceTimeline(
  document: ScoreDocumentModel,
  staff: ScoreDocumentModel['score']['parts'][number]['staves'][number],
  voiceId: number,
  eventIdsToRemove: string[],
) {
  const removedEventIds = new Set(eventIdsToRemove);
  if (removedEventIds.size === 0) return { selectionRemap: {} as SelectionRemap };
  // Time out of the middle of a tuplet leaves a rhythm nobody can write, and moves all that follows by it (MuseScore refuses too).
  if (document.tuplets.some(({ eventIds }) => eventIds.some((id) => removedEventIds.has(id)) && !eventIds.every((id) => removedEventIds.has(id)))) {
    return { selectionRemap: {} as SelectionRemap, rejection: 'A gap cannot be closed inside a tuplet. Select the whole tuplet, or delete the note alone.' };
  }

  endTiesInto(staff, voiceId, removedEventIds);
  const flattened = dropTrailingRestOnlyMeasures(staff, flattenVoiceEventsToAbsoluteTimeline(staff, voiceId));
  const removedEntries = flattened.filter((entry) => removedEventIds.has(entry.event.id));
  if (removedEntries.length === 0) return { selectionRemap: {} as SelectionRemap };

  const removedIntervals = removedEntries
    .map((entry) => ({
      start: entry.absStart,
      end: entry.absStart + entry.event.durationDivisions,
    }))
    .sort((left, right) => left.start - right.start || left.end - right.end)
    .reduce<Array<{ start: number; end: number }>>((merged, interval) => {
      const previous = merged[merged.length - 1];
      if (!previous || interval.start > previous.end) {
        merged.push({ ...interval });
        return merged;
      }
      previous.end = Math.max(previous.end, interval.end);
      return merged;
    }, []);

  const removedDurationBefore = (absOffset: number) => removedIntervals.reduce((sum, interval) => {
    if (absOffset <= interval.start) return sum;
    return sum + Math.max(0, Math.min(absOffset, interval.end) - interval.start);
  }, 0);

  const selectionRemap: SelectionRemap = {};
  removedEntries.forEach((entry, index) => {
    const currentIndex = flattened.findIndex((candidate) => candidate.event.id === entry.event.id);
    const successor = flattened.slice(currentIndex + 1).find((candidate) => !removedEventIds.has(candidate.event.id));
    const predecessor = [...flattened.slice(0, currentIndex)].reverse().find((candidate) => !removedEventIds.has(candidate.event.id));
    const remapTarget = successor?.event.id ?? predecessor?.event.id ?? null;
    if (remapTarget) {
      selectionRemap[entry.event.id] = remapTarget;
    } else if (index === 0) {
      delete selectionRemap[entry.event.id];
    }
  });

  const nextEvents = flattened
    .filter((entry) => !removedEventIds.has(entry.event.id))
    .map((entry) => ({
      event: copyDocument(entry.event),
      absStart: entry.absStart - removedDurationBefore(entry.absStart),
      divisions: entry.divisions,
    }));

  // Tied notes before the place keep their spelling.
  const from = removedIntervals[0]!.start;
  rewriteTimedDirectionsAfterAbsoluteDelete(staff, voiceId, removedIntervals);
  rewriteVoiceFromAbsoluteTimeline(staff, voiceId, nextEvents);
  removeDeletedEventReferences(document, removedEventIds);

  const firstMeasureNumber = staff.measures[0]?.measureNumber ?? 1;
  const lastMeasureNumber = staff.measures[staff.measures.length - 1]?.measureNumber ?? firstMeasureNumber;
  normalizeVoiceTimelineAcrossMeasures(document, staff, voiceId, {
    startMeasureNumber: firstMeasureNumber,
    endMeasureNumber: lastMeasureNumber,
  });
  fillVoiceTimelineGaps(staff, voiceId, {
    startMeasureNumber: firstMeasureNumber,
    endMeasureNumber: lastMeasureNumber,
  });

  return {
    selectionRemap: collapseTiedFragmentsAcrossMeasures(document, staff, voiceId, selectionRemap, { startAbs: from, endAbs: Infinity }),
  };
}

function fillVoiceTimelineGaps(
  staff: ScoreDocumentModel['score']['parts'][number]['staves'][number],
  voiceId: number,
  range?: { startMeasureNumber?: number; endMeasureNumber?: number; preferExactTailRest?: boolean; keepMeasureRhythm?: boolean },
) {
  for (const measure of staff.measures) {
    if (range?.startMeasureNumber != null && measure.measureNumber < range.startMeasureNumber) continue;
    if (range?.endMeasureNumber != null && measure.measureNumber > range.endMeasureNumber) continue;
    const timing = resolveMeasureTiming(staff, measure);
    let voice = measure.voices.find((entry) => entry.voiceId === voiceId);
    if (!voice || voice.events.length === 0) {
      if (voiceId !== 1) continue;
      voice = getOrCreateVoiceForMeasure(measure, voiceId);
      voice.events = buildRestEventsForSpan(
        measure,
        timing.divisions,
        staff.staffIndex,
        voiceId,
        0,
        timing.durationDivisions,
        timing.durationDivisions,
        timing.timeSignature,
      );
      continue;
    }
    const sorted = [...voice.events].sort((a, b) => (
      a.timestampNum - b.timestampNum
      || Number(a.isChord) - Number(b.isChord)
    ));

    const rebuilt: TimedEvent[] = [];
    let cursor = 0;
    for (const event of sorted) {
      if (event.timestampNum > cursor) {
        const gapDuration = event.timestampNum - cursor;
        rebuilt.push(...buildRestEventsForSpan(
          measure,
          timing.divisions,
          staff.staffIndex,
          voiceId,
          cursor,
          gapDuration,
          gapDuration,
          timing.timeSignature,
        ));
      }
      rebuilt.push(event);
      if (!event.isChord) {
        cursor = Math.max(cursor, event.timestampNum + event.durationDivisions);
      }
    }

    if (cursor < timing.durationDivisions) {
      const gapDuration = timing.durationDivisions - cursor;
      const exactTailDuration = describeDuration(gapDuration, timing.divisions);
      if (range?.preferExactTailRest && exactTailDuration.value === gapDuration) {
        rebuilt.push(buildRestEventFromSpan(
          measure,
          timing.divisions,
          staff.staffIndex,
          voiceId,
          cursor,
          gapDuration,
        ));
      } else {
        rebuilt.push(...buildRestEventsForSpan(
          measure,
          timing.divisions,
          staff.staffIndex,
          voiceId,
          cursor,
          gapDuration,
          gapDuration,
          timing.timeSignature,
        ));
      }
    }

    voice.events = rebuilt.sort((a, b) => (
      a.timestampNum - b.timestampNum
      || Number(a.isChord) - Number(b.isChord)
    ));
  }

  pruneTrailingRestOnlyMeasuresForVoice(staff, voiceId, {
    keepMeasureNumber: range?.keepMeasureRhythm ? range.startMeasureNumber : undefined,
  });
}

function coalesceAdjacentRestsInMeasure(
  measure: ScoreDocumentModel['score']['parts'][number]['staves'][number]['measures'][number],
  divisions: number,
  staffIndex: number,
  voiceId: number,
  events: TimedEvent[],
  /** Rests that keep their identity and value: tuplet units are not plain time to respell. */
  keepEventIds: ReadonlySet<string> = new Set(),
  /** Meter of the bar, so merged rests follow its beat grid. */
  timeSignature?: EffectiveTimeSignature | null,
) {
  const sorted = [...events].sort((a, b) => (
    a.timestampNum - b.timestampNum
    || Number(a.isChord) - Number(b.isChord)
  ));
  const rebuilt: TimedEvent[] = [];
  let restSpanStart: number | null = null;
  let restSpanEnd = 0;
  let restsInSpan: TimedEvent[] = [];
  /** Rests at different heights are not one rest. */
  const placeOf = (event: TimedEvent | undefined) => (event?.kind === 'rest' ? event.place : undefined);

  const flushRestSpan = () => {
    if (restSpanStart == null) return;
    const duration = restSpanEnd - restSpanStart;
    if (duration > 0) {
      const place = placeOf(restsInSpan[0]);
      rebuilt.push(...buildRestEventsForSpan(
        measure,
        divisions,
        staffIndex,
        voiceId,
        restSpanStart,
        duration,
        duration,
        timeSignature,
        restsInSpan.length > 1 && !restsInSpan.some((rest) => rest.isDotted),
      ).map((rest) => (place == null ? rest : { ...rest, place } as TimedEvent)));
    }
    restSpanStart = null;
    restSpanEnd = 0;
  };

  for (const event of sorted) {
    const isMergeableRest = event.kind === 'rest' && !event.isChord && !keepEventIds.has(event.id);
    if (
      isMergeableRest
      && restSpanStart != null
      && event.timestampNum === restSpanEnd
      && placeOf(event) === placeOf(restsInSpan[0])
    ) {
      restSpanEnd = Math.max(restSpanEnd, event.timestampNum + event.durationDivisions);
      restsInSpan.push(event);
      continue;
    }
    flushRestSpan();
    if (isMergeableRest) {
      restSpanStart = event.timestampNum;
      restsInSpan = [event];
      restSpanEnd = event.timestampNum + event.durationDivisions;
      continue;
    }
    rebuilt.push(event);
  }
  flushRestSpan();

  return rebuilt;
}

/**
 * Respells the rest runs of one voice in a range of bars for each bar's meter. Copied rests keep
 * the grouping of the bar they came from (a 6/8 dotted-quarter rest pasted into 4/4), and re-barred
 * rests that of the old meter; afterwards they are what entry would have written, and an
 * export -> import round trip does not change them. Tuplet units and rests that carry a fermata
 * keep their identity and value; a bar whose rests are already spelled is left untouched.
 */
function respellRestRunsForMeter(
  document: ScoreDocumentModel,
  staff: ScoreDocumentModel['score']['parts'][number]['staves'][number],
  voiceId: number,
  firstMeasureNumber: number,
  lastMeasureNumber: number,
  keep: Iterable<string> = [],
) {
  // A rest somebody hid stays hidden: joined to its neighbour it would be printed.
  const hidden = staff.measures.flatMap((measure) => measure.voices.flatMap((voice) => voice.events.filter((event) => event.hidden && !(event.kind === 'rest' && event.gap)).map((event) => event.id)));
  const keepEventIds = new Set([...buildTupletEventIdSet(document), ...document.fermataEventIds, ...hidden, ...keep]);
  const byOnset = (a: TimedEvent, b: TimedEvent) => (
    a.timestampNum - b.timestampNum
    || Number(a.isChord) - Number(b.isChord)
  );
  for (const measure of staff.measures) {
    if (measure.measureNumber < firstMeasureNumber || measure.measureNumber > lastMeasureNumber) continue;
    const voice = measure.voices.find((entry) => entry.voiceId === voiceId);
    if (!voice?.events.some((event) => event.kind === 'rest')) continue;
    const timing = resolveMeasureTiming(staff, measure);
    if (voice.events.some((event) => event.timestampDen !== Math.max(timing.divisions * 4, 1))) continue;
    const current = [...voice.events].sort(byOnset);
    const rebuilt = coalesceAdjacentRestsInMeasure(
      measure,
      timing.divisions,
      staff.staffIndex,
      voiceId,
      current,
      keepEventIds,
      timing.timeSignature,
    ).sort(byOnset);
    const sameRhythm = rebuilt.length === current.length && rebuilt.every((event, index) => (
      event.kind === current[index]!.kind
      && event.timestampNum === current[index]!.timestampNum
      && event.durationDivisions === current[index]!.durationDivisions
    ));
    if (!sameRhythm) voice.events = rebuilt;
  }
}

/** Bounded time editing uses one integer grid and rejects conflicts before publishing. */
function replaceMidiPassage(document: ScoreDocumentModel, command: Extract<ValidatedScoreCommand, { type: 'replaceMidiPassage' }>): string | null {
  const onsets = new Map<number, { duration: number; pitches: Set<number> }>();
  for (const note of command.notes) {
    if (note.startTick + note.durationTicks > command.lengthTicks) return 'A recorded note exceeds the take boundary.';
    const group = onsets.get(note.startTick);
    if (group && (group.duration !== note.durationTicks || group.pitches.has(note.midi))) return 'Recorded chords require equal gates and unique pitches.';
    if (group) group.pitches.add(note.midi);
    else onsets.set(note.startTick, { duration: note.durationTicks, pitches: new Set([note.midi]) });
  }
  const starts = [...onsets.keys()].sort((a, b) => a - b);
  if (starts.some((start, i) => i > 0 && starts[i-1]! + onsets.get(starts[i-1]!)!.duration > start)) return 'Overlapping onsets require separate voices.';
  command = { ...command, notes: [...command.notes].sort((a,b) => a.startTick - b.startTick || a.midi - b.midi) };
  const found = findVoice(document, command.measureNumber, command.staffIndex, command.voiceId, command);
  if (!found) return 'Select an existing voice before applying a MIDI take.';
  if (findPairedStaffVoice(found.part, command.staffIndex, command.measureNumber, command.voiceId)) return 'Real-time take replacement on linked TAB is not supported; use MIDI step entry.';
  let grid = 16;
  for (const measure of found.staff.measures) grid = lcm(grid, resolveMeasureTiming(found.staff, measure).divisions);
  if (!Number.isSafeInteger(grid) || grid > 1048576) return 'The recording requires an unsupported division grid.';
  for (const measure of found.staff.measures) setStaffDivisionsAtMeasure(found.staff, measure.measureNumber, grid);
  const timeline = buildStaffTimeline(found.staff);
  const measure = getTimelineEntryForMeasure(timeline, command.measureNumber)!;
  const start = measure.startOffset + timestampToDivisionsOffset(grid, command.timestampNum, command.timestampDen);
  const end = start + command.lengthTicks * grid / command.ticksPerQuarter;
  const last = timeline.at(-1)!;
  if (end > last.startOffset + last.durationDivisions) return 'The take exceeds the score. Add empty bars before applying it.';
  const entries = flattenVoiceEventsToAbsoluteTimeline(found.staff, command.voiceId);
  const removed = new Set<string>();
  const retained: AbsoluteVoiceEvent[] = [];
  for (const entry of entries) {
    const eventEnd = entry.absStart + entry.event.durationDivisions;
    if (entry.absStart >= end || eventEnd <= start) { retained.push(entry); continue; }
    if (entry.event.kind !== 'rest' && (entry.absStart < start || eventEnd > end)) return 'The take boundary cuts an existing note. Use an empty or exactly bounded passage.';
    removed.add(entry.event.id);
    if (entry.event.kind === 'rest') {
      if (entry.absStart < start) retained.push({ ...entry, event: cloneTimedEventWithDuration(entry.event, start - entry.absStart, grid) });
      if (eventEnd > end) retained.push({ ...entry, absStart: end, event: cloneTimedEventWithDuration(entry.event, eventEnd - end, grid, { id: `${entry.event.id}:midi-tail` }) });
    }
  }
  for (const tuplet of document.tuplets) if (tuplet.eventIds.some(id => removed.has(id)) && !tuplet.eventIds.every(id => removed.has(id))) return 'The take boundary cuts a tuplet.';
  if (entries.some(entry => entry.event.tieStart && (removed.has(entry.event.id) || entry.absStart < start && entry.absStart + entry.event.durationDivisions === start))) return 'The take touches tied music; remove or include its complete phrase first.';
  if (document.graceNotes.some(g => removed.has(g.eventId))) return 'Replace grace passages with the grace editor before recording.';
  const inserted: AbsoluteVoiceEvent[] = command.notes.map((note, index) => {
    const pitch = midiNoteToPitch(note.midi);
    const absolute = start + note.startTick * grid / command.ticksPerQuarter;
    const target = getTimelineEntryForAbsoluteOffset(timeline, absolute)!;
    const durationDivisions = note.durationTicks * grid / command.ticksPerQuarter;
    const spelling = describeDuration(durationDivisions, grid);
    return { absStart: absolute, divisions: grid, event: {
      id: `midi-take:${command.takeId}:${index}`, kind: 'note', pitch: { step: pitch.step, alter: pitch.alter, octave: pitch.octave },
      measureNumber: target.measure.measureNumber, staffIndex: command.staffIndex, voiceId: command.voiceId,
      timestampNum: absolute - target.startOffset, timestampDen: grid * 4, durationDivisions,
      durationType: spelling.type, isDotted: spelling.dotted, isChord: index > 0 && command.notes[index - 1]!.startTick === note.startTick,
      articulations: [], lyrics: [], tieStart: false,
    } };
  });
  const fragmentMap: EventFragmentIdentityMap = new Map();
  const newId = eventIdsOfDocument(document, [...retained, ...inserted].map((entry) => entry.event.id));
  const fragments = [...retained, ...inserted].flatMap(entry => buildTimelineFragmentsForEvent(found.staff, entry, fragmentMap, newId, true));
  rewriteVoiceFromAbsoluteTimeline(found.staff, command.voiceId, fragments);
  removeDeletedEventReferences(document, removed);
  const endMeasure = getTimelineEntryForAbsoluteOffset(timeline, Math.max(start, end - 1))!.measure.measureNumber;
  fillVoiceTimelineGaps(found.staff, command.voiceId, { startMeasureNumber: command.measureNumber, endMeasureNumber: endMeasure });
  return null;
}

function convertTupletRange(document: ScoreDocumentModel, command: Extract<ValidatedScoreCommand, { type: 'addTuplet' }>): string | null {
  const found = findVoice(document, command.measureNumber, command.staffIndex, command.voiceId, command);
  if (!found || command.normalNotes > command.actualNotes) return 'Range conversion requires one voice and a compressing ratio.';
  const timing = resolveMeasureTiming(found.staff, found.measure);
  const start = timestampToDivisionsOffset(timing.divisions, command.startTimestampNum, command.startTimestampDen);
  const stop = timestampToDivisionsOffset(timing.divisions, command.stopTimestampNum, command.stopTimestampDen);
  const selected = found.voice.events.filter(e => e.timestampNum >= start && e.timestampNum <= stop);
  const roots = selected.filter(e => !e.isChord && e.durationDivisions > 0);
  if (roots.length !== command.actualNotes || roots.some(e => e.durationDivisions !== roots[0]!.durationDivisions)) return 'Select exactly the requested number of equal rhythmic units.';
  if (hasIncomingTie(found.staff, command.voiceId, selected) || selected.some(e => e.durationDivisions === 0 || e.tieStart || document.tuplets.some(t => t.eventIds.includes(e.id)))) return 'Range conversion requires untied units outside existing tuplets and grace groups.';
  if (roots.some((event, i) => i > 0 && event.timestampNum !== roots[i - 1]!.timestampNum + roots[i - 1]!.durationDivisions)) return 'The selected units must be contiguous.';
  const paired = findPairedStaffVoice(found.part, command.staffIndex, command.measureNumber, command.voiceId);
  if (paired) return 'Convert ranges on unpaired notation; paired TAB supports dividing an anchor.';
  const factor = command.actualNotes / gcd(roots[0]!.durationDivisions * command.normalNotes, command.actualNotes);
  if (timing.divisions * factor > 1048576) return 'This ratio exceeds the supported exact division grid.';
  // One absolute grid for the whole part (setStaffDivisionsAtMeasure scales every staff of it).
  setStaffDivisionsAtMeasure(found.staff, command.measureNumber, timing.divisions * factor);
  const scaledStart = start * factor;
  const lastEnd = (roots.at(-1)!.timestampNum + roots.at(-1)!.durationDivisions);
  for (const event of selected) {
    event.timestampNum = scaledStart + (event.timestampNum - scaledStart) * command.normalNotes / command.actualNotes;
    event.durationDivisions = event.durationDivisions * command.normalNotes / command.actualNotes;
    if (!Number.isSafeInteger(event.timestampNum) || !Number.isSafeInteger(event.durationDivisions)) return 'The range could not be represented exactly.';
  }
  const number = Math.max(0, ...document.tuplets.map(t => t.number)) + 1;
  document.tuplets.push({ id: `tuplet:converted:${roots[0]!.id}:${number}`, number, eventIds: selected.map(e => e.id), actualNotes: command.actualNotes, normalNotes: command.normalNotes, bracket: command.bracket, showNumber: command.showNumber });
  const newEnd = roots.at(-1)!.timestampNum + roots.at(-1)!.durationDivisions;
  if (newEnd < lastEnd) fillVoiceTimelineGaps(found.staff, command.voiceId, { startMeasureNumber: command.measureNumber, endMeasureNumber: command.measureNumber });
  return null;
}

function editRhythmPassage(document: ScoreDocumentModel, command: Extract<ValidatedScoreCommand, { type: 'editRhythm' }>): string | null {
  const found = findVoice(document, command.measureNumber, command.staffIndex, command.voiceId, command);
  const anchor = found?.voice.events[findCommandEventIndex(found.voice, command)];
  if (!found || !anchor || anchor.durationDivisions <= 0) return 'Select a rhythmic note, chord, or rest.';
  if (command.endMeasureNumber < command.measureNumber) return 'The stop bar must follow the selected onset.';
  const parts = command.scope === 'score' ? document.score.parts : [found.part];
  const paired = findPairedStaffVoice(found.part, command.staffIndex, command.measureNumber, command.voiceId);
  const staves = parts.flatMap(part => part.staves.filter(staff => command.scope !== 'voice' || staff === found.staff || staff === paired?.staff));
  let grid = 16;
  for (const staff of staves) for (const measure of staff.measures) grid = lcm(grid, resolveMeasureTiming(staff, measure).divisions);
  if (!Number.isSafeInteger(grid) || grid > 1048576) return 'This passage requires an unsupported division grid.';
  const sourceTiming = resolveMeasureTiming(found.staff, found.measure);
  const originalDuration = anchor.durationDivisions * grid / sourceTiming.divisions;
  const newDuration = requestedDurationDivisions(command.durationType, command.isDotted, grid);
  for (const staff of staves) for (const measure of staff.measures) setStaffDivisionsAtMeasure(staff, measure.measureNumber, grid);
  const sourceTimeline = buildStaffTimeline(found.staff);
  const sourceMeasure = getTimelineEntryForMeasure(sourceTimeline, command.measureNumber)!;
  const start = sourceMeasure.startOffset + timestampToDivisionsOffset(grid, command.timestampNum, command.timestampDen);
  const delta = command.operation === 'delete' ? -originalDuration : command.operation === 'resize' ? newDuration - originalDuration : newDuration;
  const pivot = command.operation === 'resize' ? start + originalDuration : start;
  const removeEnd = command.operation === 'delete' ? start + originalDuration : pivot;
  const deleted = new Set<string>();
  const tupletIds = buildTupletEventIdSet(document);
  for (const staff of staves) {
    const timeline = buildStaffTimeline(staff);
    const stopMeasure = getTimelineEntryForMeasure(timeline, command.endMeasureNumber);
    if (!stopMeasure) return 'Every affected staff must contain the selected stop bar.';
    const stop = stopMeasure.startOffset + stopMeasure.durationDivisions;
    const voices = command.scope === 'voice' ? [command.voiceId] : [...new Set(staff.measures.flatMap(m => m.voices.map(v => v.voiceId)))];
    for (const voiceId of voices) {
      const entries = flattenVoiceEventsToAbsoluteTimeline(staff, voiceId);
      const isResizedLane = command.operation === 'resize' && (staff === found.staff || staff === paired?.staff) && voiceId === command.voiceId;
      const changedIds = new Set<string>();
      const next: AbsoluteVoiceEvent[] = [];
      for (const entry of entries) {
        const end = entry.absStart + entry.event.durationDivisions;
        if ((entry.absStart < start || !isResizedLane && entry.absStart < pivot) && end > pivot) return 'A sustained event crosses the edit point in another voice.';
        if (entry.absStart >= stop || end <= start && entry.event.durationDivisions > 0) { next.push(entry); continue; }
        if (isResizedLane && entry.absStart === start) {
          if (entry.event.durationDivisions === 0) { next.push(entry); continue; }
          if (tupletIds.has(entry.event.id) || entry.event.tieStart) return 'Resize tied notes or tuplet units with their dedicated tools.';
          if (start + newDuration > stop) return 'The resized note would pass the stop bar.';
          entry.event.durationDivisions = newDuration;
          entry.event.durationType = command.durationType;
          entry.event.isDotted = command.isDotted;
          changedIds.add(entry.event.id);
          next.push(entry);
          continue;
        }
        if (command.operation === 'delete' && entry.absStart >= start && entry.absStart < removeEnd) {
          if (end > removeEnd) return 'The deletion would cut through an event in an affected voice.';
          deleted.add(entry.event.id);
          changedIds.add(entry.event.id);
          continue;
        }
        if (entry.absStart < pivot) { next.push(entry); continue; }
        entry.absStart += delta;
        changedIds.add(entry.event.id);
        const nextEnd = entry.absStart + entry.event.durationDivisions;
        if (entry.absStart < start) return 'The shift would overlap earlier music.';
        if (nextEnd > stop) {
          if (entry.event.kind !== 'rest') return 'Music would pass the stop bar. Extend the range or add empty bars first.';
          if (entry.absStart >= stop) { deleted.add(entry.event.id); continue; }
          entry.event.durationDivisions = stop - entry.absStart;
          const spelling = describeDuration(entry.event.durationDivisions, grid);
          entry.event.durationType = spelling.type;
          entry.event.isDotted = spelling.dotted;
        }
        if (tupletIds.has(entry.event.id)) {
          const target = getTimelineEntryForAbsoluteOffset(timeline, entry.absStart);
          if (!target || nextEnd > target.startOffset + target.durationDivisions) return 'A tuplet cannot be split across a barline.';
        }
        next.push(entry);
      }
      for (const tuplet of document.tuplets) {
        const membership = tuplet.eventIds.filter(id => changedIds.has(id));
        if (membership.length && membership.length !== tuplet.eventIds.length) return 'Move or delete the complete tuplet, including nested units.';
        const destinations = new Set(next.filter(e => tuplet.eventIds.includes(e.event.id)).map(e => getTimelineEntryForAbsoluteOffset(timeline, e.absStart)?.measure.id));
        if (membership.length && destinations.size > 1) return 'The complete tuplet must fit inside one bar.';
      }
      for (let index = 0; index < entries.length; index++) {
        const entry = entries[index]!;
        if (!entry.event.tieStart || entry.event.kind !== 'note') continue;
        const pitch = pitchMidiNumber(entry.event.pitch);
        const receiver = entries.slice(index + 1).find(other => other.event.kind === 'note' && pitchMidiNumber(other.event.pitch) === pitch);
        if (receiver && (changedIds.has(entry.event.id) !== changedIds.has(receiver.event.id)
          || deleted.has(entry.event.id) !== deleted.has(receiver.event.id))) return 'The edit boundary cuts an existing tie. Include both ends.';
      }
      rewriteVoiceFromAbsoluteTimeline(staff, voiceId, next);
      normalizeVoiceTimelineAcrossMeasures(document, staff, voiceId, { startMeasureNumber: command.measureNumber, endMeasureNumber: command.endMeasureNumber });
      fillVoiceTimelineGaps(staff, voiceId, { startMeasureNumber: command.measureNumber, endMeasureNumber: command.endMeasureNumber });
    }
  }
  removeDeletedEventReferences(document, deleted);
  return null;
}

/** For each grace event: the kind of its main event (same voice, same onset). */
function graceMainKinds(document: ScoreDocumentModel) {
  const graceIds = new Set((document.graceNotes ?? []).map((link) => link.eventId));
  const kinds = new Map<string, string>();
  for (const part of document.score.parts) {
    for (const staff of part.staves) {
      for (const measure of staff.measures) {
        for (const voice of measure.voices) {
          voice.events.forEach((event) => {
            if (!graceIds.has(event.id)) return;
            const onset = event.timestampNum / Math.max(event.timestampDen, 1);
            // Before normalization a grace can follow its main event in the array, so look at every
            // non-grace event of the voice at the same onset.
            const atOnset = voice.events.filter((candidate) => (
              !graceIds.has(candidate.id)
              && Math.abs(candidate.timestampNum / Math.max(candidate.timestampDen, 1) - onset) < 1e-9
            ));
            // The main note is identified, not only its kind: a grace note belongs to its chord and goes
            // when another note takes that chord's place (a paste or a new entry over it).
            const main = atOnset.find((candidate) => candidate.kind === 'note' && !candidate.isChord) ?? atOnset.find((candidate) => candidate.kind === 'note');
            kinds.set(event.id, main ? `note:${main.id}` : atOnset.length ? 'rest' : 'none');
          });
        }
      }
    }
  }
  return kinds;
}

/**
 * A grace note belongs to the note after it. When an edit turns that note into a rest or removes it,
 * the grace goes too, as in MuseScore, where grace notes are part of a chord. Graces that already
 * stood before a rest in the document before this edit are left alone. F13 in
 * note-entry-mastery-ledger: an orphaned grace made the following tuplet rest import as a
 * <forward>, so the tuplet lost a member on the next round trip.
 */
function pruneGracesWithoutMainNote(nextDocument: ScoreDocumentModel, currentDocument: ScoreDocumentModel) {
  if (!nextDocument.graceNotes?.length) return;
  const before = graceMainKinds(currentDocument);
  const after = graceMainKinds(nextDocument);
  const orphaned = new Set([...after].filter(([id, kind]) => (before.get(id) ?? '').startsWith('note:') && kind !== before.get(id)).map(([id]) => id));
  if (!orphaned.size) return;
  for (const part of nextDocument.score.parts) {
    for (const staff of part.staves) {
      for (const measure of staff.measures) {
        for (const voice of measure.voices) {
          // Only the grace note goes. A rest that took over the id of a grace (Delete on a note with a
          // grace keeps the first event's id) stays, or the bar would get a hidden gap there.
          if (voice.events.some((event) => orphaned.has(event.id) && event.kind === 'note')) {
            voice.events = voice.events.filter((event) => !(orphaned.has(event.id) && event.kind === 'note'));
          }
        }
      }
    }
  }
  nextDocument.graceNotes = (nextDocument.graceNotes ?? []).filter((link) => !orphaned.has(link.eventId));
  nextDocument.slurs = (nextDocument.slurs ?? []).filter((slur) => !orphaned.has(slur.startEventId ?? '') && !orphaned.has(slur.stopEventId ?? ''));
  nextDocument.lyricLines = (nextDocument.lyricLines ?? []).filter((line) => !orphaned.has(line.eventId));
  nextDocument.tuplets = (nextDocument.tuplets ?? []).map((tuplet) => ({ ...tuplet, eventIds: tuplet.eventIds.filter((id) => !orphaned.has(id)) }));
}

export function executeCoreCommands(
  currentDocument: ScoreDocumentModel,
  commands: ValidatedScoreCommand[],
): CoreCommandExecutionResult {
  // The index is built anew at the end; copying it took as long as copying the music.
  const nextDocument: ScoreDocumentModel = { ...copyDocument({ ...currentDocument, index: null }), index: currentDocument.index };
  registerStaffParts(nextDocument);
  restIds.revision = nextDocument.revision + 1;
  restIds.serial = 0;
  for (const part of nextDocument.score.parts) if (part.staves[0]) unifyPartDivisions(part.staves[0]);
  let selectionRemap: SelectionRemap = {};
  const diagnostics: CoreCommandExecutionResult['diagnostics'] = [];
  /** Notes a structural command re-barred; they are respelled for their new meter. */
  const rebarredRhythmSpellingTargets: RhythmSpellingTarget[] = [];
  /** Pasted rests on the beats they were copied from: they keep the value somebody chose. */
  const copiedRestIds = new Set<string>();
  const batchTargetKeyFifths = [...commands]
    .reverse()
    .find((command) => command.type === 'setKey')?.fifths;
  const preferFlatsForMeasure = (measureNumber: number, staffIndex: number) => {
    const keyFifths = batchTargetKeyFifths ?? getMeasureKeyFifths(nextDocument, measureNumber, staffIndex);
    return (keyFifths ?? 0) < 0;
  };

  for (const rawCommand of commands) {
    const command = resolveChordToneInsert(nextDocument, rawCommand);
    let commandSelectionRemap: SelectionRemap = {};
    const visited = command.type === 'deleteRange' || command.type === 'deleteNote' ? visitedBars(nextDocument) : [];

    switch (command.type) {
      case 'setTitle':
        nextDocument.metadata.title = command.title;
        break;
      case 'setSubtitle':
        nextDocument.metadata.subtitle = command.subtitle;
        break;
      case 'setComposer':
        nextDocument.metadata.composer = command.composer;
        break;
      case 'setCopyright':
        nextDocument.metadata.copyright = command.copyright;
        break;
      case 'setLyricist':
        nextDocument.metadata.lyricist = command.lyricist;
        break;
      case 'setArranger':
        nextDocument.metadata.arranger = command.arranger;
        break;
      case 'removeArticulations': {
        nextDocument.score.parts.forEach((part) => {
          part.staves.forEach((staff) => {
            staff.measures.forEach((measure) => {
              measure.voices.forEach((voice) => {
                voice.events.forEach((event) => {
                  clearEventArticulations(nextDocument, event);
                });
              });
              measure.directions = measure.directions.filter((direction) => !['dynamics', 'octave-shift'].includes(direction.kind));
            });
          });
        });
        break;
      }
      case 'setKey':
        // From the given bar on (MusicXML: attributes hold until the next change); bar 1 by default.
        applyToMatchingMeasures(nextDocument, command.measureNumber ?? 1, ({ partIndex, staffIndex, measureIndex }) => {
          const attributes = ensureMeasureAttributes(nextDocument, partIndex, staffIndex, measureIndex);
          const hadSign = attributes.keyFifths != null;
          attributes.keyFifths = writtenKey(command.fifths, nextDocument.score.parts[partIndex]!);
          leaveOutRepeatedKey(nextDocument.score.parts[partIndex]!.staves[staffIndex]!, command.measureNumber ?? 1, hadSign);
        });
        break;
      case 'transposeByInterval': {
        const chromatic = command.chromatic;
        const tabParts = command.eventIds ? [] : nextDocument.score.parts.flatMap((part) => {
          const tabStaves = part.staves.filter((staff) => isTabStaff(part, staff.staffIndex));
          return tabStaves.length ? [{ part, tabStaves }] : [];
        });
        // Looked up first, so that nothing changes when a note is off the neck.
        const refingered = tabParts.map(({ part, tabStaves }) => refingerTab(tabStaves, tuningForPart(part), chromatic ?? 0));
        const offTheNeck = refingered.find((entry) => 'unplayableBar' in entry);
        if (offTheNeck && 'unplayableBar' in offTheNeck) {
          diagnostics.push({ level: 'warning', code: 'transpose_command_rejected', message: `Bar ${offTheNeck.unplayableBar} would hold a note the tablature cannot play. Nothing was changed. Transpose the other way, or change the tuning first.` });
          break;
        }
        const wholeByInterval = !command.eventIds && chromatic != null;
        if (wholeByInterval) refingered.forEach((entry) => { if ('apply' in entry) entry.apply(); });
        const move = (document: ScoreDocumentModel) => {
          const fingered = new Map<PartNode, Set<string>>();
          const moved = transposeByInterval(document, command, {
            pairedWith: (part, note) => {
              const paired = findPairedTabNotationTimedEvent(part, note.staffIndex, note.measureNumber, note.voiceId, note.timestampNum, note.timestampDen, note);
              return paired?.event.kind === 'note' ? paired.event : null;
            },
            refinger: (part, note) => {
              if (wholeByInterval) return;
              note.guitar = resolveSyncedGuitarFingering({ part, pitch: note.pitch, existing: note.guitar, inChord: standsInChord(part, note) }) ?? note.guitar;
              fingered.set(part, (fingered.get(part) ?? new Set()).add(note.id));
            },
          });
          const settled = [...fingered].map(([part, notes]) => settleTabChords(part, notes));
          return { moved, unplayable: settled.find((entry) => 'unplayableBar' in entry) };
        };
        // Tried on a copy first when a tablature is involved.
        const onTab = !wholeByInterval && nextDocument.score.parts.some((part) => part.staves.some((staff) => isTabStaff(part, staff.staffIndex)));
        const trial = onTab ? move(copyDocument(nextDocument)).unplayable : undefined;
        if (trial && 'unplayableBar' in trial) {
          diagnostics.push({ level: 'warning', code: 'transpose_command_rejected', message: `Bar ${trial.unplayableBar} would hold a note the tablature cannot play. Nothing was changed. Transpose the other way, or change the tuning first.` });
          break;
        }
        const { moved } = move(nextDocument);
        if (!moved) diagnostics.push({ level: 'warning', code: 'transpose_command_rejected', message: 'There are no notes to transpose.' });
        break;
      }
      case 'transposeDocumentChromatic': {
        // The frets move with the notes. Looked up first, so that nothing changes when one is off the neck.
        const refingered = nextDocument.score.parts.flatMap((part) => {
          const tabStaves = part.staves.filter((staff) => isTabStaff(part, staff.staffIndex));
          return tabStaves.length > 0 ? [refingerTab(tabStaves, tuningForPart(part), command.semitones)] : [];
        });
        const offTheNeck = refingered.find((entry) => 'unplayableBar' in entry);
        if (offTheNeck && 'unplayableBar' in offTheNeck) {
          diagnostics.push({ level: 'warning', code: 'transpose_command_rejected', message: `Bar ${offTheNeck.unplayableBar} would hold a note the tablature cannot play. Nothing was changed. Transpose the other way, or change the tuning first.` });
          break;
        }
        refingered.forEach((entry) => { if ('apply' in entry) entry.apply(); });
        nextDocument.score.parts.forEach((part) => {
          part.staves.forEach((staff) => {
            staff.measures.forEach((measure) => {
              const preferFlats = (batchTargetKeyFifths != null
                ? writtenKey(batchTargetKeyFifths, part)
                : getMeasureKeyFifths(nextDocument, measure.measureNumber, staff.staffIndex, part) ?? 0) < 0;
              measure.voices.forEach((voice) => {
                voice.events.forEach((event) => {
                  if (event.kind !== 'note' || event.unpitched) return;
                  event.pitch = transposePitch(
                    event.pitch.step,
                    event.pitch.alter,
                    event.pitch.octave,
                    command.semitones,
                    preferFlats,
                  );
                  event.writtenAccidental = undefined;
                  event.accidentalCautionary = undefined;
                  event.accidentalEnclosure = undefined;
                });
              });
              measure.directions.forEach((direction) => {
                if (direction.kind !== 'harmony') return;
                direction.value = transposeHarmonyValue(direction.value, command.semitones, preferFlats);
              });
            });
          });
        });
        break;
      }
      case 'setTempo': {
        // One mark over the system. Files of earlier versions have one in every part.
        nextDocument.score.parts.forEach((part, partIndex) => {
          part.staves.forEach((staff) => {
            const measure = staff.measures.find((entry) => entry.measureNumber === 1);
            if (!measure || staff.staffIndex !== 1) return;
            measure.directions = measure.directions.filter((direction) => direction.kind !== 'metronome' && !isSilentTempo(direction));
            if (partIndex > 0) return;
            measure.directions.unshift({
              id: `${measure.id}:tempo`,
              kind: 'metronome',
              value: String(command.bpm),
              placement: 'above',
              measureNumber: 1,
              staffIndex: 1,
              timestampNum: 0,
              timestampDen: Math.max((measure.attributes[0]?.divisions ?? 1) * 4, 1),
            });
          });
        });
        break;
      }
      case 'setTimeSignature': {
        const targetMeasure = command.measureNumber ?? 1;
        const affectedStaves = nextDocument.score.parts.flatMap((part) => (
          part.staves
            .filter((staff) => staff.measures.some((measure) => measure.measureNumber === targetMeasure))
            .map((staff) => ({ part, staff }))
        ));
        const meterChangesContent = affectedStaves.some(({ staff }) => {
          const measure = staff.measures.find((entry) => entry.measureNumber === targetMeasure);
          const current = measure ? resolveMeasureTiming(staff, measure).timeSignature : null;
          return current?.beats !== command.beats || current?.beatType !== command.beatType;
        });
        const hadSign = affectedStaves.some(({ staff }) => staff.measures.find((entry) => entry.measureNumber === targetMeasure)?.attributes.some((entry) => entry.time));
        const writeMeter = () => applyToMatchingMeasures(nextDocument, targetMeasure, ({ partIndex, staffIndex, measureIndex }) => {
          const attributes = ensureMeasureAttributes(nextDocument, partIndex, staffIndex, measureIndex);
          attributes.time = {
            beats: command.beats,
            beatType: command.beatType,
            beatGroups: command.beatGroups?.slice(),
            ...(command.symbol ? { symbol: command.symbol } : {}),
          };
        });
        if (!meterChangesContent) writeMeter();
        const snapshots = meterChangesContent ? rebarForMeter(nextDocument, targetMeasure, writeMeter) : [];
        affectedStaves.forEach(({ staff }) => leaveOutRepeatedMeter(staff, targetMeasure, hadSign));
        if (snapshots.length > 0) {
          // Re-barred notes keep their old beat grouping; spell them for the new meter
          // (a half note on beat 2 of 6/8 crosses the dotted-quarter beat).
          for (const { staff, lastMeasureNumber, voiceId } of snapshots.flatMap((snapshot) => {
            const staff = findPartStaff(nextDocument, snapshot.partId, snapshot.staffIndex)?.staff;
            return staff ? snapshot.voices.map(({ voiceId }) => ({ staff, voiceId, lastMeasureNumber: snapshot.lastMeasureNumber })) : [];
          })) respellRestRunsForMeter(nextDocument, staff, voiceId, targetMeasure, lastMeasureNumber);
          for (const part of nextDocument.score.parts) settleCrossedLanes(part);
          snapshots.forEach((snapshot) => {
            const staff = findPartStaff(nextDocument, snapshot.partId, snapshot.staffIndex)?.staff;
            const { lastMeasureNumber } = snapshot;
            staff?.measures.forEach((measure) => {
              if (measure.measureNumber < targetMeasure || measure.measureNumber > lastMeasureNumber) return;
              measure.voices.forEach((voice) => voice.events.forEach((event) => {
                if (event.kind !== 'note' || event.isChord || event.durationDivisions <= 0) return;
                rebarredRhythmSpellingTargets.push({
                  partId: snapshot.partId,
                  measureNumber: measure.measureNumber,
                  staffIndex: staff.staffIndex,
                  voiceId: voice.voiceId,
                  timestampNum: event.timestampNum,
                  timestampDen: event.timestampDen,
                });
              }));
            });
          });
        }
        break;
      }
      case 'setClef': {
        const targetMeasure = command.measureNumber ?? 1;
        const targetStaff = command.staffIndex ?? 1;
        applyToMatchingMeasures(nextDocument, targetMeasure, ({ partIndex, staffIndex, measureIndex }) => {
          if (staffIndex + 1 !== targetStaff) return;
          // Staff numbers restart in every part: a clef change belongs to the part that is named.
          if (!commandTargetsPart(nextDocument.score.parts[partIndex]!, command.corePartId)) return;
          const staff = nextDocument.score.parts[partIndex]!.staves[staffIndex]!;
          // A drum staff and a tablature keep their sign, as in MuseScore (`Score::undoChangeClef`).
          if (/^(percussion|tab)$/i.test(clefInForce(staff, targetMeasure, command)?.sign ?? '')) return;
          const clef = { staffIndex: targetStaff, sign: command.sign, line: command.line, ...(command.octaveChange ? { octaveChange: command.octaveChange } : {}) };
          if (command.timestampNum) {
            setClefInsideBar(staff, staff.measures[measureIndex]!, clef, command);
            return;
          }
          const attributes = ensureMeasureAttributes(nextDocument, partIndex, staffIndex, measureIndex);
          const index = attributes.clefs.findIndex((entry) => entry.staffIndex === targetStaff);
          if (index >= 0) attributes.clefs.splice(index, 1);
          // The clef that holds there already needs no sign, as inside a bar.
          const before = measureIndex > 0 ? clefInForce(staff, targetMeasure) : null;
          if (!before || !isSameClef(before, clef)) attributes.clefs.push(clef);
          else dropEmptyAttributes(staff.measures[measureIndex]!);
        });
        break;
      }
      case 'removeClefChange': {
        const targetStaff = command.staffIndex ?? 1;
        applyToMatchingMeasures(nextDocument, command.measureNumber, ({ partIndex, staffIndex, measureIndex }) => {
          if (staffIndex + 1 !== targetStaff) return;
          if (!commandTargetsPart(nextDocument.score.parts[partIndex]!, command.corePartId)) return;
          const measure = nextDocument.score.parts[partIndex].staves[staffIndex].measures[measureIndex];
          if (command.timestampNum) {
            const at = command.timestampNum / Math.max(command.timestampDen ?? 1, 1);
            measure.clefChanges = measure.clefChanges?.filter((clef) => Math.abs(clef.timestampNum / clef.timestampDen - at) > 1e-6);
            if (!measure.clefChanges?.length) delete measure.clefChanges;
            return;
          }
          measure.attributes.forEach((attributes) => {
            attributes.clefs = attributes.clefs.filter((clef) => clef.staffIndex !== targetStaff);
          });
          dropEmptyAttributes(measure);
          if (command.timestampNum == null) delete measure.clefChanges;
        });
        break;
      }
      case 'setPartName': {
        const part = nextDocument.score.parts.find((entry) => entry.sourcePartId === command.partId);
        if (part) part.name = command.name;
        break;
      }
      case 'setPartAbbreviation': {
        const part = nextDocument.score.parts.find((entry) => entry.sourcePartId === command.partId);
        if (part) part.abbreviation = command.abbreviation;
        break;
      }
      case 'setInstrumentName': {
        const part = nextDocument.score.parts.find((entry) => entry.sourcePartId === command.partId);
        if (part) part.instrumentName = command.instrumentName;
        break;
      }
      case 'setPartTranspose': {
        const part = nextDocument.score.parts.find((entry) => entry.sourcePartId === command.partId);
        if (part && nextDocument.concertPitch) {
          // The notes stand as they sound; what changes is how the player will read them.
          part.playerPart = command.chromatic
            ? { ...part.playerPart, chromatic: command.chromatic, diatonic: command.diatonic ?? Math.round((command.chromatic * 7) / 12) }
            : undefined;
        } else if (part) {
          part.chromaticTranspose = command.chromatic;
          part.diatonicTranspose = command.diatonic;
        }
        break;
      }
      case 'setPartSound': {
        const part = nextDocument.score.parts.find((entry) => entry.sourcePartId === command.partId);
        if (!part || part.drums) {
          diagnostics.push({ level: 'warning', code: 'parts_command_rejected', message: `The part ${command.partId} has no sound to choose.` });
          break;
        }
        const own = soundChoiceOf(resolvePartInstrumentId(part, { siblings: nextDocument.score.parts }));
        part.soundId = command.soundId && command.soundId !== own ? command.soundId : undefined;
        break;
      }
      case 'setPartLayout': {
        if (!nextDocument.score.parts.some((part) => part.sourcePartId === command.partId)) {
          diagnostics.push({ level: 'warning', code: 'parts_command_rejected', message: `The part ${command.partId} is not in the score.` });
          break;
        }
        const layout = readPartLayout(command.layout) ?? {};
        const { [command.partId]: _old, ...others } = nextDocument.partLayouts ?? {};
        nextDocument.partLayouts = Object.keys(layout).length > 0 ? { ...others, [command.partId]: layout } : others;
        break;
      }
      case 'setConcertPitch':
        setConcertPitch(nextDocument, command.enabled);
        break;
      case 'setPageSetup':
        nextDocument.pageSetup = copyDocument(command.setup);
        break;
      case 'arrangeParts': {
        const reason = arrangeParts(nextDocument, command.parts, command.groups, { rests: buildRestEventsForSpan }, command.language);
        if (reason) diagnostics.push({ level: 'warning', code: 'parts_command_rejected', message: reason });
        else if (nextDocument.concertPitch) setConcertPitch(nextDocument, true);
        break;
      }
      case 'setCapo': {
        const part = nextDocument.score.parts.find((entry) => entry.id === command.partId || entry.sourcePartId === command.partId);
        if (part) part.capo = command.fret || undefined;
        break;
      }
      case 'spreadStaff':
      case 'joinStaves':
      case 'exchangeVoices': {
        const helpers: SpreadHelpers = {
          setDivisions: setStaffDivisionsAtMeasure,
          restBar: (staff, measure, voiceId) => {
            const timing = resolveMeasureTiming(staff, measure);
            return buildRestEventsForSpan(measure, timing.divisions, staff.staffIndex, voiceId, 0, timing.durationDivisions, timing.durationDivisions, timing.timeSignature);
          },
          removeReferences: removeDeletedEventReferences,
        };
        const [from, to] = [Math.min(command.startMeasureNumber, command.stopMeasureNumber), Math.max(command.startMeasureNumber, command.stopMeasureNumber)];
        const reason = command.type === 'spreadStaff'
          ? spreadStaff(nextDocument, command, from, to, helpers)
          : command.type === 'joinStaves'
            ? joinStaves(nextDocument, command.staves, from, to, command.as, helpers)
            : exchangeVoices(nextDocument, command, from, to, command.voices, (part, staff, voice) => (
              storedVoiceFor(nextDocument, { corePartId: part.id, staffIndex: staff.staffIndex }, voice)
            ), helpers);
        if (reason) diagnostics.push({ level: 'warning', code: 'staves_command_rejected', message: reason });
        break;
      }
      case 'moveToStaff': {
        const reason = moveToStaff(nextDocument, command.eventIds, command.direction, {
          restBar: (staff, measure, voiceId) => {
            const timing = resolveMeasureTiming(staff, measure);
            return buildRestEventsForSpan(measure, timing.divisions, staff.staffIndex, voiceId, 0, timing.durationDivisions, timing.durationDivisions, timing.timeSignature);
          },
          hasPitches: (part, staff) => !isTabStaff(part, staff.staffIndex) && !drumStaffAt(nextDocument, { corePartId: part.id, staffIndex: staff.staffIndex }),
        });
        if (reason) diagnostics.push({ level: 'warning', code: 'staves_command_rejected', message: reason });
        break;
      }
      case 'setTabTuning': {
        const part = nextDocument.score.parts.find((entry) => entry.sourcePartId === command.partId);
        const tabStaves = part?.staves.filter((staff) => isTabStaff(part, staff.staffIndex)) ?? [];
        if (!part || tabStaves.length === 0) {
          diagnostics.push({ level: 'warning', code: 'tuning_command_rejected', message: 'This part has no tablature.' });
          break;
        }
        const tabTunings = tabStaves.map((staff) => ({ staffIndex: staff.staffIndex, strings: [...command.strings] }));
        const tuning = tuningOfPart({ tabTunings })!;
        const refingered = refingerTab(tabStaves, tuning);
        if ('unplayableBar' in refingered) {
          diagnostics.push({ level: 'warning', code: 'tuning_command_rejected', message: `Bar ${refingered.unplayableBar} holds a note this tuning cannot play. Nothing was changed.` });
          break;
        }
        part.tabTunings = tabTunings;
        refingered.apply();
        break;
      }
      case 'fitRangeOctaves': {
        nextDocument.score.parts.forEach((part) => {
          part.staves.forEach((staff) => {
            if (command.staffIndex != null && staff.staffIndex !== command.staffIndex) return;
            staff.measures.forEach((measure) => {
              if (command.startMeasureNumber != null && measure.measureNumber < command.startMeasureNumber) return;
              if (command.endMeasureNumber != null && measure.measureNumber > command.endMeasureNumber) return;
              measure.voices.forEach((voice) => {
                if (command.voiceId != null && voice.voiceId !== command.voiceId) return;
                voice.events.forEach((event) => {
                  if (event.kind !== 'note' || event.unpitched) return;
                  let midi = noteToMidi(event.pitch.step, event.pitch.alter, event.pitch.octave);
                  while (midi < command.minMidi) {
                    event.pitch.octave += 1;
                    midi += 12;
                  }
                  while (midi > command.maxMidi) {
                    event.pitch.octave -= 1;
                    midi -= 12;
                  }
                });
              });
            });
          });
        });
        break;
      }
      case 'fitPartToInstrument': {
        const profile = INSTRUMENT_PROFILES[command.instrument];
        if (!profile) break;
        nextDocument.score.parts.forEach((part) => {
          if (command.partId && part.sourcePartId !== command.partId) return;
          const before = { ...part };
          part.instrumentName = profile.instrumentName;
          part.chromaticTranspose = profile.chromaticTranspose;
          part.diatonicTranspose = profile.diatonicTranspose;
          part.transposeOctaveChange = undefined;
          part.playerPart = undefined;
          // The music keeps its sound, so it is written anew for the instrument.
          const to = partTransposition(part);
          part.staves.forEach((staff) => {
            staff.measures.forEach((measure) => {
              const from = transpositionIn(before, measure);
              const semitones = from.chromatic - to.chromatic;
              const steps = from.diatonic - to.diatonic;
              const own = measure.transposition;
              delete measure.transposition;
              if (semitones || steps) {
                measure.attributes.forEach((attribute) => {
                  if (attribute.keyFifths != null) attribute.keyFifths = writtenKey(concertKey(attribute.keyFifths, own ? { chromaticTranspose: own.chromatic, diatonicTranspose: own.diatonic, transposeOctaveChange: own.octaveChange } : before), part);
                });
                measure.directions.forEach((direction) => {
                  if (direction.kind === 'harmony') direction.value = chordSymbol(direction.value, steps, semitones);
                });
              }
              measure.voices.forEach((voice) => {
                voice.events.forEach((event) => {
                  if (event.kind !== 'note' || event.unpitched) return;
                  if (semitones || steps) {
                    event.pitch = transposePitchByInterval(event.pitch, steps, semitones);
                    event.writtenAccidental = undefined;
                    event.accidentalCautionary = undefined;
                    event.accidentalEnclosure = undefined;
                  }
                  let midi = noteToMidi(event.pitch.step, event.pitch.alter, event.pitch.octave) + to.chromatic;
                  while (midi < profile.minMidi) {
                    event.pitch.octave += 1;
                    midi += 12;
                  }
                  while (midi > profile.maxMidi) {
                    event.pitch.octave -= 1;
                    midi -= 12;
                  }
                });
              });
            });
          });
        });
        if (nextDocument.concertPitch) setConcertPitch(nextDocument, true);
        break;
      }
      case 'insertMeasureAfter': {
        nextDocument.score.parts.forEach((part) => {
          part.staves.forEach((staff) => {
            const index = staff.measures.findIndex((measure) => measure.measureNumber === command.measureNumber);
            if (index < 0) return;
            const reference = staff.measures[index];
            const inserted = buildAppendedBar(staff, reference, command.measureNumber + 1);
            if (index === staff.measures.length - 1) moveFinalBarline(reference, inserted);
            staff.measures.splice(index + 1, 0, inserted);
          });
        });
        shiftLayoutHintsAfterMeasure(nextDocument, command.measureNumber, 1);
        renumberMeasures(nextDocument);
        break;
      }
      case 'insertMeasureBefore': {
        // MuseScore `insert-measure`: an empty bar before the given bar. It is written in the state
        // in force there: after bar 1 that is the state of the bar before; before bar 1 the new bar
        // takes over clef, key and time signature, and the old first bar stops repeating them.
        const targets = nextDocument.score.parts.flatMap((part) => part.staves.map((staff) => ({
          staff,
          index: staff.measures.findIndex((measure) => measure.measureNumber === command.measureNumber),
        }))).filter((entry) => entry.index >= 0);
        if (!targets.length) break;
        if (targets.some((entry) => entry.index === 0 && entry.staff.measures[0]?.implicit)) {
          diagnostics.push({ level: 'warning', code: 'measure_command_rejected', message: 'A bar cannot be inserted before the pickup bar.' });
          break;
        }
        const tempo = targets.some(({ index }) => index === 0) ? openingTempo(nextDocument) : null;
        targets.forEach(({ staff, index }) => {
          const reference = staff.measures[index]!;
          const inserted = buildAppendedBar(staff, index > 0 ? staff.measures[index - 1]! : reference, command.measureNumber);
          if (index === 0) {
            inserted.attributes = reference.attributes;
            reference.attributes = [];
          }
          staff.measures.splice(index, 0, inserted);
        });
        if (tempo) startAtTempo(nextDocument, tempo);
        shiftLayoutHintsAfterMeasure(nextDocument, command.measureNumber - 1, 1);
        renumberMeasures(nextDocument);
        break;
      }
      case 'deleteMeasure': {
        if (nextDocument.score.parts.every((part) => part.staves.every((staff) => staff.measures.length <= 1))) {
          diagnostics.push({ level: 'warning', code: 'measure_command_rejected', message: 'The last bar of a score cannot be deleted.' });
          break;
        }
        const removedEventIds = new Set<string>();
        nextDocument.score.parts.forEach((part) => {
          part.staves.forEach((staff) => {
            const index = staff.measures.findIndex((measure) => measure.measureNumber === command.measureNumber);
            if (index >= 0) {
              const removed = staff.measures[index]!;
              for (const voice of removed.voices) endTiesInto(staff, voice.voiceId, new Set(voice.events.map((event) => event.id)));
              const following = staff.measures[index + 1];
              if (following) carryAttributesToFollowingBar(removed, following);
              if (following && index === 0) carryOpeningTempo(nextDocument, removed, following);
              keepLinesOfRemovedBar(staff, index);
              keepRepeatsOfRemovedBar(staff, index);
              // The score still ends where it ends.
              const last = staff.measures[index - 1];
              if (!following && last && removed.rightBarline === 'final' && (last.rightBarline ?? 'regular') !== 'repeat-end') last.rightBarline = 'final';
              removed.voices.forEach((voice) => voice.events.forEach((event) => removedEventIds.add(event.id)));
              staff.measures.splice(index, 1);
            }
          });
        });
        shiftLayoutHintsAfterMeasure(nextDocument, command.measureNumber, -1);
        renumberMeasures(nextDocument);
        // Slurs, ties, tuplets, lyrics and chords of the deleted notes go with them; a tie that ran
        // into the deleted bar ends.
        removeDeletedEventReferences(nextDocument, removedEventIds);
        nextDocument.tuplets = nextDocument.tuplets
          .map((tuplet) => ({ ...tuplet, eventIds: tuplet.eventIds.filter((eventId) => !removedEventIds.has(eventId)) }))
          .filter((tuplet) => tuplet.eventIds.length > 0);
        pruneDanglingTieStarts(nextDocument);
        break;
      }
      case 'splitMeasure':
      case 'joinMeasures': {
        const helpers: SplitHelpers = {
          setDivisions: setStaffDivisionsAtMeasure,
          rests: (staff, measure, voiceId, start, length) => {
            const timing = resolveMeasureTiming(staff, staff.measures.find((entry) => entry.measureNumber === command.measureNumber) ?? measure);
            return buildRestEventsForSpan(measure, timing.divisions, staff.staffIndex, voiceId, start, length, length, timing.timeSignature);
          },
          respell: (staff, voiceId, measureNumber) => respellRestRunsForMeter(nextDocument, staff, voiceId, measureNumber, measureNumber),
          removeReferences: (eventIds) => removeDeletedEventReferences(nextDocument, eventIds),
          shiftLayout: (measureNumber, delta) => shiftLayoutHintsAfterMeasure(nextDocument, measureNumber, delta),
          renumber: () => renumberMeasures(nextDocument),
        };
        const reason = command.type === 'splitMeasure'
          ? splitMeasure(nextDocument, command.measureNumber, { num: command.timestampNum, den: command.timestampDen }, helpers)
          : joinMeasures(nextDocument, command.measureNumber, helpers);
        if (reason) diagnostics.push({ level: 'warning', code: 'measure_command_rejected', message: reason });
        break;
      }
      case 'addStartRepeat': {
        nextDocument.score.parts.forEach((part) => {
          part.staves.forEach((staff) => {
            const measure = staff.measures.find((entry) => entry.measureNumber === (command.measureNumber ?? 1));
            if (measure) measure.leftBarline = 'repeat-start';
          });
        });
        break;
      }
      case 'addEndRepeat': {
        nextDocument.score.parts.forEach((part) => {
          part.staves.forEach((staff) => {
            const targetMeasureNumber = command.measureNumber ?? staff.measures[staff.measures.length - 1]?.measureNumber;
            const measure = staff.measures.find((entry) => entry.measureNumber === targetMeasureNumber);
            if (measure) measure.rightBarline = 'repeat-end';
          });
        });
        break;
      }
      case 'addVolta2': {
        nextDocument.score.parts.forEach((part) => {
          part.staves.forEach((staff) => {
            const measure = staff.measures.find((entry) => entry.measureNumber === 1);
            if (measure) measure.leftEnding = { number: '2', type: 'start' };
          });
        });
        break;
      }
      case 'setEnding': {
        nextDocument.score.parts.forEach((part) => {
          part.staves.forEach((staff) => {
            if (command.endingType === 'none') { removeEndingOver(staff, command.measureNumber); return; }
            const measure = staff.measures.find((entry) => entry.measureNumber === command.measureNumber);
            if (measure) {
              if (command.endingType === 'start') {
                measure.leftEnding = { number: command.number, type: 'start' };
              } else {
                measure.rightEnding = { number: command.number, type: command.endingType };
              }
            }
          });
        });
        break;
      }
      case 'changeNotePitch': {
        const found = findVoice(nextDocument, command.measureNumber, command.staffIndex, command.voiceId, command);
        const event = found?.voice.events[findCommandEventIndex(found.voice, {
          coreEntityId: command.coreEntityId,
          timestampNum: command.timestampNum,
          timestampDen: command.timestampDen,
        })];
        if (event && event.kind !== 'note') {
          // A rest has no pitch to change; entering a note into a rest is insertNote. A stale target
          // used to crash here (F10 in note-entry-mastery-ledger).
          diagnostics.push({ level: 'warning', code: 'pitch_command_rejected', message: 'There is a rest at this position; enter a note instead.' });
          break;
        }
        if (event) {
          event.kind = 'note';
          const noteEvent = event as Extract<TimedEvent, { kind: 'note' }>;
          const paired = found
            ? findPairedTabNotationTimedEvent(
                found.part,
                command.staffIndex,
                command.measureNumber,
                command.voiceId,
                command.timestampNum,
                command.timestampDen,
                noteEvent,
              )
            : null;
          const nextPitch = {
            step: command.step,
            alter: command.alter,
            octave: command.octave,
          };
          const soundingPitchUnchanged = pitchMidiNumber(noteEvent.pitch) === pitchMidiNumber(nextPitch);
          noteEvent.pitch = nextPitch;
          if (noteEvent.unpitched && command.drumKey != null) noteEvent.unpitched.key = command.drumKey;
          noteEvent.writtenAccidental = command.writtenAccidental;
          if (!command.writtenAccidental) {
            noteEvent.accidentalCautionary = undefined;
            noteEvent.accidentalEnclosure = undefined;
          } else {
            if ('accidentalCautionary' in command) noteEvent.accidentalCautionary = command.accidentalCautionary || undefined;
            if ('accidentalEnclosure' in command) {
              noteEvent.accidentalEnclosure = command.accidentalEnclosure === 'none' ? undefined : command.accidentalEnclosure;
            }
          }

          if (found) {
            const sourceIsTab = isTabStaff(found.part, command.staffIndex);
            if (sourceIsTab && !soundingPitchUnchanged) {
              noteEvent.guitar = resolveSyncedGuitarFingering({
                part: found.part,
                pitch: nextPitch,
                existing: noteEvent.guitar,
                handPosition: findPreviousGuitarHandPosition(found.voice, noteEvent.timestampNum),
                inChord: standsInChord(found.part, noteEvent),
              }) ?? noteEvent.guitar;
              settleTabChords(found.part, new Set([noteEvent.id]));
            }

            if (paired?.event) {
              paired.event.kind = 'note';
              const pairedNote = paired.event as Extract<TimedEvent, { kind: 'note' }>;
              const pairedPitch = paired.isTab
                ? notationToTabPitch(found.part, nextPitch)
                : sourceIsTab
                  ? tabToNotationPitch(found.part, nextPitch)
                  : nextPitch;
              const pairedSoundingPitchUnchanged = pitchMidiNumber(pairedNote.pitch) === pitchMidiNumber(pairedPitch);
              pairedNote.pitch = { ...pairedPitch };
              pairedNote.writtenAccidental = command.writtenAccidental;
              if (!command.writtenAccidental) {
                pairedNote.accidentalCautionary = undefined;
                pairedNote.accidentalEnclosure = undefined;
              } else {
                if ('accidentalCautionary' in command) pairedNote.accidentalCautionary = command.accidentalCautionary || undefined;
                if ('accidentalEnclosure' in command) {
                  pairedNote.accidentalEnclosure = command.accidentalEnclosure === 'none' ? undefined : command.accidentalEnclosure;
                }
              }
              if (paired.isTab && !pairedSoundingPitchUnchanged) {
                pairedNote.guitar = resolveSyncedGuitarFingering({
                  part: found.part,
                  pitch: pairedPitch,
                  existing: pairedNote.guitar,
                  handPosition: findPreviousGuitarHandPosition(paired.voice, pairedNote.timestampNum),
                  inChord: standsInChord(found.part, pairedNote),
                }) ?? pairedNote.guitar;
                settleTabChords(found.part, new Set([pairedNote.id]));
              }
            }
          }
        }
        break;
      }
      case 'setAccidentalDisplay': {
        const found = findVoice(nextDocument, command.measureNumber, command.staffIndex, command.voiceId, command);
        const event = found?.voice.events[findCommandEventIndex(found.voice, {
          coreEntityId: command.coreEntityId,
          timestampNum: command.timestampNum,
          timestampDen: command.timestampDen,
        })];
        if (event?.kind === 'note' && event.writtenAccidental) {
          event.accidentalCautionary = command.cautionary || undefined;
          event.accidentalEnclosure = command.enclosure === 'none' ? undefined : command.enclosure;

          if (found) {
            const paired = findPairedTabNotationTimedEvent(
              found.part,
              command.staffIndex,
              command.measureNumber,
              command.voiceId,
              command.timestampNum,
              command.timestampDen,
              event,
            );
            if (paired?.event.kind === 'note' && paired.event.writtenAccidental) {
              paired.event.accidentalCautionary = command.cautionary || undefined;
              paired.event.accidentalEnclosure = command.enclosure === 'none' ? undefined : command.enclosure;
            }
          }
        }
        break;
      }
      case 'changeNoteDuration': {
        const found = findVoice(nextDocument, command.measureNumber, command.staffIndex, command.voiceId, command);
        if (!found) break;
        // A grace note takes no time: its value is how it is drawn. A value addressed to it changes
        // that and nothing else (F45: it used to rewrite the main note at the same onset).
        const graceIds = new Set((nextDocument.graceNotes ?? []).map((link) => link.eventId));
        const addressedGrace = command.coreEntityId
          ? found.voice.events.find((entry) => entry.id === command.coreEntityId && graceIds.has(entry.id)) ?? null
          : null;
        if (addressedGrace) {
          const chord = nextDocument.chordGroups.find((group) => group.eventIds.includes(addressedGrace.id));
          found.voice.events
            .filter((entry) => entry.id === addressedGrace.id || (chord?.eventIds.includes(entry.id) && graceIds.has(entry.id)))
            .forEach((entry) => {
              entry.durationType = command.durationType;
              entry.isDotted = Boolean(command.isDotted);
            });
          break;
        }
        const applied = applyDurationChangeToVoice(nextDocument, {
          staff: found.staff,
          measure: found.measure,
          voice: found.voice,
          voiceId: command.voiceId,
          timestampNum: command.timestampNum,
          timestampDen: command.timestampDen,
          durationType: command.durationType,
          isDotted: command.isDotted,
          dotCount: command.dotCount,
        });
        if (applied === 'double-dot') {
          diagnostics.push({ level: 'warning', code: 'double_dot_rejected', message: 'A double-dotted note of this value does not fit here.' });
          break;
        }
        if (applied === 'tuplet-value') {
          diagnostics.push({ level: 'warning', code: 'tuplet_command_rejected', message: 'This value does not fit here inside the tuplet. A note of a tuplet can be made shorter, or longer into rests of the same tuplet.' });
          break;
        }
        if (!applied) break;
        const paired = findPairedTabNotationEvent(
          found.part,
          command.staffIndex,
          command.measureNumber,
          command.voiceId,
          command.timestampNum,
          command.timestampDen,
        );
        if (paired?.voice && paired.voice !== found.voice) {
          applyDurationChangeToVoice(nextDocument, {
            staff: paired.staff,
            measure: paired.measure,
            voice: paired.voice,
            voiceId: command.voiceId,
            timestampNum: command.timestampNum,
            timestampDen: command.timestampDen,
            durationType: command.durationType,
            isDotted: command.isDotted,
            dotCount: command.dotCount,
          });
        }
        break;
      }
      case 'replaceWithRest': {
        const found = findVoice(nextDocument, command.measureNumber, command.staffIndex, command.voiceId, command);
        if (!found) break;

        const replaceVoiceOnset = (
          staff: typeof found.staff,
          measure: typeof found.measure,
          voice: typeof found.voice,
        ) => {
          ensureStaffDivisionsForDuration(staff, measure.measureNumber, command.durationType, command.isDotted);
          const timing = resolveMeasureTiming(staff, measure);
          const simultaneousIndices = findSimultaneousEventIndices(voice, command.timestampNum, command.timestampDen);
          const simultaneousEvents = simultaneousIndices.map((index) => voice.events[index]).filter(Boolean);
          const root = simultaneousEvents.find((event) => !event.isChord) ?? simultaneousEvents[0];
          if (!root) return null;

          // A value other than the unit's own, written on a tuplet unit, stays in the tuplet when it
          // ends there (K11). A longer one on the first unit takes the whole tuplet away, and what is
          // left of its time becomes rests; on a later unit the onset is not on the plain grid, so the
          // edit is rejected as a whole (F22b).
          const rootTuplet = nextDocument.tuplets.find((tuplet) => tuplet.eventIds.includes(root.id));
          // The same tuplet typed once more takes the place of the one that is there.
          const asLongAsTuplet = Boolean(command.replacesTuplet && rootTuplet) && (() => {
            const members = voice.events.filter((event) => rootTuplet!.eventIds.includes(event.id));
            const span = Math.max(...members.map((event) => event.timestampNum + event.durationDivisions)) - root.timestampNum;
            return buildNotatableDurations(resolveMeasureTiming(staff, measure).divisions).some((value) => value.type === command.durationType && value.dotted === Boolean(command.isDotted) && value.value === span);
          })();
          const keepsUnit = !asLongAsTuplet && root.durationType === command.durationType && Boolean(root.isDotted) === Boolean(command.isDotted);
          const inside = rootTuplet && !keepsUnit && !asLongAsTuplet
            ? planValueInsideTuplet(nextDocument, staff, measure, voice, root, command.durationType, command.isDotted)
            : null;
          let tupletSpanDuration = 0;
          const tupletMemberIds = new Set<string>(inside?.coveredIds);
          if (rootTuplet && !keepsUnit && !inside) {
            const members = voice.events.filter((event) => rootTuplet.eventIds.includes(event.id));
            const firstOnset = Math.min(...members.map((event) => event.timestampNum));
            if (members.length !== rootTuplet.eventIds.length || root.timestampNum !== firstOnset) return 'tuplet-unit' as const;
            const memberOnsets = new Set(members.map((event) => event.timestampNum));
            voice.events
              .filter((event) => memberOnsets.has(event.timestampNum) && event.timestampDen === root.timestampDen)
              .forEach((event) => tupletMemberIds.add(event.id));
            tupletSpanDuration = Math.max(...members.map((event) => event.timestampNum + event.durationDivisions)) - firstOnset;
          }

          const previousDuration = tupletSpanDuration || simultaneousEvents.reduce((max, event) => (
            Math.max(max, event.durationDivisions)
          ), root.durationDivisions);
          const replacedIds = new Set([...simultaneousEvents.map((event) => event.id), ...tupletMemberIds]);
          const { divisions } = resolveMeasureTiming(staff, measure);
          const rest = buildRestEventFromSpan(
            measure,
            divisions,
            staff.staffIndex,
            command.voiceId,
            root.timestampNum,
            inside?.duration ?? previousDuration,
          );
          rest.id = root.id;
          const freedRests = (inside?.rests ?? []).reduce<TimedEvent[]>((rests, { duration, type, dotted }) => {
            const from = rests.at(-1) ?? { timestampNum: inside!.freedFrom, durationDivisions: 0 };
            const freed = buildRestEventFromSpan(measure, divisions, staff.staffIndex, command.voiceId, from.timestampNum + from.durationDivisions, duration);
            return [...rests, { ...freed, durationType: type, isDotted: dotted }];
          }, []);
          if (inside) {
            rest.durationType = command.durationType;
            rest.isDotted = Boolean(command.isDotted);
            inside.tuplet.eventIds.splice(inside.tuplet.eventIds.indexOf(root.id) + 1, 0, ...freedRests.map((entry) => entry.id));
          }
          // A unit of a tuplet has no plain name for its time (a third of a whole note is not a
          // value): the rest keeps the unit's own value (F47: a half-note unit became a 64th).
          if (rootTuplet && keepsUnit) {
            rest.durationType = root.durationType;
            rest.isDotted = root.isDotted;
          }
          voice.events = voice.events
            .filter((event) => !replacedIds.has(event.id))
            .concat(rest, freedRests)
            .sort((left, right) => (
              left.timestampNum - right.timestampNum
              || Number(left.isChord) - Number(right.isChord)
            ));

          // The retained rhythmic entity may remain inside a tuplet, but
          // note-only attachments and chord members must not survive on a rest.
          nextDocument.slurs = nextDocument.slurs.filter((slur) => (
            !slur.startEventId
            || !slur.stopEventId
            || (!replacedIds.has(slur.startEventId) && !replacedIds.has(slur.stopEventId))
          ));
          nextDocument.graceNotes = nextDocument.graceNotes.filter((graceNote) => !replacedIds.has(graceNote.eventId));
          nextDocument.lyricLines = nextDocument.lyricLines.filter((line) => !replacedIds.has(line.eventId));
          nextDocument.tremolos = nextDocument.tremolos.filter((tremolo) => !replacedIds.has(tremolo.eventId));
          nextDocument.glissandos = nextDocument.glissandos.filter((glissando) => (
            !glissando.startEventId
            || !glissando.stopEventId
            || (!replacedIds.has(glissando.startEventId) && !replacedIds.has(glissando.stopEventId))
          ));
          nextDocument.arpeggios = nextDocument.arpeggios.filter((arpeggio) => !replacedIds.has(arpeggio.eventId));
          replacedIds.forEach((eventId) => nextDocument.fermataEventIds.delete(eventId));
          nextDocument.chordGroups = nextDocument.chordGroups
            .map((group) => ({
              ...group,
              eventIds: group.eventIds.filter((eventId) => !replacedIds.has(eventId)),
            }))
            .filter((group) => group.eventIds.length > 1);
          nextDocument.tuplets = nextDocument.tuplets
            .map((tuplet) => ({
              ...tuplet,
              eventIds: tuplet.eventIds.filter((eventId) => eventId === root.id || !replacedIds.has(eventId)),
            }))
            .filter((tuplet) => tuplet.eventIds.length > 0)
            .filter((tuplet) => !(tupletSpanDuration && tuplet.eventIds.includes(root.id)));

          // A rest of the unit's own value on a tuplet unit keeps the unit's time; the plain value of
          // that name is longer and would grow over the next unit.
          if (!(rootTuplet && keepsUnit) && !inside) applyDurationChangeToVoice(nextDocument, {
            staff,
            measure,
            voice,
            voiceId: command.voiceId,
            timestampNum: command.timestampNum,
            timestampDen: command.timestampDen,
            durationType: command.durationType,
            isDotted: command.isDotted,
          });
          return { rootId: root.id, replacedIds };
        };

        const replacement = replaceVoiceOnset(found.staff, found.measure, found.voice);
        if (replacement === 'tuplet-unit') {
          diagnostics.push({ level: 'warning', code: 'tuplet_command_rejected', message: 'This value does not fit on a later note of a tuplet. Enter the tuplet\'s own note value here, or start on the first note of the tuplet.' });
          break;
        }
        if (!replacement) break;
        replacement.replacedIds.forEach((eventId) => {
          if (eventId !== replacement.rootId) commandSelectionRemap[eventId] = replacement.rootId;
        });

        const paired = findPairedTabNotationEvent(
          found.part,
          command.staffIndex,
          command.measureNumber,
          command.voiceId,
          command.timestampNum,
          command.timestampDen,
        );
        if (paired?.voice && paired.voice !== found.voice) {
          replaceVoiceOnset(paired.staff, paired.measure, paired.voice);
        }
        break;
      }
      case 'setNoteStyle': {
        const found = findVoice(nextDocument, command.measureNumber, command.staffIndex, command.voiceId, commandScope(command));
        const event = found?.voice.events[findMarkedEventIndex(found.voice, command)];
        if (event) {
          // A slash that becomes a note again is heard again.
          if (event.notehead === 'slash' && command.notehead !== 'slash') event.silent = undefined;
          event.notehead = command.notehead;
          event.stem = command.stem;
          // Visibility changes only when the command names it (MusicXML `print-object="no"`).
          if (typeof command.hidden === 'boolean') event.hidden = command.hidden ? true : undefined;
        }
        break;
      }
      case 'setNotesSilent': {
        const [first, last] = [command.startMeasureNumber ?? 1, command.endMeasureNumber ?? Number.POSITIVE_INFINITY];
        for (const part of nextDocument.score.parts) {
          if (!commandTargetsPart(part, command.corePartId)) continue;
          for (const staff of part.staves) {
            if (command.staffIndex != null && staff.staffIndex !== command.staffIndex) continue;
            for (const measure of staff.measures) {
              if (measure.measureNumber < first || measure.measureNumber > last) continue;
              for (const event of measure.voices.flatMap((voice) => voice.events)) {
                if (event.kind === 'rest') continue;
                if (command.notehead && event.notehead !== command.notehead) continue;
                event.silent = command.silent ? true : undefined;
              }
            }
          }
        }
        break;
      }
      case 'setNoteHidden': {
        const found = findVoice(nextDocument, command.measureNumber, command.staffIndex, command.voiceId, commandScope(command));
        const event = found?.voice.events[findCommandEventIndex(found.voice, command)];
        if (!event) {
          diagnostics.push({ level: 'warning', code: 'note_hidden_rejected', message: 'There is no note or rest to hide.' });
          break;
        }
        // A gap of the file shown on the page is a rest like any other from then on.
        event.hidden = command.hidden ? true : undefined;
        event.gap = undefined;
        break;
      }
      case 'setRestPlace': {
        const found = findVoice(nextDocument, command.measureNumber, command.staffIndex, command.voiceId, commandScope(command));
        const event = found?.voice.events[findCommandEventIndex(found.voice, command)];
        if (event?.kind !== 'rest') {
          diagnostics.push({ level: 'warning', code: 'rest_place_rejected', message: 'There is no rest to move.' });
          break;
        }
        if (command.place == null) delete event.place;
        else event.place = Math.round(command.place);
        break;
      }
      case 'setNoteColor': {
        const wanted = new Set(command.eventIds);
        for (const part of nextDocument.score.parts) for (const staff of part.staves) for (const measure of staff.measures) for (const voice of measure.voices) for (const event of voice.events) {
          if (!wanted.has(event.id)) continue;
          event.color = command.color?.toUpperCase() ?? undefined;
          // A file may colour the head or the stem on their own.
          if (event.preservedXml?.afterType) event.preservedXml.afterType = event.preservedXml.afterType.map((fragment) => fragment.replace(/^(\s*<(?:notehead|stem)\b[^>]*?)\s+color="[^"]*"/, '$1'));
        }
        break;
      }
      case 'setTupletStyle': {
        for (const tuplet of tupletsOfNotes(nextDocument, command.eventIds)) {
          if (command.bracket !== undefined) tuplet.bracket = command.bracket ?? undefined;
          if (command.showNumber) tuplet.showNumber = command.showNumber;
        }
        break;
      }
      case 'toggleStemDirection': {
        const found = findVoice(nextDocument, command.measureNumber, command.staffIndex, command.voiceId, commandScope(command));
        const event = found?.voice.events[findMarkedEventIndex(found.voice, command)];
        if (event?.kind === 'note') {
          const current = event.stem === 'up' || event.stem === 'down'
            ? event.stem
            : defaultStemDirection(nextDocument, event);
          event.stem = current === 'up' ? 'down' : 'up';
        }
        break;
      }
      case 'setGuitarFret': {
        const found = findVoice(nextDocument, command.measureNumber, command.staffIndex, command.voiceId, command);
        const event = found?.voice.events[findCommandEventIndex(found.voice, {
          coreEntityId: command.coreEntityId,
          timestampNum: command.timestampNum,
          timestampDen: command.timestampDen,
          step: command.step,
          octave: command.octave,
          alter: command.alter,
        })];
        if (event && event.kind === 'note') {
          const tuning = tuningForPart(found?.part, command.tuning ?? event.guitar?.tuning);
          const pitch = resolveGuitarFretPitch(command.string, command.fret, tuning);
          const sourceIsTab = found ? isTabStaff(found.part, command.staffIndex) : Boolean(event.guitar);
          const sourcePitch = sourceIsTab ? pitch : tabToNotationPitch(found?.part, pitch);
          const previous = event.guitar;
          // Keep the existing spelling when the sounding pitch is unchanged —
          // a string change at constant pitch must not respell Bb as A#.
          if (pitchMidiNumber(event.pitch) !== pitchMidiNumber(sourcePitch)) {
            event.pitch = { step: sourcePitch.step, alter: sourcePitch.alter, octave: sourcePitch.octave };
            event.writtenAccidental = undefined;
            event.accidentalCautionary = undefined;
            event.accidentalEnclosure = undefined;
          }
          event.guitar = {
            string: command.string,
            fret: pitch.fret,
          };
          const nextTuning = command.tuning ?? previous?.tuning;
          if (nextTuning) event.guitar.tuning = nextTuning;
          const nextTechniques = command.techniques ?? previous?.techniques;
          if (nextTechniques) {
            event.guitar.techniques = [...nextTechniques] as NonNullable<typeof event.guitar>['techniques'];
          }
          const paired = findPairedTabNotationEvent(
            found.part,
            command.staffIndex,
            command.measureNumber,
            command.voiceId,
            command.timestampNum,
            command.timestampDen,
          );
          if (paired?.event) {
            const pairedPitch = paired.isTab ? pitch : tabToNotationPitch(found?.part, pitch);
            if (pitchMidiNumber(paired.event.pitch) !== pitchMidiNumber(pairedPitch)) {
              paired.event.pitch = { step: pairedPitch.step, alter: pairedPitch.alter, octave: pairedPitch.octave };
              paired.event.writtenAccidental = undefined;
              paired.event.accidentalCautionary = undefined;
              paired.event.accidentalEnclosure = undefined;
            }
            if (paired.isTab) {
              const previousPairedGuitar = paired.event.guitar;
              paired.event.guitar = {
                string: command.string,
                fret: pitch.fret,
              };
              const nextPairedTuning = command.tuning ?? previousPairedGuitar?.tuning;
              if (nextPairedTuning) paired.event.guitar.tuning = nextPairedTuning;
              const pairedTechniques = command.techniques ?? previousPairedGuitar?.techniques;
              if (pairedTechniques) {
                paired.event.guitar.techniques = [...pairedTechniques] as NonNullable<typeof paired.event.guitar>['techniques'];
              }
            }
          }
        }
        break;
      }
      case 'toggleGuitarTechnique': {
        const found = findVoice(nextDocument, command.measureNumber, command.staffIndex, command.voiceId, commandScope(command));
        const event = found?.voice.events[findMarkedEventIndex(found.voice, command)];
        if (event && event.kind === 'note') {
          const current = event.guitar ?? { string: 1 as const, fret: 0 };
          const techniques = new Set(current.techniques ?? []);
          const technique = command.technique as NonNullable<typeof current.techniques>[number];
          if (techniques.has(technique)) techniques.delete(technique);
          else techniques.add(technique);
          event.guitar = {
            ...current,
            techniques: [...techniques],
          };
        }
        break;
      }
      case 'deleteNote': {
        const found = findVoice(nextDocument, command.measureNumber, command.staffIndex, command.voiceId, command);
        const index = found ? findCommandEventIndex(found.voice, command) : -1;
        const event = index >= 0 ? found?.voice.events[index] : null;
        // In a bar under a repeat sign there is only the sign to take away.
        if (found?.measure.measureRepeat && event?.kind === 'rest') delete found.measure.measureRepeat;
        else if (found && event?.kind === 'rest' && isSilentExtraVoice(found.measure, found.voice)) takeVoiceOut(nextDocument, found.part, found.staff, found.measure, found.voice);
        else if (found && event) deleteEventAndPairedGuitarNote(nextDocument, found, event);
        break;
      }
      case 'deleteRange': {
        const range = command.target.range;
        if (!range) break;
        // Snapshot identities because deleting chord tones changes array indices.
        const targets = collectEventsInRange(nextDocument, range)
          .map(target => ({ ...target, event: target.voice.events[target.eventIndex] }));
        const taken = new Map<VoiceNode, number>();
        for (const { voice } of targets) taken.set(voice, (taken.get(voice) ?? 0) + 1);
        const silent = new Set(targets.filter(({ measure, voice }) => isSilentExtraVoice(measure, voice)).map(({ voice }) => voice));
        const emptied = new Map(targets.filter(({ voice }) => !silent.has(voice)).filter(({ voice }) => taken.get(voice) === voice.events.length).map(({ part, staff, measure, voice }) => [voice, { part, staff, measure }]));
        for (const { part, staff, measure, voice, event } of targets) {
          if (silent.has(voice)) {
            if (measure.voices.includes(voice)) takeVoiceOut(nextDocument, part, staff, measure, voice);
          } else if (event && voice.events.includes(event)) {
            deleteEventAndPairedGuitarNote(nextDocument, { part, staff, measure, voice }, event);
          }
        }
        // A bar that lost everything rests as a whole, as in MuseScore, and its tablature with it.
        for (const [voice, { part, staff, measure }] of emptied) {
          const inBar = part.staves.filter((other) => other === staff || isTabStaff(part, other.staffIndex) || isTabStaff(part, staff.staffIndex))
            .map((other) => ({ staff: other, measure: other === staff ? measure : other.measures.find((entry) => entry.measureNumber === measure.measureNumber) }));
          for (const { staff: restingStaff, measure: resting } of inBar) {
            const silent = resting?.voices.find((entry) => entry.voiceId === voice.voiceId);
            if (resting && silent) restWholeBar(nextDocument, restingStaff, resting, silent);
          }
        }
        for (const staff of new Set(targets.map((target) => target.staff))) {
          const own = targets.filter((target) => target.staff === staff);
          takeOutMarksOfSilence(nextDocument, own[0]!.part, staff, own.map(({ measure, event }) => ({ measureNumber: measure.measureNumber, event: event! })));
        }
        break;
      }
      case 'clearMeasureVoice': {
        const found = findVoice(nextDocument, command.measureNumber, command.staffIndex, command.voiceId, command);
        if (!found) break;
        const deletedEventIds = new Set(found.voice.events.map((event) => event.id));
        const timing = resolveMeasureTiming(found.staff, found.measure);
        found.voice.events = [];
        removeDeletedEventReferences(nextDocument, deletedEventIds);
        restWholeBar(nextDocument, found.staff, found.measure, found.voice, timing);
        break;
      }
      case 'replaceMidiPassage': {
        const rejection = replaceMidiPassage(nextDocument, command);
        if (rejection) diagnostics.push({ level: 'warning', code: 'midi_command_rejected', message: rejection });
        break;
      }
      case 'editRhythm': {
        const rejection = editRhythmPassage(nextDocument, command);
        if (rejection) diagnostics.push({ level: 'warning', code: 'rhythm_command_rejected', message: rejection });
        break;
      }
      case 'rippleDelete': {
        const found = findVoice(nextDocument, command.measureNumber, command.staffIndex, command.voiceId, commandScope(command));
        if (!found) break;
        const eventIdsToRemove = found.voice.events
          .filter((event) => timestampsEqual(event.timestampNum, event.timestampDen, command.timestampNum, command.timestampDen))
          .map((event) => event.id);
        const pulled = removeAndPullVoiceTimeline(nextDocument, found.staff, command.voiceId, eventIdsToRemove);
        if (pulled.rejection) diagnostics.push({ level: 'warning', code: 'tuplet_command_rejected', message: pulled.rejection });
        commandSelectionRemap = pulled.selectionRemap;
        break;
      }
      case 'rippleDeleteRange': {
        const range = command.target.range;
        if (!range) break;
        const start = compareLocators(range.start, range.end) <= 0 ? range.start : range.end;
        const end = start === range.start ? range.end : range.start;
        const found = findVoice(nextDocument, start.measureNumber, start.staffIndex, start.voiceId, commandScope(start));
        if (!found) break;
        const flattened = flattenVoiceEventsToAbsoluteTimeline(found.staff, start.voiceId);
        const staffTimeline = buildStaffTimeline(found.staff);
        const absoluteOffsetFor = (locator: typeof start) => {
          const measureTimeline = getTimelineEntryForMeasure(staffTimeline, locator.measureNumber);
          if (!measureTimeline) return 0;
          return measureTimeline.startOffset + timestampToDivisionsOffset(
            measureTimeline.divisions,
            locator.timestampNum,
            locator.timestampDen,
          );
        };
        const absoluteStart = absoluteOffsetFor(start);
        const absoluteEnd = absoluteOffsetFor(end);
        const eventIdsToRemove = flattened
          .filter((entry) => entry.absStart >= absoluteStart && entry.absStart <= absoluteEnd)
          .map((entry) => entry.event.id);
        const pulled = removeAndPullVoiceTimeline(nextDocument, found.staff, start.voiceId, eventIdsToRemove);
        if (pulled.rejection) diagnostics.push({ level: 'warning', code: 'tuplet_command_rejected', message: pulled.rejection });
        commandSelectionRemap = pulled.selectionRemap;
        break;
      }
      case 'transposeChromatic': {
        const found = findVoice(nextDocument, command.measureNumber, command.staffIndex, command.voiceId, command);
        const event = found?.voice.events[findCommandEventIndex(found.voice, command)];
        if (found && event?.kind === 'note' && event.unpitched) {
          // A drum has no semitones: it goes to its neighbour in the set.
          const next = neighbouringDrum(found.part, found.staff, event, command.semitones > 0 ? 1 : -1);
          if (next) event.unpitched.key = next.key;
          break;
        }
        if (event?.kind === 'note') {
          const paired = found
            ? findPairedTabNotationTimedEvent(
                found.part,
                command.staffIndex,
                command.measureNumber,
                command.voiceId,
                command.timestampNum,
                command.timestampDen,
                event,
              )
            : null;
          const nextPitch = transposePitch(event.pitch.step, event.pitch.alter, event.pitch.octave, command.semitones, preferFlatsForMeasure(event.measureNumber, event.staffIndex));
          event.pitch = nextPitch;
          event.writtenAccidental = undefined;
          event.accidentalCautionary = undefined;
          event.accidentalEnclosure = undefined;
          if (found && paired?.event.kind === 'note') {
            const pairedPitch = pitchForPairedGuitarStaff(
              found.part,
              command.staffIndex,
              paired.isTab,
              nextPitch,
            );
            paired.event.pitch = { ...pairedPitch };
            paired.event.writtenAccidental = undefined;
            paired.event.accidentalCautionary = undefined;
            paired.event.accidentalEnclosure = undefined;
            if (paired.isTab) {
              paired.event.guitar = resolveSyncedGuitarFingering({
                part: found!.part,
                pitch: pairedPitch,
                existing: paired.event.guitar,
                inChord: standsInChord(found!.part, paired.event),
              }) ?? paired.event.guitar;
              settleTabChords(found!.part, new Set([paired.event.id]));
            }
          }
        }
        break;
      }
      case 'transposeRangeChromatic': {
        const range = command.target.range;
        if (!range) break;
        const targets = collectEventsInRange(nextDocument, range);
        // Resolve every paired notation/TAB event before any pitch changes, so
        // chord members are matched by their original pitch and each paired
        // event is updated at most once (same sync as `transposeChromatic`).
        const claimedPairedEventIds = new Set<string>();
        const transposeTargets = targets.flatMap(({ part, voice, eventIndex }) => {
          const event = voice.events[eventIndex];
          if (event?.kind !== 'note') return [];
          const paired = findPairedTabNotationTimedEvent(
            part,
            event.staffIndex,
            event.measureNumber,
            event.voiceId,
            event.timestampNum,
            event.timestampDen,
            event,
          );
          const pairedNote = paired?.event.kind === 'note' && !claimedPairedEventIds.has(paired.event.id)
            ? paired
            : null;
          if (pairedNote) claimedPairedEventIds.add(pairedNote.event.id);
          return [{ part, event, paired: pairedNote }];
        });
        const fingered = new Map<PartNode, Set<string>>();
        transposeTargets.forEach(({ part, event, paired }) => {
          if (event.unpitched) return;
          const nextPitch = transposePitch(event.pitch.step, event.pitch.alter, event.pitch.octave, command.semitones, preferFlatsForMeasure(event.measureNumber, event.staffIndex));
          event.pitch = nextPitch;
          event.writtenAccidental = undefined;
          event.accidentalCautionary = undefined;
          event.accidentalEnclosure = undefined;
          if (paired?.event.kind === 'note') {
            const pairedPitch = pitchForPairedGuitarStaff(part, event.staffIndex, paired.isTab, nextPitch);
            paired.event.pitch = { ...pairedPitch };
            paired.event.writtenAccidental = undefined;
            paired.event.accidentalCautionary = undefined;
            paired.event.accidentalEnclosure = undefined;
            if (paired.isTab) {
              paired.event.guitar = resolveSyncedGuitarFingering({
                part,
                pitch: pairedPitch,
                existing: paired.event.guitar,
                inChord: standsInChord(part, paired.event),
              }) ?? paired.event.guitar;
              fingered.set(part, (fingered.get(part) ?? new Set()).add(paired.event.id));
            }
          }
        });
        fingered.forEach((notes, part) => settleTabChords(part, notes));
        break;
      }
      case 'toggleArticulation': {
        const found = findVoice(nextDocument, command.measureNumber, command.staffIndex, command.voiceId, commandScope(command));
        const event = found?.voice.events[findMarkedEventIndex(found.voice, command)];
        if (event) {
          if (command.articulation === 'fermata') {
            if (nextDocument.fermataEventIds.has(event.id)) {
              nextDocument.fermataEventIds.delete(event.id);
              clearEventArticulationPlacement(event, 'fermata');
            } else {
              nextDocument.fermataEventIds.add(event.id);
              if (command.placement === 'above' || command.placement === 'below') {
                setEventArticulationPlacement(event, 'fermata', command.placement);
              }
            }
            break;
          }
          const articulations = new Set(event.articulations ?? []);
          if (articulations.has(command.articulation)) {
            articulations.delete(command.articulation);
            clearEventArticulationPlacement(event, command.articulation);
          } else {
            articulations.add(command.articulation);
            if (command.placement === 'above' || command.placement === 'below') {
              setEventArticulationPlacement(event, command.articulation, command.placement);
            }
          }
          event.articulations = [...articulations];
        }
        break;
      }
      case 'setArticulationPlacement': {
        const found = findVoice(nextDocument, command.measureNumber, command.staffIndex, command.voiceId, commandScope(command));
        const event = found?.voice.events[findMarkedEventIndex(found.voice, command)];
        if (!event) break;
        const articulationExists = command.articulation === 'fermata'
          ? nextDocument.fermataEventIds.has(event.id)
          : (event.articulations ?? []).includes(command.articulation);
        if (articulationExists) {
          setEventArticulationPlacement(event, command.articulation, command.placement);
        }
        break;
      }
      case 'clearArticulations': {
        const found = findVoice(nextDocument, command.measureNumber, command.staffIndex, command.voiceId, commandScope(command));
        const event = found?.voice.events[findMarkedEventIndex(found.voice, command)];
        if (event) clearEventArticulations(nextDocument, event);
        break;
      }
      case 'clearRangeArticulations': {
        const range = command.target.range;
        if (!range) break;
        const targets = collectEventsInRange(nextDocument, range);
        targets.forEach(({ voice, eventIndex }) => {
          const event = voice.events[eventIndex];
          if (event) clearEventArticulations(nextDocument, event);
        });
        break;
      }
      case 'toggleTie': {
        const found = findVoice(nextDocument, command.measureNumber, command.staffIndex, command.voiceId, command);
        const event = found?.voice.events[findCommandEventIndex(found.voice, command)];
        if (found && event?.kind === 'note') {
          const nextTieStart = !event.tieStart;
          event.tieStart = nextTieStart;
          if (!nextTieStart) event.tiePlacement = undefined;

          const paired = findPairedTabNotationEvent(
            found.part,
            command.staffIndex,
            command.measureNumber,
            command.voiceId,
            command.timestampNum,
            command.timestampDen,
          );
          const pairedEvent = paired?.event;
          if (pairedEvent?.kind === 'note') {
            pairedEvent.tieStart = nextTieStart;
            if (!nextTieStart) pairedEvent.tiePlacement = undefined;
          }
        }
        break;
      }
      case 'setTiePlacement': {
        const found = findVoice(nextDocument, command.measureNumber, command.staffIndex, command.voiceId, commandScope(command));
        const event = found?.voice.events[findMarkedEventIndex(found.voice, command)];
        if (event?.kind === 'note' && event.tieStart) event.tiePlacement = command.placement;
        break;
      }
      case 'toggleSlur': {
        const found = findVoice(nextDocument, command.measureNumber, command.staffIndex, command.voiceId, commandScope(command));
        const event = found?.voice.events[findMarkedEventIndex(found.voice, command)];
        if (event?.kind !== 'note') break;

        const stopLocator = command.stopLocator && typeof command.stopLocator === 'object'
          ? command.stopLocator
          : null;
        const stopEvent = stopLocator
          ? (() => {
              const stopFound = findVoice(nextDocument, stopLocator.measureNumber, stopLocator.staffIndex, stopLocator.voiceId, commandPartScope(command));
              const resolved = stopFound?.voice.events[findMarkedEventIndex(stopFound.voice, stopLocator)];
              return resolved?.kind === 'note' ? resolved : null;
            })()
          // Behind a grace note comes the next one, or the note it leads to (MuseScore `nextChordRest`).
          : event.durationDivisions === 0 ? found!.voice.events.slice(found!.voice.events.indexOf(event) + 1).find((entry): entry is Extract<TimedEvent, { kind: 'note' }> => (
              entry.kind === 'note' && !entry.isChord && timestampsEqual(entry.timestampNum, entry.timestampDen, event.timestampNum, event.timestampDen)
            )) ?? null
          : findNextNoteEvent(nextDocument, {
              measureNumber: command.measureNumber,
              staffIndex: command.staffIndex,
              voiceId: command.voiceId,
              timestampNum: command.timestampNum,
              timestampDen: command.timestampDen,
            }, commandScope(command).corePartId);

        if (!stopEvent || stopEvent.id === event.id) break;

        const existingIndex = nextDocument.slurs.findIndex((slur) => slur.startEventId === event.id && slur.stopEventId === stopEvent.id);
        if (existingIndex >= 0) {
          nextDocument.slurs.splice(existingIndex, 1);
          break;
        }

        const existingNumbers = nextDocument.slurs.map((slur) => slur.number).filter((value) => Number.isFinite(value));
        const nextNumber = existingNumbers.length > 0 ? Math.max(...existingNumbers) + 1 : 1;
        nextDocument.slurs.push({
          id: `slur:${event.id}:${stopEvent.id}`,
          number: nextNumber,
          startEventId: event.id,
          stopEventId: stopEvent.id,
        });
        break;
      }
      case 'setSlurPlacement': {
        const found = findVoice(nextDocument, command.measureNumber, command.staffIndex, command.voiceId, commandScope(command));
        const event = found?.voice.events[findMarkedEventIndex(found.voice, command)];
        if (event?.kind !== 'note') break;

        const stopFound = findVoice(
          nextDocument,
          command.stopLocator.measureNumber,
          command.stopLocator.staffIndex,
          command.stopLocator.voiceId,
          commandPartScope(command),
        );
        const stopEvent = stopFound?.voice.events[
          findMarkedEventIndex(stopFound.voice, command.stopLocator)
        ];
        if (stopEvent?.kind !== 'note' || stopEvent.id === event.id) break;

        const slur = nextDocument.slurs.find((entry) => entry.startEventId === event.id && entry.stopEventId === stopEvent.id);
        if (!slur) break;
        slur.placement = command.placement;
        break;
      }
      case 'addDynamic': {
        for (const part of nextDocument.score.parts) {
          if (!commandTargetsPart(part, command.corePartId)) continue;
          const staff = part.staves.find((entry) => entry.staffIndex === command.staffIndex);
          const measure = staff?.measures.find((entry) => entry.measureNumber === command.measureNumber);
          if (!measure) continue;
          // A file may say neither beat nor staff: that is the start of the bar, under the upper staff.
          const upper = part.staves[0]!.staffIndex;
          for (const other of part.staves) {
            const bar = other.measures.find((entry) => entry.measureNumber === command.measureNumber);
            if (!bar) continue;
            bar.directions = bar.directions.filter((direction) => !(
              direction.kind === 'dynamics'
              && (direction.staffIndex ?? upper) === command.staffIndex
              && timestampsEqual(direction.timestampNum ?? 0, direction.timestampDen ?? 1, command.timestampNum, command.timestampDen)
            ));
          }
          measure.directions.push({
            id: `${measure.id}:dynamic:${command.dynamic}:${command.timestampNum}`,
            kind: 'dynamics',
            value: command.dynamic,
            placement: command.placement ?? 'below',
            measureNumber: command.measureNumber,
            staffIndex: command.staffIndex,
            timestampNum: command.timestampNum,
            timestampDen: command.timestampDen,
          });
        }
        break;
      }
      case 'addRehearsalMark': {
        // It counts for everyone and stands once, over the system; a part gets it when it is taken out.
        nextDocument.score.parts.slice(0, 1).forEach((part) => {
          part.staves.slice(0, 1).forEach((staff) => {
            const measure = staff.measures.find((entry) => entry.measureNumber === command.measureNumber);
            if (!measure) return;
            measure.directions.push({
              id: `${measure.id}:rehearsal:${command.text}`,
              kind: 'rehearsal',
              value: command.text,
              placement: 'above',
              measureNumber: command.measureNumber,
              staffIndex: staff.staffIndex,
              timestampNum: 0,
              timestampDen: Math.max((measure.attributes[0]?.divisions ?? 1) * 4, 1),
            });
          });
        });
        break;
      }
      case 'addRehearsalMarksEvery': {
        nextDocument.score.parts.forEach((part, partIndex) => {
          part.staves.forEach((staff, staffPlace) => {
            const measures = staff.measures
              .filter((measure) => measure.measureNumber >= (command.startMeasureNumber ?? 1))
              .filter((measure) => measure.measureNumber <= (command.endMeasureNumber ?? Number.POSITIVE_INFINITY))
              .sort((a, b) => a.measureNumber - b.measureNumber);
            measures.forEach((measure, index) => {
              if (index % command.interval !== 0) return;
              const label = rehearsalLabel(Math.floor(index / command.interval), command.style);
              measure.directions = measure.directions.filter((direction) => direction.kind !== 'rehearsal');
              if (partIndex > 0 || staffPlace > 0) return;
              measure.directions.unshift({
                id: `${measure.id}:rehearsal:${label}`,
                kind: 'rehearsal',
                value: label,
                placement: 'above',
                measureNumber: measure.measureNumber,
                staffIndex: staff.staffIndex,
                timestampNum: 0,
                timestampDen: Math.max((measure.attributes[0]?.divisions ?? 1) * 4, 1),
              });
            });
          });
        });
        break;
      }
      case 'addWords': {
        nextDocument.score.parts.forEach((part, partIndex) => {
          if (command.system ? partIndex > 0 : !commandTargetsPart(part, command.corePartId)) return;
          part.staves.forEach((staff) => {
            if (command.system ? staff !== part.staves[0] : command.staffIndex != null && staff.staffIndex !== command.staffIndex) return;
            const measure = staff.measures.find((entry) => entry.measureNumber === command.measureNumber);
            if (!measure) return;
            measure.directions.push({
              id: `${measure.id}:words:${command.text}`,
              kind: 'words',
              value: command.text,
              placement: command.placement ?? 'above',
              ...(command.system ? { forSystem: true } : {}),
              measureNumber: command.measureNumber,
              staffIndex: staff.staffIndex,
              timestampNum: command.timestampNum ?? 0,
              timestampDen: command.timestampDen ?? Math.max((measure.attributes[0]?.divisions ?? 1) * 4, 1),
            });
          });
        });
        break;
      }
      case 'addExpressionText': {
        nextDocument.score.parts.forEach((part) => {
          if (!commandTargetsPart(part, command.corePartId)) return;
          part.staves.forEach((staff) => {
            if (command.staffIndex != null && staff.staffIndex !== command.staffIndex) return;
            const measure = staff.measures.find((entry) => entry.measureNumber === command.measureNumber);
            if (!measure) return;
            measure.directions.push({
              id: `${measure.id}:expression:${command.text}`,
              kind: 'words',
              value: command.text,
              placement: command.placement ?? 'above',
              measureNumber: command.measureNumber,
              staffIndex: staff.staffIndex,
              timestampNum: command.timestampNum ?? 0,
              timestampDen: command.timestampDen ?? Math.max((measure.attributes[0]?.divisions ?? 1) * 4, 1),
            });
          });
        });
        break;
      }
      case 'addAnalysisAnnotation': {
        const startMeasureNumber = command.startMeasureNumber ?? command.measureNumber ?? 1;
        const endMeasureNumber = command.endMeasureNumber ?? command.measureNumber ?? startMeasureNumber;
        const label = analysisTypeLabel(command.analysisType);
        addVisibleTextDirection({
          document: nextDocument,
          measureNumber: startMeasureNumber,
          staffIndex: command.staffIndex,
          idKind: 'analysis',
          placement: command.placement ?? 'above',
          text: `${label} ${semanticRangeLabel(startMeasureNumber, endMeasureNumber)}: ${command.text.trim()}`,
        });
        break;
      }
      case 'addTechniqueInstruction': {
        const text = `Technique (${command.instrument}, ${semanticRangeLabel(command.startMeasureNumber, command.endMeasureNumber)}): ${command.text.trim()}`;
        addVisibleTextDirection({
          document: nextDocument,
          measureNumber: command.startMeasureNumber,
          staffIndex: command.staffIndex,
          partId: command.partId,
          idKind: 'technique',
          placement: command.placement ?? 'above',
          text,
        });
        break;
      }
      case 'addSyncPoint': {
        const timestampNum = command.timestampNum ?? 0;
        const timestampDen = command.timestampDen ?? 4;
        const timecode = command.timecode ? ` ${command.timecode}` : '';
        const text = `Sync${timecode} ${command.label.trim()}: ${command.scoringIntent.trim()}`;
        addVisibleTextDirection({
          document: nextDocument,
          measureNumber: command.measureNumber,
          staffIndex: command.staffIndex,
          idKind: 'sync',
          placement: command.placement ?? 'above',
          timestampNum,
          timestampDen,
          text,
        });
        break;
      }
      case 'addOrchestrationNote': {
        const target = command.partName ?? command.partId ?? 'score';
        const text = `Orchestration (${target}, ${semanticRangeLabel(command.startMeasureNumber, command.endMeasureNumber)}): ${command.instruction.trim()}`;
        addVisibleTextDirection({
          document: nextDocument,
          measureNumber: command.startMeasureNumber,
          staffIndex: command.staffIndex,
          partId: command.partId,
          idKind: 'orchestration',
          placement: command.placement ?? 'above',
          text,
        });
        break;
      }
      case 'removeDirections': {
        const inRange = (measureNumber: number) => measureNumber >= (command.startMeasureNumber ?? 1) && measureNumber <= (command.endMeasureNumber ?? Number.POSITIVE_INFINITY);
        nextDocument.score.parts.filter((part) => commandTargetsPart(part, command.corePartId)).forEach((part) => part.staves.forEach((staff) => (
          staff.measures.filter((measure) => inRange(measure.measureNumber)).forEach((measure) => {
            if (command.kind !== 'wedge') {
              measure.directions = measure.directions.filter((direction) => direction.kind !== command.kind);
              return;
            }
            // A hairpin belongs to the bar it starts in and goes with its end.
            measure.directions.filter((direction) => direction.kind === 'wedge' && direction.value !== 'stop')
              .forEach((direction) => removeDirectionById(nextDocument, direction.id, measure.measureNumber, part.id));
          })
        )));
        break;
      }
      case 'removeDirection': {
        if (command.directionId && command.kind === 'slur') nextDocument.slurs = nextDocument.slurs.filter((slur) => slur.id !== command.directionId);
        else if (command.directionId) removeDirectionById(nextDocument, command.directionId, command.measureNumber, command.corePartId);
        else removeDirection(nextDocument, command.measureNumber, command.text, command.staffIndex, command.kind, command.corePartId);
        break;
      }
      case 'addChords': {
        // The symbols of the command replace those of their bars; several for one bar share it evenly.
        const byMeasure = new Map<number, string[]>();
        command.chords.split(',').map((entry) => entry.trim()).filter(Boolean).forEach((segment) => {
          const [measureToken, chordToken] = segment.split(':');
          const measureNumber = Number.parseInt(measureToken, 10);
          if (!Number.isFinite(measureNumber) || !chordToken?.trim()) return;
          byMeasure.set(measureNumber, [...(byMeasure.get(measureNumber) ?? []), canonicalChordSymbol(chordToken)]);
        });
        // They stand once in the score: where symbols are already, else over the first part.
        const withSymbols = nextDocument.score.parts.filter((part) => part.staves.some((staff) => staff.measures.some((measure) => measure.directions.some((direction) => direction.kind === 'harmony'))));
        const hosts = withSymbols.length > 0 ? withSymbols : nextDocument.score.parts.slice(0, 1);
        byMeasure.forEach((chords, measureNumber) => hosts.forEach((part) => {
          const hostStaff = part.staves.find((staff) => staff.measures.some((entry) => entry.measureNumber === measureNumber));
          part.staves.forEach((staff) => {
            const measure = staff.measures.find((entry) => entry.measureNumber === measureNumber);
            if (measure) measure.directions = measure.directions.filter((direction) => direction.kind !== 'harmony');
          });
          const hostMeasure = hostStaff?.measures.find((entry) => entry.measureNumber === measureNumber);
          if (!hostStaff || !hostMeasure) return;
          const { beats, beatType } = getEffectiveMeasureTimingFromStaff(hostStaff, { measureNumber })?.timeSignature ?? { beats: 4, beatType: 4 };
          // On a beat: 2 of 4, 2 of 3 (the third), 3 of 4.
          chords.forEach((value, index) => hostMeasure.directions.push({
            id: `${hostMeasure.id}:harmony:${index}`,
            kind: 'harmony',
            value,
            measureNumber,
            staffIndex: hostStaff.staffIndex,
            timestampNum: chords.length <= beats ? Math.ceil((index * beats) / chords.length) : index * beats,
            timestampDen: chords.length <= beats ? beatType : beatType * chords.length,
          }));
        }));
        break;
      }
      case 'setHarmonyAt': {
        if (chordSymbolProblem(command.value)) { diagnostics.push({ level: 'warning', code: 'harmony_command_rejected', message: chordSymbolProblem(command.value)! }); break; }
        nextDocument.score.parts.forEach((part) => {
          if (!commandTargetsPart(part, command.corePartId)) return;
          const partHasTargetStaff = command.staffIndex == null || part.staves.some((staff) => (
            staff.staffIndex === command.staffIndex
            && staff.measures.some((entry) => entry.measureNumber === command.measureNumber)
          ));
          if (!partHasTargetStaff) return;
          const hostStaff = part.staves.find((staff) => staff.measures.some((entry) => entry.measureNumber === command.measureNumber));
          const hostMeasure = hostStaff?.measures.find((entry) => entry.measureNumber === command.measureNumber);
          if (!hostStaff || !hostMeasure) return;
          part.staves.forEach((staff) => {
            const measure = staff.measures.find((entry) => entry.measureNumber === command.measureNumber);
            if (!measure) return;
            measure.directions = measure.directions.filter((direction) => !(
              // A symbol at the start of a bar is read without an onset.
              direction.kind === 'harmony'
              && timestampsEqual(direction.timestampNum ?? 0, direction.timestampDen ?? 1, command.timestampNum, command.timestampDen)
            ));
          });
          hostMeasure.directions.push({
            id: `${hostMeasure.id}:harmony:${hostStaff.staffIndex}:${command.timestampNum}:${Date.now()}`,
            kind: 'harmony',
            value: canonicalChordSymbol(command.value),
            measureNumber: command.measureNumber,
            staffIndex: hostStaff.staffIndex,
            timestampNum: command.timestampNum,
            timestampDen: command.timestampDen,
          });
        });
        break;
      }
      case 'fillSlashMeasure': {
        fillMeasureWithSlashes(nextDocument, command);
        break;
      }
      case 'setBarline': {
        nextDocument.score.parts.forEach((part) => {
          part.staves.forEach((staff) => {
            const measure = staff.measures.find((entry) => entry.measureNumber === command.measureNumber);
            if (!measure) return;
            // A repeat begins at the start of its bar.
            if (command.barline === 'repeat-start') measure.leftBarline = 'repeat-start';
            else if (command.side === 'left') measure.leftBarline = barlineKind(command.barline);
            else measure.rightBarline = barlineKind(command.barline);
          });
        });
        break;
      }
      case 'setSystemBreak': {
        nextDocument.score.parts.forEach((part) => {
          part.staves.forEach((staff) => {
            const measure = staff.measures.find((entry) => entry.measureNumber === command.measureNumber);
            if (!measure) return;
            measure.print = {
              ...measure.print,
              newSystem: command.value ?? true,
            };
            upsertLayoutHint(nextDocument, {
              measureNumber: command.measureNumber,
              partId: part.sourcePartId,
              staffIndex: staff.staffIndex,
              kind: 'newSystem',
              value: command.value ?? true,
              scope: 'measure',
            });
          });
        });
        break;
      }
      case 'setPageBreak': {
        nextDocument.score.parts.forEach((part) => {
          part.staves.forEach((staff) => {
            const measure = staff.measures.find((entry) => entry.measureNumber === command.measureNumber);
            if (!measure) return;
            measure.print = {
              ...measure.print,
              newPage: command.value ?? true,
            };
            upsertLayoutHint(nextDocument, {
              measureNumber: command.measureNumber,
              partId: part.sourcePartId,
              staffIndex: staff.staffIndex,
              kind: 'newPage',
              value: command.value ?? true,
              scope: 'page',
            });
          });
        });
        break;
      }
      case 'setMeasureLayoutHint': {
        nextDocument.score.parts.forEach((part) => {
          if (command.partId && part.sourcePartId !== command.partId) return;
          part.staves.forEach((staff) => {
            if (command.staffIndex && staff.staffIndex !== command.staffIndex) return;
            const measure = staff.measures.find((entry) => entry.measureNumber === command.measureNumber);
            if (!measure) return;
            if (command.hint === 'newSystem') {
              measure.print = { ...measure.print, newSystem: Boolean(command.value) };
            }
            if (command.hint === 'newPage') {
              measure.print = { ...measure.print, newPage: Boolean(command.value) };
            }
            upsertLayoutHint(nextDocument, {
              measureNumber: command.measureNumber,
              partId: part.sourcePartId,
              staffIndex: staff.staffIndex,
              kind: command.hint,
              value: command.value,
              scope: command.hint === 'newPage' ? 'page' : command.hint === 'staffSpacing' ? 'staff' : 'measure',
            });
          });
        });
        break;
      }
      case 'applyPracticeProfile': {
        const spacing = command.profile === 'compact' ? 84 : command.profile === 'roomy' ? 112 : 124;
        nextDocument.score.parts.forEach((part) => {
          part.staves.forEach((staff) => {
            staff.measures.forEach((measure, index) => {
              if (command.startMeasureNumber != null && measure.measureNumber < command.startMeasureNumber) return;
              if (command.endMeasureNumber != null && measure.measureNumber > command.endMeasureNumber) return;
              const shouldBreak = command.profile !== 'compact' && index > 0 && index % 4 === 0;
              if (shouldBreak) {
                measure.print = { ...measure.print, newSystem: true };
              }
              upsertLayoutHint(nextDocument, {
                measureNumber: measure.measureNumber,
                partId: part.sourcePartId,
                staffIndex: staff.staffIndex,
                kind: 'staffSpacing',
                value: spacing,
                scope: 'staff',
              });
              if (shouldBreak) {
                upsertLayoutHint(nextDocument, {
                  measureNumber: measure.measureNumber,
                  partId: part.sourcePartId,
                  staffIndex: staff.staffIndex,
                  kind: 'newSystem',
                  value: true,
                  scope: 'measure',
                });
              }
            });
          });
        });
        break;
      }
      case 'addLyric': {
        const found = findVoice(nextDocument, command.measureNumber, command.staffIndex, command.voiceId, commandScope(command));
        const event = found?.voice.events[findMarkedEventIndex(found.voice, command)];
        if (event) {
          event.lyrics = [{
            verseNumber: 1,
            text: command.text,
            syllabic: command.syllabic,
          }];
          upsertLyricLine(nextDocument, event.id, 1, command.text, command.syllabic);
        }
        break;
      }
      case 'setLyricLine': {
        const found = findVoice(nextDocument, command.measureNumber, command.staffIndex, command.voiceId, commandScope(command));
        const event = found?.voice.events[findMarkedEventIndex(found.voice, command)];
        if (event) {
          if (!command.extend) removeLineEnds(nextDocument, found!.staff, command.voiceId, event, command.verseNumber);
          const lyrics = [...(event.lyrics ?? [])].filter((lyric) => (lyric.verseNumber ?? 1) !== command.verseNumber);
          lyrics.push({
            verseNumber: command.verseNumber,
            text: command.text,
            syllabic: command.syllabic,
          });
          event.lyrics = lyrics.sort((a, b) => (a.verseNumber ?? 1) - (b.verseNumber ?? 1));
          upsertLyricLine(nextDocument, event.id, command.verseNumber, command.text, command.syllabic, command.extend);
        }
        break;
      }
      case 'removeLyricLine': {
        const found = findVoice(nextDocument, command.measureNumber, command.staffIndex, command.voiceId, commandScope(command));
        const event = found?.voice.events[findMarkedEventIndex(found.voice, command)];
        if (event) {
          event.lyrics = (event.lyrics ?? []).filter((lyric) => (lyric.verseNumber ?? 1) !== command.verseNumber);
          removeLineEnds(nextDocument, found!.staff, command.voiceId, event, command.verseNumber);
          removeLyricLine(nextDocument, event.id, command.verseNumber);
        }
        break;
      }
      case 'editTupletUnit': {
        const found = findVoice(nextDocument, command.measureNumber, command.staffIndex, command.voiceId, command);
        const event = found?.voice.events[findCommandEventIndex(found.voice, command)];
        const spans = nextDocument.tuplets.filter(t => event && t.eventIds.includes(event.id));
        if (!found || !event || !spans.length || findPairedStaffVoice(found.part, command.staffIndex, command.measureNumber, command.voiceId)) {
          diagnostics.push({ level: 'warning', code: 'tuplet_command_rejected', message: 'Select a tuplet unit in unpaired notation for this edit.' }); break;
        }
        const onset = found.voice.events.filter(e => e.timestampNum === event.timestampNum && e.durationDivisions > 0);
        if (onset.some(e => e.tieStart) || hasIncomingTie(found.staff, command.voiceId, onset)) { diagnostics.push({ level: 'warning', code: 'tuplet_command_rejected', message: 'Resolve the unit tie before replacing its pitches.' }); break; }
        const root = onset.find(e => !e.isChord) ?? event;
        const pitch = { step: command.step, alter: command.alter, octave: command.octave };
        if (command.action === 'rest') {
          const removed = new Set(onset.filter(e => e !== root).map(e => e.id));
          found.voice.events = found.voice.events.filter(e => !removed.has(e.id));
          for (const span of nextDocument.tuplets) span.eventIds = span.eventIds.filter(id => !removed.has(id));
          removeDeletedEventReferences(nextDocument, removed);
          root.kind = 'rest'; root.isChord = false; root.tieStart = false;
        } else if (command.action === 'chord' && root.kind === 'note') {
          if (!onset.some(e => e.kind === 'note' && pitchMidiNumber(e.pitch) === pitchMidiNumber(pitch))) {
            const added = { ...copyDocument(root), id: `${root.id}:tuplet-chord:${nextDocument.revision}:${onset.length}`, pitch, isChord: true, writtenAccidental: undefined, accidentalCautionary: undefined, accidentalEnclosure: undefined, lyrics: [], articulations: [], preservedXml: undefined };
            found.voice.events.push(added);
            for (const span of nextDocument.tuplets.filter(t => t.eventIds.includes(root.id))) addToneToTuplet(span, found.voice, added);
          }
        } else {
          event.kind = 'note';
          const note = event as Extract<TimedEvent, { kind: 'note' }>;
          note.pitch = pitch; note.writtenAccidental = undefined; note.accidentalCautionary = undefined; note.accidentalEnclosure = undefined;
        }
        break;
      }
      case 'duplicateNote': {
        const found = findVoice(nextDocument, command.measureNumber, command.staffIndex, command.voiceId, command);
        const index = found ? findCommandEventIndex(found.voice, command) : -1;
        const event = index >= 0 ? found?.voice.events[index] : null;
        if (found && event) {
          if (findPairedStaffVoice(found.part, command.staffIndex, command.measureNumber, command.voiceId)) {
            diagnostics.push({ level: 'warning', code: 'duplicate_command_rejected', message: 'Duplicating linked notation/TAB is not supported. Enter the new onset with linked note input.' }); break;
          }
          if (nextDocument.tuplets.some(t => t.eventIds.includes(event.id)) || event.durationDivisions === 0 || found.voice.events.some(e => e.durationDivisions === 0 && timestampsEqual(e.timestampNum, e.timestampDen, event.timestampNum, event.timestampDen))) {
            diagnostics.push({ level: 'warning', code: 'duplicate_command_rejected', message: 'Copy and paste the complete tuplet or grace passage.' }); break;
          }
          if (event.tieStart || hasIncomingTie(found.staff, command.voiceId, [event]) || found.voice.events.filter(e => e.durationDivisions > 0 && timestampsEqual(e.timestampNum, e.timestampDen, event.timestampNum, event.timestampDen)).length > 1) {
            diagnostics.push({ level: 'warning', code: 'duplicate_command_rejected', message: 'Copy and paste the complete chord or tie passage; single-event duplication cannot preserve these relationships.' }); break;
          }
          const duplicate = copyDocument(event);
          duplicate.id = `${event.id}:duplicate:${found.voice.events.length}`;
          duplicate.isChord = false;
          duplicate.tieStart = false;
          duplicate.lyrics = [];

          const staffTimeline = buildStaffTimeline(found.staff);
          const currentMeasureTimeline = getTimelineEntryForMeasure(staffTimeline, found.measure.measureNumber);
          if (!currentMeasureTimeline) break;
          const insertionAbsoluteOffset = currentMeasureTimeline.startOffset + event.timestampNum + event.durationDivisions;
          const flattenedVoiceEvents = flattenVoiceEventsToAbsoluteTimeline(found.staff, command.voiceId);
          const currentVoiceEnd = flattenedVoiceEvents.reduce(
            (max, entry) => Math.max(max, entry.absStart + entry.event.durationDivisions),
            insertionAbsoluteOffset,
          );
          const requiredTimelineEnd = Math.max(
            currentVoiceEnd + event.durationDivisions,
            insertionAbsoluteOffset + event.durationDivisions,
          );

          ensureStaffTimelineDuration(
            nextDocument,
            found.part.id,
            found.staff.staffIndex,
            requiredTimelineEnd,
          );
          rewriteTimedDirectionsAfterAbsoluteInsert(found.staff, found.voice.voiceId, insertionAbsoluteOffset, event.durationDivisions, 0);
          const transformedVoiceEvents = transformAbsoluteInsertTimelineEvents(
            flattenedVoiceEvents,
            insertionAbsoluteOffset,
            event.durationDivisions,
            0,
          );
          rewriteVoiceFromAbsoluteTimeline(found.staff, command.voiceId, [
            ...transformedVoiceEvents,
            {
              event: duplicate,
              absStart: insertionAbsoluteOffset,
              divisions: currentMeasureTimeline.divisions,
            },
          ]);
          const affectedTimeline = buildStaffTimeline(found.staff);
          const lastAffectedMeasure = getTimelineEntryForAbsoluteOffset(
            affectedTimeline,
            Math.max(requiredTimelineEnd - 1, insertionAbsoluteOffset),
          )?.measure.measureNumber ?? found.measure.measureNumber;
          normalizeVoiceTimelineAcrossMeasures(nextDocument, found.staff, command.voiceId, {
            startMeasureNumber: found.measure.measureNumber,
            endMeasureNumber: lastAffectedMeasure,
          });
          fillVoiceTimelineGaps(found.staff, command.voiceId, {
            startMeasureNumber: found.measure.measureNumber,
            endMeasureNumber: lastAffectedMeasure,
          });
        }
        break;
      }
      case 'addTuplet': {
        if (command.convertRange) {
          const rejection = convertTupletRange(nextDocument, command);
          if (rejection) diagnostics.push({ level: 'warning', code: 'tuplet_command_rejected', message: rejection });
          break;
        }
        const rejectTuplet = (message: string) => diagnostics.push({
          level: 'warning',
          code: 'tuplet_command_rejected',
          message,
        });
        if (!timestampsEqual(
          command.startTimestampNum,
          command.startTimestampDen,
          command.stopTimestampNum,
          command.stopTimestampDen,
        )) {
          rejectTuplet('Tuplet creation divides one selected rhythmic slot; range conversion is not safe.');
          break;
        }
        const found = findVoice(nextDocument, command.measureNumber, command.staffIndex, command.voiceId, command);
        if (!found) {
          rejectTuplet('The selected tuplet voice could not be resolved.');
          break;
        }
        const selectedIndex = findCommandEventIndex(found.voice, {
          coreEntityId: command.coreEntityId,
          timestampNum: command.startTimestampNum,
          timestampDen: command.startTimestampDen,
        });
        const selectedEvent = found.voice.events[selectedIndex];
        if (!selectedEvent) {
          rejectTuplet('The selected tuplet anchor no longer exists.');
          break;
        }
        const graceEventIds = new Set(nextDocument.graceNotes.map((entry) => entry.eventId));
        const resolveLane = (voice: VoiceNode) => {
          const onsetEvents = voice.events.filter((event) => (
            !graceEventIds.has(event.id)
            && timestampsEqual(
              event.timestampNum,
              event.timestampDen,
              selectedEvent.timestampNum,
              selectedEvent.timestampDen,
            )
          ));
          const root = onsetEvents.find((event) => !event.isChord);
          return root ? { voice, root, onsetEvents } : null;
        };
        const sourceLane = resolveLane(found.voice);
        if (!sourceLane) {
          rejectTuplet('Tuplet creation requires a rhythmic note, chord, or rest anchor.');
          break;
        }
        const unitNotation = dividedTupletUnitDuration(
          sourceLane.root.durationType,
          sourceLane.root.isDotted,
          command.normalNotes,
        );
        if (!unitNotation) {
          const value = sourceLane.root.durationType ?? 'unknown';
          rejectTuplet(`The selected ${sourceLane.root.isDotted ? 'dotted ' : ''}${value} duration cannot represent a ${command.actualNotes}:${command.normalNotes} tuplet exactly.`);
          break;
        }
        const pairedVoice = findPairedStaffVoice(
          found.part,
          command.staffIndex,
          command.measureNumber,
          command.voiceId,
        );
        const pairedLane = pairedVoice ? resolveLane(pairedVoice.voice) : null;
        const lanes = [sourceLane, pairedLane].filter((lane): lane is NonNullable<typeof lane> => Boolean(lane));
        if (lanes.some((lane) => lane.onsetEvents.some((event) => event.tieStart))
          || hasIncomingTie(found.staff, command.voiceId, sourceLane.onsetEvents)
          || (pairedLane && pairedVoice && hasIncomingTie(pairedVoice.staff, command.voiceId, pairedLane.onsetEvents))) {
          rejectTuplet('Tuplet creation on a tied source is unsafe; remove or complete the tie first.');
          break;
        }
        const enclosing = nextDocument.tuplets.filter(tuplet => lanes.some(lane => tuplet.eventIds.includes(lane.root.id)));
        if (enclosing.some(tuplet => lanes.some(lane =>
          tuplet.eventIds.includes(lane.root.id) && lane.onsetEvents.some(event => !tuplet.eventIds.includes(event.id))
        )) || enclosing.filter(tuplet => tuplet.eventIds.includes(sourceLane.root.id)).length >= 4) {
          rejectTuplet('Nested tuplets require a complete onset and support at most four enclosing levels.');
          break;
        }
        if (pairedLane && (
          pairedLane.root.durationType !== sourceLane.root.durationType
          || Boolean(pairedLane.root.isDotted) !== Boolean(sourceLane.root.isDotted)
        )) {
          rejectTuplet('Paired notation and TAB durations disagree at the selected tuplet anchor.');
          break;
        }

        const timing = resolveMeasureTiming(found.staff, found.measure);
        const durationFactor = command.actualNotes / gcd(sourceLane.root.durationDivisions, command.actualNotes);
        const notationDivisions = requiredDivisionsForDuration(unitNotation.type, unitNotation.dotted, timing.divisions);
        const targetDivisions = lcm(timing.divisions * durationFactor, notationDivisions);
        const scaleFactor = targetDivisions / timing.divisions;
        if (!Number.isSafeInteger(targetDivisions) || targetDivisions > 1048576 || !Number.isInteger(scaleFactor) || scaleFactor < 1) {
          rejectTuplet('Tuplet creation could not establish an exact integer division grid.');
          break;
        }
        // One absolute grid for the whole part (setStaffDivisionsAtMeasure scales every staff of it).
        setStaffDivisionsAtMeasure(found.staff, command.measureNumber, targetDivisions);

        if (sourceLane.root.durationDivisions % command.actualNotes !== 0) {
          rejectTuplet('Tuplet creation remained fractional after division-grid normalization.');
          break;
        }
        // The value on the page has to be the length: a leftover inside another tuplet can carry a value
        // it does not last, and its units would be written with lengths no note value has.
        const written = enclosing.filter((tuplet) => tuplet.eventIds.includes(sourceLane.root.id)).reduce(
          (length, tuplet) => length * (tuplet.normalNotes ?? 2) / (tuplet.actualNotes ?? 3),
          requestedDurationDivisions(unitNotation.type, unitNotation.dotted, targetDivisions) * command.normalNotes,
        );
        if (Math.abs(written - sourceLane.root.durationDivisions) > 1e-6) {
          rejectTuplet('The length of the selected note is no written value, so it cannot be divided into a tuplet.');
          break;
        }
        const existingNumbers = nextDocument.tuplets.map((tuplet) => tuplet.number).filter(Number.isFinite);
        const nextNumber = existingNumbers.length > 0 ? Math.max(...existingNumbers) + 1 : 1;
        const usedEventIds = new Set<string>();
        nextDocument.score.parts.forEach((part) => part.staves.forEach((staff) => (
          staff.measures.forEach((measure) => measure.voices.forEach((voice) => (
            voice.events.forEach((event) => usedEventIds.add(event.id))
          )))
        )));
        lanes.forEach((lane) => {
          const unitDuration = lane.root.durationDivisions / command.actualNotes;
          lane.onsetEvents.forEach((event) => {
            event.durationDivisions = unitDuration;
            event.durationType = unitNotation.type;
            event.isDotted = unitNotation.dotted || undefined;
          });
          const measure = found.part.staves
            .find((staff) => staff.staffIndex === lane.root.staffIndex)
            ?.measures.find((entry) => entry.measureNumber === command.measureNumber);
          if (!measure) return;
          const insertionIndex = Math.max(...lane.onsetEvents.map((event) => lane.voice.events.indexOf(event))) + 1;
          const restEvents: TimedEvent[] = [];
          for (let unitIndex = 1; unitIndex < command.actualNotes; unitIndex += 1) {
            const idPrefix = `${lane.root.id}:tuplet-rest:${nextNumber}:${unitIndex}`;
            let id = idPrefix;
            let collision = 1;
            while (usedEventIds.has(id)) {
              id = `${idPrefix}:${collision}`;
              collision += 1;
            }
            usedEventIds.add(id);
            restEvents.push({
              id,
              kind: 'rest',
              measureNumber: command.measureNumber,
              staffIndex: lane.root.staffIndex,
              voiceId: command.voiceId,
              timestampNum: lane.root.timestampNum + unitDuration * unitIndex,
              timestampDen: lane.root.timestampDen,
              durationDivisions: unitDuration,
              durationType: unitNotation.type,
              isDotted: unitNotation.dotted || undefined,
              isChord: false,
              articulations: [],
              tieStart: false,
              lyrics: [],
            });
          }
          lane.voice.events.splice(insertionIndex, 0, ...restEvents);
          for (const parent of enclosing.filter(tuplet => tuplet.eventIds.includes(lane.root.id))) {
            const lastToneIndex = Math.max(...lane.onsetEvents.map(event => parent.eventIds.indexOf(event.id)));
            parent.eventIds.splice(lastToneIndex + 1, 0, ...restEvents.map(event => event.id));
          }
          nextDocument.tuplets.push({
            id: `tuplet:${measure.id}:${lane.root.staffIndex}:${command.voiceId}:${lane.root.id}:${nextNumber}`,
            number: nextNumber,
            eventIds: [...lane.onsetEvents.map((event) => event.id), ...restEvents.map((event) => event.id)],
            actualNotes: command.actualNotes,
            normalNotes: command.normalNotes,
            bracket: command.bracket,
            showNumber: command.showNumber,
          });
        });
        break;
      }
      case 'setAccidentalPolicy': {
        nextDocument.accidentalPolicy = command.policy;
        break;
      }
      case 'setRhythmSpelling': {
        const found = findVoice(nextDocument, command.measureNumber, command.staffIndex, command.voiceId, command);
        const event = found?.voice.events[findCommandEventIndex(found.voice, command)];
        if (!event) break;
        const children = (event.preservedXml?.notationChildren ?? []).filter(xml => !xml.includes('nex-note:literal-duration'));
        if (command.literal) children.push('<other-notation type="single" print-object="no">nex-note:literal-duration</other-notation>');
        event.preservedXml = { ...event.preservedXml, notationChildren: children };
        break;
      }
      case 'moveGraceNote': {
        const found = findVoice(nextDocument, command.measureNumber, command.staffIndex, command.voiceId, command);
        const event = found?.voice.events[findCommandEventIndex(found.voice, command)];
        if (!found || !event) break;
        const ids = new Set(nextDocument.graceNotes.map(g => g.eventId));
        const sequence = found.voice.events.filter(e => ids.has(e.id) && timestampsEqual(e.timestampNum, e.timestampDen, event.timestampNum, event.timestampDen));
        const index = sequence.indexOf(event);
        const destination = index + (command.direction === 'earlier' ? -1 : 1);
        if (index < 0 || destination < 0 || destination >= sequence.length) break;
        const swap = (voice: VoiceNode) => {
          const siblings = voice.events.filter(e => ids.has(e.id) && timestampsEqual(e.timestampNum, e.timestampDen, event.timestampNum, event.timestampDen));
          if (siblings.length !== sequence.length) return false;
          const left = voice.events.indexOf(siblings[index]!);
          const right = voice.events.indexOf(siblings[destination]!);
          [voice.events[left], voice.events[right]] = [voice.events[right]!, voice.events[left]!];
          return true;
        };
        const paired = findPairedStaffVoice(found.part, command.staffIndex, command.measureNumber, command.voiceId);
        if (paired && !swap(paired.voice)) {
          diagnostics.push({ level: 'warning', code: 'grace_command_rejected', message: 'Paired grace sequences disagree; repair their order before moving notes.' });
          break;
        }
        swap(found.voice);
        break;
      }
      case 'addGraceNote': {
        const found = findVoice(nextDocument, command.measureNumber, command.staffIndex, command.voiceId, command);
        if (!found) break;
        const eventIndex = findCommandEventIndex(found.voice, command);
        const event = found.voice.events[eventIndex];
        if (event?.kind !== 'note') break;
        const existing = nextDocument.graceNotes.find((entry) => entry.eventId === event.id);
        if (existing) {
          existing.slash = command.slash;
        } else {
          const usedEventIds = new Set<string>();
          nextDocument.score.parts.forEach((part) => part.staves.forEach((staff) => (
            staff.measures.forEach((measure) => measure.voices.forEach((voice) => (
              voice.events.forEach((entry) => usedEventIds.add(entry.id))
            )))
          )));
          const buildGraceEvent = (source: Extract<TimedEvent, { kind: 'note' }>, staffIndex: number) => {
            const idPrefix = `${source.id}:grace:`;
            let idOrdinal = 1;
            while (usedEventIds.has(`${idPrefix}${idOrdinal}`)) idOrdinal += 1;
            const id = `${idPrefix}${idOrdinal}`;
            usedEventIds.add(id);
            return ({
              ...copyDocument(source),
              id,
              staffIndex,
              durationDivisions: 0,
              durationType: 'eighth' as const,
              isDotted: false,
              isChord: false,
              tieStart: false,
              tiePlacement: undefined,
              lyrics: [],
              articulations: [],
              articulationPlacements: undefined,
              preservedXml: undefined,
            });
          };
          const graceEvent = buildGraceEvent(event, found.staff.staffIndex);
          found.voice.events.splice(eventIndex, 0, graceEvent);
          nextDocument.graceNotes.push({
            id: `grace:${graceEvent.id}`,
            eventId: graceEvent.id,
            slash: command.slash,
          });

          const paired = findPairedStaffVoice(
            found.part,
            command.staffIndex,
            command.measureNumber,
            command.voiceId,
          );
          const expectedPairedPitch = paired
            ? pitchForPairedGuitarStaff(found.part, command.staffIndex, paired.isTab, event.pitch)
            : null;
          const pairedIndex = paired?.voice.events.findIndex((entry) => (
            entry.kind === 'note'
            && !nextDocument.graceNotes.some((grace) => grace.eventId === entry.id)
            && timestampsEqual(entry.timestampNum, entry.timestampDen, command.timestampNum, command.timestampDen)
            && expectedPairedPitch != null
            && pitchMidiNumber(entry.pitch) === pitchMidiNumber(expectedPairedPitch)
          )) ?? -1;
          const pairedEvent = pairedIndex >= 0 ? paired?.voice.events[pairedIndex] : undefined;
          if (pairedEvent?.kind === 'note' && paired) {
            const pairedGrace = buildGraceEvent(pairedEvent, paired.staff.staffIndex);
            paired.voice.events.splice(Math.max(0, pairedIndex), 0, pairedGrace);
            nextDocument.graceNotes.push({
              id: `grace:${pairedGrace.id}`,
              eventId: pairedGrace.id,
              slash: command.slash,
            });
          }
        }
        break;
      }
      case 'removeGraceNote': {
        const found = findVoice(nextDocument, command.measureNumber, command.staffIndex, command.voiceId, command);
        if (!found) break;
        const eventIndex = findCommandEventIndex(found.voice, command);
        const event = found.voice.events[eventIndex];
        if (!event || !nextDocument.graceNotes.some((entry) => entry.eventId === event.id)) break;
        const samePitchGraceOrdinal = event.kind === 'note'
          ? found.voice.events.slice(0, eventIndex).filter((entry) => (
            entry.kind === 'note'
            && nextDocument.graceNotes.some((grace) => grace.eventId === entry.id)
            && timestampsEqual(entry.timestampNum, entry.timestampDen, event.timestampNum, event.timestampDen)
            && pitchMidiNumber(entry.pitch) === pitchMidiNumber(event.pitch)
          )).length
          : 0;
        const deletedEventIds = new Set([event.id]);
        found.voice.events.splice(eventIndex, 1);
        nextDocument.graceNotes = nextDocument.graceNotes.filter((entry) => entry.eventId !== event.id);
        if (event.kind === 'note') {
          const paired = findPairedStaffVoice(
            found.part,
            command.staffIndex,
            command.measureNumber,
            command.voiceId,
          );
          const expectedPairedPitch = paired
            ? pitchForPairedGuitarStaff(found.part, command.staffIndex, paired.isTab, event.pitch)
            : null;
          const pairedGraceIndexes = paired?.voice.events.reduce<number[]>((indexes, entry, index) => {
            if (
              entry.kind === 'note'
              && nextDocument.graceNotes.some((grace) => grace.eventId === entry.id)
              && timestampsEqual(entry.timestampNum, entry.timestampDen, event.timestampNum, event.timestampDen)
              && expectedPairedPitch != null
              && pitchMidiNumber(entry.pitch) === pitchMidiNumber(expectedPairedPitch)
            ) indexes.push(index);
            return indexes;
          }, []) ?? [];
          const pairedIndex = pairedGraceIndexes[samePitchGraceOrdinal] ?? -1;
          if (paired && pairedIndex >= 0) {
            const [pairedEvent] = paired.voice.events.splice(pairedIndex, 1);
            if (pairedEvent) {
              deletedEventIds.add(pairedEvent.id);
              nextDocument.graceNotes = nextDocument.graceNotes.filter((entry) => entry.eventId !== pairedEvent.id);
            }
          }
        }
        removeDeletedEventReferences(nextDocument, deletedEventIds);
        break;
      }
      case 'addFingering': {
        const found = findVoice(nextDocument, command.measureNumber, command.staffIndex, command.voiceId, commandScope(command));
        const event = found?.voice.events[findMarkedEventIndex(found.voice, command)];
        if (!found || !event || event.kind !== 'note') break;
        const fingers = command.fingering.split(',').map((finger) => finger.trim());
        const chord = found.voice.events.filter((entry): entry is Extract<TimedEvent, { kind: 'note' }> => (
          entry.kind === 'note' && entry.durationDivisions > 0 && timestampsEqual(entry.timestampNum, entry.timestampDen, event.timestampNum, event.timestampDen)
        )).sort((left, right) => pitchToMidi(left.pitch) - pitchToMidi(right.pitch));
        const tones = fingers.length > 1 || !fingers[0] ? chord : [event];
        tones.forEach((tone, index) => setFingering(tone, fingers[index] ?? ''));
        break;
      }
      case 'addOrnament': {
        const found = findVoice(nextDocument, command.measureNumber, command.staffIndex, command.voiceId, commandScope(command));
        const event = found?.voice.events[findMarkedEventIndex(found.voice, command)];
        if (event && event.kind === 'note') {
          ensureNotationFragment(event, 'ornaments', `<${command.ornament}/>`);
        }
        break;
      }
      case 'addWedge': {
        // Assign the next available span number across all wedge directions in the document.
        const usedWedgeNumbers = nextDocument.score.parts
          .flatMap((p) => p.staves)
          .flatMap((s) => s.measures)
          .flatMap((m) => m.directions)
          .filter((d) => d.kind === 'wedge' && d.number != null)
          .map((d) => d.number!);
        const wedgeNumber = usedWedgeNumbers.length > 0 ? Math.max(...usedWedgeNumbers) + 1 : 1;
        const startAdded = ensureMeasure(nextDocument, command.startMeasureNumber, command.staffIndex, commandScope(command));
        const stopAdded = ensureMeasure(nextDocument, command.stopMeasureNumber, command.staffIndex, commandPartScope(command));
        if (startAdded) {
          startAdded.measure.directions.push({
            id: `wedge:${wedgeNumber}:start:${command.startMeasureNumber}:${Date.now()}`,
            kind: 'wedge',
            value: command.kind,
            number: wedgeNumber,
            placement: command.placement ?? 'below',
            measureNumber: command.startMeasureNumber,
            staffIndex: command.staffIndex,
            timestampNum: command.startTimestampNum,
            timestampDen: command.startTimestampDen,
          });
        }
        if (stopAdded) {
          stopAdded.measure.directions.push({
            id: `wedge:${wedgeNumber}:stop:${command.stopMeasureNumber}:${Date.now()}`,
            kind: 'wedge',
            value: 'stop',
            number: wedgeNumber,
            placement: command.placement ?? 'below',
            measureNumber: command.stopMeasureNumber,
            staffIndex: command.staffIndex,
            timestampNum: command.stopTimestampNum,
            timestampDen: command.stopTimestampDen,
          });
        }
        break;
      }
      case 'setDirectionText': {
        if (!setDirectionText(nextDocument, command.directionId, command.text.trim(), command.measureNumber, command.corePartId)) {
          diagnostics.push({ level: 'warning', code: 'set_direction_text_rejected', message: 'There is no such text in this bar.' });
        }
        break;
      }
      case 'moveSpanEnd': {
        if (!moveSpanEndIn(nextDocument, command.kind, command.spanId, command.end, command)) {
          diagnostics.push({ level: 'warning', code: 'move_span_end_rejected', message: 'The line cannot end there.' });
        }
        break;
      }
      case 'addPedalSpan': {
        const usedPedalNumbers = nextDocument.score.parts
          .flatMap((p) => p.staves)
          .flatMap((s) => s.measures)
          .flatMap((m) => m.directions)
          .filter((d) => d.kind === 'pedal' && d.number != null)
          .map((d) => d.number!);
        const pedalNumber = usedPedalNumbers.length > 0 ? Math.max(...usedPedalNumbers) + 1 : 1;
        const startAdded = ensureMeasure(nextDocument, command.startMeasureNumber, command.staffIndex, commandScope(command));
        const stopAdded = ensureMeasure(nextDocument, command.stopMeasureNumber, command.staffIndex, commandPartScope(command));
        if (startAdded) {
          replaceLineAt(nextDocument, startAdded, 'pedal', command);
          startAdded.measure.directions.push({
            id: `pedal:${pedalNumber}:start:${command.startMeasureNumber}:${Date.now()}`,
            kind: 'pedal',
            value: 'start',
            number: pedalNumber,
            placement: 'below',
            measureNumber: command.startMeasureNumber,
            staffIndex: command.staffIndex,
            timestampNum: command.startTimestampNum,
            timestampDen: command.startTimestampDen,
          });
        }
        if (stopAdded) {
          stopAdded.measure.directions.push({
            id: `pedal:${pedalNumber}:stop:${command.stopMeasureNumber}:${Date.now()}`,
            kind: 'pedal',
            value: 'stop',
            number: pedalNumber,
            placement: 'below',
            measureNumber: command.stopMeasureNumber,
            staffIndex: command.staffIndex,
            timestampNum: command.stopTimestampNum,
            timestampDen: command.stopTimestampDen,
          });
        }
        break;
      }
      case 'addTextLine': {
        const used = nextDocument.score.parts.flatMap((part) => part.staves).flatMap((staff) => staff.measures).flatMap((measure) => measure.directions)
          .flatMap((direction) => (direction.kind === 'dashes' && direction.number ? [direction.number] : []));
        const number = Math.max(0, ...used) + 1;
        // A change of tempo is for everyone: it stands over the top staff.
        const top = command.system ? nextDocument.score.parts[0] : undefined;
        const staffIndex = top?.staves[0]?.staffIndex ?? command.staffIndex;
        const start = ensureMeasure(nextDocument, command.startMeasureNumber, staffIndex, top ? { corePartId: top.id } : commandScope(command));
        const stop = ensureMeasure(nextDocument, command.stopMeasureNumber, staffIndex, top ? { corePartId: top.id } : commandPartScope(command));
        if (!start || !stop) break;
        const common = { placement: command.placement ?? 'above', staffIndex, ...(top ? { forSystem: true } : {}) };
        const at = { ...common, measureNumber: command.startMeasureNumber, timestampNum: command.startTimestampNum, timestampDen: command.startTimestampDen };
        // The words come first in the file: the line belongs to the words before it.
        start.measure.directions.push(
          { id: `${start.measure.id}:words:${command.text}:${number}`, kind: 'words', value: command.text, ...at },
          { id: `dashes:${number}:start:${command.startMeasureNumber}`, kind: 'dashes', value: 'start', number, ...at },
        );
        stop.measure.directions.push({
          id: `dashes:${number}:stop:${command.stopMeasureNumber}`, kind: 'dashes', value: 'stop', number, ...common,
          measureNumber: command.stopMeasureNumber, timestampNum: command.stopTimestampNum, timestampDen: command.stopTimestampDen,
        });
        break;
      }
      case 'addOttava': {
        const usedNumbers = nextDocument.score.parts
          .flatMap((p) => p.staves)
          .flatMap((s) => s.measures)
          .flatMap((m) => m.directions)
          .filter((d) => d.kind === 'octave-shift' && d.number != null)
          .map((d) => d.number!);
        const ottavaNumber = usedNumbers.length > 0 ? Math.max(...usedNumbers) + 1 : 1;
        // MusicXML 4.0: notes printed an octave higher (8va, 15ma) are an octave-shift "down" from
        // the sounding pitch data; 8vb and 15mb are "up". Size is 8 or 15.
        const ottavaUp = command.kind === '8va' || command.kind === '15ma';
        const ottavaSize = command.kind === '15ma' || command.kind === '15mb' ? 15 : 8;
        const ottavaPlacement = command.placement ?? (ottavaUp ? 'above' : 'below');
        const startAdded = ensureMeasure(nextDocument, command.startMeasureNumber, command.staffIndex, commandScope(command));
        const stopAdded = ensureMeasure(nextDocument, command.stopMeasureNumber, command.staffIndex, commandPartScope(command));
        if (startAdded) {
          replaceLineAt(nextDocument, startAdded, 'octave-shift', command);
          startAdded.measure.directions.push({
            id: `ottava:${ottavaNumber}:start:${command.startMeasureNumber}:${Date.now()}`,
            kind: 'octave-shift',
            value: `${ottavaUp ? 'down' : 'up'}:${ottavaSize}`,
            number: ottavaNumber,
            placement: ottavaPlacement,
            measureNumber: command.startMeasureNumber,
            staffIndex: command.staffIndex,
            timestampNum: command.startTimestampNum,
            timestampDen: command.startTimestampDen,
          });
        }
        if (stopAdded) {
          stopAdded.measure.directions.push({
            id: `ottava:${ottavaNumber}:stop:${command.stopMeasureNumber}:${Date.now()}`,
            kind: 'octave-shift',
            value: `stop:${ottavaSize}`,
            number: ottavaNumber,
            placement: ottavaPlacement,
            measureNumber: command.stopMeasureNumber,
            staffIndex: command.staffIndex,
            timestampNum: command.stopTimestampNum,
            timestampDen: command.stopTimestampDen,
          });
        }
        break;
      }
      case 'pasteContent': {
        const clipboardData = copyDocument(command.clipboardData);
        const aimed = findPartStaff(nextDocument, command.targetPartId, command.targetStaffIndex);
        if (!aimed || clipboardData.timeline.length === 0) break;
        // Notation and tablature of one instrument hold the same music: it goes into both, wherever the paste was aimed.
        const notation = aimed.part.staves.find((staff) => !isTabStaff(aimed.part, staff.staffIndex));
        const tabStaff = aimed.part.staves.find((staff) => isTabStaff(aimed.part, staff.staffIndex));
        const target = notation && tabStaff ? { ...aimed, staff: notation } : aimed;
        // Lanes keep their staff distance and input voice (multi-staff and multi-voice paste).
        const ownStaves = target.part.staves.filter((staff) => !notation || staff !== tabStaff);
        const laneMappings = resolveClipboardLaneMappings(nextDocument, { ...target.part, staves: ownStaves }, target.staff.staffIndex, clipboardData);
        const targetStaves = target.part.staves
          .filter((staff) => laneMappings.some((mapping) => mapping.targetStaffIndex === staff.staffIndex));
        if (targetStaves.length === 0) break;
        const staffForLane = (mapping: ClipboardLaneMapping) => (
          targetStaves.find((staff) => staff.staffIndex === mapping.targetStaffIndex) ?? target.staff
        );

        if (clipboardData.sourceDivisions) {
          let grid = clipboardData.sourceDivisions;
          for (const targetStaff of targetStaves) {
            for (const measure of targetStaff.measures) grid = lcm(grid, resolveMeasureTiming(targetStaff, measure).divisions);
          }
          if (!Number.isSafeInteger(grid) || grid > 1048576) { diagnostics.push({ level: 'warning', code: 'clipboard_command_rejected', message: 'Unsupported clipboard division grid.' }); break; }
          for (const targetStaff of targetStaves) {
            for (const measure of targetStaff.measures) setStaffDivisionsAtMeasure(targetStaff, measure.measureNumber, grid);
          }
          const factor = grid / clipboardData.sourceDivisions;
          clipboardData.durationDivisions *= factor;
          clipboardData.timeline.forEach(entry => { entry.absStart *= factor; entry.event.timestampNum *= factor; entry.event.timestampDen *= factor; entry.event.durationDivisions *= factor; });
          clipboardData.timedDirections.forEach(entry => { entry.absStart *= factor; });
        }
        // Copied music keeps its sound (F53): between parts that transpose differently the written
        // pitch moves by the difference, as in MuseScore, Dorico and Finale.
        if (clipboardData.sourceTranspose) {
          const source = clipboardData.sourceTranspose;
          const timeline = buildStaffTimeline(target.staff);
          const origin = buildTargetAbsoluteOffset(target.staff, command.targetOffset) ?? 0;
          const intervalAt = (absStart: number) => {
            const there = transpositionIn(target.part, getTimelineEntryForAbsoluteOffset(timeline, origin + absStart)?.measure);
            const interval = { chromatic: source.chromatic - there.chromatic, diatonic: source.diatonic - there.diatonic };
            if (!interval.chromatic) return interval;
            const bar = getTimelineEntryForAbsoluteOffset(timeline, origin + absStart)?.measure.measureNumber ?? command.targetOffset.measureNumber;
            return { ...interval, diatonic: interval.diatonic + respellingSteps(clipboardData.sourceKey ?? 0, interval, keyInBar(target.staff, bar)) };
          };
          const own = partTransposition(target.part);
          if (source.chromatic !== own.chromatic || source.diatonic !== own.diatonic || target.staff.measures.some((measure) => measure.transposition)) {
            clipboardData.timeline.forEach((entry) => {
              const { chromatic, diatonic } = intervalAt(entry.absStart);
              if (chromatic === 0 && diatonic === 0) return;
              if (entry.event.kind !== 'note' || entry.event.unpitched) return;
              entry.event.pitch = transposePitchByInterval(entry.event.pitch, diatonic, chromatic);
              entry.event.writtenAccidental = undefined;
              entry.event.accidentalCautionary = undefined;
              entry.event.accidentalEnclosure = undefined;
            });
            clipboardData.timedDirections.forEach(({ direction, absStart }) => {
              const { chromatic, diatonic } = intervalAt(absStart);
              if (direction.kind === 'harmony' && (chromatic !== 0 || diatonic !== 0)) direction.value = chordSymbol(direction.value, diatonic, chromatic);
            });
          }
        }
        if (tabStaff && !fingerClipboard(target.part, tabStaff.staffIndex, clipboardData, laneMappings, Boolean(notation))) {
          diagnostics.push({ level: 'warning', code: 'clipboard_command_rejected', message: 'The copied music cannot be played on the strings of this instrument.' }); break;
        }
        if (notation && tabStaff && !targetStaves.includes(tabStaff)) targetStaves.push(tabStaff);
        const targetAbsoluteOffset = buildTargetAbsoluteOffset(target.staff, command.targetOffset);
        if (targetAbsoluteOffset == null) break;

        // Behind the first note of a tuplet nothing can begin that is not part of it, as in MuseScore. Grace notes take no time.
        const takesTime = clipboardData.timeline.some(({ event }) => event.durationDivisions > 0 && !clipboardData.graceNotes?.some((grace) => grace.eventId === event.id));
        if (takesTime && laneMappings.some((mapping) => {
          const laneStaff = staffForLane(mapping);
          const at = buildTargetAbsoluteOffset(laneStaff, command.targetOffset) ?? targetAbsoluteOffset;
          const events = flattenVoiceEventsToAbsoluteTimeline(laneStaff, mapping.targetVoiceId, true);
          return nextDocument.tuplets.some((tuplet) => {
            const own = events.filter(({ event }) => tuplet.eventIds.includes(event.id));
            return own.some(({ absStart }) => absStart < at) && own.some(({ absStart, event }) => absStart + event.durationDivisions > at);
          });
        })) {
          diagnostics.push({ level: 'warning', code: 'clipboard_command_rejected', message: 'Nothing can be pasted in the middle of a tuplet. Go to its first note or behind it.' });
          break;
        }

        const initialTimeline = buildStaffTimeline(target.staff);
        const initialTotalDuration = initialTimeline.reduce((sum, entry) => sum + entry.durationDivisions, 0);
        const requiredTimelineEnd = command.mode === 'insert'
          ? initialTotalDuration + clipboardData.durationDivisions
          : Math.max(initialTotalDuration, targetAbsoluteOffset + clipboardData.durationDivisions);

        ensureStaffTimelineDuration(
          nextDocument,
          target.part.id,
          target.staff.staffIndex,
          requiredTimelineEnd,
        );

        // Every staff of a part shares the bar layout; each target staff gets its own offset.
        const targetAbsoluteOffsets = new Map(targetStaves.map((targetStaff) => [
          targetStaff,
          buildTargetAbsoluteOffset(targetStaff, command.targetOffset) ?? targetAbsoluteOffset,
        ] as const));

        if (command.mode === 'insert') {
          targetStaves.forEach((targetStaff) => {
            rewriteTimedDirectionsAfterAbsoluteInsert(
              targetStaff,
              null,
              targetAbsoluteOffsets.get(targetStaff)!,
              clipboardData.durationDivisions,
              0,
            );
          });
        }

        const pastedIdentityMap = new Map<string, ClipboardEventIdentity>();
        const deletedEventIds = new Set<string>();
        // Grace notes alone take no time: they go before the note that stands there.
        const graceIds = new Set((clipboardData.graceNotes ?? []).map((grace) => grace.eventId));
        const onlyGraces = clipboardData.timeline.every(({ event }) => graceIds.has(event.id));

        laneMappings.forEach((mapping) => {
          const laneStaff = staffForLane(mapping);
          const laneAbsoluteOffset = targetAbsoluteOffsets.get(laneStaff) ?? targetAbsoluteOffset;
          const currentEvents = flattenVoiceEventsToAbsoluteTimeline(laneStaff, mapping.targetVoiceId);
          const pastedLaneEvents = cloneClipboardLaneEvents(
            clipboardData.timeline,
            mapping,
            laneStaff.staffIndex,
            laneAbsoluteOffset,
            pastedIdentityMap,
            nextDocument.revision + 1,
          );
          if (pastedLaneEvents.length === 0) return;
          const timeline = buildStaffTimeline(laneStaff);
          // On the beats it was copied from, the music is written as it was: tied notes stay the values somebody chose.
          const onItsOwnBeats = clipboardData.timeline.every(({ absStart, event }) => {
            const bar = getTimelineEntryForAbsoluteOffset(timeline, laneAbsoluteOffset + absStart);
            const offset = bar ? laneAbsoluteOffset + absStart - bar.startOffset : -1;
            return bar !== null && offset / bar.divisions === (event.timestampNum * 4) / Math.max(event.timestampDen, 1) && offset + event.durationDivisions <= bar.durationDivisions;
          });
          for (const tuplet of clipboardData.tuplets ?? []) {
            const mapped = tuplet.eventIds.map(id => pastedIdentityMap.get(id)?.selectionEventId);
            if (!mapped.every((id): id is string => Boolean(id))) continue;
            const entries = pastedLaneEvents.filter(entry => mapped.includes(entry.event.id));
            if (!entries.length) continue;
            const destinations = new Set(entries.map(entry => getTimelineEntryForAbsoluteOffset(timeline, entry.absStart)?.measure.id));
            if (destinations.size > 1 || entries.some(entry => { const m = getTimelineEntryForAbsoluteOffset(timeline, entry.absStart)!; return entry.absStart + entry.event.durationDivisions > m.startOffset + m.durationDivisions; })) {
              diagnostics.push({ level: 'warning', code: 'clipboard_command_rejected', message: 'Pasted tuplets must fit completely inside one bar.' }); return;
            }
            const number = Math.max(0, ...nextDocument.tuplets.map(t => t.number)) + 1;
            nextDocument.tuplets.push({ ...copyDocument(tuplet), id: `paste-tuplet:${number}:${mapped[0]}`, number, eventIds: mapped });
          }
          for (const grace of clipboardData.graceNotes ?? []) {
            const eventId = pastedIdentityMap.get(grace.eventId)?.selectionEventId;
            if (eventId && pastedLaneEvents.some(entry => entry.event.id === eventId)) nextDocument.graceNotes.push({ ...grace, id: `grace:${eventId}`, eventId });
          }


          const transformed = command.mode === 'insert'
            ? {
              events: transformAbsoluteInsertTimelineEvents(
                currentEvents,
                laneAbsoluteOffset,
                clipboardData.durationDivisions,
                0,
              ),
              deletedEventIds: new Set<string>(),
            }
            : onlyGraces
              ? { events: currentEvents, deletedEventIds: new Set<string>() }
              : overwriteAbsoluteTimelineEvents(
                currentEvents,
                laneAbsoluteOffset,
                laneAbsoluteOffset + clipboardData.durationDivisions,
              );

          rewriteVoiceFromAbsoluteTimeline(
            laneStaff,
            mapping.targetVoiceId,
            sortAbsoluteVoiceEvents(onlyGraces ? [...pastedLaneEvents, ...transformed.events] : [
              ...transformed.events,
              ...pastedLaneEvents,
            ]),
          );
          transformed.deletedEventIds.forEach((eventId) => deletedEventIds.add(eventId));

          const refreshedTimeline = buildStaffTimeline(laneStaff);
          const refreshedEvents = flattenVoiceEventsToAbsoluteTimeline(laneStaff, mapping.targetVoiceId, true);
          const lastAbsoluteEnd = refreshedEvents.reduce(
            (max, entry) => Math.max(max, entry.absStart + entry.event.durationDivisions),
            laneAbsoluteOffset + clipboardData.durationDivisions,
          );
          const firstMeasureNumber = getTimelineEntryForAbsoluteOffset(refreshedTimeline, laneAbsoluteOffset)?.measure.measureNumber
            ?? command.targetOffset.measureNumber;
          const lastMeasureNumber = getTimelineEntryForAbsoluteOffset(
            refreshedTimeline,
            Math.max(laneAbsoluteOffset, lastAbsoluteEnd - 1),
          )?.measure.measureNumber ?? firstMeasureNumber;

          const normalizeResult = normalizeVoiceTimelineAcrossMeasures(nextDocument, laneStaff, mapping.targetVoiceId, {
            startMeasureNumber: firstMeasureNumber,
            endMeasureNumber: lastMeasureNumber,
          });

          fillVoiceTimelineGaps(laneStaff, mapping.targetVoiceId, {
            startMeasureNumber: firstMeasureNumber,
            endMeasureNumber: lastMeasureNumber,
          });

          const laneEventIds = clipboardData.timeline
            .filter((entry) => (
              entry.sourceStaffIndex === mapping.sourceStaffIndex
              && entry.sourceVoiceId === mapping.sourceVoiceId
            ))
            .map((entry) => entry.event.id);

          laneEventIds.forEach((eventId) => {
            const identity = pastedIdentityMap.get(eventId);
            if (!identity) return;
            const fragments = normalizeResult.fragmentIdMap.get(identity.selectionEventId);
            if (fragments) {
              identity.selectionEventId = fragments.firstFragmentId;
              identity.slurStartEventId = fragments.firstFragmentId;
              identity.slurStopEventId = fragments.lastFragmentId;
            }
          });

          const collapseRemap = onItsOwnBeats ? {} : collapseTiedFragmentsAcrossMeasures(nextDocument, laneStaff, mapping.targetVoiceId, {}, {
            startAbs: laneAbsoluteOffset,
            endAbs: laneAbsoluteOffset + clipboardData.durationDivisions,
          });
          laneEventIds.forEach((eventId) => {
            const identity = pastedIdentityMap.get(eventId);
            if (!identity) return;
            identity.selectionEventId = followSelectionRemap(collapseRemap, identity.selectionEventId);
            identity.slurStartEventId = followSelectionRemap(collapseRemap, identity.slurStartEventId);
            identity.slurStopEventId = followSelectionRemap(collapseRemap, identity.slurStopEventId);
          });

          // Pasted over what stands there, the music around it is not touched: its rests keep the values somebody chose.
          const pasteEnd = laneAbsoluteOffset + clipboardData.durationDivisions;
          const around = command.mode === 'insert' ? [] : currentEvents
            .filter(({ event, absStart }) => event.kind === 'rest' && (absStart + event.durationDivisions <= laneAbsoluteOffset || absStart >= pasteEnd)).map(({ event }) => event.id);
          const targetTime = resolveMeasureTiming(laneStaff, laneStaff.measures.find((measure) => measure.measureNumber === firstMeasureNumber)!).timeSignature;
          const sameMeter = clipboardData.sourceTime?.beats === targetTime?.beats && clipboardData.sourceTime?.beatType === targetTime?.beatType;
          if (onItsOwnBeats && sameMeter) for (const { event } of pastedLaneEvents) if (event.kind === 'rest') copiedRestIds.add(event.id);
          respellRestRunsForMeter(nextDocument, laneStaff, mapping.targetVoiceId, firstMeasureNumber, lastMeasureNumber, [...around, ...copiedRestIds]);
        });

        settleCrossedLanes(target.part);
        removeDeletedEventReferences(nextDocument, deletedEventIds);
        pasteClipboardMarks(nextDocument, clipboardData.marks, pastedIdentityMap);
        // Directions follow their staff the same way the lanes do (clamped to the last staff);
        // one without a matching staff stays on the staff the paste was aimed at.
        const firstSourceStaffIndex = Math.min(...clipboardData.lanes.map((lane) => lane.sourceStaffIndex));
        const lastTargetStaffIndex = Math.max(...ownStaves.map((staff) => staff.staffIndex));
        const directionsByStaff = new Map<typeof target.staff, ClipboardTimedDirection[]>();
        clipboardData.timedDirections.forEach((entry) => {
          const directionStaffIndex = Math.min(
            lastTargetStaffIndex,
            target.staff.staffIndex + (entry.sourceStaffIndex - firstSourceStaffIndex),
          );
          const directionStaff = target.part.staves.find((staff) => staff.staffIndex === directionStaffIndex) ?? target.staff;
          directionsByStaff.set(directionStaff, [...(directionsByStaff.get(directionStaff) ?? []), entry]);
        });
        directionsByStaff.forEach((directions, directionStaff) => {
          pasteClipboardTimedDirections(
            nextDocument,
            directionStaff,
            buildTargetAbsoluteOffset(directionStaff, command.targetOffset) ?? targetAbsoluteOffset,
            directions,
            command.mode === 'overwrite' ? clipboardData.durationDivisions : 0,
          );
        });
        pasteClipboardSlurs(nextDocument, clipboardData.noteSpanners, pastedIdentityMap);

        const knownEventIds = buildDocumentEventIdSet(nextDocument);
        pastedIdentityMap.forEach((identity, sourceEventId) => {
          if (knownEventIds.has(identity.selectionEventId)) {
            commandSelectionRemap[sourceEventId] = identity.selectionEventId;
          }
        });
        break;
      }
      case 'insertNote':
      case 'insertNoteAt':
      case 'insertRest':
      case 'insertRestAt': {
        const found = ensureVoice(nextDocument, command.measureNumber, command.staffIndex, command.voiceId, command);
        if (!found) break;
        ensureStaffDivisionsForDuration(found.staff, found.measure.measureNumber, command.durationType, command.isDotted);
        const timing = resolveMeasureTiming(found.staff, found.measure);
        const isAbsoluteInsert = command.type === 'insertNoteAt' || command.type === 'insertRestAt';
        if (isAbsoluteInsert && found.voice.voiceId === 1 && found.voice.events.length === 0) {
          found.voice.events = buildRestEventsForSpan(
            found.measure,
            timing.divisions,
            found.staff.staffIndex,
            command.voiceId,
            0,
            timing.durationDivisions,
            requestedDurationDivisions(command.durationType, command.isDotted, timing.divisions),
            timing.timeSignature,
          );
        }
        const targetTimestampNum = isAbsoluteInsert ? command.timestampNum : command.afterTimestampNum;
        const targetTimestampDen = isAbsoluteInsert ? command.timestampDen : command.afterTimestampDen;
        const anchorIndex = isAbsoluteInsert ? -1 : findEventIndex(found.voice, targetTimestampNum, targetTimestampDen);
        const anchor = anchorIndex >= 0 ? found.voice.events[anchorIndex] : null;
        const requestedDuration = requestedDurationDivisions(command.durationType, command.isDotted, timing.divisions);
        const requestedAbsoluteOffset = timestampToDivisionsOffset(
          timing.divisions,
          targetTimestampNum,
          targetTimestampDen,
        );
        const splitDottedRestFragments = requestedAbsoluteOffset > timing.durationDivisions;
        const rawAbsoluteOffset = Math.min(requestedAbsoluteOffset, timing.durationDivisions);
        const insertionOffset = isAbsoluteInsert
          ? requestedAbsoluteOffset > timing.durationDivisions
            ? clampInsertionOffsetToMeasure(requestedAbsoluteOffset, timing.durationDivisions, requestedDuration)
            : rawAbsoluteOffset
          : anchor ? anchor.timestampNum + anchor.durationDivisions : rawAbsoluteOffset;
        // A note whose written value is that of the tuplet rest at its place goes into that unit.
        const unit = command.type === 'insertNoteAt' && !command.asChord && !command.guitar
          ? found.voice.events.find((event) => (
              event.kind === 'rest'
              && event.timestampNum === insertionOffset
              && event.durationType === command.durationType
              && Boolean(event.isDotted) === Boolean(command.isDotted)
              && (event.dotCount ?? 0) < 2
              && nextDocument.tuplets.some((tuplet) => tuplet.eventIds.includes(event.id))
            ))
          : undefined;
        if (unit && !findPairedStaffVoice(found.part, command.staffIndex, command.measureNumber, command.voiceId)) {
          const note = buildInsertedEvent(found.measure, command, unit.timestampNum, timing.divisions, timing.durationDivisions);
          found.voice.events[found.voice.events.indexOf(unit)] = { ...note, id: unit.id, timestampDen: unit.timestampDen, durationDivisions: unit.durationDivisions };
          break;
        }
        // A plain value must not cut a tuplet and leave orphaned units. Inserting at the first unit
        // moves the tuplet on as a whole; an insert that starts inside a tuplet, or that would be
        // written into rest units of one, is rejected as a whole. The editor clears the tuplet first
        // where the entry may do so (replaceWithRest).
        if (isAbsoluteInsert && !(command.type === 'insertNoteAt' && command.asChord)) {
          const insertEnd = insertionOffset + requestedDuration;
          const cutsTuplet = nextDocument.tuplets.some((tuplet) => {
            const units = found.voice.events.filter((event) => tuplet.eventIds.includes(event.id));
            if (!units.length) return false;
            const first = Math.min(...units.map((event) => event.timestampNum));
            const last = Math.max(...units.map((event) => event.timestampNum + event.durationDivisions));
            if (insertionOffset > first && insertionOffset < last) return true;
            return units.some((event) => (
              event.kind === 'rest'
              && event.timestampNum < insertEnd
              && event.timestampNum + event.durationDivisions > insertionOffset
            ));
          });
          if (cutsTuplet) {
            diagnostics.push({ level: 'warning', code: 'tuplet_command_rejected', message: 'This note would cut into a tuplet. Enter the tuplet\'s own note value on one of its notes, or remove the tuplet first.' });
            break;
          }
        }
        const spanningRestIndex = isAbsoluteInsert
          ? found.voice.events.findIndex((event) => (
              !event.isChord
              && event.kind === 'rest'
              && event.timestampNum <= insertionOffset
              && event.timestampNum + event.durationDivisions >= insertionOffset + requestedDuration
            ))
          : -1;
        const spanningRest = spanningRestIndex >= 0 ? found.voice.events[spanningRestIndex] ?? null : null;

        // Voices 2 to 4 may have nothing at all in a bar or in a part of it. An entry there writes over silence:
        // the music this voice has further on stays where it is.
        const intoSilence = isAbsoluteInsert && command.voiceId > 1 && !splitDottedRestFragments
          && insertionOffset + requestedDuration <= timing.durationDivisions
          && !found.voice.events.some((event) => event.timestampNum < insertionOffset + requestedDuration && event.timestampNum + event.durationDivisions > insertionOffset);
        if (intoSilence && !spanningRest && !(command.type === 'insertNoteAt' && command.asChord)) {
          found.voice.events.push(buildInsertedEvent(found.measure, command, insertionOffset, timing.divisions, timing.durationDivisions));
          fillVoiceTimelineGaps(found.staff, command.voiceId, { startMeasureNumber: found.measure.measureNumber, endMeasureNumber: found.measure.measureNumber });
          break;
        }

        if (isAbsoluteInsert && !spanningRest && !(command.type === 'insertNoteAt' && command.asChord)) {
          const staffTimeline = buildStaffTimeline(found.staff);
          const currentMeasureTimeline = getTimelineEntryForMeasure(staffTimeline, found.measure.measureNumber);
          if (!currentMeasureTimeline) break;

          const insertionAbsoluteOffset = currentMeasureTimeline.startOffset + insertionOffset;
          const flattenedVoiceEvents = flattenVoiceEventsToAbsoluteTimeline(found.staff, command.voiceId);
          const overflowEstimateEvents = dropRestOnlyTimelineForOverflowEstimate(found.staff, flattenedVoiceEvents);
          const absorbedRestDivisions = computeContiguousRestAbsorption(
            flattenedVoiceEvents,
            insertionAbsoluteOffset,
            requestedDuration,
          );
          const requiredTimelineEnd = estimateAbsoluteInsertTimelineEnd(
            overflowEstimateEvents,
            insertionAbsoluteOffset,
            requestedDuration,
            absorbedRestDivisions,
          );
          const preserveOverflow = command.type === 'insertNoteAt' && command.preserveOverflow !== false;
          const currentMeasureEnd = currentMeasureTimeline.startOffset + currentMeasureTimeline.durationDivisions;
          // Rests that take the whole value move nothing: the music of later bars has no say then.
          const reachesTo = absorbedRestDivisions >= requestedDuration ? insertionAbsoluteOffset + requestedDuration : requiredTimelineEnd;
          if (!preserveOverflow && reachesTo > currentMeasureEnd) {
            break;
          }

          ensureStaffTimelineDuration(
            nextDocument,
            found.part.id,
            found.staff.staffIndex,
            requiredTimelineEnd,
          );
          rewriteTimedDirectionsAfterAbsoluteInsert(
            found.staff,
            found.voice.voiceId,
            insertionAbsoluteOffset,
            requestedDuration,
            absorbedRestDivisions,
          );

          const transformedVoiceEvents = transformAbsoluteInsertTimelineEvents(
            flattenedVoiceEvents,
            insertionAbsoluteOffset,
            requestedDuration,
            absorbedRestDivisions,
            { splitDottedRestFragments },
          );
          const insertedFragments = buildInsertedOverflowFragments(
            found.staff,
            command,
            insertionAbsoluteOffset,
            requestedDuration,
            eventIdsOfDocument(nextDocument, transformedVoiceEvents.map((entry) => entry.event.id)),
          );

          rewriteVoiceFromAbsoluteTimeline(
            found.staff,
            command.voiceId,
            [...transformedVoiceEvents, ...insertedFragments],
          );
          const affectedTimeline = buildStaffTimeline(found.staff);
          const lastAffectedMeasure = getTimelineEntryForAbsoluteOffset(
            affectedTimeline,
            Math.max(requiredTimelineEnd - 1, insertionAbsoluteOffset),
          )?.measure.measureNumber ?? found.measure.measureNumber;
          normalizeVoiceTimelineAcrossMeasures(nextDocument, found.staff, command.voiceId, {
            startMeasureNumber: found.measure.measureNumber,
            endMeasureNumber: lastAffectedMeasure,
          });
          fillVoiceTimelineGaps(found.staff, command.voiceId, {
            startMeasureNumber: found.measure.measureNumber,
            endMeasureNumber: lastAffectedMeasure,
          });
          // Rests that moved with the music stand elsewhere in the beat now.
          if (preserveOverflow && requestedDuration > absorbedRestDivisions) {
            const before = flattenedVoiceEvents.filter((entry) => entry.event.kind === 'rest' && entry.absStart + entry.event.durationDivisions <= insertionAbsoluteOffset);
            respellRestRunsForMeter(nextDocument, found.staff, command.voiceId, found.measure.measureNumber, lastAffectedMeasure, before.filter(({ event }) => isRestBesideBeats(event, timing)).map(({ event }) => event.id));
          }
          break;
        }

        // A rest beside the beat that this entry does not touch keeps the value somebody gave it.
        const restsBefore = new Map(found.voice.events.flatMap((event) => (isRestBesideBeats(event, timing) ? [[event.id, [event.timestampNum, event.durationDivisions]] as const] : [])));
        const inserted = buildInsertedEvent(found.measure, command, insertionOffset, timing.divisions, timing.durationDivisions);
        if (inserted.isChord) joinChord(nextDocument, found.voice, inserted);
        const pairedGuitarStaff = inserted.kind === 'note' && inserted.guitar
          ? findPairedStaffVoice(
            found.part,
            found.staff.staffIndex,
            command.measureNumber,
            command.voiceId,
          )
          : null;
        if (
          inserted.kind === 'note'
          && inserted.guitar
          && !isTabStaff(found.part, found.staff.staffIndex)
          && pairedGuitarStaff?.isTab
        ) {
          // The TAB controls always produce sounding pitches. In a blank
          // notation+TAB score the clickable rest belongs to the notation
          // staff, so convert that source event to conventional guitar
          // notation before mirroring its sounding pitch to TAB.
          inserted.pitch = tabToNotationPitch(found.part, inserted.pitch);
          inserted.guitar = undefined;
        }

        if (spanningRest && !(command.type === 'insertNoteAt' && command.asChord)) {
          found.voice.events.splice(spanningRestIndex, 1);
          const leadingDuration = insertionOffset - spanningRest.timestampNum;
          const trailingOffset = insertionOffset + inserted.durationDivisions;
          const trailingDuration = (spanningRest.timestampNum + spanningRest.durationDivisions) - trailingOffset;

          if (leadingDuration > 0) {
            found.voice.events.push(...buildRestEventsForSpan(
              found.measure,
              timing.divisions,
              command.staffIndex,
              command.voiceId,
              spanningRest.timestampNum,
              leadingDuration,
              inserted.durationDivisions,
              timing.timeSignature,
            ));
          }
          found.voice.events.push(inserted);
          if (trailingDuration > 0) {
            found.voice.events.push(...buildRestEventsForSpan(
              found.measure,
              timing.divisions,
              command.staffIndex,
              command.voiceId,
              trailingOffset,
              trailingDuration,
              inserted.durationDivisions,
              timing.timeSignature,
            ));
          }
        } else if (!(command.type === 'insertNoteAt' && command.asChord)) {
          shiftEventsAfter(found.voice, insertionOffset, inserted.durationDivisions);
          found.voice.events.push(inserted);
        } else {
          found.voice.events.push(inserted);
        }
        if ((command.type === 'insertNoteAt' || command.type === 'insertNote') && inserted.kind === 'note') {
          mirrorGuitarInsertionToPairedStaff({
            part: found.part,
            sourceStaffIndex: found.staff.staffIndex,
            command,
            sourceInserted: inserted,
          });
        }
        const preserveOverflow = command.type === 'insertNoteAt' && Boolean(command.preserveOverflow);
        if (!isAbsoluteInsert || !preserveOverflow) {
          constrainVoiceToMeasure(found.voice, timing.durationDivisions, timing.divisions);
        }
        found.voice.events = (
          splitDottedRestFragments
            ? found.voice.events
            : coalesceAdjacentRestsInMeasure(
              found.measure,
              timing.divisions,
              found.staff.staffIndex,
              command.voiceId,
              found.voice.events,
              new Set([...buildTupletEventIdSet(nextDocument), ...found.voice.events.filter((event) => (
                event.timestampNum === restsBefore.get(event.id)?.[0] && event.durationDivisions === restsBefore.get(event.id)?.[1]
              )).map((event) => event.id)]),
              timing.timeSignature,
            )
        ).sort((a, b) => a.timestampNum - b.timestampNum);
        if (!isAbsoluteInsert) {
          fillVoiceTimelineGaps(found.staff, command.voiceId, {
            startMeasureNumber: found.measure.measureNumber,
            endMeasureNumber: found.measure.measureNumber,
          });
        }
        break;
      }
      case 'addFermata': {
        const found = findVoice(nextDocument, command.measureNumber, command.staffIndex, command.voiceId, commandScope(command));
        const event = found?.voice.events[findMarkedEventIndex(found.voice, command)];
        if (event) {
          nextDocument.fermataEventIds.add(event.id);
          if (command.placement === 'above' || command.placement === 'below') {
            setEventArticulationPlacement(event, 'fermata', command.placement);
          }
        }
        break;
      }
      case 'removeFermata': {
        const found = findVoice(nextDocument, command.measureNumber, command.staffIndex, command.voiceId, commandScope(command));
        const event = found?.voice.events[findMarkedEventIndex(found.voice, command)];
        if (event) {
          nextDocument.fermataEventIds.delete(event.id);
          clearEventArticulationPlacement(event, 'fermata');
        }
        break;
      }
      case 'setBeam':
        // After the beats that this batch changed have got their groups.
        break;
      case 'toggleNoteMark': {
        const found = findVoice(nextDocument, command.measureNumber, command.staffIndex, command.voiceId, commandScope(command));
        const event = markedNote(found?.voice, command);
        if (found && event?.kind === 'note' && (command.mark === 'trill-line' || SCALE_ORNAMENTS.includes(command.mark))) {
          const lane = found.staff.measures.flatMap((measure) => measure.voices.filter((voice) => voice.voiceId === command.voiceId).flatMap((voice) => voice.events)).filter((entry) => entry.kind === 'note' && (entry.durationDivisions > 0 || entry === event));
          if (command.mark === 'trill-line') {
            const { until } = command;
            const last = until && lane.find((entry) => entry.measureNumber === until.measureNumber && Math.abs(entry.timestampNum / entry.timestampDen - until.timestampNum / until.timestampDen) < 1e-9);
            toggleTrillLine(lane, event, last && lane.indexOf(last) > lane.indexOf(event) ? last : event);
            break;
          }
          // Without its sign, or under another one, the line goes too, at both of its ends.
          if ((event.preservedXml?.notationChildren ?? []).some((fragment) => /<trill-mark[\s/>]/.test(fragment))) removeTrillLine(lane, event);
        }
        if (found && event?.kind === 'note') toggleNoteMark(nextDocument, found.voice, event, command.mark, findNextNoteEvent(nextDocument, command, commandScope(command).corePartId));
        break;
      }
      case 'addTremolo': {
        const found = findVoice(nextDocument, command.measureNumber, command.staffIndex, command.voiceId, commandScope(command));
        const event = found?.voice.events[findMarkedEventIndex(found.voice, command)];
        if (event) {
          nextDocument.tremolos = nextDocument.tremolos.filter((t) => t.eventId !== event!.id);
          nextDocument.tremolos.push({
            id: `tremolo:${event.id}`,
            eventId: event.id,
            lines: command.lines,
            type: command.tremoloType,
          });
        }
        break;
      }
      case 'addGlissando': {
        const startFound = findVoice(nextDocument, command.start.measureNumber, command.start.staffIndex, command.start.voiceId, commandScope(command.start));
        const startEvent = startFound?.voice.events[findMarkedEventIndex(startFound.voice, command.start)];
        const stopFound = findVoice(nextDocument, command.stop.measureNumber, command.stop.staffIndex, command.stop.voiceId, commandScope(command.stop));
        const stopEvent = stopFound?.voice.events[findMarkedEventIndex(stopFound.voice, command.stop)];
        if (startEvent && stopEvent) {
          const nextNumber = (nextDocument.glissandos.reduce((max, g) => Math.max(max, g.number), 0)) + 1;
          nextDocument.glissandos.push({
            id: `gliss:${startEvent.id}:${stopEvent.id}`,
            number: nextNumber,
            startEventId: startEvent.id,
            stopEventId: stopEvent.id,
            lineType: command.lineType,
            text: command.text,
          });
        }
        break;
      }
      case 'addArpeggio': {
        const found = findVoice(nextDocument, command.measureNumber, command.staffIndex, command.voiceId, commandScope(command));
        const event = found?.voice.events[findMarkedEventIndex(found.voice, command)];
        if (event) {
          nextDocument.arpeggios = nextDocument.arpeggios.filter((a) => a.eventId !== event!.id);
          nextDocument.arpeggios.push({
            id: `arpeggio:${event.id}`,
            eventId: event.id,
            direction: command.direction,
            nonArpeggiate: command.nonArpeggiate,
          });
        }
        break;
      }
      case 'addSegno': {
        const part = nextDocument.score.parts[0];
        const staff = part?.staves.find((s) => s.staffIndex === (command.staffIndex ?? 1));
        const measure = staff?.measures.find((m) => m.measureNumber === command.measureNumber);
        if (measure) {
          measure.directions = measure.directions.filter((d) => d.kind !== 'segno');
          measure.directions.push({
            id: `segno:${command.measureNumber}`,
            kind: 'segno',
            placement: command.placement,
            measureNumber: command.measureNumber,
            staffIndex: command.staffIndex,
          });
        }
        break;
      }
      case 'addCoda': {
        const part = nextDocument.score.parts[0];
        const staff = part?.staves.find((s) => s.staffIndex === (command.staffIndex ?? 1));
        const measure = staff?.measures.find((m) => m.measureNumber === command.measureNumber);
        if (measure) {
          measure.directions = measure.directions.filter((d) => d.kind !== 'coda');
          measure.directions.push({
            id: `coda:${command.measureNumber}`,
            kind: 'coda',
            placement: command.placement,
            measureNumber: command.measureNumber,
            staffIndex: command.staffIndex,
          });
        }
        break;
      }
      case 'addDacapo': {
        const part = nextDocument.score.parts[0];
        const staff = part?.staves.find((s) => s.staffIndex === (command.staffIndex ?? 1));
        const measure = staff?.measures.find((m) => m.measureNumber === command.measureNumber);
        if (measure) {
          measure.directions = measure.directions.filter((d) => d.kind !== 'words' || !/^D\.?\s?[CS]\b/i.test(d.value ?? ''));
          measure.directions.push({
            id: `dacapo:${command.measureNumber}`,
            kind: 'words',
            value: `D.C.${command.al ? ` al ${command.al === 'coda' ? 'Coda' : 'Fine'}` : ''}`,
            measureNumber: command.measureNumber,
            staffIndex: command.staffIndex,
            ...lastOnsetOf(measure),
          });
        }
        break;
      }
      case 'addDalsegno': {
        const part = nextDocument.score.parts[0];
        const staff = part?.staves.find((s) => s.staffIndex === (command.staffIndex ?? 1));
        const measure = staff?.measures.find((m) => m.measureNumber === command.measureNumber);
        if (measure) {
          measure.directions = measure.directions.filter((d) => d.kind !== 'words' || !/^D\.?\s?[CS]\b/i.test(d.value ?? ''));
          measure.directions.push({
            id: `dalsegno:${command.measureNumber}`,
            kind: 'words',
            value: `D.S.${command.al ? ` al ${command.al === 'coda' ? 'Coda' : 'Fine'}` : ''}`,
            measureNumber: command.measureNumber,
            staffIndex: command.staffIndex,
            ...lastOnsetOf(measure),
          });
        }
        break;
      }
      case 'addFine': {
        const part = nextDocument.score.parts[0];
        const staff = part?.staves.find((s) => s.staffIndex === (command.staffIndex ?? 1));
        const measure = staff?.measures.find((m) => m.measureNumber === command.measureNumber);
        if (measure) {
          measure.directions = measure.directions.filter((d) => d.kind !== 'words' || d.value !== 'Fine');
          measure.directions.push({
            id: `fine:${command.measureNumber}`,
            kind: 'words',
            value: 'Fine',
            measureNumber: command.measureNumber,
            staffIndex: command.staffIndex,
            ...lastOnsetOf(measure),
          });
        }
        break;
      }
      case 'addToCoda': {
        const part = nextDocument.score.parts[0];
        const staff = part?.staves.find((s) => s.staffIndex === (command.staffIndex ?? 1));
        const measure = staff?.measures.find((m) => m.measureNumber === command.measureNumber);
        if (measure) {
          measure.directions = measure.directions.filter((d) => d.kind !== 'words' || d.value !== 'To Coda');
          measure.directions.push({
            id: `tocoda:${command.measureNumber}`,
            kind: 'words',
            value: 'To Coda',
            measureNumber: command.measureNumber,
            staffIndex: command.staffIndex,
            ...lastOnsetOf(measure),
          });
        }
        break;
      }
      case 'setMeasureRepeat': {
        const end = Math.max(command.endMeasureNumber ?? 0, command.measureNumber + Math.max(command.repeatCount, 1) - 1);
        const deletedEventIds = new Set<string>();
        let refused = false;
        for (const part of nextDocument.score.parts) {
          if (!commandTargetsPart(part, command.corePartId)) continue;
          for (const staff of part.staves) {
            // Notes and tablature of one instrument hold the same music.
            const isAimed = command.staffIndex == null || staff.staffIndex === command.staffIndex
              || isTabStaff(part, staff.staffIndex) !== isTabStaff(part, command.staffIndex);
            if (!isAimed) continue;
            const start = staff.measures.findIndex((measure) => measure.measureNumber === command.measureNumber);
            const bars = start < 0 ? [] : staff.measures.slice(start).filter((measure) => measure.measureNumber <= end);
            if (bars.length === 0) continue;
            if (command.repeatCount > 0 && (start < command.repeatCount || bars.length % command.repeatCount !== 0)) { refused = true; continue; }
            for (const measure of bars) {
              measure.measureRepeat = command.repeatCount || undefined;
              if (!command.repeatCount) continue;
              const timing = resolveMeasureTiming(staff, measure);
              const voice = measure.voices[0] ?? { id: `${measure.id}:voice:1`, voiceId: 1, events: [] };
              measure.voices.forEach((entry) => entry.events.forEach((event) => deletedEventIds.add(event.id)));
              voice.events = buildRestEventsForSpan(measure, timing.divisions, staff.staffIndex, voice.voiceId, 0, timing.durationDivisions, timing.durationDivisions, timing.timeSignature);
              measure.voices = [voice];
            }
          }
        }
        if (refused) diagnostics.push({ level: 'warning', code: 'measure_repeat_rejected', message: `This sign needs whole groups of ${command.repeatCount} bars, and as many bars before it.` });
        removeDeletedEventReferences(nextDocument, deletedEventIds);
        break;
      }
      case 'addTempoText': {
        const part = nextDocument.score.parts[0];
        const staff = part?.staves.find((s) => s.staffIndex === (command.staffIndex ?? 1));
        const measure = staff?.measures.find((m) => m.measureNumber === command.measureNumber);
        if (measure) {
          const at = { timestampNum: command.timestampNum ?? 0, timestampDen: command.timestampDen ?? Math.max((measure.attributes[0]?.divisions ?? 1) * 4, 1) };
          // A new tempo mark replaces the one at this place (a batch can hold both: the staff of a
          // direction written a moment ago is still unset).
          measure.directions = measure.directions.filter((d) => (
            d.kind !== 'metronome' || (d.staffIndex ?? 1) !== (command.staffIndex ?? 1)
            || !timestampsEqual(d.timestampNum ?? 0, d.timestampDen ?? 1, at.timestampNum, at.timestampDen)
          ));
          if (command.bpm != null || command.equals) {
            for (const other of nextDocument.score.parts) for (const staff of other.staves) for (const bar of staff.measures) {
              if (bar.measureNumber === command.measureNumber) {
                bar.directions = bar.directions.filter((d) => !isSilentTempo(d) || !timestampsEqual(d.timestampNum ?? 0, d.timestampDen ?? 1, at.timestampNum, at.timestampDen));
              }
            }
          }
          if (command.equals) {
            const place = { id: `tempo:${command.measureNumber}${at.timestampNum ? `:${at.timestampNum}/${at.timestampDen}` : ''}`, measureNumber: command.measureNumber, staffIndex: command.staffIndex, ...(at.timestampNum ? at : {}) };
            measure.directions.push(metricModulation(command.equals[0], command.equals[1], tempoBefore(nextDocument, command.measureNumber, at.timestampNum / at.timestampDen), command.text.replace(/(?:^|\s)\S+\s*=\s*\S+\s*$/u, '').trim(), place));
            break;
          }
          const dir: any = {
            id: `tempo:${command.measureNumber}${at.timestampNum ? `:${at.timestampNum}/${at.timestampDen}` : ''}`,
            kind: 'metronome',
            value: String(command.bpm ?? 120),
            placement: 'above',
            measureNumber: command.measureNumber,
            staffIndex: command.staffIndex,
            ...(at.timestampNum ? at : {}),
            ...(command.beatUnit && command.beatUnit !== 'quarter' ? { beatUnit: command.beatUnit } : {}),
            ...(command.beatUnitDots ? { beatUnitDots: command.beatUnitDots } : {}),
          };
          if (command.bpm == null && command.text) {
            dir.kind = 'words';
            dir.value = command.text;
            dir.forSystem = true;
            // A tempo is set in bold whatever its words are; the engraver knows only some of them.
            const words = command.text.replace(/&/g, '&amp;').replace(/</g, '&lt;');
            dir.source = {
              xml: `<direction placement="above" system="only-top"><direction-type><words font-weight="bold">${words}</words></direction-type><staff>${command.staffIndex ?? 1}</staff></direction>`,
              says: describeDirection(dir),
            };
          }
          // "Allegro ♩ = 120" is a word and a number: the word stays with the metronome mark (F52:
          // only the number was stored).
          const tempoWords = command.bpm != null ? (command.text ?? '').replace(/\s*(?:(?:♩|♪|𝅝|𝅗𝅥|𝅘𝅥𝅯|\b[whqes])\.{0,2})?\s*=\s*\d+\s*$/u, '').trim() : '';
          if (tempoWords) dir.text = tempoWords;
          measure.directions.push(dir);
        }
        break;
      }
      case 'setSwing': {
        // Even eighths are what a score has without a word about it.
        if (Math.abs(command.ratio - 0.5) < 0.001) { delete nextDocument.swingRatio; delete nextDocument.swingUnit; }
        else nextDocument.swingRatio = command.ratio;
        break;
      }
      case 'setInstrumentChange': {
        for (const part of nextDocument.score.parts) {
          if (command.partId && part.sourcePartId !== command.partId) continue;
          const staff = part.staves.find((s) => s.staffIndex === 1);
          const measure = staff?.measures.find((m) => m.measureNumber === command.measureNumber);
          if (measure) {
            measure.directions = measure.directions.filter((d) => d.kind !== 'words' || !d.value?.startsWith('Instrument:'));
            measure.directions.push({
              id: `instrument:${command.measureNumber}`,
              kind: 'words',
              value: `Instrument: ${command.instrumentName}`,
              measureNumber: command.measureNumber,
            });
          }
        }
        break;
      }
      case 'setCueNote': {
        const found = findVoice(nextDocument, command.measureNumber, command.staffIndex, command.voiceId, commandScope(command));
        const chord = found ? findSimultaneousEventIndices(found.voice, command.timestampNum, command.timestampDen).map((index) => found.voice.events[index]!) : [];
        const event = chord[0];
        // A cue note keeps its value and duration; MusicXML marks it with <cue/> before the pitch,
        // the same fragment the importer preserves. Grace notes cannot also be cue notes.
        if (!event || event.kind !== 'note') {
          diagnostics.push({ level: 'warning', code: 'cue_command_rejected', message: 'Select a note to mark it as a cue note.' });
          break;
        }
        if (chord.every((tone) => nextDocument.graceNotes.some((graceNote) => graceNote.eventId === tone.id))) {
          diagnostics.push({ level: 'warning', code: 'cue_command_rejected', message: 'A grace note cannot also be a cue note.' });
          break;
        }
        // All notes of a chord are written small together, and the rests between them as well.
        const isGrace = (tone: TimedEvent) => nextDocument.graceNotes.some((graceNote) => graceNote.eventId === tone.id);
        const cueSign = (fragment: string) => /^<cue\s*\/>$/.test(fragment.trim());
        const isCue = (tone: TimedEvent) => Boolean(tone.preservedXml?.beforePitch?.some(cueSign));
        const setCue = (tone: TimedEvent, on: boolean) => {
          const withoutCue = (tone.preservedXml?.beforePitch ?? []).filter((fragment) => !cueSign(fragment));
          tone.preservedXml = { ...tone.preservedXml, beforePitch: on ? ['<cue/>', ...withoutCue] : withoutCue };
        };
        for (const tone of chord) if (tone.kind === 'note' && !isGrace(tone)) setCue(tone, command.isCue);
        const { events } = found!.voice;
        events.forEach((rest, index) => {
          if (rest.kind !== 'rest') return;
          const beside = [events.slice(0, index).reverse(), events.slice(index + 1)].flatMap((side) => side.find((tone) => tone.kind === 'note' && !isGrace(tone)) ?? []);
          if (isCue(rest) !== beside.every(isCue)) setCue(rest, !isCue(rest));
        });
        break;
      }
      case 'setMultiMeasureRest': {
        for (const part of nextDocument.score.parts) {
          for (const staff of part.staves) {
            const measure = staff.measures.find((m) => m.measureNumber === command.measureNumber);
            if (measure) {
              measure.multiMeasureRest = command.enabled || undefined;
            }
          }
        }
        break;
      }
      case 'addGuitarBend': {
        const found = findVoice(nextDocument, command.measureNumber, command.staffIndex, command.voiceId, commandScope(command));
        const event = found?.voice.events[findMarkedEventIndex(found.voice, command)];
        // Bends belong to a fretted note; inventing string 1, fret 0 would contradict its pitch.
        if (!event || event.kind !== 'note' || !event.guitar) {
          diagnostics.push({ level: 'warning', code: 'guitar_command_rejected', message: 'Select a TAB note with a string and fret to add a bend.' });
          break;
        }
        {
          const techniques = event.guitar.techniques ?? [];
          if (!techniques.includes('bend')) event.guitar.techniques = [...techniques, 'bend'];
          const semitones = Number(command.bendSemitones);
          if (Number.isFinite(semitones) && semitones > 0 && semitones !== 1) event.guitar.bendAlter = semitones;
          else delete event.guitar.bendAlter;
        }
        break;
      }
      case 'addGuitarTap': {
        const found = findVoice(nextDocument, command.measureNumber, command.staffIndex, command.voiceId, commandScope(command));
        const event = found?.voice.events[findMarkedEventIndex(found.voice, command)];
        if (!event || event.kind !== 'note' || !event.guitar) {
          diagnostics.push({ level: 'warning', code: 'guitar_command_rejected', message: 'Select a TAB note with a string and fret to add a tap.' });
          break;
        }
        {
          const techniques = event.guitar.techniques ?? [];
          if (!techniques.includes('tap')) event.guitar.techniques = [...techniques, 'tap'];
        }
        break;
      }
      default:
        break;
    }

    if (visited.length) bringRestsHome(visited, (part, staff, measure, voice, brought) => {
      if (voice.events.every((event) => event.kind === 'rest' && !event.hidden)) restWholeBar(nextDocument, staff, measure, voice);
      else respellRestRunsForMeter(nextDocument, staff, voice.voiceId, measure.measureNumber, measure.measureNumber, voice.events.filter((event) => event.kind === 'rest' && !brought.has(event.id)).map((event) => event.id));
    });
    selectionRemap = mergeSelectionRemaps(selectionRemap, commandSelectionRemap);
  }

  const overBarline = tupletsOverBarline(nextDocument);
  if (overBarline.size > 0) {
    const before = tupletsOverBarline(currentDocument);
    const broken = [...overBarline].find((id) => !before.has(id));
    if (broken) {
      const ids = new Set(currentDocument.tuplets.find(({ id }) => id === broken)?.eventIds);
      const bar = currentDocument.score.parts.flatMap((part) => part.staves).flatMap((staff) => staff.measures).find((measure) => measure.voices.some((voice) => voice.events.some((event) => ids.has(event.id))))?.measureNumber;
      diagnostics.push({ level: 'warning', code: 'tuplet_command_rejected', message: bar === undefined
        ? 'A tuplet would cross a barline. Move or remove the tuplet first.'
        : `The tuplet in bar ${shownBar(currentDocument, bar)} would cross a barline. Move or remove it first.` });
    }
  }
  if (diagnostics.some(diagnostic => diagnostic.code.endsWith('_rejected'))) {
    return { coreDocument: currentDocument, diagnostics, selectionRemap: {} };
  }

  const rhythmSpellingTargets: RhythmSpellingTarget[] = [...rebarredRhythmSpellingTargets];
  const noteEntryBatch = commands.some((command) => (
    command.type === 'changeNotePitch'
    || command.type === 'insertNote'
    || command.type === 'insertNoteAt'
    || command.type === 'insertRest'
    || command.type === 'insertRestAt'
  ));
  for (const command of commands) {
    if (!RHYTHM_SPELLING_COMMANDS.has(command.type)) continue;
    if (command.type === 'changeNoteDuration' && !noteEntryBatch) continue;
    const candidate = command as {
      measureNumber?: unknown;
      staffIndex?: unknown;
      voiceId?: unknown;
      timestampNum?: unknown;
      timestampDen?: unknown;
      corePartId?: unknown;
    };
    if (
      !Number.isFinite(candidate.measureNumber)
      || !Number.isFinite(candidate.staffIndex)
      || !Number.isFinite(candidate.voiceId)
      || !Number.isFinite(candidate.timestampNum)
      || !Number.isFinite(candidate.timestampDen)
    ) continue;
    rhythmSpellingTargets.push({
      partId: typeof candidate.corePartId === 'string' ? candidate.corePartId : null,
      measureNumber: Number(candidate.measureNumber),
      staffIndex: Number(candidate.staffIndex),
      voiceId: Number(candidate.voiceId),
      timestampNum: Number(candidate.timestampNum),
      timestampDen: Number(candidate.timestampDen),
      asTyped: true,
    });
  }
  finishDrumNotes(nextDocument, currentDocument);
  if (noteEntryBatch && nextDocument.accidentalPolicy && nextDocument.accidentalPolicy !== 'none') {
    const oldEvents = new Map(currentDocument.score.parts.flatMap(p => p.staves.flatMap(s => s.measures.flatMap(m => m.voices.flatMap(v => v.events.map(e => [e.id, e] as const))))));
    for (const part of nextDocument.score.parts) for (const staff of part.staves) for (const measure of staff.measures) {
      const previous = staff.measures.filter(m => m.measureNumber < measure.measureNumber).at(-1);
      for (const event of measure.voices.flatMap(v => v.events)) {
        if (event.kind !== 'note' || event.unpitched || event.writtenAccidental) continue;
        const old = oldEvents.get(event.id);
        if (old?.kind === 'note' && JSON.stringify(old.pitch) === JSON.stringify(event.pitch)) continue;
        const needsReminder = nextDocument.accidentalPolicy === 'always' || previous?.voices.some(v => v.events.some(e => e.kind === 'note'
          && e.pitch.step === event.pitch.step && e.pitch.octave === event.pitch.octave && e.pitch.alter !== event.pitch.alter));
        const glyphs = ['double-flat', 'flat', 'natural', 'sharp', 'double-sharp'] as const;
        const glyph = glyphs[event.pitch.alter + 2];
        if (needsReminder && glyph) {
          event.writtenAccidental = glyph;
          event.accidentalCautionary = true;
          event.accidentalEnclosure = 'round';
        }
      }
    }
  }
  syncNotatedValuesToDurations(nextDocument, currentDocument, rhythmSpellingTargets);
  applyRhythmSpellingToDocument(nextDocument, rhythmSpellingTargets);
  spellLeftoverRests(nextDocument, currentDocument, commands, copiedRestIds);
  keepSilentBars(nextDocument, currentDocument, noteEntryBatch);
  repairTrillLines(nextDocument, currentDocument);
  settleSpanNumbers(nextDocument);
  // Writing a voice anew over the whole staff leaves it empty in bars it never had music in.
  for (const part of nextDocument.score.parts) for (const staff of part.staves) for (const measure of staff.measures) {
    if (measure.voices.some((voice) => !voice.events.length) && measure.voices.some((voice) => voice.events.length)) measure.voices = measure.voices.filter((voice) => voice.events.length);
  }
  settleMeasureRepeats(nextDocument, currentDocument);
  rebuildBeams(nextDocument, currentDocument);
  for (const command of commands) {
    if (command.type !== 'setBeam') continue;
    const reason = editBeam(nextDocument, {
      partId: command.corePartId ?? undefined, staffIndex: command.staffIndex, measureNumber: command.measureNumber,
      voiceId: command.voiceId, position: command.timestampNum / Math.max(command.timestampDen, 1), mode: command.mode,
    });
    if (reason) diagnostics.push({ level: 'warning', code: 'beam_command_rejected', message: reason });
  }
  // Graces first: a tie must not survive because it ran into a grace note that is removed here.
  pruneGracesWithoutMainNote(nextDocument, currentDocument);
  pruneDanglingTieStarts(nextDocument);
  nextDocument.index = rebuildScoreIndex(nextDocument);
  nextDocument.revision += 1;
  return {
    coreDocument: nextDocument,
    selectionRemap,
    diagnostics,
  };
}

export function applyCoreCommands(
  currentDocument: ScoreDocumentModel,
  commands: ValidatedScoreCommand[],
): ScoreDocumentModel {
  return executeCoreCommands(currentDocument, commands).coreDocument;
}
