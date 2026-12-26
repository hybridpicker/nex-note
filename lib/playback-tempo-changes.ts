// "rit.", "rall." and "accel." are words to MuseScore's importer and to our own renderer. Before either
// sees the score, the change is written out as one tempo per quarter note, so that the sound and the
// playhead slow down together. The factors are those of MuseScore's gradual tempo changes.
import type { Document, Element } from '@xmldom/xmldom';

const GRADUAL = /^(?:(poco|un poco|molto)\s+)?(?:poco a poco\s+)?(rit(?:\.|ard\.?|ardando)?|rall(?:\.|entando)?|allarg(?:\.|ando)?|accel(?:\.|erando)?|string(?:\.|endo)?)(?=$|[\s,;])/i;
const RESTORE = /^a tempo\b/i;
const FIRST_TEMPO = /^tempo (?:i|1|primo)\b/i;
const MAY_CHANGE = />\s*(?:poco |un poco |molto |poco a poco )*(?:rit|rall|allarg|accel|string)/i;

const SLOWER = 0.75;
const FASTER = 1.33;
const DEFAULT_BPM = 120;
/** Without a tempo mark to end it, a change farther from the end of the score stays within this and the next bar. */
const REACH_IN_BARS = 8;

type Mark =
  | { at: number; bar: number; kind: 'tempo'; bpm: number }
  | { at: number; bar: number; kind: 'gradual'; factor: number; /** Where its dashed line ends. */ to?: number }
  | { at: number; bar: number; kind: 'restore' | 'first' };
export interface TempoStep { at: number; bpm: number }

/** How much of the tempo is left at the end of "rit.", "molto rall." or "poco accel.", or null for other words. */
export function gradualTempoFactor(words: string): number | null {
  const match = GRADUAL.exec(words.trim());
  if (!match) return null;
  const change = (/^(accel|string)/i.test(match[2]!) ? FASTER : SLOWER) - 1;
  const degree = match[1]?.toLowerCase();
  return 1 + change * (degree === 'molto' ? 1.5 : degree ? 0.5 : 1);
}

/** The tempi between the marks. Positions are quarter notes from the beginning; `bars` holds the start of every bar and the end. */
export function gradualTempoSteps(marks: Mark[], bars: number[]): TempoStep[] {
  const end = bars[bars.length - 1] ?? 0;
  const steps: TempoStep[] = [];
  let bpm = DEFAULT_BPM;
  let steady = DEFAULT_BPM;
  let first: number | null = null;
  marks.forEach((mark, index) => {
    if (mark.kind === 'tempo') {
      bpm = steady = mark.bpm;
      first ??= mark.bpm;
      return;
    }
    if (mark.kind !== 'gradual') {
      const wanted = mark.kind === 'first' ? first ?? DEFAULT_BPM : steady;
      if (wanted !== bpm) steps.push({ at: mark.at, bpm: wanted });
      bpm = steady = wanted;
      return;
    }
    const next = marks.slice(index + 1).find((entry) => entry.at > mark.at);
    const lastBar = bars.length - 2;
    const until = mark.to !== undefined && mark.to > mark.at ? Math.min(mark.to, next?.at ?? end)
      : next && next.bar - mark.bar <= REACH_IN_BARS ? next.at
      : !next && lastBar - mark.bar < REACH_IN_BARS ? end
        : null;
    const stop = until ?? Math.min(end, bars[mark.bar + 2] ?? end);
    const count = Math.max(1, Math.ceil(stop - mark.at));
    const from = bpm;
    for (let step = 0; step < count; step += 1) {
      bpm = from * (1 + (mark.factor - 1) * (count === 1 ? 1 : step / (count - 1)));
      steps.push({ at: mark.at + step, bpm });
    }
    if (until === null) {
      bpm = steady;
      steps.push({ at: stop, bpm });
    }
  });
  return steps.filter((step) => step.at < end);
}

const childrenOf = (element: Element) => Array.from(element.childNodes).filter((node) => node.nodeType === 1) as Element[];
const numberIn = (element: Element | undefined, tag: string) => {
  const value = Number(element?.getElementsByTagName(tag)[0]?.textContent);
  return Number.isFinite(value) ? value : 0;
};

/** Positions as whole numbers, so that triplets meet the notes of other parts. */
const tick = (quarters: number) => Math.round(quarters * 960);

/** Walks the bars of a part; positions are quarter notes. `notes` holds the first note that begins at a tick. */
function walk(part: Element, visit: (direction: Element, bar: number, inBar: number) => void) {
  let divisions = 1;
  return childrenOf(part).filter((child) => child.tagName === 'measure').map((measure, bar) => {
    let position = 0;
    let length = 0;
    const notes = new Map<number, Element>();
    for (const child of childrenOf(measure)) {
      if (child.tagName === 'attributes') divisions = numberIn(child, 'divisions') || divisions;
      else if (child.tagName === 'backup') position -= numberIn(child, 'duration') / divisions;
      else if (child.tagName === 'forward') position += numberIn(child, 'duration') / divisions;
      else if (child.tagName === 'note') {
        if (child.getElementsByTagName('chord').length) continue;
        const at = tick(position);
        if (!notes.has(at)) notes.set(at, child);
        if (!child.getElementsByTagName('grace').length) position += numberIn(child, 'duration') / divisions;
      } else if (child.tagName === 'direction') visit(child, bar, Math.max(0, position + numberIn(child, 'offset') / divisions));
      length = Math.max(length, position);
    }
    return { length, notes };
  });
}

function readTempo(direction: Element) {
  const sound = childrenOf(direction).find((child) => child.tagName === 'sound')?.getAttribute('tempo');
  if (Number(sound) > 0) return Number(sound);
  const metronome = direction.getElementsByTagName('metronome')[0];
  const perMinute = Number(metronome?.getElementsByTagName('per-minute')[0]?.textContent);
  if (!metronome || !(perMinute > 0)) return null;
  const unit = { whole: 4, half: 2, quarter: 1, eighth: 0.5, '16th': 0.25 }[metronome.getElementsByTagName('beat-unit')[0]?.textContent?.trim() ?? 'quarter'] ?? 1;
  return perMinute * unit * (metronome.getElementsByTagName('beat-unit-dot').length ? 1.5 : 1);
}

function tempoDirection(doc: Document, bpm: number) {
  const text = String(Math.round(bpm * 100) / 100);
  const add = (parent: Element, tag: string, content?: string) => {
    const child = doc.createElement(tag);
    if (content !== undefined) child.appendChild(doc.createTextNode(content));
    parent.appendChild(child);
    return child;
  };
  const direction = doc.createElement('direction');
  const metronome = add(add(direction, 'direction-type'), 'metronome');
  add(metronome, 'beat-unit', 'quarter');
  add(metronome, 'per-minute', text);
  add(direction, 'sound').setAttribute('tempo', text);
  return direction;
}

/** Writes the tempi of every gradual change between the notes; returns how many. */
export function writeOutTempoChanges(doc: Document, xml: string): number {
  if (!MAY_CHANGE.test(xml)) return 0;
  const parts = Array.from(doc.getElementsByTagName('part'));
  const found: Array<{ bar: number; inBar: number; mark: Omit<Mark, 'at' | 'bar'>; end?: { bar: number; inBar: number } }> = [];
  const walked = parts.map((part) => { const open = new Map<string, typeof found[number]>(); return walk(part, (direction, bar, inBar) => {
    const bpm = readTempo(direction);
    if (bpm) {
      found.push({ bar, inBar, mark: { kind: 'tempo', bpm } as Omit<Mark, 'at' | 'bar'> });
      return;
    }
    for (const node of Array.from(direction.getElementsByTagName('words'))) {
      const words = node.textContent?.trim() ?? '';
      const factor = gradualTempoFactor(words);
      if (factor !== null) found.push({ bar, inBar, mark: { kind: 'gradual', factor } as Omit<Mark, 'at' | 'bar'> });
      else if (RESTORE.test(words)) found.push({ bar, inBar, mark: { kind: 'restore' } });
      else if (FIRST_TEMPO.test(words)) found.push({ bar, inBar, mark: { kind: 'first' } });
    }
    for (const dashes of Array.from(direction.getElementsByTagName('dashes'))) {
      const number = dashes.getAttribute('number') ?? '1';
      const last = found[found.length - 1];
      if (dashes.getAttribute('type') === 'start') {
        if (last?.mark.kind === 'gradual' && last.bar === bar && last.inBar === inBar) open.set(number, last);
      } else if (dashes.getAttribute('type') === 'stop') {
        const words = open.get(number);
        if (words) words.end = { bar, inBar };
        open.delete(number);
      }
    }
  }); });
  const lead = walked[0] ?? [];
  if (!found.some((entry) => entry.mark.kind === 'gradual')) return 0;

  const starts = [0];
  lead.forEach((_, bar) => starts.push(starts[bar]! + Math.max(...walked.map((bars) => bars[bar]?.length ?? 0))));
  const marks: Mark[] = [];
  for (const { bar, inBar, mark, end } of found) {
    const at = (starts[bar] ?? 0) + inBar;
    // The same word over several parts is one change.
    if (!marks.some((entry) => entry.at === at && entry.kind === mark.kind)) marks.push({ ...mark, at, bar, ...(end ? { to: (starts[end.bar] ?? 0) + end.inBar } : {}) } as Mark);
  }
  marks.sort((a, b) => a.at - b.at || (a.kind === 'tempo' ? -1 : b.kind === 'tempo' ? 1 : 0));

  const steps = gradualTempoSteps(marks, starts);
  // MuseScore drops tempi with an <offset>, so each one stands before a note: the first that begins at its
  // place or later, unless the next tempo is due by then.
  const notes = new Map<number, Element>();
  walked.forEach((bars) => bars.forEach((bar, index) => bar.notes.forEach((note, inBar) => {
    const at = tick(starts[index]!) + inBar;
    if (!notes.has(at)) notes.set(at, note);
  })));
  const places = [...notes.keys()].sort((a, b) => a - b);
  let written = 0;
  steps.forEach((step, index) => {
    const place = places.find((at) => at >= tick(step.at));
    if (place === undefined || (steps[index + 1] && tick(steps[index + 1]!.at) <= place)) return;
    const note = notes.get(place)!;
    note.parentNode!.insertBefore(tempoDirection(doc, step.bpm), note);
    written += 1;
  });
  return written;
}
