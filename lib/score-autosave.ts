/**
 * The one write path from the open score to the library.
 *
 * `offer` takes the music as it stands after every change. The first change after a pause is written
 * at once, later ones at most `minGapMs` apart. The app also calls `flush` before it draws a score:
 * drawing a large one blocks the page for seconds, timers included, and a write that has been handed
 * to the browser finishes without the page. A score that could not be written stays pending and is
 * tried again; it never counts as saved.
 */

export type SaveState = 'idle' | 'unsaved' | 'saving' | 'saved' | 'failed';

export interface ScoreSnapshot {
  id: string;
  name: string;
  xml: string;
}

export interface ScoreAutosaveOptions {
  /** Hands the write to the browser before it returns; resolves when the write is complete. */
  write: (snapshot: ScoreSnapshot) => Promise<void>;
  onStateChange?: (state: SaveState, error?: unknown) => void;
  minGapMs?: number;
  retryMs?: number;
}

function sameMusic(a: ScoreSnapshot | undefined, b: ScoreSnapshot) {
  return Boolean(a) && a!.id === b.id && a!.name === b.name && a!.xml === b.xml;
}

export class ScoreAutosave {
  private readonly options: Required<ScoreAutosaveOptions>;
  /** Music nobody has handed to the browser yet, by score. */
  private readonly pending = new Map<string, ScoreSnapshot>();
  private readonly inFlight = new Set<Promise<void>>();
  /** What was handed over last, by score, so the same music is not written twice. */
  private readonly handedOver = new Map<string, ScoreSnapshot>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private lastWriteAt = Number.NEGATIVE_INFINITY;
  private current: SaveState = 'idle';

  constructor(options: ScoreAutosaveOptions) {
    this.options = { onStateChange: () => {}, minGapMs: 400, retryMs: 5_000, ...options };
  }

  get state() { return this.current; }

  get hasUnwrittenMusic() { return this.pending.size > 0 || this.inFlight.size > 0; }

  offer(snapshot: ScoreSnapshot) {
    if (sameMusic(this.pending.get(snapshot.id) ?? this.handedOver.get(snapshot.id), snapshot)) return;
    this.pending.set(snapshot.id, snapshot);
    this.setState('unsaved');
    this.schedule(Math.max(0, this.lastWriteAt + this.options.minGapMs - Date.now()));
  }

  /** Hand everything to the browser now. Resolves with true when nothing unwritten is left. */
  async flush(): Promise<boolean> {
    do {
      this.handOver();
      await Promise.all(this.inFlight);
      // Music handed over by the timer meanwhile is still on its way: wait for that too.
    } while (this.hasUnwrittenMusic && this.current !== 'failed');
    return !this.hasUnwrittenMusic;
  }

  /** Give up the unwritten changes of a score; only after the user has said so. */
  discard(id: string) {
    this.pending.delete(id);
    this.handedOver.delete(id);
    if (this.hasUnwrittenMusic) return;
    this.clearTimer();
    this.setState('idle');
  }

  dispose() { this.clearTimer(); }

  private handOver() {
    this.clearTimer();
    if (this.pending.size === 0) return;
    const snapshots = [...this.pending.values()];
    this.pending.clear();
    this.lastWriteAt = Date.now();
    this.setState('saving');
    for (const snapshot of snapshots) {
      this.handedOver.set(snapshot.id, snapshot);
      let failure: unknown;
      let failed = false;
      const write = this.options.write(snapshot).catch((error) => {
        failed = true;
        failure = error;
      }).then(() => {
        this.inFlight.delete(write);
        if (failed) {
          // Newer music of the same score, if there is any, takes the place of what failed.
          if (this.handedOver.get(snapshot.id) === snapshot) {
            this.handedOver.delete(snapshot.id);
            if (!this.pending.has(snapshot.id)) this.pending.set(snapshot.id, snapshot);
          }
          this.setState('failed', failure);
          if (this.pending.size > 0) this.schedule(this.options.retryMs);
        } else if (!this.hasUnwrittenMusic) {
          this.setState('saved');
        }
      });
      this.inFlight.add(write);
    }
  }

  private schedule(delay: number) {
    this.clearTimer();
    this.timer = setTimeout(() => {
      this.timer = null;
      this.handOver();
    }, delay);
  }

  private clearTimer() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private setState(state: SaveState, error?: unknown) {
    if (this.current === state && state !== 'failed') return;
    this.current = state;
    this.options.onStateChange(state, error);
  }
}
