import { exactPartInstrumentId } from '@/lib/midi-instruments';
import type { PartNode, ScoreDocumentModel } from '@/src/score-core/model/types';
import { partTransposition } from '@/src/score-core/query/clipboard';
import { getInstrumentDefinition } from './new-score';
import { pitchToMidiNumber } from './midi-export';

/*
 * What an instrument can play, as MIDI keys that sound: [lowest, highest, lowest and highest that are
 * not hard]. From MuseScore Studio 4.6.0, `share/instruments/instruments.xml` (`pPitchRange` and
 * `aPitchRange`). It has none for the organ.
 */
type Range = readonly [low: number, high: number, easyLow: number, easyHigh: number];
const RANGES: Readonly<Record<string, Range>> = {
  piano: [21, 108, 21, 108], harpsichord: [29, 89, 29, 89], 'electric-piano': [21, 108, 21, 108], celesta: [48, 113, 48, 113],
  accordion: [28, 97, 36, 93], harp: [23, 104, 23, 104],
  violin: [55, 103, 55, 88], viola: [48, 93, 48, 79], cello: [36, 90, 36, 67], 'double-bass': [24, 67, 28, 62],
  piccolo: [74, 108, 74, 105], flute: [59, 98, 60, 93], recorder: [72, 103, 72, 93], oboe: [58, 96, 58, 87], 'english-horn': [52, 83, 52, 81],
  'clarinet-bb': [50, 94, 50, 89], 'bass-clarinet': [34, 82, 37, 75], bassoon: [34, 76, 34, 69], contrabassoon: [22, 60, 22, 57],
  'sax-soprano': [56, 91, 56, 87], 'sax-alto-eb': [49, 92, 49, 80], 'sax-tenor': [44, 87, 44, 75], 'sax-baritone': [36, 80, 36, 68],
  'trumpet-bb': [52, 85, 52, 80], flugelhorn: [52, 82, 52, 79], 'horn-f': [31, 77, 41, 69], trombone: [36, 74, 40, 71],
  euphonium: [40, 74, 40, 70], tuba: [22, 72, 28, 58],
  voice: [38, 84, 41, 79], soprano: [60, 84, 60, 79], alto: [52, 77, 55, 74], tenor: [48, 72, 48, 69], bass: [38, 62, 41, 60],
  guitar: [40, 83, 40, 83], 'acoustic-guitar': [40, 84, 40, 83], 'classical-guitar': [40, 83, 40, 83], 'electric-guitar': [40, 88, 40, 86],
  'electric-bass': [28, 67, 28, 65], 'five-string-electric-bass': [23, 67, 23, 65], ukulele: [60, 81, 60, 81], mandolin: [55, 100, 55, 85],
  timpani: [36, 62, 38, 60], glockenspiel: [76, 108, 79, 108], xylophone: [60, 108, 65, 96], vibraphone: [48, 96, 53, 89], marimba: [36, 96, 45, 96],
};

export type RangeFault = 'tooLow' | 'tooHigh' | 'tooLowAmateurs' | 'tooHighAmateurs';

/** Semitones between written and sounding pitch as the player reads the part, within the octave. */
const pitchClass = (semitones: number) => ((semitones % 12) + 12) % 12;

function rangeOf(part: PartNode, parts: readonly PartNode[]): Range | null {
  const id = exactPartInstrumentId(part, { siblings: parts })?.replace(/-tab$/, '');
  const range = id && Object.hasOwn(RANGES, id) ? RANGES[id]! : null;
  if (!range) return null;
  // "Clarinet" may be one in A, "Horn" one in E flat: the range belongs to the instrument in our list.
  const read = part.playerPart ? part.playerPart.chromatic : partTransposition(part).chromatic;
  if (pitchClass(read) !== pitchClass(getInstrumentDefinition(id!)?.chromaticTranspose ?? 0)) return null;
  const lowestString = Math.min(...(part.tabTunings ?? []).flatMap((tuning) => tuning.strings));
  return Number.isFinite(lowestString) ? [Math.min(range[0], lowestString), range[1], Math.min(range[2], lowestString), range[3]] : range;
}

/** Tells for a written pitch in a bar of a part whether its instrument reaches it. Null when it does, or when nobody can say. */
export function pitchRanges(document: ScoreDocumentModel) {
  const parts = new Map<string, { range: Range; offset: number; changed: Set<number> } | null>();
  const known = (partId: string) => {
    if (!parts.has(partId)) {
      const part = document.score.parts.find((entry) => entry.id === partId);
      const range = part ? rangeOf(part, document.score.parts) : null;
      parts.set(partId, part && range ? {
        range,
        offset: partTransposition(part).chromatic + (part.capo ?? 0),
        // Here the player has taken another instrument, which the file does not name.
        changed: new Set(part.staves[0]?.measures.filter((measure) => measure.transposition).map((measure) => measure.measureNumber)),
      } : null);
    }
    return parts.get(partId)!;
  };
  // Cue notes are what another player has.
  const cues = new Set(document.score.parts.flatMap((part) => part.staves).flatMap((staff) => staff.measures).flatMap((measure) => measure.voices)
    .flatMap((voice) => voice.events).filter((event) => event.kind === 'note' && event.preservedXml?.beforePitch?.some((xml) => xml.startsWith('<cue'))).map((event) => event.id));
  return (partId: string, measureNumber: number, pitch: { step: string; alter: number; octave: number; coreEntityId?: string | null }): RangeFault | null => {
    if (pitch.coreEntityId && cues.has(pitch.coreEntityId)) return null;
    const part = known(partId);
    if (!part || part.changed.has(measureNumber)) return null;
    const key = pitchToMidiNumber(pitch) + part.offset;
    const [low, high, easyLow, easyHigh] = part.range;
    if (key < low) return 'tooLow';
    if (key > high) return 'tooHigh';
    if (key < easyLow) return 'tooLowAmateurs';
    return key > easyHigh ? 'tooHighAmateurs' : null;
  };
}
