import type { TranslationKey } from './i18n';

/** Marks on one note or chord that a second click takes away again. The ornaments bear their MusicXML names. */
export const NOTE_MARKS = [
  'trill-mark', 'trill-line', 'inverted-mordent', 'mordent', 'turn', 'inverted-turn',
  'tremolo-1', 'tremolo-2', 'tremolo-3',
  'arpeggio', 'arpeggio-up', 'arpeggio-down',
] as const;
/** Breathing, bowing and the inflections of wind and jazz writing. They bear their MusicXML names too. */
export const PLAYING_MARKS = [
  'breath-mark', 'caesura', 'scoop', 'plop', 'doit', 'falloff',
  'glissando', 'glissando-wavy',
  'down-bow', 'up-bow', 'snap-pizzicato', 'stopped', 'open-string',
] as const;
/** The ones MusicXML counts as articulations; the others are its technical marks. */
export const ARTICULATION_MARKS: readonly string[] = ['breath-mark', 'caesura', 'scoop', 'plop', 'doit', 'falloff'];
const ALL_MARKS = [...NOTE_MARKS, ...PLAYING_MARKS] as const;
export type NoteMark = typeof ALL_MARKS[number];

export function isNoteMark(value: unknown): value is NoteMark {
  return ALL_MARKS.includes(value as NoteMark);
}

export const noteMarkTitleKey = (mark: NoteMark) => `mark.${mark}` as TranslationKey;
