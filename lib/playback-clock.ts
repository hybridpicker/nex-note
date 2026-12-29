// The audible clock: the AudioContext time the listener hears at a given moment.
//
// `AudioContext.currentTime` is the time the audio graph is rendering, which reaches the ear
// `baseLatency + outputLatency` later (tens of milliseconds on built-in speakers, 150-300 ms on
// Bluetooth). The playhead must follow what is heard, smoothly, so it reads this clock instead:
// 1. The pace comes from `currentTime`. It moves in blocks of some 10 ms, but the reading that is
//    least behind `performance.now()` leads one clock to the other within about 1 ms.
// 2. The delay comes from `getOutputTimestamp()` when the engine provides a usable one, otherwise
//    from the declared latencies, averaged over two seconds. On Linux the engine needs some 10 s
//    after the output was opened to find the delay, and reports up to 100 ms on its way to 50,
//    while the sound itself runs evenly. Read directly, the time stamps made the picture jump.
//    A report that has settled is kept on the device, and the next start uses it from its first note.
// A user calibration (for example a Bluetooth headset that under-reports its delay) is added on
// top. It is an addition for unusual outputs, not the mechanism that aligns picture and sound.

export interface AudibleClockSource {
  currentTime: number;
  state?: string;
  baseLatency?: number;
  outputLatency?: number;
  getOutputTimestamp?: () => { contextTime?: number; performanceTime?: number };
}

export interface AudibleClock {
  /** Context time heard at performance time `atMs` (defaults to now). */
  audibleTime(atMs?: number): number;
  /** Seconds between rendering and hearing, averaged. */
  latencySeconds(): number;
  /** Which source the last estimate used. */
  source(): 'output-timestamp' | 'declared-latency';
}

// The output timestamp may lag the render clock by at most this much before it is distrusted.
const MAX_PLAUSIBLE_LATENCY_S = 1.0;
// Between render callbacks currentTime is extrapolated for at most this long.
const MAX_EXTRAPOLATION_S = 0.1;
// The delay is averaged over this time: long enough that the picture never jumps, short enough to follow an
// engine that is still finding the delay.
const DELAY_AVERAGE_S = 2;
// A report that stayed within this range for this long is the delay; until then the engine is still looking for it.
const SETTLED_RANGE_S = 0.005;
const SETTLED_AFTER_S = 2;
// A delay known from the last time gives way only to a report that stayed longer: on its way the engine can creep.
const KNOWN_GIVES_WAY_AFTER_S = 6;
// A delay this far from the average for this long is another output, such as a headset just connected.
const OTHER_OUTPUT_S = 0.08;
const OTHER_OUTPUT_AFTER_S = 1;

function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function declaredOutputLatencySeconds(source: Pick<AudibleClockSource, 'baseLatency' | 'outputLatency'>) {
  const base = finite(source.baseLatency) && source.baseLatency > 0 ? source.baseLatency : 0;
  const output = finite(source.outputLatency) && source.outputLatency > 0 ? source.outputLatency : 0;
  return base + output;
}

/** How far `performance.now()` is ahead of an AudioContext, in ms, steady although `currentTime` moves in blocks. */
export function createContextOffset(kept = 40) {
  let offsets: number[] = [];
  let lastTime: number | null = null;
  return {
    read(contextSeconds: number, nowMs: number) {
      if (contextSeconds === lastTime) return;
      lastTime = contextSeconds;
      const offset = nowMs - contextSeconds * 1000;
      // The context stood still, or was suspended: what was read before no longer counts.
      if (offsets.length && offset - Math.min(...offsets) > MAX_EXTRAPOLATION_S * 1000) offsets = [];
      offsets = [...offsets, offset].slice(-kept);
    },
    value(): number | null { return offsets.length ? Math.min(...offsets) : null; },
    clear() { offsets = []; lastTime = null; },
  };
}

export function createAudibleClock(
  ac: AudibleClockSource,
  options?: {
    now?: () => number;
    /** Extra delay of the output in seconds (user calibration). */
    calibrationSeconds?: () => number;
    /** Where the settled delay of the output is kept for the next start. */
    settledDelay?: { read(): number | null; write(seconds: number): void };
  },
): AudibleClock {
  const now = options?.now ?? (() => performance.now());
  const offset = createContextOffset();
  let delay: number | null = null;
  let averagedS = 0;
  let otherSinceMs: number | null = null;
  let lastReadMs = 0;
  let reports: Array<{ atMs: number; delay: number }> = [];
  let lastSource: ReturnType<AudibleClock['source']> = 'declared-latency';

  /** Context time being rendered at `nowMs`. */
  const renderTime = (nowMs: number) => {
    offset.read(ac.currentTime, nowMs);
    return Math.min((nowMs - offset.value()!) / 1000, ac.currentTime + MAX_EXTRAPOLATION_S);
  };

  /** The delay of the output as the engine sees it at this moment. */
  const reportedDelay = (rendered: number, nowMs: number) => {
    let timestamp: { contextTime?: number; performanceTime?: number } | undefined;
    try {
      timestamp = ac.getOutputTimestamp?.();
    } catch {
      timestamp = undefined;
    }
    if (timestamp && finite(timestamp.contextTime) && finite(timestamp.performanceTime)
      && timestamp.performanceTime > 0 && timestamp.contextTime > 0) {
      const latency = rendered - (timestamp.contextTime + (nowMs - timestamp.performanceTime) / 1000);
      if (latency > -0.005 && latency < MAX_PLAUSIBLE_LATENCY_S) {
        lastSource = 'output-timestamp';
        return Math.max(0, latency);
      }
    }
    lastSource = 'declared-latency';
    return declaredOutputLatencySeconds(ac);
  };

  /** The report once it has settled, before that the delay known from the last time, if it can be the same output. */
  const bestDelay = (reported: number, nowMs: number) => {
    // A pause between two readings says nothing about the time in between.
    if (reports.length && nowMs - reports[reports.length - 1]!.atMs > 500) reports = [];
    reports.push({ atMs: nowMs, delay: reported });
    const known = options?.settledDelay?.read() ?? null;
    const neededMs = (known == null ? SETTLED_AFTER_S : KNOWN_GIVES_WAY_AFTER_S) * 1000;
    while (reports.length > 1 && nowMs - reports[1]!.atMs >= neededMs) reports.shift();
    if (nowMs - reports[0]!.atMs >= neededMs) {
      const delays = reports.map((report) => report.delay);
      if (Math.max(...delays) - Math.min(...delays) < SETTLED_RANGE_S) {
        const settled = delays.reduce((sum, value) => sum + value, 0) / delays.length;
        if (known == null || Math.abs(settled - known) > 0.002) options?.settledDelay?.write(settled);
        return settled;
      }
    }
    return known != null && Math.abs(reported - known) < OTHER_OUTPUT_S ? known : reported;
  };

  const readDelay = (reported: number, nowMs: number) => {
    const elapsedS = Math.min(0.1, Math.max(0, (nowMs - lastReadMs) / 1000));
    lastReadMs = nowMs;
    const isOther = delay != null && Math.abs(reported - delay) > OTHER_OUTPUT_S;
    otherSinceMs = isOther ? otherSinceMs ?? nowMs : null;
    if (delay == null || (otherSinceMs != null && nowMs - otherSinceMs > OTHER_OUTPUT_AFTER_S * 1000)) {
      delay = reported;
      averagedS = 0;
      otherSinceMs = null;
      return;
    }
    averagedS = Math.min(DELAY_AVERAGE_S, averagedS + elapsedS);
    if (averagedS > 0) delay += (reported - delay) * (elapsedS / averagedS);
  };

  const audibleTime = (atMs?: number) => {
    const nowMs = now();
    const rendered = renderTime(nowMs);
    readDelay(bestDelay(reportedDelay(rendered, nowMs), nowMs), nowMs);
    return rendered + ((atMs ?? nowMs) - nowMs) / 1000 - delay! - (options?.calibrationSeconds?.() ?? 0);
  };

  return {
    audibleTime,
    latencySeconds: () => (delay ?? declaredOutputLatencySeconds(ac)) + (options?.calibrationSeconds?.() ?? 0),
    source: () => lastSource,
  };
}

// ── User latency calibration ─────────────────────────────────────────────────────────────
// Extra output delay the engine does not report (some Bluetooth headsets). Positive values
// move the picture later. Stored per device; 0 by default.

export const PLAYBACK_LATENCY_CALIBRATION_KEY = 'nex-note:playback-latency-ms';
export const MAX_PLAYBACK_LATENCY_CALIBRATION_MS = 500;
let cachedCalibrationMs: number | null = null;

function clampCalibrationMs(value: number) {
  if (!Number.isFinite(value)) return 0;
  return Math.max(-MAX_PLAYBACK_LATENCY_CALIBRATION_MS, Math.min(MAX_PLAYBACK_LATENCY_CALIBRATION_MS, Math.round(value)));
}

/** The settled delay of this device's output, kept between starts. */
export const settledOutputDelay = {
  key: 'nex-note:output-delay-ms',
  cached: undefined as number | null | undefined,
  read(): number | null {
    if (settledOutputDelay.cached === undefined) {
      let value = Number.NaN;
      try { value = Number.parseFloat(globalThis.localStorage?.getItem(settledOutputDelay.key) ?? '') / 1000; } catch { /* Private mode. */ }
      settledOutputDelay.cached = value >= 0 && value < MAX_PLAUSIBLE_LATENCY_S ? value : null;
    }
    return settledOutputDelay.cached;
  },
  write(seconds: number) {
    settledOutputDelay.cached = seconds;
    try { globalThis.localStorage?.setItem(settledOutputDelay.key, (seconds * 1000).toFixed(1)); } catch { /* Kept for this session. */ }
  },
};

export function readPlaybackLatencyCalibrationMs() {
  if (cachedCalibrationMs != null) return cachedCalibrationMs;
  let value = 0;
  try {
    value = clampCalibrationMs(Number.parseFloat(globalThis.localStorage?.getItem(PLAYBACK_LATENCY_CALIBRATION_KEY) ?? '0'));
  } catch {
    value = 0;
  }
  cachedCalibrationMs = value;
  return value;
}

export function readPlaybackLatencyCalibrationSeconds() {
  return readPlaybackLatencyCalibrationMs() / 1000;
}

export function writePlaybackLatencyCalibrationMs(value: number) {
  cachedCalibrationMs = clampCalibrationMs(value);
  try {
    globalThis.localStorage?.setItem(PLAYBACK_LATENCY_CALIBRATION_KEY, String(cachedCalibrationMs));
  } catch {
    // Private mode: keep the value for this session.
  }
  return cachedCalibrationMs;
}
