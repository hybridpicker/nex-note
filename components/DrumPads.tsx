'use client';

import type { PointerEvent as ReactPointerEvent } from 'react';
import { useI18n, type TranslationKey } from '@/lib/i18n';
import { DRUM_LETTERS, DRUM_SET, drumSound, type DrumSound } from '@/src/score-core/drums';

type Translate = ReturnType<typeof useI18n>['t'];

const NAMED = new Set(DRUM_SET.map((sound) => sound.key));
/** The drums of the set have a name in every language, the rest of General MIDI the one MuseScore writes. */
export const drumName = (key: number, t: Translate) => (NAMED.has(key) ? t(`drum.${key}` as TranslationKey) : drumSound(key)?.name ?? String(key));

const LETTERS = new Map(Object.entries(DRUM_LETTERS).map(([letter, key]) => [key, letter]));
const SPACE = 4;
/** Distance from the top line (F5) in half spaces. */
const below = (at: string) => 38 - (Number(at.slice(1)) * 7 + 'CDEFGAB'.indexOf(at[0]!));

/** Where the drum stands on the staff, with its notehead. */
function PlaceGlyph({ sound }: { sound: DrumSound }) {
  const y = 12 + (below(sound.at) * SPACE) / 2;
  const cross = <path d={`M14.6 ${y - 2.4}l4.8 4.8M19.4 ${y - 2.4}l-4.8 4.8`} fill="none" strokeWidth="1.3" />;
  const head = {
    x: cross,
    'circle-x': <>{cross}<circle cx="17" cy={y} r="3.6" fill="none" strokeWidth="1" /></>,
    diamond: <path d={`M17 ${y - 2.8}l2.9 2.8-2.9 2.8-2.9-2.8z`} strokeWidth="0.5" />,
  }[sound.notehead ?? ''] ?? (
    <>
      <ellipse cx="17" cy={y} rx="3" ry="2.1" transform={`rotate(-20 17 ${y})`} strokeWidth="0.4" />
      {sound.notehead === 'slashed' && <path d={`M13 ${y + 3}l8-6`} strokeWidth="1" />}
    </>
  );
  return (
    <svg viewBox="0 0 34 36" className="h-8 w-8" fill="currentColor" stroke="currentColor" aria-hidden>
      {[0, 1, 2, 3, 4].map((line) => <path key={line} d={`M4 ${12 + line * SPACE}h26`} strokeWidth="0.5" opacity="0.55" />)}
      {[...(below(sound.at) >= 10 ? [10] : []), ...(below(sound.at) <= -2 ? [-2] : []), ...(below(sound.at) <= -4 ? [-4] : [])].map((at) => (
        <path key={at} d={`M12.5 ${12 + (at * SPACE) / 2}h9`} strokeWidth="0.5" opacity="0.55" />
      ))}
      {head}
    </svg>
  );
}

interface Props {
  /** Enter a drum at the cursor, or add it to the drums entered last. */
  onDrum: (key: number, joinsLast: boolean) => void;
  /** The drum of the selected note. */
  active: number | null;
  /** Under the fingers on a touch screen instead of the piano. */
  large?: boolean;
  chord?: boolean;
}

/** The drum set under the score: one pad for each drum, where MuseScore has its percussion panel. */
export default function DrumPads({ onDrum, active, large = false, chord = false }: Props) {
  const { t } = useI18n();
  const swipes = (event: { pointerType?: string }) => !large && event.pointerType === 'touch';
  return (
    <div data-testid="drum-pads" role="group" aria-label={t('drum.pads')} className={large
      ? 'grid h-full min-w-0 flex-1 select-none grid-cols-9 grid-rows-2 gap-1'
      : 'flex shrink-0 select-none gap-1 overflow-x-auto border-t border-nex-border bg-nex-surface px-2 py-1.5'}
    >
      {DRUM_SET.map((sound) => {
        const name = drumName(sound.key, t);
        const letter = LETTERS.get(sound.key);
        return (
          <button
            key={sound.key}
            type="button"
            tabIndex={-1}
            data-drum={sound.key}
            title={letter ? `${name} (${letter})` : name}
            aria-label={name}
            aria-pressed={active === sound.key}
            // The score keeps the focus, and a pad sounds on contact. A finger on the row that scrolls may be
            // about to swipe: there the pad waits for the click.
            onPointerDown={(event: ReactPointerEvent) => { if (event.button === 0 && !swipes(event)) { event.preventDefault(); onDrum(sound.key, chord || event.shiftKey); } }}
            onMouseDown={(event) => event.preventDefault()}
            onClick={(event) => { if (event.detail === 0 || swipes(event.nativeEvent as PointerEvent)) onDrum(sound.key, chord || event.shiftKey); }}
            className={`relative flex min-w-[3.6rem] flex-1 touch-manipulation flex-col items-center justify-center rounded-lg border px-1 pb-1 text-[10px] font-medium leading-tight ${
              active === sound.key ? 'border-nex-accent bg-nex-accent-muted text-nex-accent' : 'border-nex-border bg-white text-nex-ink hover:border-slate-300 active:bg-slate-100'
            }`}
          >
            <PlaceGlyph sound={sound} />
            <span className="line-clamp-2 text-center">{name}</span>
            {letter && !large && <span className="absolute right-1 top-0.5 text-[10px] font-semibold text-slate-400" aria-hidden>{letter}</span>}
          </button>
        );
      })}
    </div>
  );
}
