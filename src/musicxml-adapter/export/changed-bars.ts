import type { ScoreDocumentModel } from '@/src/score-core/model/types';

/*
 * What the text of every bar depends on, so that an export after an edit writes only the bars that
 * changed (SP2 in docs/first-class-editor-ledger.md). Everything is kept as text: a document may be
 * changed in place after its export, and a kept object would then say that nothing had changed.
 */

export interface ExportSnapshot {
  /** All that is not said bar by bar. Another text here means a whole export. */
  whole: string;
  /** By part and bar: attributes, barlines, breaks. What holds on after the bar is among them. */
  frames: string[][];
  /** By part and bar: notes, directions, and the slurs, beams, lyrics and the like of its notes. */
  contents: string[][];
}

export interface TieStops { has(eventId: string): boolean; get(eventId: string): string | undefined }

/** Null when the bars of a score cannot be told apart by their place and number. */
export function snapshotForExport(document: ScoreDocumentModel, tieStops: TieStops[]): ExportSnapshot | null {
  const {
    score, slurs, beams, tuplets, graceNotes, lyricLines, tremolos, glissandos, arpeggios, fermataEventIds,
    // Not written to the file.
    index: _index, revision: _revision, chordGroups: _chordGroups,
    ...rest
  } = document;
  const { parts, ...scoreRest } = score;
  const outside: string[] = [JSON.stringify(rest), JSON.stringify(scoreRest)];
  const frames: string[][] = [];
  const pieces: string[][][] = [];
  const placeOf = new Map<string, string[]>();

  for (const [partIndex, part] of parts.entries()) {
    const { staves, ...partRest } = part;
    outside.push(JSON.stringify(partRest));
    const bars = staves.find((staff) => staff.measures.length > 0)?.measures ?? [];
    if (new Set(bars.map((bar) => bar.measureNumber)).size !== bars.length) return null;
    const countsBars = staves.some((staff) => staff.measures.some((measure) => measure.multiMeasureRest || measure.measureRepeat));
    const partFrames: string[] = bars.map(() => '');
    const partPieces: string[][] = bars.map(() => []);
    for (const staff of staves) {
      outside.push(`${staff.id} ${staff.staffIndex} ${staff.measures.length}`);
      if (staff.measures.length === 0) continue;
      if (staff.measures.length !== bars.length) return null;
      for (const [bar, measure] of staff.measures.entries()) {
        if (measure.measureNumber !== bars[bar]!.measureNumber) return null;
        const { voices, directions, sourceMeasureNumber: _source, ...frame } = measure;
        partFrames[bar] += JSON.stringify(frame);
        // A collected rest counts the empty bars behind it, and a repeat sign the bars it repeats.
        if (countsBars) partFrames[bar] += voices.every((voice) => voice.events.every((event) => event.kind === 'rest'));
        const place = partPieces[bar]!;
        place.push(JSON.stringify(directions), JSON.stringify(voices));
        for (const voice of voices) {
          for (const event of voice.events) {
            placeOf.set(event.id, place);
            if (tieStops[partIndex]!.has(event.id)) place.push(`tie ${event.id} ${tieStops[partIndex]!.get(event.id) ?? ''}`);
          }
        }
      }
    }
    frames.push(partFrames);
    pieces.push(partPieces);
  }

  const note = (eventIds: readonly (string | null | undefined)[], text: string, ownBarOnly = false) => {
    const places = new Set(eventIds.map((id) => (id ? placeOf.get(id) : undefined)));
    if (places.has(undefined) || (ownBarOnly && places.size > 1)) outside.push(text);
    for (const place of places) place?.push(text);
  };
  for (const slur of slurs) note([slur.startEventId, slur.stopEventId], `slur ${JSON.stringify({ ...slur, id: '' })}`);
  // Which of two beams over one note is written depends on both of them, so on the bars of both.
  for (const beam of beams) note(beam.eventIds, `beam ${JSON.stringify({ ...beam, id: '' })}`, true);
  for (const tuplet of tuplets) note(tuplet.eventIds, `tuplet ${JSON.stringify({ ...tuplet, id: '' })}`);
  for (const grace of graceNotes) note([grace.eventId], `grace ${JSON.stringify({ ...grace, id: '' })}`);
  for (const line of lyricLines) note([line.eventId], `lyric ${JSON.stringify({ ...line, id: '' })}`);
  for (const tremolo of tremolos) note([tremolo.eventId], `tremolo ${JSON.stringify({ ...tremolo, id: '' })}`);
  for (const glissando of glissandos) note([glissando.startEventId, glissando.stopEventId], `glissando ${JSON.stringify({ ...glissando, id: '' })}`);
  for (const arpeggio of arpeggios) note([arpeggio.eventId], `arpeggio ${JSON.stringify({ ...arpeggio, id: '' })}`);
  for (const id of fermataEventIds) note([id], `fermata ${id}`);

  return { whole: outside.join('\n'), frames, contents: pieces.map((bars) => bars.map((texts) => texts.join('\n'))) };
}

export interface BarPlace { part: number; bar: number }

/** The bars to write again, or null when the whole file has to be. */
export function changedBars(before: ExportSnapshot, after: ExportSnapshot): BarPlace[] | null {
  if (before.whole !== after.whole || before.frames.length !== after.frames.length) return null;
  const changed: BarPlace[] = [];
  let count = 0;
  for (const [part, frames] of after.frames.entries()) {
    if (before.frames[part]!.length !== frames.length) return null;
    for (const [bar, frame] of frames.entries()) {
      if (before.frames[part]![bar] !== frame) return null;
      count += 1;
      if (before.contents[part]![bar] !== after.contents[part]![bar]) changed.push({ part, bar });
    }
  }
  return changed.length * 2 > count ? null : changed;
}

/** The file cut at its bars: `text` holds what is between them at even places and the bars at odd ones. */
export interface FileBars { text: string[]; places: number[][] }

/** Null when the file is not laid out part by part with its bars side by side, as the export writes it. */
export function cutAtBars(xml: string): FileBars | null {
  const text: string[] = [];
  const places: number[][] = [];
  let cursor = 0;
  let part = xml.indexOf('<part ');
  while (part >= 0) {
    const end = xml.indexOf('</part>', part);
    if (end < 0) return null;
    const bars: number[] = [];
    let from = xml.indexOf('<measure ', part);
    while (from >= 0 && from < end) {
      const open = xml.indexOf('>', from);
      const close = xml.indexOf('</measure>', from) + '</measure>'.length;
      if (open < 0 || xml[open - 1] === '/' || close < from || close > end) return null;
      text.push(xml.slice(cursor, from), xml.slice(from, close));
      bars.push(text.length - 1);
      cursor = close;
      from = xml.indexOf('<measure ', close);
    }
    places.push(bars);
    part = xml.indexOf('<part ', end);
  }
  text.push(xml.slice(cursor));
  return { text, places };
}
