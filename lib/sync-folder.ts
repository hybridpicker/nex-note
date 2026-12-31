import { Capacitor, registerPlugin } from '@capacitor/core';

import type { SyncFolder, SyncFolderFile } from '@/lib/score-sync';

/** The way to the shared folder: the desktop app or the iPad app. A browser has none. */
export interface SyncFolderAccess extends SyncFolder {
  /** What other devices call this one. */
  deviceName: string;
  /** The name of the chosen folder, or null. */
  status(): Promise<string | null>;
  /** Ask for a folder; null when the user closed the dialog. */
  choose(): Promise<string | null>;
  forget(): Promise<void>;
}

interface DesktopFolder {
  platform: string;
  status(): Promise<{ folder: string | null }>;
  choose(): Promise<{ ok: boolean; folder?: string }>;
  forget(): Promise<void>;
  list(): Promise<SyncFolderFile[]>;
  read(name: string): Promise<string>;
  write(name: string, data: string): Promise<void>;
}

/** The plugin of the iPad shell (`ios/App/App/NativeSyncPlugin.swift`). */
interface NativeFolder {
  status(): Promise<{ folder: string | null }>;
  choose(): Promise<{ ok: boolean; folder?: string }>;
  forget(): Promise<void>;
  list(): Promise<{ files: SyncFolderFile[] }>;
  read(file: { name: string }): Promise<{ data: string }>;
  write(file: { name: string; data: string }): Promise<void>;
}

let native: NativeFolder | null = null;

export function getSyncFolderAccess(): SyncFolderAccess | null {
  if (typeof window === 'undefined') return null;
  const desktop = (window as { nexNoteSyncFolder?: DesktopFolder }).nexNoteSyncFolder;
  if (desktop) {
    return {
      deviceName: ({ darwin: 'Mac', win32: 'Windows', linux: 'Linux' } as Record<string, string>)[desktop.platform] ?? 'Computer',
      status: async () => (await desktop.status()).folder,
      choose: async () => (await desktop.choose()).folder ?? null,
      forget: () => desktop.forget(),
      list: () => desktop.list(),
      read: (name) => desktop.read(name),
      write: (name, data) => desktop.write(name, data),
    };
  }
  if (!Capacitor.isNativePlatform() || !Capacitor.isPluginAvailable('NexNoteSync')) return null;
  const plugin = native ??= registerPlugin<NativeFolder>('NexNoteSync');
  return {
    deviceName: 'iPad',
    status: async () => (await plugin.status()).folder ?? null,
    choose: async () => (await plugin.choose()).folder ?? null,
    forget: () => plugin.forget(),
    list: async () => (await plugin.list()).files,
    read: async (name) => (await plugin.read({ name })).data,
    write: async (name, data) => { await plugin.write({ name, data }); },
  };
}
