import type { ScoreCommand } from '@/src/shared/schemas/score-command';

/** An edit of an agent on its way to the window that has the score open. */
export interface LiveEdit {
  id: string;
  commands: ScoreCommand[];
  explanation: string;
  /** The score the edit was planned for; the window refuses it for any other. */
  baseFingerprint: string;
}

/** What the window did with it. */
export type LiveEditAnswer =
  | { status: 'applied'; scoreKey: string; revision: number; xml: string }
  | { status: 'stale' }
  | { status: 'rejected'; reason: string };
