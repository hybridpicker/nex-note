import { barOf, readMeasures } from '@/src/nex-note/agent/read-measures';
import type { DocumentDiagnostic } from '@/src/score-core/commands/apply-document-commands';
import type { ScoreDocumentModel } from '@/src/score-core/model/types';

const KEYS = ['Cb', 'Gb', 'Db', 'Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#'];
const MINORS = ['Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#', 'G#', 'D#', 'A#'];
/** Marks worth a place in the overview: they divide the piece or set its pace. */
const LANDMARKS = new Set(['rehearsal', 'metronome', 'segno', 'coda', 'tocoda', 'dacapo', 'dalsegno', 'fine']);

/** How a piece is laid out: everything an agent needs to choose its bars, and no notes. */
export function describeScore(document: ScoreDocumentModel) {
  const staff = document.score.parts[0]?.staves[0];
  const bar = barOf(document);
  const keys: Array<Record<string, unknown>> = [];
  const meters: Array<Record<string, unknown>> = [];
  const repeats: Array<Record<string, unknown>> = [];
  for (const measure of staff?.measures ?? []) {
    for (const attributes of measure.attributes) {
      const { keyFifths: fifths, time } = attributes;
      if (fifths !== undefined) keys.push({ ...bar(measure.measureNumber), fifths, key: `${KEYS[fifths + 7] ?? '?'} major or ${MINORS[fifths + 7] ?? '?'} minor` });
      if (time) meters.push({ ...bar(measure.measureNumber), time: `${time.beatGroups?.join('+') ?? time.beats}/${time.beatType}` });
    }
    const signs = { leftBarline: measure.leftBarline, rightBarline: measure.rightBarline, endingStarts: measure.leftEnding?.text ?? measure.leftEnding?.number };
    if (Object.values(signs).some((sign) => sign && sign !== 'regular')) repeats.push({ ...bar(measure.measureNumber), ...signs });
  }
  const marks = document.score.parts.flatMap((part) => part.staves).flatMap((entry) => entry.measures).flatMap((measure) => measure.directions
    .filter((direction) => LANDMARKS.has(direction.kind))
    .map((direction) => ({ ...bar(measure.measureNumber), kind: direction.kind, text: direction.text, value: direction.value })));
  return {
    ...Object.fromEntries(Object.entries(document.metadata).filter(([, value]) => value)),
    totalMeasures: staff?.measures.length ?? 0,
    ...(staff?.measures[0]?.implicit ? { pickup: 'Bar 1 is an upbeat and has no number on the page.' } : {}),
    parts: readMeasures(document, { startMeasureNumber: 0, endMeasureNumber: -1 }).parts.map((part, index) => {
      const own = document.score.parts[index]!;
      return {
        ...part,
        ...(own.tabTunings?.length ? { tablatureStaves: own.tabTunings.map((tuning) => tuning.staffIndex) } : {}),
        // "1: 1, 2; 2: 5" would have to be explained; the voices of each staff need no words.
        voicesOfStaves: Object.fromEntries(own.staves.map((entry) => [entry.staffIndex, [...new Set(entry.measures.flatMap((measure) => measure.voices.map((voice) => voice.voiceId)))].sort((a, b) => a - b)])),
      };
    }),
    keys, meters,
    ...(repeats.length ? { barlines: repeats } : {}),
    ...(marks.length ? { marks } : {}),
  };
}

/** What changed apart from the music in the bars, each in a few words: an agent would not see it in the notes. */
export function otherChanges(before: ScoreDocumentModel, after: ScoreDocumentModel) {
  const changes: string[] = [];
  const say = (what: string, old: unknown, now: unknown) => { if (JSON.stringify(old) !== JSON.stringify(now)) changes.push(`${what}: ${old === undefined || old === '' ? 'none' : typeof old === 'object' ? 'changed' : old}${typeof now === 'object' ? '' : ` -> ${now === undefined || now === '' ? 'none' : now}`}`); };
  const barsOf = (document: ScoreDocumentModel) => document.score.parts[0]?.staves[0]?.measures ?? [];
  say('number of bars', barsOf(before).length, barsOf(after).length);
  for (const field of ['title', 'subtitle', 'composer', 'lyricist', 'arranger', 'copyright'] as const) say(field, before.metadata[field], after.metadata[field]);
  for (const part of after.score.parts) {
    const old = before.score.parts.find((entry) => entry.id === part.id);
    const name = part.name || part.id;
    if (!old) { changes.push(`new part: ${name} (${part.id})`); continue; }
    for (const field of ['name', 'abbreviation', 'instrumentName', 'soundId', 'chromaticTranspose', 'capo', 'tabTunings'] as const) say(`${field} of ${name}`, old[field], part[field]);
  }
  for (const part of before.score.parts) if (!after.score.parts.some((entry) => entry.id === part.id)) changes.push(`part removed: ${part.name || part.id}`);
  say('order of the parts', before.score.parts.map((part) => part.id).filter((id) => after.score.parts.some((part) => part.id === id)).join(', '), after.score.parts.map((part) => part.id).filter((id) => before.score.parts.some((part) => part.id === id)).join(', '));
  say('swing', before.swingRatio, after.swingRatio);
  say('concert pitch', Boolean(before.concertPitch), Boolean(after.concertPitch));
  const breaks = (document: ScoreDocumentModel, kind: 'newSystem' | 'newPage') => barsOf(document).filter((measure) => measure.print?.[kind]).map((measure) => measure.measureNumber).join(', ');
  say('bars that begin a system', breaks(before, 'newSystem'), breaks(after, 'newSystem'));
  say('bars that begin a page', breaks(before, 'newPage'), breaks(after, 'newPage'));
  const layout = (document: ScoreDocumentModel) => [document.layoutHints, document.pageSetup, document.partLayouts, document.score.partGroups];
  if (JSON.stringify(layout(before)) !== JSON.stringify(layout(after))) changes.push('layout: changed, see_page shows it');
  return changes;
}

/** The same finding comes once for each staff and voice; an agent needs it once. Notes on how it was done are left out. */
export function findingsOf(diagnostics: readonly DocumentDiagnostic[], known: readonly DocumentDiagnostic[] = []) {
  const old = new Set(known.map((finding) => finding.message));
  const findings = new Map<string, DocumentDiagnostic>();
  for (const finding of diagnostics) {
    if (finding.level === 'info' || finding.code === 'legacy_fallback' || old.has(finding.message)) continue;
    findings.set(finding.message, finding);
  }
  return [...findings.values()].map(({ level, code, message }) => ({ level, code, message }));
}
