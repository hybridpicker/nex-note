type Family = 'keys' | 'guitar' | 'strings' | 'wind' | 'brass' | 'voice' | 'drums' | 'mallets' | 'note';

const PATHS: Record<Family, string> = {
  keys: 'M4 5h16v14H4zM8 5v8M12 5v8M16 5v8M4 13h16M8 13v6M12 13v6M16 13v6',
  guitar: 'M20 4l-7.5 7.5M18 2.8l3.2 3.2M12.6 11.4c-1.2-1.2-3.2-1.2-4.4 0-.5.5-.7 1.1-1.3 1.4-.9.4-2 .3-2.8 1.1-1.7 1.7-1.3 4 .1 5.5s3.8 1.8 5.5.1c.8-.8.7-1.9 1.1-2.8.3-.6.9-.8 1.4-1.3 1.2-1.2 1.2-2.8.4-4zM8.6 15.4h.01',
  strings: 'M19.5 4.5 13 11M18 3l3 3M12.8 11.2c-1-1-2.5-1-3.4 0-.6.6-.3 1.2-.9 1.8-.6.6-1.7.2-2.7 1.2-1.5 1.5-1.2 3.5 0 4.8 1.3 1.2 3.3 1.5 4.8 0 1-1 .6-2.1 1.2-2.7.6-.6 1.2-.3 1.8-.9.9-.9.9-2.5-.8-4.2zM3 11 13 21',
  wind: 'M4 20 19 5M17 3l4 4M3 18l3 3M9 13l2 2M12 10l2 2M15 7l2 2',
  brass: 'M3 9v4M3 11h13c2.5 0 4-2 5-5v10c-1-3-2.5-5-5-5M8 11v5h5v-5M8 7v2M10.5 7v2M13 7v2',
  voice: 'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM6 11a6 6 0 0 0 12 0M12 17v4M9 21h6',
  drums: 'M4 10c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 10v7c0 1.7 3.6 3 8 3s8-1.3 8-3v-7M14 8l6-5M10 8 6 3',
  mallets: 'M4 7v12M8.5 8v10M13 9v8M17.5 10v6M3 12h17',
  note: 'M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM9 18V5l10-2v12.5M19 15.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z',
};

const FAMILIES: ReadonlyArray<readonly [RegExp, Family]> = [
  [/^(piano|electric-piano|harpsichord|organ|accordion|celesta)$/, 'keys'],
  [/guitar|bass-tab|electric-bass|acoustic-bass|fretless-bass|ukulele|mandolin|banjo/, 'guitar'],
  [/^(violin|viola|cello|double-bass|strings|harp)$/, 'strings'],
  [/^(flute|piccolo|recorder|oboe|english-horn|clarinet|bassoon|contrabassoon|sax)/, 'wind'],
  [/^(trumpet|cornet|flugelhorn|horn|trombone|euphonium|tuba)/, 'brass'],
  [/^(soprano|alto|tenor|bass)$/, 'voice'],
  [/^(drum-set|timpani)$/, 'drums'],
  [/^(glockenspiel|vibraphone|marimba|xylophone)$/, 'mallets'],
];

/** The kind of instrument a part is written for. */
export default function InstrumentIcon({ instrumentId, className = 'h-7 w-7' }: { instrumentId: string | null | undefined; className?: string }) {
  const family = FAMILIES.find(([pattern]) => pattern.test(instrumentId ?? ''))?.[1] ?? 'note';
  return (
    <svg className={`shrink-0 text-nex-ink ${className}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" data-family={family} aria-hidden>
      <path d={PATHS[family]} />
    </svg>
  );
}
