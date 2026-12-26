const PATHS = {
  file: 'M6 3h8l4 4v14H6zM14 3v4h4',
  folder: 'M3 7V5.5h6L11 8h10v11.5H3z',
  save: 'M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6',
  print: 'M7 8V4h10v4M7 17H4V9h16v8h-3M7 14h10v6H7z',
  code: 'm8 7-5 5 5 5m8-10 5 5-5 5M13.5 5l-3 14',
  abc: 'M2.5 16 5 8l2.5 8M3.4 13.5h3.2M10 8v8h2.2a2.2 2.2 0 0 0 .3-4.3A2 2 0 0 0 12 8zM10 11.7h2.5M21.5 9.5A3 3 0 0 0 16.5 12a3 3 0 0 0 5 2.5',
  box: 'M12 3 4 7v10l8 4 8-4V7zM4 7l8 4 8-4M12 11v10',
  target: 'M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM12 2v5m0 10v5M2 12h5m10 0h5',
  plus: 'M12 4v16M4 12h16',
  minus: 'M4 12h16',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6m4-6v6',
  undo: 'M8 5 4 9l4 4M4 9h10a5 5 0 0 1 0 10h-3',
  redo: 'm16 5 4 4-4 4M20 9H10a5 5 0 0 0 0 10h3',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  play: 'm8 5 11 7-11 7z',
  metronome: 'M9 4h6l3 16H6zM12 15l6-9M7.5 14h9',
  pencil: 'm5 19 1-4L16.5 4.5l3 3L9 18zM14 7l3 3',
  note: 'M10 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM10 18V4c1 3 5 3 5 7',
  barline: 'M9 4v16M14 4v16M15.5 4v16',
  clock: 'M8 5v6m0 0H4.5L8 5M16 5v6m0 0h-3.5L16 5M8 14v6m0-3H4.5L8 14M16 14v6m0-3h-3.5l3.5-3',
  text: 'M5 7V5h14v2M12 5v14M9 19h6',
  page: 'M6 3h12v18H6zM9 7h6M9 11h6M9 15h4',
  zoom: 'M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0zM15.5 15.5 21 21',
  panel: 'M3 5h18v14H3zM9 5v14',
  sparkle: 'M10 4l1.6 4.4L16 10l-4.4 1.6L10 16l-1.6-4.4L4 10l4.4-1.6zM18 14l.9 2.1L21 17l-2.1.9L18 20l-.9-2.1L15 17l2.1-.9z',
  keyboard: 'M2.5 6h19v12h-19zM6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10',
  gear: 'm10 2-.6 2.3-1.8.8L5.5 4 3 6.7l1.2 2.1-.6 1.5L1.5 11v3l2.2.6.8 1.7L3.4 18l2.5 2.6L8 19.5l1.6.6.6 2.2h3.6l.6-2.2 1.6-.6 2 1.1 2.6-2.6-1.1-1.7.8-1.7 2.2-.6v-3l-2.1-.7-.6-1.5L21 6.7 18.5 4l-2.1 1.1-1.8-.8L14 2ZM16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
  book: 'M12 6.5C10 5 7 4.5 3 5v13.5c4-.5 7 0 9 1.5 2-1.5 5-2 9-1.5V5c-4-.5-7 0-9 1.5zM12 6.5V20',
} as const;

export type MenuIconName = keyof typeof PATHS;

export default function MenuIcon({ name, className = 'h-5 w-5' }: { name: MenuIconName; className?: string }) {
  return (
    <svg className={`shrink-0 ${className}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={PATHS[name]} />
    </svg>
  );
}

const COMMAND_ICONS: ReadonlyArray<readonly [RegExp, MenuIconName]> = [
  [/^(focus-find)$/, 'target'],
  [/delete|clear-selection|close-score/, 'trash'],
  [/^(new-score|start-blank-score)$|insert|add-|zoom-in/, 'plus'],
  [/zoom-out/, 'minus'],
  [/zoom|view-page|view-continuous|print-view|concert-pitch/, 'zoom'],
  [/print/, 'print'],
  [/export-abc/, 'abc'],
  [/export-(midi|audio)/, 'note'],
  [/export-mxl/, 'code'],
  [/export-practice/, 'box'],
  [/open-file|project-folder|library/, 'folder'],
  [/^save/, 'save'],
  [/undo/, 'undo'],
  [/redo/, 'redo'],
  [/copy|cut-|paste|duplicate/, 'copy'],
  [/metronome/, 'metronome'],
  [/playback/, 'play'],
  [/assistant/, 'sparkle'],
  [/shortcuts/, 'keyboard'],
  [/barline|repeat|ending/, 'barline'],
  [/time-clef|time-signature|meter/, 'clock'],
  [/note-input|chord-input/, 'pencil'],
  [/text|lyric|rehearsal|dynamic|chord-symbol|inline-entry/, 'text'],
  [/page|layout|break|measure|setup/, 'page'],
  [/panel|palette|inspector|navigator|instruments|parts/, 'panel'],
];

export function commandIcon(id: string): MenuIconName {
  return COMMAND_ICONS.find(([pattern]) => pattern.test(id))?.[1] ?? 'note';
}
