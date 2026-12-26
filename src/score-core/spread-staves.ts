import { getEffectiveMeasureTimingFromStaff } from './measure-timing';
import { partTransposition, transposePitchByInterval } from './query/clipboard';
import { isForTheSystem } from './part-arrangement';
import type { DirectionNode, MeasureNode, NoteEvent, PartNode, ScoreDocumentModel, StaffNode, TimedEvent, VoiceNode } from './model/types';

/*
 * One staff onto several, and several onto one: what an arranger does with a piano reduction, a closed
 * choir score or a sketch in chords. Whole bars; voice 1 of the first staff is the upper line.
 */

export interface StaffRef { partId: string; staffIndex: number }
interface Place { part: PartNode; staff: StaffNode }

export interface SpreadHelpers {
  /** Brings a staff (and its part) to a finer grid. */
  setDivisions: (staff: StaffNode, measureNumber: number, divisions: number) => void;
  /** A voice that rests for the whole bar. */
  restBar: (staff: StaffNode, measure: MeasureNode, voiceId: number) => TimedEvent[];
  removeReferences: (document: ScoreDocumentModel, eventIds: Set<string>) => void;
}

const isTab = (staff: StaffNode) => staff.measures.some((measure) => measure.attributes.some((entry) => entry.clefs.some((clef) => clef.staffIndex === staff.staffIndex && clef.sign === 'TAB')));
const hasNotes = (voice: VoiceNode) => voice.events.some((event) => event.kind === 'note');
const height = (event: TimedEvent) => (event.kind === 'note' ? event.pitch.octave * 12 + { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[event.pitch.step as 'C']! + event.pitch.alter : 0);

/** The events of a voice by onset: the note that carries the chord first, then the rest of it. */
function onsets(voice: VoiceNode | undefined): TimedEvent[][] {
  const groups: TimedEvent[][] = [];
  for (const event of voice?.events ?? []) {
    if (event.isChord && groups.length) groups[groups.length - 1]!.push(event);
    else groups.push([event]);
  }
  return groups;
}

export function stavesInOrder(document: ScoreDocumentModel): Place[] {
  return document.score.parts.flatMap((part) => part.staves.map((staff) => ({ part, staff })));
}

function placeOf(document: ScoreDocumentModel, ref: StaffRef) {
  return stavesInOrder(document).find(({ part, staff }) => (part.id === ref.partId || part.sourcePartId === ref.partId) && staff.staffIndex === ref.staffIndex);
}

const barsOf = (staff: StaffNode, from: number, to: number) => staff.measures.filter((measure) => measure.measureNumber >= from && measure.measureNumber <= to);

/** How many staves the music of these bars needs: one for each voice, or one for each note of its largest chord. */
export function layersOf(staff: StaffNode, from: number, to: number): { voices: number[]; count: number } {
  const bars = barsOf(staff, from, to);
  const voices = [...new Set(bars.flatMap((measure) => measure.voices.filter(hasNotes).map((voice) => voice.voiceId)))].sort((a, b) => a - b);
  if (voices.length > 1) return { voices, count: voices.length };
  return { voices, count: Math.max(0, ...bars.flatMap((measure) => measure.voices.flatMap((voice) => onsets(voice).map((chord) => (chord[0]!.kind === 'note' ? chord.length : 0))))) };
}

/** Writes the marks that hang on notes (slurs, tuplets, beams, lyrics …) once more for their copies. */
function copyReferences(document: ScoreDocumentModel, copies: Map<string, string>, tag: string) {
  const to = (id: string | undefined) => (id ? copies.get(id) : undefined);
  const next = (list: Array<{ number: number }>) => Math.max(0, ...list.map((entry) => entry.number).filter(Number.isFinite)) + 1;
  for (const lyric of [...document.lyricLines]) {
    const eventId = to(lyric.eventId);
    if (eventId) document.lyricLines.push({ ...structuredClone(lyric), id: `${lyric.id}:${tag}`, eventId });
  }
  for (const list of [document.slurs, document.glissandos] as Array<Array<{ id: string; number: number; startEventId?: string; stopEventId?: string }>>) {
    for (const span of [...list]) {
      const startEventId = to(span.startEventId);
      const stopEventId = to(span.stopEventId);
      if (startEventId && stopEventId) list.push({ ...structuredClone(span), id: `${span.id}:${tag}`, number: next(list), startEventId, stopEventId });
    }
  }
  for (const list of [document.tuplets, document.beams] as Array<Array<{ id: string; number: number; eventIds: string[] }>>) {
    for (const group of [...list]) {
      // A chord that is taken apart keeps one note of each onset.
      const eventIds = group.eventIds.map(to).filter((id): id is string => Boolean(id));
      if (eventIds.length > 0 && (list === document.tuplets || eventIds.length > 1 || group.eventIds.length === 1)) {
        list.push({ ...structuredClone(group), id: `${group.id}:${tag}`, number: list === document.tuplets ? next(list) : group.number, eventIds });
      }
    }
  }
  for (const list of [document.graceNotes, document.tremolos] as Array<Array<{ id: string; eventId: string }>>) {
    for (const mark of [...list]) {
      const eventId = to(mark.eventId);
      if (eventId) list.push({ ...structuredClone(mark), id: `${mark.id}:${tag}`, eventId });
    }
  }
  for (const id of [...document.fermataEventIds]) {
    const copy = to(id);
    if (copy) document.fermataEventIds.add(copy);
  }
}

interface Layer { voiceId: number; tone: number | null }

function ownXml(tone: TimedEvent, root: TimedEvent): TimedEvent['preservedXml'] {
  const ofChord = (root.preservedXml?.notationChildren ?? [])
    .map((fragment) => fragment.replace(/<(fingering|string|fret)\b[^>]*>[^<]*<\/\1>/g, ''))
    .filter((fragment) => !/^\s*<technical[^>]*>\s*<\/technical>\s*$/.test(fragment));
  const notationChildren = [...(tone.preservedXml?.notationChildren ?? []), ...ofChord];
  return tone.preservedXml || notationChildren.length ? { ...tone.preservedXml, notationChildren } : undefined;
}

/** The bar's music of one layer, for another staff. `copies` learns which event became which. */
function copyLayer(measure: MeasureNode, layer: Layer, source: Place, target: Place, targetMeasure: MeasureNode, targetVoice: number, scale: number, tag: string, copies: Map<string, string>, keepIds: boolean): TimedEvent[] {
  const from = partTransposition(source.part);
  const to = partTransposition(target.part);
  return onsets(measure.voices.find((voice) => voice.voiceId === layer.voiceId)).flatMap((chord) => {
    const root = chord[0]!;
    const byHeight = [...chord].sort((left, right) => height(right) - height(left));
    const wanted = layer.tone === null ? chord : [byHeight[Math.min(layer.tone, byHeight.length - 1)]!];
    return wanted.map((tone, index) => {
      const carrier = index === 0;
      const id = keepIds ? (carrier ? root.id : tone.id) : `${carrier ? root.id : tone.id}:${tag}`;
      if (!keepIds) copies.set(carrier ? root.id : tone.id, id);
      const event = structuredClone(layer.tone === null || root === tone ? tone : {
        // The chord's marks stand at its first note; the drum, the notehead and the fingering are the note's own.
        ...tone, articulations: root.articulations, articulationPlacements: root.articulationPlacements, lyrics: root.lyrics, stem: root.stem,
        preservedXml: ownXml(tone, root), guitar: undefined,
      }) as TimedEvent;
      Object.assign(event, {
        id, isChord: !carrier, measureNumber: targetMeasure.measureNumber, staffIndex: target.staff.staffIndex, voiceId: targetVoice,
        timestampNum: event.timestampNum * scale, timestampDen: event.timestampDen * scale, durationDivisions: event.durationDivisions * scale,
      });
      // Up and down told two voices apart on one staff.
      if (event.stem === 'up' || event.stem === 'down') event.stem = undefined;
      if (event.kind === 'note' && (from.chromatic !== to.chromatic || from.diatonic !== to.diatonic)) {
        event.pitch = transposePitchByInterval(event.pitch, from.diatonic - to.diatonic, from.chromatic - to.chromatic);
        event.writtenAccidental = undefined;
        event.accidentalCautionary = undefined;
        event.accidentalEnclosure = undefined;
      }
      if (event.kind === 'note' && source.part !== target.part) event.guitar = undefined;
      return event;
    });
  });
}

const PAIRED = new Set(['wedge', 'octave-shift', 'pedal', 'dashes']);
/** What a direction says to one staff alone, so that each staff needs its own. */
const isForTheStaff = (direction: DirectionNode) => !isForTheSystem(direction) && direction.kind !== 'harmony';

function copyDirections(source: Place, target: Place, from: number, to: number, scale: (measureNumber: number) => number, tag: string) {
  const all = barsOf(source.staff, from, to).flatMap((measure) => measure.directions.filter(isForTheStaff));
  // A line that ends outside these bars stays where it is.
  const open = new Map<string, DirectionNode>();
  const whole = new Set<DirectionNode>();
  for (const direction of all) {
    if (!PAIRED.has(direction.kind)) { whole.add(direction); continue; }
    const key = `${direction.kind}:${direction.number ?? 1}`;
    if (direction.value !== 'stop') { open.set(key, direction); continue; }
    const start = open.get(key);
    if (start) { whole.add(start).add(direction); open.delete(key); }
  }
  for (const measure of barsOf(target.staff, from, to)) {
    const factor = scale(measure.measureNumber);
    measure.directions = [
      ...measure.directions.filter((direction) => !isForTheStaff(direction)),
      ...[...whole].filter((direction) => direction.measureNumber === measure.measureNumber).map((direction) => ({
        ...structuredClone(direction), id: `${direction.id}:${tag}`, staffIndex: target.staff.staffIndex,
        ...(direction.timestampNum != null ? { timestampNum: direction.timestampNum * factor, timestampDen: (direction.timestampDen ?? 1) * factor } : {}),
      })),
    ];
  }
}

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));

/** One grid for all these staves in these bars; returns what a time of `source` is multiplied by in `target`. */
function alignGrids(places: Place[], from: number, to: number, helpers: SpreadHelpers) {
  const divisionsAt = (staff: StaffNode, measureNumber: number) => getEffectiveMeasureTimingFromStaff(staff, { measureNumber })?.divisions ?? 1;
  let grid = 1;
  for (const { staff } of places) for (const measure of barsOf(staff, from, to)) { const at = divisionsAt(staff, measure.measureNumber); grid = (grid * at) / gcd(grid, at); }
  for (const { staff } of places) for (const measure of barsOf(staff, from, to)) helpers.setDivisions(staff, measure.measureNumber, grid);
  return (source: StaffNode, target: StaffNode) => (measureNumber: number) => divisionsAt(target, measureNumber) / divisionsAt(source, measureNumber);
}

function writeVoice(document: ScoreDocumentModel, place: Place, measure: MeasureNode, voiceId: number, events: TimedEvent[], removed: Set<string>) {
  for (const event of events) event.voiceId = voiceId;
  const kept = new Set(events.map((event) => event.id));
  const voice = measure.voices.find((entry) => entry.voiceId === voiceId);
  voice?.events.forEach((event) => { if (!kept.has(event.id)) removed.add(event.id); });
  if (voice) voice.events = events;
  else measure.voices.push({ id: `${measure.id}:voice:${voiceId}:${document.revision + 1}`, voiceId, events });
  measure.voices.sort((left, right) => left.voiceId - right.voiceId);
}

const dropVoices = (measure: MeasureNode, keep: (voiceId: number) => boolean, removed: Set<string>) => {
  measure.voices = measure.voices.filter((voice) => {
    if (keep(voice.voiceId)) return true;
    voice.events.forEach((event) => removed.add(event.id));
    return false;
  });
};

/**
 * Puts each voice, or each note of the chords, of a staff on a staff of its own: the first stays, the
 * others go to the staves below, in place of what is there. Returns why it cannot, or null.
 */
export function spreadStaff(document: ScoreDocumentModel, ref: StaffRef, from: number, to: number, helpers: SpreadHelpers): string | null {
  const order = stavesInOrder(document);
  const source = placeOf(document, ref);
  if (!source || isTab(source.staff)) return 'This staff cannot be spread.';
  const { voices, count } = layersOf(source.staff, from, to);
  if (count < 2) return 'These bars hold neither several voices nor chords.';
  const below = order.slice(order.findIndex((entry) => entry.staff === source.staff) + 1).filter((entry) => !isTab(entry.staff));
  if (below.length < count - 1) return `This music needs ${count} staves. Add ${count - 1 - below.length} below it with Edit > Instruments.`;
  const targets = [source, ...below.slice(0, count - 1)];
  const scaleTo = alignGrids(targets, from, to, helpers);
  const layers: Layer[] = voices.length > 1 ? voices.map((voiceId) => ({ voiceId, tone: null })) : targets.map((_, tone) => ({ voiceId: voices[0]!, tone }));
  const removed = new Set<string>();

  // From the bottom up: the staff the music comes from is changed last.
  for (let index = targets.length - 1; index >= 0; index -= 1) {
    const target = targets[index]!;
    const layer = layers[index]!;
    const own = index === 0;
    const tag = `spread${document.revision + 1}-${index}`;
    const scale = scaleTo(source.staff, target.staff);
    const copies = new Map<string, string>();
    for (const measure of barsOf(source.staff, from, to)) {
      const bar = own ? measure : target.staff.measures.find((entry) => entry.measureNumber === measure.measureNumber);
      if (!bar) continue;
      const events = copyLayer(measure, layer, source, target, bar, 1, scale(measure.measureNumber), tag, copies, own);
      if (own) measure.voices.forEach((voice) => voice.events.forEach((event) => { if (!events.some((kept) => kept.id === event.id)) removed.add(event.id); }));
      // The words stand once, under the upper voice, and are meant for all that sing in the same rhythm.
      if (!own && layer.tone === null && !measure.voices.find((voice) => voice.voiceId === layer.voiceId)?.events.some((event) => document.lyricLines.some((line) => line.eventId === event.id))) {
        for (const sung of measure.voices.find((voice) => voice.voiceId === voices[0])?.events ?? []) {
          const same = events.find((event) => event.kind === 'note' && !event.isChord && event.durationDivisions > 0 && event.timestampNum === sung.timestampNum * scale(measure.measureNumber));
          if (!same || sung.durationDivisions <= 0) continue;
          same.lyrics = structuredClone(sung.lyrics);
          document.lyricLines.filter((line) => line.eventId === sung.id).forEach((line) => document.lyricLines.push({ ...structuredClone(line), id: `${line.id}:${tag}`, eventId: same.id }));
        }
      }
      if (own) bar.voices = bar.voices.filter((voice) => voice.voiceId === 1);
      else dropVoices(bar, (voiceId) => voiceId === 1, removed);
      writeVoice(document, target, bar, 1, events.length ? events : helpers.restBar(target.staff, bar, 1), removed);
    }
    if (own) continue;
    copyReferences(document, copies, tag);
    copyDirections(source, target, from, to, scale, tag);
  }
  helpers.removeReferences(document, removed);
  return null;
}

/**
 * Writes the music of several staves on the first of them, each staff as a voice of its own or, bar by
 * bar where the rhythm is the same, as chords. The other staves keep what they have.
 */
export function joinStaves(document: ScoreDocumentModel, refs: StaffRef[], from: number, to: number, as: 'voices' | 'chords', helpers: SpreadHelpers): string | null {
  const places = refs.map((ref) => placeOf(document, ref)).filter((place): place is Place => Boolean(place));
  const target = places[0];
  if (!target || places.length < 2 || places.length !== refs.length || places.some((place) => isTab(place.staff))) return 'Choose bars on two or more staves.';
  const lines = places.flatMap((place) => layersOf(place.staff, from, to).voices.map((voiceId) => ({ place, voiceId })));
  if (!lines.some((line) => line.place !== target)) return 'The staves below hold no notes in these bars.';
  const scaleTo = alignGrids(places, from, to, helpers);
  const removed = new Set<string>();
  const rhythm = (measure: MeasureNode | undefined, voiceId: number, factor: number) => onsets(measure?.voices.find((voice) => voice.voiceId === voiceId))
    .map(([root]) => `${root!.timestampNum * factor}/${root!.durationDivisions * factor}`).join(' ');
  const barAt = (place: Place, measureNumber: number) => place.staff.measures.find((measure) => measure.measureNumber === measureNumber);
  const restsOnly = (place: Place, measureNumber: number, voiceId: number) => !barAt(place, measureNumber)?.voices.some((voice) => voice.voiceId === voiceId && hasNotes(voice));

  // Look before writing: the first staff changes bar by bar.
  const chordBars = new Set<number>();
  for (const bar of barsOf(target.staff, from, to)) {
    const playing = lines.filter((line) => !restsOnly(line.place, bar.measureNumber, line.voiceId));
    const same = new Set(playing.map((line) => rhythm(barAt(line.place, bar.measureNumber), line.voiceId, scaleTo(line.place.staff, target.staff)(bar.measureNumber)))).size <= 1;
    if (as === 'chords' && same) chordBars.add(bar.measureNumber);
    else if ((as === 'chords' ? playing : lines).length > 4) return `Bar ${bar.measureNumber} has more than four voices of their own rhythm. One staff holds four.`;
  }

  const copies = lines.map(() => new Map<string, string>());
  for (const bar of barsOf(target.staff, from, to)) {
    const parts = lines.map((line, index) => {
      const measure = barAt(line.place, bar.measureNumber);
      const own = line.place === target;
      const quiet = !measure || restsOnly(line.place, bar.measureNumber, line.voiceId);
      return { own, quiet, index, events: quiet ? [] : copyLayer(measure, { voiceId: line.voiceId, tone: null }, line.place, target, bar, 1, scaleTo(line.place.staff, target.staff)(bar.measureNumber), `join${document.revision + 1}-${index}`, copies[index]!, own) };
    });
    if (chordBars.has(bar.measureNumber)) {
      const playing = parts.filter((part) => !part.quiet);
      const groups = playing.map((part) => onsets({ id: '', voiceId: 1, events: part.events }));
      const events = (groups[0] ?? []).flatMap((_, at): TimedEvent[] => {
        const chords = groups.map((group) => group[at]!);
        const carrier = (chords.find((chord) => chord[0]!.kind === 'note') ?? chords[0]!)[0]!;
        if (carrier.kind !== 'note') return [carrier];
        const heights = new Set<number>();
        const tones = chords.flat().filter((event) => event.kind === 'note' && !heights.has(height(event)) && heights.add(height(event))) as NoteEvent[];
        return tones.map((tone) => Object.assign(tone, { isChord: tone !== carrier })).sort((left, right) => Number(left.isChord) - Number(right.isChord));
      });
      const stays = new Set(events.map((event) => event.id));
      parts.filter((part) => part.own).forEach((part) => part.events.forEach((event) => { if (!stays.has(event.id)) removed.add(event.id); }));
      // A note that two staves share is written once: its second copy carries no marks.
      const dropped = new Set(parts.flatMap((part) => part.events.map((event) => event.id)).filter((id) => !stays.has(id)));
      copies.forEach((map) => map.forEach((copy, id) => { if (dropped.has(copy)) map.delete(id); }));
      dropVoices(bar, (voiceId) => voiceId === 1, new Set());
      writeVoice(document, target, bar, 1, events.length ? events : helpers.restBar(target.staff, bar, 1), removed);
      continue;
    }
    const wanted = as === 'chords' ? parts.filter((part) => !part.quiet) : parts;
    dropVoices(bar, (voiceId) => voiceId === 1, new Set());
    wanted.forEach((part, index) => {
      if (part.quiet && index > 0) return;
      writeVoice(document, target, bar, index + 1, part.quiet ? helpers.restBar(target.staff, bar, 1) : part.events, removed);
    });
  }

  const wordsAbove = new Set<string>();
  const wordsOf = (id: string) => document.lyricLines.filter((line) => line.eventId === id).map((line) => `${line.verseNumber}:${line.text}`).join('|');
  const where = new Map(target.staff.measures.flatMap((measure) => measure.voices.flatMap((voice) => voice.events.map((event) => [event.id, `${measure.measureNumber}:${event.timestampNum}`] as const))));
  where.forEach((at, id) => { if (wordsOf(id)) wordsAbove.add(`${at}:${wordsOf(id)}`); });
  copies.forEach((map, index) => {
    if (!map.size) return;
    const before = new Set(document.lyricLines);
    copyReferences(document, map, `join${document.revision + 1}-${index}`);
    // Words that stand above already are printed once.
    document.lyricLines = document.lyricLines.filter((lyric) => before.has(lyric) || !wordsAbove.has(`${where.get(lyric.eventId)}:${wordsOf(lyric.eventId)}`));
    const written = new Map(target.staff.measures.flatMap((measure) => measure.voices.flatMap((voice) => voice.events.map((event) => [event.id, event] as const))));
    map.forEach((copy) => { const event = written.get(copy); if (event && !wordsOf(copy)) event.lyrics = undefined; });
    map.forEach((copy) => { if (wordsOf(copy)) wordsAbove.add(`${where.get(copy)}:${wordsOf(copy)}`); });
  });
  helpers.removeReferences(document, removed);
  return null;
}

/**
 * Two voices of a staff change places in whole bars, as MuseScore's "Exchange voice 1-2" does it. Voice
 * 1 never goes missing: where nothing comes into it, it rests. With a tablature both staves of the part
 * change. `stored` gives the number an input voice (1 to 4) has on a staff. Returns why not, or null.
 */
export function exchangeVoices(document: ScoreDocumentModel, ref: StaffRef, from: number, to: number, inputVoices: [number, number], stored: (part: PartNode, staff: StaffNode, inputVoice: number) => number, helpers: SpreadHelpers): string | null {
  const place = placeOf(document, ref);
  if (!place) return 'There is no such staff.';
  const { part } = place;
  const lanes = (part.staves.some(isTab) ? part.staves : [place.staff]).map((staff) => ({
    staff, main: stored(part, staff, 1), pair: inputVoices.map((voice) => stored(part, staff, voice)) as [number, number],
  }));
  if (!lanes.some(({ staff, pair }) => barsOf(staff, from, to).some((measure) => measure.voices.some((voice) => pair.includes(voice.voiceId) && hasNotes(voice))))) {
    return 'Neither of these two voices has notes in these bars.';
  }
  const removed = new Set<string>();
  for (const { staff, main, pair } of lanes) {
    const other = (voiceId: number) => (voiceId === pair[0] ? pair[1] : voiceId === pair[1] ? pair[0] : voiceId);
    // A tie that crosses the edge of these bars would end in another voice.
    for (const measure of barsOf(staff, from - 1, to)) {
      if (measure.measureNumber !== from - 1 && measure.measureNumber !== to) continue;
      const end = getEffectiveMeasureTimingFromStaff(staff, { measureNumber: measure.measureNumber })?.durationDivisions ?? 0;
      for (const voice of measure.voices) for (const event of voice.events) {
        if (pair.includes(voice.voiceId) && event.kind === 'note' && event.timestampNum + event.durationDivisions >= end) event.tieStart = false;
      }
    }
    for (const measure of barsOf(staff, from, to)) {
      for (const voice of measure.voices) {
        if (!pair.includes(voice.voiceId)) continue;
        voice.voiceId = other(voice.voiceId);
        for (const event of voice.events) {
          event.voiceId = voice.voiceId;
          // Up and down told the voices apart; the engraver gives each its side.
          if (event.stem === 'up' || event.stem === 'down') event.stem = undefined;
        }
      }
      dropVoices(measure, (voiceId) => voiceId === main || !pair.includes(voiceId) || hasNotes(measure.voices.find((voice) => voice.voiceId === voiceId)!), removed);
      if (!measure.voices.some((voice) => voice.voiceId === main)) writeVoice(document, { part, staff }, measure, main, helpers.restBar(staff, measure, main), removed);
      measure.voices.sort((left, right) => left.voiceId - right.voiceId);
    }
    for (const group of document.chordGroups) {
      if (group.staffIndex === staff.staffIndex && group.measureNumber >= from && group.measureNumber <= to
        && barsOf(staff, from, to).some((measure) => measure.voices.some((voice) => voice.events.some((event) => group.eventIds.includes(event.id))))) group.voiceId = other(group.voiceId);
    }
  }
  helpers.removeReferences(document, removed);
  return null;
}
