import type { CapacitorConfig } from '@capacitor/cli';
import { readFileSync } from 'node:fs';

// Nex Note Live is a second app on the same core (`scripts/ipad-shells.mjs`).
const stageApp = process.env.NEX_NOTE_IPAD_SHELL === 'live';
const liveReloadOrigin = process.env.NEX_NOTE_IPAD_SERVER_URL?.trim();
const liveReloadUrl = liveReloadOrigin
  ? new URL('/nex-note-app/', liveReloadOrigin)
  : undefined;
const liveReloadHost = liveReloadUrl?.hostname;
const packageVersion = JSON.parse(
  readFileSync('package.json', 'utf8'),
).version as string;

const config: CapacitorConfig = {
  appId: stageApp ? 'app.nexnote.live' : 'app.nexnote.ipad',
  appName: stageApp ? 'Nex Note Live' : 'Nex Note',
  webDir: stageApp ? '.native-live' : '.native-ipad',
  appendUserAgent: ` NexNoteNative/${packageVersion}`,
  backgroundColor: '#f7f8fa',
  // The bridge would print every answer, and those of Live hold scores and their names.
  loggingBehavior: stageApp ? 'none' : 'debug',
  ios: {
    path: stageApp ? 'ios-live' : 'ios',
    contentInset: 'never',
    preferredContentMode: 'desktop',
    allowsLinkPreview: false,
    webContentsDebuggingEnabled: !stageApp,
  },
  plugins: {
    SystemBars: {
      style: 'LIGHT',
      hidden: false,
      animation: 'NONE',
    },
  },
  server: liveReloadUrl
    ? {
        url: liveReloadUrl.toString(),
        cleartext: liveReloadUrl.protocol === 'http:',
        allowNavigation: liveReloadHost ? [liveReloadHost] : [],
        errorPath: 'connection-error.html',
      }
    : undefined,
};

export default config;
