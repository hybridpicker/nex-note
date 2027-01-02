import { Capacitor, registerPlugin, SystemBars, SystemBarType } from '@capacitor/core';

import type { PdfPages } from '@/lib/live/draw';
import type { LiveFile, LiveSource } from '@/lib/live/library';

/**
 * What the iPad does for Nex Note Live: Google Drive, the screen, PDF pages. `ios-live/App/App/NexNoteLivePlugin.swift`
 * holds the account; no key of it ever comes here.
 */
export interface LiveDevice extends LiveSource {
  status(): Promise<LiveAccount>;
  signIn(): Promise<LiveAccount>;
  signOut(): Promise<void>;
  /** The folders in a folder, or in My Drive. */
  folders(parent?: string): Promise<Array<{ id: string; name: string }>>;
  chooseFolder(folder: { id: string; name: string }): Promise<void>;
  /** On the stage the screen stays on and the clock is hidden. */
  stage(on: boolean): Promise<void>;
  pdfPages: PdfPages;
}

export interface LiveAccount {
  signedIn: boolean;
  folder: string | null;
  /** This build has no Google client and cannot sign in. */
  missingClient?: boolean;
}

interface NativeLive {
  status(): Promise<LiveAccount>;
  signIn(): Promise<LiveAccount>;
  signOut(): Promise<void>;
  folders(of: { parent?: string }): Promise<{ folders: Array<{ id: string; name: string }> }>;
  chooseFolder(folder: { id: string; name: string }): Promise<void>;
  list(): Promise<{ files: LiveFile[] }>;
  read(file: { id: string }): Promise<{ data: string }>;
  stage(state: { on: boolean }): Promise<void>;
  pdfPages(pdf: { data: string; width: number }): Promise<{ pages: Array<{ data: string; width: number; height: number }> }>;
}

function fromBase64(text: string) {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function toBase64(bytes: Uint8Array) {
  let binary = '';
  for (let index = 0; index < bytes.length; index += 8192) binary += String.fromCharCode(...bytes.subarray(index, index + 8192));
  return btoa(binary);
}

/** Null in a browser. Tests put a device of their own in the window. */
export function getLiveDevice(): LiveDevice | null {
  if (typeof window === 'undefined') return null;
  const other = (window as { nexNoteLiveDevice?: LiveDevice }).nexNoteLiveDevice;
  if (other) return other;
  if (!Capacitor.isNativePlatform() || !Capacitor.isPluginAvailable('NexNoteLive')) return null;
  const plugin = registerPlugin<NativeLive>('NexNoteLive');
  return {
    status: () => plugin.status(),
    signIn: () => plugin.signIn(),
    signOut: () => plugin.signOut(),
    folders: async (parent) => (await plugin.folders({ parent })).folders,
    chooseFolder: (folder) => plugin.chooseFolder(folder),
    list: async () => (await plugin.list()).files,
    read: async (id) => fromBase64((await plugin.read({ id })).data),
    async stage(on) {
      await plugin.stage({ on });
      await (on ? SystemBars.hide({ bar: SystemBarType.StatusBar }) : SystemBars.show({ bar: SystemBarType.StatusBar }));
    },
    pdfPages: async (bytes, width) => (await plugin.pdfPages({ data: toBase64(bytes), width })).pages
      .map((page) => ({ width: page.width, height: page.height, image: new Blob([fromBase64(page.data)], { type: 'image/jpeg' }) })),
  };
}
