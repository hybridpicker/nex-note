import process from 'node:process';

/** The native iPad apps of this repository. They share these scripts and differ in what stands here. */
export const IPAD_SHELLS = {
  editor: {
    name: 'Nex Note',
    command: 'ipad',
    bundleId: 'app.nexnote.ipad',
    project: 'ios',
    webDirectory: '.native-ipad',
    page: 'ipad.html',
    icon: 'assets/app-icon.png',
    leaveOut: [],
    liveDevelopment: true,
    permissions: true,
  },
  live: {
    name: 'Nex Note Live',
    command: 'live',
    bundleId: 'app.nexnote.live',
    project: 'ios-live',
    webDirectory: '.native-live',
    page: 'live.html',
    icon: 'assets/app-icon-live.png',
    // It plays nothing, so it needs no samples.
    leaveOut: ['soundfonts'],
    liveDevelopment: false,
    permissions: false,
  },
};

/** `--shell live`, or the editor. */
export function resolveIpadShell(argv = process.argv) {
  const index = argv.indexOf('--shell');
  const id = index < 0 ? 'editor' : argv[index + 1];
  if (!Object.hasOwn(IPAD_SHELLS, id ?? '')) throw new Error(`Unknown iPad app: ${id}. Use one of ${Object.keys(IPAD_SHELLS).join(', ')}.`);
  return { id, ...IPAD_SHELLS[id] };
}
