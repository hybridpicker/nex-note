import type { NoteMark } from '@/lib/note-marks';

const ZIGZAG = 'M3 13 L6.5 9 L10 13 L13.5 9 L17 13 L20.5 9';
const WAVE = 'M12 4 C15 6 9 8 12 10 S9 14 12 16 S9 19 12 21';

/** The sign of an ornament, a tremolo or an arpeggio, drawn small for a button. */
export default function NoteMarkGlyph({ mark }: { mark: NoteMark }) {
  if (mark === 'trill-mark') return <span aria-hidden="true" className="font-serif text-sm font-bold italic leading-none">tr</span>;
  const strokes = mark.startsWith('tremolo-') ? Number(mark.slice(-1)) : 0;
  return (
    <svg aria-hidden="true" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      {(mark === 'mordent' || mark === 'inverted-mordent') && <path d={ZIGZAG} strokeWidth={2.4} />}
      {mark === 'mordent' && <path d="M12 5 V17" />}
      {(mark === 'turn' || mark === 'inverted-turn') && <path d="M4 13 C4 8 9 8 12 11.5 S20 15 20 10 M4 13 a1.4 1.4 0 1 0 2.4 -1 M20 10 a1.4 1.4 0 1 0 -2.4 1" />}
      {mark === 'inverted-turn' && <path d="M12 5 V18" />}
      {strokes > 0 && <path d="M12 3 V21" />}
      {Array.from({ length: strokes }, (_, index) => <path key={index} strokeWidth={2.4} d={`M7 ${11 + index * 4} L17 ${8 + index * 4}`} />)}
      {mark.startsWith('arpeggio') && <path d={WAVE} />}
      {mark === 'arpeggio-up' && <path d="M9 6 L12 3 L15 6" />}
      {mark === 'arpeggio-down' && <path d="M9 19 L12 22 L15 19" />}
    </svg>
  );
}
