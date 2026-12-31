'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { createRandomId } from '@/lib/random-id';
import {
  getAllLibraryScores, getDeletedScoreIds, hydrateLibrary, putSyncedScore, readLibraryScoreXml, removeSyncedScore, subscribeToLibrary,
  type LibraryScore,
} from '@/lib/score-library';
import { newSyncState, revisionOf, syncScores, type SyncLibrary, type SyncState } from '@/lib/score-sync';
import { getSyncFolderAccess, type SyncFolderAccess } from '@/lib/sync-folder';

const STATE_KEY = 'nex-note:score-sync';
/** After a change of the library, and how often to look for changes of other devices. */
const AFTER_CHANGE_MS = 2_000;
const LOOK_EVERY_MS = 10_000;

export interface ScoreSync {
  folder: string | null;
  state: 'idle' | 'running' | 'failed';
  /** When the last complete run ended. */
  lastRunAt: number | null;
  /** Ask for a folder. False when the user closed the dialog. */
  start(): Promise<boolean>;
  stop(): Promise<void>;
  runNow(): void;
}

/** The score that is open: it changes under the user's hands only when that is safe. */
export interface OpenScoreAccess {
  id(): string | null;
  mayReplace(): boolean;
  /** Runs `store`; when it stored the version, the app shows it. */
  replace(version: { name: string; xml: string }, store: () => Promise<boolean>): Promise<boolean>;
}

function readState(access: SyncFolderAccess): SyncState {
  try {
    const state = JSON.parse(localStorage.getItem(STATE_KEY) ?? 'null') as SyncState | null;
    if (state?.device?.id && state.scores && state.files) return state;
  } catch { /* start again; both libraries stay complete */ }
  return newSyncState({ id: createRandomId(), name: access.deviceName });
}

function createLibraryAccess(open: OpenScoreAccess): SyncLibrary {
  return {
    entries: getAllLibraryScores,
    deletedIds: getDeletedScoreIds,
    readXml: (id) => readLibraryScoreXml({ id, xml: '' }),
    put(id, version, expected) {
      const unchanged = (entry: LibraryScore | undefined) => (expected === null ? !entry : Boolean(entry) && revisionOf(entry) === expected);
      const store = () => putSyncedScore(id, version, unchanged);
      const shown = getAllLibraryScores().find((entry) => entry.id === id);
      const sameMusic = shown?.contentHash === version.entry.contentHash && shown?.name === version.entry.name;
      return open.id() === id && !sameMusic ? open.replace({ name: version.entry.name, xml: version.xml }, store) : store();
    },
    // A score that is open here goes away only once it is closed.
    remove: async (id, expected) => open.id() !== id && removeSyncedScore(id, (entry) => Boolean(entry) && revisionOf(entry) === expected),
  };
}

/** Keeps the library like the one of the user's other devices, through a folder they share. */
export function useScoreSync({ enabled, open, beforeRun, onConflict }: {
  enabled: boolean;
  open: OpenScoreAccess;
  beforeRun(): Promise<unknown>;
  onConflict(copyNames: string[]): void;
}): ScoreSync | null {
  const [access, setAccess] = useState<SyncFolderAccess | null>(null);
  const [folder, setFolder] = useState<string | null>(null);
  const [state, setState] = useState<ScoreSync['state']>('idle');
  const [lastRunAt, setLastRunAt] = useState<number | null>(null);
  const latest = useRef({ open, beforeRun, onConflict });
  latest.current = { open, beforeRun, onConflict };
  const running = useRef<Promise<void> | null>(null);
  const folderRef = useRef<string | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const found = getSyncFolderAccess();
    setAccess(found);
    void found?.status().then((name) => { folderRef.current = name; setFolder(name); }, () => {});
  }, [enabled]);

  const run = useCallback((): Promise<void> => {
    if (!access || !folderRef.current) return Promise.resolve();
    running.current ??= (async () => {
      setState('running');
      try {
        await hydrateLibrary();
        await latest.current.beforeRun();
        const { open: openScore } = latest.current;
        const syncState = readState(access);
        const { conflicts, waiting } = await syncScores({
          folder: access,
          library: createLibraryAccess(openScore),
          state: syncState,
          saveState: (next) => { if (folderRef.current) localStorage.setItem(STATE_KEY, JSON.stringify(next)); },
          mayReplace: (id) => id !== openScore.id() || openScore.mayReplace(),
        });
        if (conflicts.length) {
          const names = new Map(getAllLibraryScores().map((entry) => [entry.id, entry.name]));
          latest.current.onConflict(conflicts.map(({ copyId }) => names.get(copyId) ?? ''));
        }
        if (!waiting) setLastRunAt(Date.now());
        setState('idle');
      } catch (error) {
        console.warn('The scores could not be synchronized:', error);
        setState('failed');
      } finally {
        running.current = null;
      }
    })();
    return running.current;
  }, [access]);

  useEffect(() => {
    if (!access || !folder) return;
    let soon: ReturnType<typeof setTimeout> | undefined;
    const afterChange = () => { clearTimeout(soon); soon = setTimeout(() => { void run(); }, AFTER_CHANGE_MS); };
    const now = () => { void run(); };
    now();
    const stopListening = subscribeToLibrary(afterChange);
    const look = setInterval(() => { if (document.visibilityState === 'visible') now(); }, LOOK_EVERY_MS);
    // Leaving the app sends what is new, coming back fetches it.
    document.addEventListener('visibilitychange', now);
    window.addEventListener('focus', now);
    window.addEventListener('online', now);
    return () => {
      clearTimeout(soon);
      clearInterval(look);
      stopListening();
      document.removeEventListener('visibilitychange', now);
      window.removeEventListener('focus', now);
      window.removeEventListener('online', now);
    };
  }, [access, folder, run]);

  const forgetState = useCallback(async () => {
    folderRef.current = null;
    await running.current;
    // A new start is a new device: the old counts mean nothing in another folder.
    localStorage.removeItem(STATE_KEY);
  }, []);

  if (!access) return null;
  return {
    folder,
    state,
    lastRunAt,
    async start() {
      const name = await access.choose();
      if (!name) return false;
      await forgetState();
      folderRef.current = name;
      setLastRunAt(null);
      setFolder(name);
      void run();
      return true;
    },
    async stop() {
      await forgetState();
      await access.forget();
      setFolder(null);
      setLastRunAt(null);
      setState('idle');
    },
    runNow: () => { void run(); },
  };
}
