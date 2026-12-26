import type { NoteEvent, PartNode, ScoreDocumentModel, StaffNode, TimedEvent } from './model/types';

/*
 * Drum staves. A drum note is a note whose `pitch` is its place on the staff (MusicXML `<unpitched>`); which
 * drum sounds follows from its `<instrument>`, and what it looks like from its notehead. Commands only say
 * where a note goes (and which drum, when two share a place); `finishDrumNotes` gives it the rest.
 */

export interface DrumSound {
  /** General MIDI percussion key. */
  key: number;
  name: string;
  /** Place on a staff with a percussion clef, read like a treble clef: "C5" is the third space. */
  at: string;
  /** MusicXML notehead; none is the normal one. */
  notehead?: string;
}
export interface DrumInstrument { id: string; name: string; key: number | null }

/** Places, noteheads and names as MuseScore Studio 4.7.3 writes its drumset to MusicXML. */
const LAYOUT: ReadonlyArray<readonly [number, string, string, string]> = [
  [27, 'E4', 'slash', 'High Q'], [28, 'B4', 'other', 'Slap'], [29, 'G4', 'slash', 'Scratch Push'], [30, 'G4', 'slash', 'Scratch Pull'],
  [31, 'G5', 'cross', 'Sticks'], [32, 'C4', 'cross', 'Square Click'], [33, 'C4', 'x', 'Metronome Click'], [34, 'C4', 'triangle', 'Metronome Bell'],
  [35, 'E4', '', 'Acoustic Bass Drum'], [36, 'F4', '', 'Bass Drum 1'], [37, 'C5', 'slashed', 'Side Stick'], [38, 'C5', '', 'Acoustic Snare'],
  [39, 'A5', 'cross', 'Hand Clap'], [40, 'C5', 'slash', 'Electric Snare'], [41, 'G4', '', 'Low Floor Tom'], [42, 'G5', 'x', 'Closed Hi-Hat'],
  [43, 'A4', '', 'High Floor Tom'], [44, 'D4', 'x', 'Pedal Hi-Hat'], [45, 'B4', '', 'Low Tom'], [46, 'G5', 'circle-x', 'Open Hi-Hat'],
  [47, 'D5', '', 'Low-Mid Tom'], [48, 'E5', '', 'Hi-Mid Tom'], [49, 'A5', 'x', 'Crash Cymbal 1'], [50, 'F5', '', 'High Tom'],
  [51, 'F5', 'x', 'Ride Cymbal 1'], [52, 'B5', 'other', 'Chinese Cymbal'], [53, 'F5', 'diamond', 'Ride Bell'], [54, 'G4', 'diamond', 'Tambourine'],
  [55, 'C6', 'x', 'Splash Cymbal'], [56, 'F5', 'inverted triangle', 'Cowbell'], [57, 'B5', 'x', 'Crash Cymbal 2'], [58, 'F5', 'ti', 'Vibraslap'],
  [59, 'D5', 'x', 'Ride Cymbal 2'], [60, 'G5', '', 'Hi Bongo'], [61, 'F5', '', 'Low Bongo'], [62, 'E5', 'other', 'Mute Hi Conga'],
  [63, 'E5', '', 'Open Hi Conga'], [64, 'D5', '', 'Low Conga'], [65, 'A4', '', 'High Timbale'], [66, 'F4', '', 'Low Timbale'],
  [67, 'A5', 'inverted triangle', 'High Agogo'], [68, 'G5', 'inverted triangle', 'Low Agogo'], [69, 'D5', 'diamond', 'Cabasa'],
  [70, 'B4', 'diamond', 'Maracas'], [71, 'B5', 'x', 'Short Whistle'], [72, 'B5', 'ti', 'Long Whistle'], [73, 'G5', 'x', 'Short Güiro'],
  [74, 'G5', 'slashed', 'Long Güiro'], [75, 'F5', 'la', 'Claves'], [76, 'A4', 'la', 'Hi Wood Block'], [77, 'F4', 'la', 'Low Wood Block'],
  [78, 'E4', 'x', 'Mute Cuica'], [79, 'E4', 'back slashed', 'Open Cuica'], [80, 'F5', 'x', 'Mute Triangle'], [81, 'F5', 'triangle', 'Open Triangle'],
  [82, 'A4', 'diamond', 'Shaker'], [83, 'C5', 'inverted triangle', 'Sleigh Bell'], [84, 'D5', 'ti', 'Mark Tree'], [85, 'D5', 'la', 'Castanets'],
  [86, 'B4', 'other', 'Mute Surdo'], [87, 'B4', 'slash', 'Open Surdo'],
];
const DRUMS = new Map(LAYOUT.map(([key, at, notehead, name]) => [key, { key, at, name, ...(notehead ? { notehead } : {}) } satisfies DrumSound]));

export const drumSound = (key: number | null | undefined) => (key == null ? undefined : DRUMS.get(key));

/** The drums of a set from the lowest place to the highest; the first one of a place is what a click or a letter writes. */
export const DRUM_SET: readonly DrumSound[] = [44, 35, 36, 41, 43, 45, 38, 37, 47, 48, 51, 50, 53, 42, 46, 49, 57, 55].map((key) => DRUMS.get(key)!);

/** The drum a letter key writes: C snare, F bass drum, G hi-hat, A crash, D, E and B toms. */
export const DRUM_LETTERS: Readonly<Record<string, number>> = { A: 49, B: 45, C: 38, D: 47, E: 48, F: 36, G: 42 };

const positionOf = (at: string) => ({ step: at[0]!, octave: Number(at.slice(1)) });
const placeOf = (pitch: { step: string; octave: number }) => `${pitch.step.toUpperCase()}${pitch.octave}`;
const heightOf = (at: string) => Number(at.slice(1)) * 7 + 'CDEFGAB'.indexOf(at[0]!);

/** General MIDI percussion keys from instrument names (English, German, French, Italian). */
const KEYS_BY_NAME: ReadonlyArray<readonly [RegExp, number]> = [
  [/open\s*hi-?\s*hat/i, 46], [/(pedal|foot)\s*hi-?\s*hat|hi-?\s*hat\s*(pedal|foot)/i, 44], [/hi-?\s*hat/i, 42],
  [/side\s*stick|cross\s*stick|rim/i, 37], [/electric\s*snare/i, 40], [/snare|side drum|kleine trommel|caisse claire|rullante/i, 38],
  [/acoustic\s*bass\s*drum/i, 35], [/bass\s*drum|kick|gro(ß|ss)e\s*trommel|grosse\s*caisse|grancassa/i, 36],
  [/hand\s*clap|clap/i, 39], [/low\s*floor\s*tom/i, 41], [/floor\s*tom/i, 43], [/low[-\s]*mid\s*tom/i, 47],
  [/hi(gh)?[-\s]*mid\s*tom/i, 48], [/low\s*tom/i, 45], [/hi(gh)?\s*tom/i, 50], [/\btoms?\b/i, 47],
  [/ride\s*bell/i, 53], [/ride/i, 51], [/china/i, 52], [/splash/i, 55], [/crash|cymbal|becken|piatti|cymbale/i, 49],
  [/tambourine|tamburin/i, 54], [/cowbell|kuhglocke/i, 56], [/vibraslap/i, 58], [/hi(gh)?\s*bongo/i, 60], [/bongo/i, 61],
  [/low\s*conga/i, 64], [/conga/i, 63], [/timbale/i, 65], [/agogo/i, 67], [/cabasa/i, 69], [/maracas|shaker/i, 70],
  [/whistle/i, 71], [/g(u|ü)iro/i, 73], [/claves/i, 75], [/wood\s*block|holzblock/i, 76], [/cuica/i, 78],
  [/triangle|triangel/i, 81],
];

export function drumKeyFromInstrumentName(name: string | null | undefined) {
  const text = (name ?? '').trim();
  if (!text) return null;
  return KEYS_BY_NAME.find(([pattern]) => pattern.test(text))?.[1] ?? null;
}

/** General MIDI percussion key for a position on a five-line drum staff (common drum-set notation). */
export function drumKeyFromDisplayPosition(step: string, octave: number, notehead?: string | null) {
  const head = (notehead ?? '').trim().toLowerCase();
  const cross = head === 'x' || head === 'cross' || head === 'circle-x';
  switch (`${step.trim().toUpperCase()}${octave}`) {
    case 'D4': return 44;
    case 'E4': return 35;
    case 'F4': return 36;
    case 'G4': return 41;
    case 'A4': return 43;
    case 'B4': return 45;
    case 'C5': return cross || head === 'slashed' ? 37 : 38;
    case 'D5': return 47;
    case 'E5': return 48;
    case 'F5': return head === 'diamond' ? 53 : cross ? 51 : 50;
    case 'G5': return head === 'circle-x' ? 46 : 42;
    case 'A5': return 49;
    case 'B5': return 57;
    case 'C6': return 55;
    default: return 38;
  }
}

const tagText = (fragments: string[] | undefined, pattern: RegExp) => {
  for (const fragment of fragments ?? []) { const match = pattern.exec(fragment); if (match) return match[1]!; }
  return undefined;
};
export const drumInstrumentId = (event: TimedEvent) => tagText(event.preservedXml?.afterDuration, /<instrument\b[^>]*\bid="([^"]*)"/);
export const drumNotehead = (event: TimedEvent) => event.notehead ?? tagText(event.preservedXml?.afterType, /<notehead\b[^>]*>([^<]*)</);

/** The General MIDI key a drum note plays: that of its instrument, else the usual one for its place and notehead. */
export function drumKeyOf(event: NoteEvent, instruments: readonly DrumInstrument[] | undefined) {
  const id = drumInstrumentId(event);
  const instrument = id ? instruments?.find((entry) => entry.id === id) : instruments?.length === 1 ? instruments[0] : undefined;
  return instrument?.key ?? drumKeyFromDisplayPosition(event.pitch.step, event.pitch.octave, drumNotehead(event));
}

const hasPercussionClef = (staff: StaffNode) => staff.measures.some((measure) => measure.attributes.some((attributes) => (
  attributes.clefs.some((clef) => clef.staffIndex === staff.staffIndex && /percussion/i.test(clef.sign ?? '')))));

/**
 * The clef says it, unless the staff holds notes with a pitch: some programs write a drum part that way, and it
 * is left as it is. Drum parts of older programs may stand in a treble clef: then their notes say it.
 */
export function isDrumStaff(part: PartNode, staff: StaffNode) {
  if (!part.drums) return false;
  const notes = staff.measures.flatMap((measure) => measure.voices.flatMap((voice) => voice.events.filter((event) => event.kind === 'note')));
  const pitched = notes.some((note) => !note.unpitched);
  const drums = notes.some((note) => note.unpitched);
  return hasPercussionClef(staff) ? drums || !pitched : drums && !pitched;
}

function replaceFragment(fragments: string[] | undefined, tag: string, fragment: string | null) {
  const rest = (fragments ?? []).filter((entry) => !new RegExp(`^\\s*<${tag}[\\s>/]`).test(entry));
  return fragment ? [fragment, ...rest] : rest;
}

function dressAs(part: PartNode, event: NoteEvent, sound: { key: number; name: string; at: string; notehead?: string }) {
  part.drums ??= [];
  let instrument = part.drums.find((entry) => entry.key === sound.key);
  if (!instrument) {
    instrument = { id: `${part.sourcePartId}-I${sound.key + 1}`, name: sound.name, key: sound.key };
    if (part.drums.some((entry) => entry.id === instrument!.id)) instrument.id = `${instrument.id}-${part.drums.length + 1}`;
    // Notes that name no instrument belong to the only one. With a second one they have to say so.
    const [only] = part.drums;
    if (only && part.drums.length === 1) {
      for (const note of part.staves.flatMap((staff) => staff.measures.flatMap((measure) => measure.voices.flatMap((voice) => voice.events)))) {
        if (note.kind !== 'note' || !note.unpitched?.at || note === event || drumInstrumentId(note)) continue;
        note.preservedXml = { ...note.preservedXml, afterDuration: replaceFragment(note.preservedXml?.afterDuration, 'instrument', `<instrument id="${only.id}"/>`) };
      }
    }
    part.drums.push(instrument);
  }
  const slash = sound.notehead === 'slash';
  event.notehead = slash ? 'slash' : undefined;
  event.pitch = { ...positionOf(sound.at), alter: 0 };
  event.preservedXml = {
    ...event.preservedXml,
    afterDuration: replaceFragment(event.preservedXml?.afterDuration, 'instrument', `<instrument id="${instrument.id}"/>`),
    afterType: replaceFragment(event.preservedXml?.afterType, 'notehead', sound.notehead && !slash ? `<notehead>${sound.notehead}</notehead>` : null),
  };
}

/** The drum of a place or key as this staff already writes it; files differ in where they put a cymbal. */
function drumOfStaff(part: PartNode, staff: StaffNode, wanted: { key?: number; at: string }): { key: number; name: string; at: string; notehead?: string } | undefined {
  const uses = new Map<string, { count: number; key: number; at: string; notehead?: string }>();
  for (const measure of staff.measures) for (const voice of measure.voices) for (const event of voice.events) {
    if (event.kind !== 'note' || !event.unpitched?.at || event.unpitched.at !== placeOf(event.pitch)) continue;
    const at = event.unpitched.at;
    if (wanted.key == null && at !== wanted.at) continue;
    const key = drumKeyOf(event, part.drums);
    if (wanted.key != null && key !== wanted.key) continue;
    const notehead = drumNotehead(event);
    const use = uses.get(`${key} ${at} ${notehead ?? ''}`) ?? { count: 0, key, at, ...(notehead ? { notehead } : {}) };
    use.count += 1;
    uses.set(`${key} ${at} ${notehead ?? ''}`, use);
  }
  const most = [...uses.values()].sort((left, right) => right.count - left.count)[0];
  return most && { ...most, name: DRUMS.get(most.key)?.name ?? part.name };
}

/** What a note at this place, or of this key, is on this staff. */
export function drumFor(part: PartNode, staff: StaffNode, wanted: { key?: number; at: string }): { key: number; name: string; at: string; notehead?: string } {
  const known = drumOfStaff(part, staff, wanted);
  // Open and closed hi-hats share a place: without a key it is the usual one, however often the other was written.
  const shared = wanted.key == null && known && drumSound(known.key)?.at === wanted.at ? DRUM_SET.find((sound) => sound.at === wanted.at) : undefined;
  if (known && !shared) return known;
  if (shared) return drumOfStaff(part, staff, { key: shared.key, at: wanted.at }) ?? shared;
  if (wanted.key != null && DRUMS.has(wanted.key)) return DRUMS.get(wanted.key)!;
  const usual = DRUM_SET.find((sound) => sound.at === wanted.at);
  if (usual) return usual;
  // Off the staff of a set: a single instrument (a triangle on one line) keeps its sound, else the nearest drum.
  const only = part.drums?.length === 1 ? part.drums[0] : undefined;
  if (only?.key != null) return { key: only.key, name: only.name, at: wanted.at };
  return DRUM_SET.reduce((best, sound) => (Math.abs(heightOf(sound.at) - heightOf(wanted.at)) < Math.abs(heightOf(best.at) - heightOf(wanted.at)) ? sound : best));
}

const drumStaves = new WeakMap<StaffNode, boolean>();

/** The drum staff at a place of the score, or null where notes have a pitch. */
export function drumStaffAt(document: ScoreDocumentModel | null | undefined, place: { corePartId?: string | null; staffIndex: number }) {
  if (!document?.score.parts.some((part) => part.drums)) return null;
  const part = place.corePartId
    ? document.score.parts.find((entry) => entry.id === place.corePartId || entry.sourcePartId === place.corePartId)
    : document.score.parts.find((entry) => entry.staves.some((staff) => staff.staffIndex === place.staffIndex));
  const staff = part?.staves.find((entry) => entry.staffIndex === place.staffIndex);
  if (!part?.drums || !staff) return null;
  if (!drumStaves.has(staff)) drumStaves.set(staff, isDrumStaff(part, staff));
  return drumStaves.get(staff) ? { part, staff } : null;
}

/** What a selected note of a drum staff plays; a note just entered may not be in the document yet. */
export function drumKeyOfNote(
  document: ScoreDocumentModel | null | undefined,
  note: { coreEntityId?: string | null; corePartId?: string | null; measureNumber: number; staffIndex: number; step: string; octave: number; drumKey?: number },
): number | null {
  const found = drumStaffAt(document, note);
  if (!found) return note.drumKey ?? null;
  const measure = found.staff.measures.find((entry) => entry.measureNumber === note.measureNumber);
  const event = note.coreEntityId ? measure?.voices.flatMap((voice) => voice.events).find((entry) => entry.id === note.coreEntityId) : undefined;
  if (note.drumKey != null && !(event?.kind === 'note' && event.unpitched?.at === placeOf(note))) return note.drumKey;
  return event?.kind === 'note' && event.unpitched ? drumKeyOf(event, found.part.drums) : drumFor(found.part, found.staff, { at: placeOf(note) }).key;
}

export interface DrumPitch { step: string; octave: number; alter: number; drumKey: number }

/** What an input for this place writes on a drum staff: the place of the drum, and which one; null elsewhere. */
export function drumPitchAt(
  document: ScoreDocumentModel | null | undefined,
  place: { corePartId?: string | null; staffIndex: number },
  pitch: { step: string; octave: number; drumKey?: number },
): DrumPitch | null {
  const found = drumStaffAt(document, place);
  if (!found) return null;
  const sound = drumFor(found.part, found.staff, { key: pitch.drumKey, at: placeOf(pitch) });
  return { ...positionOf(sound.at), alter: 0, drumKey: sound.key };
}

/** The drum a letter key writes. */
export function drumPitchOfLetter(document: ScoreDocumentModel | null | undefined, place: { corePartId?: string | null; staffIndex: number }, letter: string) {
  const sound = drumSound(DRUM_LETTERS[letter.toUpperCase()]);
  return sound ? drumPitchAt(document, place, { ...positionOf(sound.at), drumKey: sound.key }) : null;
}

/** The next drum up or down from a note: through the set, and through what else the staff uses. */
export function neighbouringDrum(part: PartNode, staff: StaffNode, from: NoteEvent, direction: 1 | -1) {
  const key = drumKeyOf(from, part.drums);
  const index = DRUM_SET.findIndex((sound) => sound.key === key);
  const next = index >= 0
    ? DRUM_SET[index + direction]
    : (direction > 0
      ? DRUM_SET.find((sound) => heightOf(sound.at) > heightOf(placeOf(from.pitch)))
      : [...DRUM_SET].reverse().find((sound) => heightOf(sound.at) < heightOf(placeOf(from.pitch))));
  return next && drumFor(part, staff, { key: next.key, at: next.at });
}

/** After every edit: new and moved notes of a drum staff get their drum, and what left a drum staff has none. */
export function finishDrumNotes(document: ScoreDocumentModel, before: ScoreDocumentModel) {
  for (const part of document.score.parts) for (const staff of part.staves) {
    if (!part.drums && !staff.measures.some((measure) => measure.voices.some((voice) => voice.events.some((event) => event.unpitched)))) continue;
    const old = before.score.parts.find((entry) => entry.id === part.id)?.staves.find((entry) => entry.staffIndex === staff.staffIndex);
    // A new part, or one that became a drum part: only its clef can say it.
    const drums = Boolean(part.drums) && (old && before.score.parts.find((entry) => entry.id === part.id)?.drums ? isDrumStaff(part, old) : hasPercussionClef(staff));
    const pitchedBefore = drums && old ? new Set(old.measures.flatMap((measure) => measure.voices.flatMap((voice) => voice.events.filter((event) => event.kind === 'note' && !event.unpitched).map((event) => event.id)))) : null;
    // An unpitched note between pitched ones, under any clef, stays one until it goes to another staff.
    const unpitchedBefore = !drums && old ? new Set(old.measures.flatMap((measure) => measure.voices.flatMap((voice) => voice.events.filter((event) => event.kind === 'note' && event.unpitched).map((event) => event.id)))) : null;
    for (const measure of staff.measures) for (const voice of measure.voices) for (const event of voice.events) {
      if (event.kind !== 'note' || !drums) {
        if (!event.unpitched || (event.kind === 'note' && unpitchedBefore?.has(event.id) && event.unpitched.at === placeOf(event.pitch))) continue;
        delete event.unpitched;
        if (event.preservedXml) {
          event.preservedXml.afterDuration = replaceFragment(event.preservedXml.afterDuration, 'instrument', null);
          event.preservedXml.afterType = replaceFragment(event.preservedXml.afterType, 'notehead', null);
        }
        continue;
      }
      if (!event.unpitched && pitchedBefore?.has(event.id)) continue;
      const at = placeOf(event.pitch);
      if (event.unpitched?.at === at && event.unpitched.key == null) continue;
      const fresh = !event.unpitched?.at;
      const sound = drumFor(part, staff, { key: event.unpitched?.key, at });
      dressAs(part, event, sound);
      event.unpitched = { at: sound.at };
      event.writtenAccidental = undefined;
      event.accidentalCautionary = undefined;
      event.accidentalEnclosure = undefined;
      // Hands up, feet down: a drum staff does not turn its stems at the middle line.
      if (fresh && !event.stem) event.stem = voice.voiceId % 2 === 0 ? 'down' : 'up';
    }
  }
}

/** Every drum a new part starts with: those of the set. */
export const newDrumInstruments = (sourcePartId: string): DrumInstrument[] => (
  [...DRUM_SET].sort((left, right) => left.key - right.key).map((sound) => ({ id: `${sourcePartId}-I${sound.key + 1}`, name: sound.name, key: sound.key })));
