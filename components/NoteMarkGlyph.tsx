import type { NoteMark } from '@/lib/note-marks';

const ZIGZAG = 'M3 13 L6.5 9 L10 13 L13.5 9 L17 13 L20.5 9';
const WAVE = 'M12 4 C15 6 9 8 12 10 S9 14 12 16 S9 19 12 21';

/** The inflections beside their note head. */
const FALLS: Partial<Record<NoteMark, { x: number; path: string }>> = {
  scoop: { x: 17, path: 'M4 19 Q6 13 12 12' },
  plop: { x: 17, path: 'M4 5 Q6 11 12 12' },
  doit: { x: 7, path: 'M12 12 Q18 11 20 5' },
  falloff: { x: 7, path: 'M12 12 Q18 13 20 19' },
};

/** The sign of a mark on a note, drawn small for a button. */
export default function NoteMarkGlyph({ mark }: { mark: NoteMark }) {
  if (mark === 'trill-mark') return <span aria-hidden="true" className="font-serif text-sm font-bold italic leading-none">tr</span>;
  if (mark === 'trill-line') return <span aria-hidden="true" className="font-serif text-sm font-bold italic leading-none">tr<span className="font-normal not-italic">~~</span></span>;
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
      {mark === 'breath-mark' && <path d="M11 7 a2 2 0 1 1 2.5 2 C14 12 12.5 14 10.5 15.5" />}
      {mark === 'caesura' && <path d="M8 19 L12 5 M13 19 L17 5" strokeWidth={2.2} />}
      {FALLS[mark] && <><ellipse cx={FALLS[mark].x} cy="12" rx="3.6" ry="2.6" fill="currentColor" stroke="none" /><path d={FALLS[mark].path} /></>}
      {mark === 'glissando' && <path d="M4 18 L20 6" />}
      {mark === 'glissando-wavy' && <path d="M3 18 q2.4 -4 4.4 -2.8 t4 -2.8 t4 -2.8 t4.6 -3.4" />}
      {mark === 'down-bow' && <path d="M6 18 V7 H18 V18" strokeWidth={2.2} />}
      {mark === 'up-bow' && <path d="M7 5 L12 19 L17 5" strokeWidth={2.2} />}
      {mark === 'snap-pizzicato' && <><circle cx="12" cy="13" r="5.5" /><path d="M12 4 V13" /></>}
      {mark === 'stopped' && <path d="M12 6 V18 M6 12 H18" strokeWidth={2.2} />}
      {mark === 'open-string' && <circle cx="12" cy="12" r="5" />}
      {mark === 'arpeggio-down' && <path d="M9 19 L12 22 L15 19" />}
    </svg>
  );
}
