import { GITHUB_REPO_URL } from './site/release-links';

/** What the desktop app knows about a newer Release (electron/release-updates.cjs). */
export type UpdateState = {
  status: 'none' | 'available' | 'downloading' | 'ready' | 'error';
  version: string | null;
  currentVersion: string;
  percent: number;
  mode: 'in-app' | 'package-manager';
  /** The start of the app this state belongs to. */
  run: number;
  /** Counts how often the user asked for a check that found something. */
  attention: number;
};

export type UpdateAction = 'download' | 'restart' | 'check';

/** "Later", as the window remembers it. */
export type UpdateDismissal = { version: string; run: number; attention: number; at: number };

export const UPDATE_DISMISSAL_KEY = 'nex-note:update-later';
export const UPDATE_DISMISSAL_MS = 24 * 60 * 60 * 1000;

export function dismissUpdate(state: UpdateState, now: number): UpdateDismissal {
  return { version: state.version ?? '', run: state.run, attention: state.attention, at: now };
}

export function parseDismissal(raw: string | null): UpdateDismissal | null {
  try {
    const value = JSON.parse(raw ?? 'null') as Partial<UpdateDismissal> | null;
    return value && typeof value.version === 'string' && [value.run, value.attention, value.at].every(Number.isFinite)
      ? value as UpdateDismissal
      : null;
  } catch {
    return null;
  }
}

/** "Later" holds for this start of the app, for a day, and for this version, unless the user asks again. */
export function showsUpdate(state: UpdateState | null, dismissal: UpdateDismissal | null, now: number): boolean {
  if (!state || state.status === 'none' || !state.version) return false;
  if (state.status === 'downloading' || !dismissal) return true;
  return dismissal.version !== state.version
    || dismissal.run !== state.run
    || dismissal.attention !== state.attention
    || now < dismissal.at
    || now - dismissal.at >= UPDATE_DISMISSAL_MS;
}

export function releasePageUrl(version: string) {
  return `${GITHUB_REPO_URL}/releases/tag/v${encodeURIComponent(version)}`;
}
