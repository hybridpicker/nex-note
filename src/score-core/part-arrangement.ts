import { TEMPO_CHANGE, TEMPO_NAME } from '@/src/shared/music/tempo-words';
import type { Locale } from '@/lib/locales';
import { instrumentAbbreviation, instrumentName } from '@/lib/instrument-names';
import { getInstrumentDefinition, type InstrumentDefinition } from '@/lib/new-score';
import type { ArrangedGroup } from './family-groups';
import { buildEffectiveMeasureTimingsFromStaff, type EffectiveTimeSignature } from './measure-timing';
import { newDrumInstruments } from './drums';
import { chordSymbol } from './concert-pitch';
import { concertKey, respellingSteps, writtenKey } from './part-key';
import { partTransposition, transpositionIn, transposePitchByInterval } from './query/clipboard';
import type { DirectionNode, MeasureNode, PartGroup, PartNode, ScoreDocumentModel, StaffNode, TimedEvent } from './model/types';
import { pitchToMidi } from '@/src/score-input/guitar-fretboard';

/*
 * Which instruments a score has, in which order and under which brackets. The command names the whole list
 * as it is to be; parts of the score are named by their id and keep their music.
 */

export interface ArrangedPart {
  /** A part of the score; without it a new one is made. */
  partId?: string;
  /** The instrument of a new part, or the one that takes over an existing part. */
  instrumentId?: string;
  name?: string;
}

export interface ArrangementHelpers {
  rests: (measure: MeasureNode, divisions: number, staffIndex: number, voiceId: number, start: number, duration: number, chunk: number, meter: EffectiveTimeSignature | null) => TimedEvent[];
}

const openString = (name: string) => pitchToMidi({ step: name[0]!, octave: Number(name.slice(1)) });

/** What an instrument says about its part: names, transposition, strings. */
function dress(part: PartNode, instrument: InstrumentDefinition, language: Locale, name?: string) {
  part.instrumentName = instrumentName(instrument.id, language) ?? instrument.name;
  part.name = name?.trim() || part.instrumentName;
  part.abbreviation = instrumentAbbreviation(instrument.id, language) ?? '';
  part.instrumentId = instrument.id;
  part.soundId = undefined;
  part.sings = instrument.family === 'Voices' || undefined;
  part.chromaticTranspose = instrument.chromaticTranspose;
  part.diatonicTranspose = instrument.diatonicTranspose;
  part.transposeOctaveChange = instrument.transposeOctaveChange;
  part.drums = instrument.drums ? newDrumInstruments(part.sourcePartId) : undefined;
  part.playerPart = undefined;
  part.tabTunings = instrument.staffDetails?.map((details) => ({ staffIndex: details.staffIndex, strings: details.tuning.map(openString) }));
}

const clefOf = (instrument: InstrumentDefinition, staffIndex: number) => {
  const clef = instrument.clefs[staffIndex - 1] ?? instrument.clefs.at(-1)!;
  return { staffIndex, sign: clef.sign, ...(clef.sign === 'percussion' ? {} : { line: clef.line }), ...(clef.octaveChange ? { octaveChange: clef.octaveChange } : {}) };
};

/** In a score every staff of a part states the clefs of all its staves, as `<attributes>` does in the file. */
const clefsOf = (instrument: InstrumentDefinition) => Array.from({ length: instrument.staves }, (_, index) => clefOf(instrument, index + 1));

/** A staff of whole-bar rests with the bars, meters, keys and barlines of another one. */
function emptyStaff(source: StaffNode, sourcePart: PartNode, part: PartNode, instrument: InstrumentDefinition, staffIndex: number, helpers: ArrangementHelpers): StaffNode {
  const id = `staff:${part.sourcePartId}:${staffIndex}`;
  return {
    id,
    staffIndex,
    measures: buildEffectiveMeasureTimingsFromStaff(source).map(({ measure: from, divisions, timeSignature, durationDivisions }, index) => {
      const measureId = `measure:${part.sourcePartId}:${staffIndex}:${from.measureNumber}`;
      const attributes = from.attributes.map((attribute, position) => ({
        id: `${measureId}:attr:${position}`,
        ...(attribute.divisions ? { divisions: attribute.divisions } : {}),
        ...(attribute.keyFifths != null ? { keyFifths: writtenKey(concertKey(attribute.keyFifths, sourcePart), part) } : {}),
        ...(attribute.time ? { time: structuredClone(attribute.time) } : {}),
        clefs: [] as MeasureNode['attributes'][number]['clefs'],
      })).filter((attribute) => attribute.divisions || attribute.keyFifths != null || attribute.time);
      if (index === 0) {
        if (attributes.length === 0) attributes.push({ id: `${measureId}:attr:0`, clefs: [] });
        attributes[0]!.divisions = divisions;
        attributes[0]!.keyFifths ??= writtenKey(0, part);
        attributes[0]!.clefs = clefsOf(instrument);
      }
      const measure: MeasureNode = {
        id: measureId,
        measureNumber: from.measureNumber,
        sourceMeasureNumber: null,
        ...(from.implicit ? { implicit: true } : {}),
        directions: [],
        attributes,
        voices: [],
        ...(from.leftBarline ? { leftBarline: from.leftBarline } : {}),
        ...(from.rightBarline ? { rightBarline: from.rightBarline } : {}),
        ...(from.leftEnding ? { leftEnding: { ...from.leftEnding } } : {}),
        ...(from.rightEnding ? { rightEnding: { ...from.rightEnding } } : {}),
        ...(from.print ? { print: { ...from.print } } : {}),
      };
      const [rest] = helpers.rests(measure, divisions, staffIndex, 1, 0, durationDivisions, durationDivisions, timeSignature);
      // One rest for the whole bar, in every meter.
      const { durationType: _type, isDotted: _dotted, dotCount: _dots, ...bar } = rest!;
      measure.voices = [{ id: `voice:${measureId}:1`, voiceId: 1, events: [{ ...bar, kind: 'rest', durationDivisions, measureRest: 'untyped' } as TimedEvent] }];
      return measure;
    }),
  };
}

function newPart(document: ScoreDocumentModel, reference: PartNode, instrument: InstrumentDefinition, sourcePartId: string, helpers: ArrangementHelpers, language: Locale, name?: string): PartNode {
  const part: PartNode = { id: `part:${sourcePartId}`, sourcePartId, name: '', staves: [] };
  dress(part, instrument, language, name);
  const source = reference.staves[0]!;
  part.staves = Array.from({ length: instrument.staves }, (_, index) => emptyStaff(source, reference, part, instrument, index + 1, helpers));
  return part;
}

const hasMusic = (staff: StaffNode) => staff.measures.some((measure) => measure.voices.some((voice) => voice.events.some((event) => event.kind === 'note')));
const isTab = (staff: StaffNode) => staff.measures.some((measure) => measure.attributes.some((attribute) => attribute.clefs.some((clef) => clef.staffIndex === staff.staffIndex && clef.sign === 'TAB')));

/** Another instrument takes over a part: the music keeps its sound and is written for the new instrument. */
function handOver(part: PartNode, instrument: InstrumentDefinition, helpers: ArrangementHelpers, language: Locale, name?: string): string | null {
  if (part.staves.some(isTab) || instrument.staffDetails) {
    return `${part.name}: a part with tablature cannot change its instrument. Add the new instrument and copy the music.`;
  }
  if (Boolean(part.drums) !== Boolean(instrument.drums) && part.staves.some(hasMusic)) {
    return `${part.name}: drums have no pitches, so a part with music cannot change between drums and another instrument. Add the new instrument instead.`;
  }
  const dropped = part.staves.slice(instrument.staves);
  if (dropped.some(hasMusic)) return `${part.name}: ${instrument.name} has ${instrument.staves === 1 ? 'one staff' : `${instrument.staves} staves`}, and there is music on the others.`;
  const before = { ...part };
  dress(part, instrument, language, name);
  const to = partTransposition(part);
  part.staves = part.staves.slice(0, instrument.staves);
  for (const staff of part.staves) {
    let [oldKey, newKey] = [0, 0];
    staff.measures.forEach((measure, index) => {
      const from = transpositionIn(before, measure);
      const semitones = from.chromatic - to.chromatic;
      const own = measure.transposition;
      delete measure.transposition;
      for (const attribute of measure.attributes) {
        if (attribute.keyFifths == null) continue;
        oldKey = attribute.keyFifths;
        attribute.keyFifths = writtenKey(concertKey(attribute.keyFifths, own ? { chromaticTranspose: own.chromatic, diatonicTranspose: own.diatonic, transposeOctaveChange: own.octaveChange } : before), part);
        newKey = attribute.keyFifths;
      }
      // Later changes of clef were made for the range of the old instrument.
      for (const attribute of measure.attributes) attribute.clefs = [];
      delete measure.clefChanges;
      if (index === 0) {
        if (measure.attributes.length === 0) measure.attributes.push({ id: `${measure.id}:attr:0`, clefs: [] });
        measure.attributes[0]!.clefs = clefsOf(instrument);
      }
      const interval = { chromatic: semitones, diatonic: from.diatonic - to.diatonic };
      const steps = interval.diatonic + respellingSteps(oldKey, interval, newKey);
      if (!semitones && !steps) return;
      for (const direction of measure.directions) {
        if (direction.kind === 'harmony') direction.value = chordSymbol(direction.value, steps, semitones);
      }
      for (const voice of measure.voices) {
        for (const event of voice.events) {
          if (event.kind !== 'note' || event.unpitched) continue;
          event.pitch = transposePitchByInterval(event.pitch, steps, semitones);
          event.writtenAccidental = undefined;
          event.accidentalCautionary = undefined;
          event.accidentalEnclosure = undefined;
        }
      }
    });
  }
  const source = part.staves[0]!;
  while (part.staves.length < instrument.staves) part.staves.push(emptyStaff(source, part, part, instrument, part.staves.length + 1, helpers));
  return null;
}

const SYSTEM_KINDS = new Set(['metronome', 'rehearsal', 'segno', 'coda']);
const SYSTEM_WORDS = /^(d\.? ?[cs]\.?\b|da capo|dal segno|fine\b|to coda)/i;
/** A tempo that is heard and not seen: `<sound tempo>` in a direction of its own. */
export const isSilentTempo = (direction: DirectionNode) => direction.kind === 'direction' && /<sound\b[^>]*\btempo=/.test(direction.source?.xml ?? '');
export const isForTheSystem = (direction: DirectionNode) => Boolean(direction.forSystem) || isSilentTempo(direction) || SYSTEM_KINDS.has(direction.kind) || (direction.kind === 'words' && (SYSTEM_WORDS.test(direction.value ?? '') || (direction.placement !== 'below' && isTempoWord(direction.value ?? ''))));
const isTempoWord = (text: string) => TEMPO_CHANGE.test(text.trim()) || TEMPO_NAME.test(text.trim());

/** What stands over the first staff of a part for everyone, with the dashed lines behind such words and their ends. */
export function systemMarksOf(part: PartNode): Set<DirectionNode> {
  const marks = new Set<DirectionNode>();
  const open = new Set<number>();
  const onset = (direction: DirectionNode) => (direction.timestampNum ?? 0) / Math.max(direction.timestampDen ?? 1, 1);
  for (const measure of part.staves[0]?.measures ?? []) {
    let words: DirectionNode | null = null;
    for (const direction of measure.directions) {
      const number = direction.number ?? 1;
      if (direction.kind === 'dashes') {
        const belongs = direction.value === 'start' ? Boolean(direction.forSystem || (words && onset(words) === onset(direction))) : open.has(number);
        if (belongs) marks.add(direction);
        if (direction.value === 'start' && belongs) open.add(number); else if (direction.value === 'stop') open.delete(number);
        continue;
      }
      const counts = isForTheSystem(direction);
      if (counts) marks.add(direction);
      if (direction.kind !== 'words') continue;
      words = counts ? direction : null;
      // Another program writes the line inside the direction of its words.
      const inside = counts ? /<dashes\b(?=[^>]*\btype="start")[^>]*>/.exec(direction.source?.xml ?? '')?.[0] : undefined;
      if (inside) open.add(Number(/\bnumber="(\d+)"/.exec(inside)?.[1] ?? 1));
    }
  }
  return marks;
}

/** Tempo, rehearsal marks and jumps stand over the system: they stay at the top when another part gets there. */
function keepSystemMarksOnTop(oldTop: PartNode, newTop: PartNode) {
  if (oldTop.id === newTop.id) return;
  const forAll = systemMarksOf(oldTop);
  oldTop.staves[0]?.measures.forEach((measure, index) => {
    const target = newTop.staves[0]?.measures[index];
    if (!target) return;
    const marks = measure.directions.filter((direction) => forAll.has(direction));
    if (marks.length === 0) return;
    // A mark that names no staff stands in every staff of its part, under one id.
    const ids = new Set(marks.map((mark) => mark.id));
    for (const staff of oldTop.staves) {
      const bar = staff.measures[index];
      if (bar) bar.directions = bar.directions.filter((direction) => !ids.has(direction.id));
    }
    const there = (mark: DirectionNode) => target.directions.some((direction) => direction.kind === mark.kind && direction.value === mark.value && (direction.timestampNum ?? 0) === (mark.timestampNum ?? 0));
    // Ids are given bar by bar in each part, so the same one can be in use here.
    target.directions.unshift(...marks.filter((mark) => !there(mark)).map((mark) => ({ ...mark, id: `${mark.id}:${oldTop.sourcePartId}` })));
  });
}

/** What belongs to notes that are gone goes with them. */
function forgetMissingEvents(document: ScoreDocumentModel) {
  const ids = new Set(document.score.parts.flatMap((part) => part.staves.flatMap((staff) => staff.measures.flatMap((measure) => measure.voices.flatMap((voice) => voice.events.map((event) => event.id))))));
  const there = (id: string | undefined) => !id || ids.has(id);
  document.slurs = document.slurs.filter((slur) => there(slur.startEventId) && there(slur.stopEventId));
  document.glissandos = document.glissandos.filter((line) => there(line.startEventId) && there(line.stopEventId));
  document.beams = document.beams.filter((beam) => beam.eventIds.every(there));
  document.tuplets = document.tuplets.filter((tuplet) => tuplet.eventIds.every(there));
  document.chordGroups = document.chordGroups.filter((chord) => chord.eventIds.every(there));
  document.graceNotes = document.graceNotes.filter((grace) => there(grace.eventId));
  document.lyricLines = document.lyricLines.filter((lyric) => there(lyric.eventId));
  document.tremolos = document.tremolos.filter((tremolo) => there(tremolo.eventId));
  document.arpeggios = document.arpeggios.filter((arpeggio) => there(arpeggio.eventId));
  document.fermataEventIds = new Set([...document.fermataEventIds].filter(there));
}

/** Arranges the parts of a document in place. Returns why it cannot be done, or null. */
export function arrangeParts(document: ScoreDocumentModel, wanted: ArrangedPart[], groups: ArrangedGroup[] | undefined, helpers: ArrangementHelpers, language: Locale = 'en'): string | null {
  const old = document.score.parts;
  if (wanted.length === 0) return 'A score needs at least one instrument.';
  if (new Set(wanted.flatMap((entry) => entry.partId ?? [])).size !== wanted.filter((entry) => entry.partId).length) return 'An instrument is named twice.';
  const taken = new Set(old.map((part) => part.sourcePartId));
  const freeId = () => {
    let number = old.length + 1;
    while (taken.has(`P${number}`)) number += 1;
    taken.add(`P${number}`);
    return `P${number}`;
  };
  const parts: PartNode[] = [];
  for (const entry of wanted) {
    const instrument = entry.instrumentId ? getInstrumentDefinition(entry.instrumentId) : null;
    if (entry.instrumentId && !instrument) return `The instrument "${entry.instrumentId}" is not known.`;
    if (entry.partId) {
      const part = old.find((candidate) => candidate.sourcePartId === entry.partId);
      if (!part) return `The part ${entry.partId} is not in the score.`;
      if (instrument) {
        const reason = handOver(part, instrument, helpers, language, entry.name);
        if (reason) return reason;
      } else if (entry.name?.trim()) part.name = entry.name.trim();
      parts.push(part);
    } else {
      if (!instrument) return 'A new part needs an instrument.';
      parts.push(newPart(document, old[0]!, instrument, freeId(), helpers, language, entry.name));
    }
  }
  if (groups?.some((group) => group.from < 0 || group.to >= parts.length || group.from > group.to)) return 'A bracket reaches past the instruments.';
  document.score.parts = parts;
  if (old[0]) keepSystemMarksOnTop(old[0], parts[0]!);
  document.score.partGroups = groups
    ? groups.map((group) => {
      const [startPartId, endPartId] = [parts[group.from]!.sourcePartId, parts[group.to]!.sourcePartId];
      const former = document.score.partGroups?.find((entry) => entry.startPartId === startPartId && entry.endPartId === endPartId && entry.symbol === group.symbol);
      return { ...former, startPartId, endPartId, symbol: group.symbol, barlines: group.barlines };
    })
    : groupsThatStillHold(document.score.partGroups ?? [], old, parts);
  const names = new Set(parts.map((part) => part.sourcePartId));
  if (document.partLayouts) document.partLayouts = Object.fromEntries(Object.entries(document.partLayouts).filter(([id]) => names.has(id)));
  document.layoutHints = document.layoutHints.filter((hint) => !hint.partId || names.has(hint.partId));
  forgetMissingEvents(document);
  return null;
}

/** A bracket stays around those of its parts that are left, as long as they stand together; a new part between them joins. */
function groupsThatStillHold(groups: PartGroup[], before: PartNode[], after: PartNode[]): PartGroup[] {
  const index = new Map(after.map((part, position) => [part.sourcePartId, position]));
  return groups.flatMap((group) => {
    const from = before.findIndex((part) => part.sourcePartId === group.startPartId);
    const to = before.findIndex((part) => part.sourcePartId === group.endPartId);
    const places = before.slice(from, to + 1).flatMap((part) => index.get(part.sourcePartId) ?? []).sort((left, right) => left - right);
    if (from < 0 || places.length === 0) return [];
    if (after.slice(places[0], places.at(-1)! + 1).some((part, offset) => !places.includes(places[0]! + offset) && before.includes(part))) return [];
    return [{ ...group, startPartId: after[places[0]!]!.sourcePartId, endPartId: after[places.at(-1)!]!.sourcePartId }];
  });
}
