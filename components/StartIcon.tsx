const paths = {
  new: 'M12 3v18M3 12h18',
  file: 'M4 3h7l3 3h7a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V5q0-2 2-2Zm0 6h16',
  recent: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 6v6l5 2',
  library: 'M4 4h15q2 0 2 2v1q0 2-2 2H4Q2 9 2 6.5T4 4ZM5 9v5h15V9M5 14q-3 0-3 2.8T5 20h15v-6M6 17h12M6 6.5h12',
  templates: 'M8 3h11q2 0 2 2v14q0 2-2 2H8q-2 0-2-2V5q0-2 2-2ZM3 6v12M9 6h9M9 18h6',
  trash: 'M3 6h18M9 6V3h6v3M5 6l1 14q0 1 2 1h8q2 0 2-1l1-14M10 10v7m4-7v7',
  settings: 'm10 2-.6 2.3-1.8.8L5.5 4 3 6.7l1.2 2.1-.6 1.5L1.5 11v3l2.2.6.8 1.7L3.4 18l2.5 2.6L8 19.5l1.6.6.6 2.2h3.6l.6-2.2 1.6-.6 2 1.1 2.6-2.6-1.1-1.7.8-1.7 2.2-.6v-3l-2.1-.7-.6-1.5L21 6.7 18.5 4l-2.1 1.1-1.8-.8L14 2ZM16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
  search: 'M16 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0ZM14 15l7 6',
  grid: 'M2 2h8v8H2zM14 2h8v8h-8zM2 14h8v8H2zM14 14h8v8h-8z',
  list: 'M3 5h1m4 0h14M3 12h1m4 0h14M3 19h1m4 0h14',
  score: 'M5 2h10l5 5v15H5zM14 2v6h6',
  commands: 'M8 8H5a3 3 0 1 1 3-3v14a3 3 0 1 1-3-3h14a3 3 0 1 1-3 3V5a3 3 0 1 1 3 3H8Z',
  ai: 'M3 6h5m5 0h8M3 12h10m5 0h3M3 18h2m5 0h11M12 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0ZM18 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0ZM10 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z',
  help: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM9 9a3 3 0 1 1 5 2c-1 1-2 1-2 3m0 3h.01',
  more: 'M4 12h.01M12 12h.01M20 12h.01',
  music: 'M9 17V5l11-3v13M9 17a3.5 3 0 1 1-7 0 3.5 3 0 1 1 7 0ZM20 15a3.5 3 0 1 1-7 0 3.5 3 0 1 1 7 0ZM9 9l11-3',
};

export default function StartIcon({ name }: { name: keyof typeof paths }) {
  return (
    <svg className="start-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={name === 'more' ? 3.5 : 1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  );
}
