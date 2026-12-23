import type { TranslationKey } from './i18n';

/** Marks on one note or chord that a second click takes away again. The ornaments bear their MusicXML names. */
export const NOTE_MARKS = [
  'trill-mark', 'inverted-mordent', 'mordent', 'turn', 'inverted-turn',
  'tremolo-1', 'tremolo-2', 'tremolo-3',
  'arpeggio', 'arpeggio-up', 'arpeggio-down',
] as const;
export type NoteMark = typeof NOTE_MARKS[number];

export function isNoteMark(value: unknown): value is NoteMark {
  return NOTE_MARKS.includes(value as NoteMark);
}

export const noteMarkTitleKey = (mark: NoteMark) => `mark.${mark}` as TranslationKey;
