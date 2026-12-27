import { DEFAULT_PAGE_SETUP, type PageSetup } from '../layout/page-setup';
import { exportCoreToMusicXml } from '@/src/musicxml-adapter/export/export-core-to-musicxml';
import type { PartLayout } from '@/src/layout/part-layout';
import { instrumentNameOnPage } from '@/src/render-bridge/osmd/engraved-xml';
import { buildEffectiveMeasureTimingsFromStaff } from './measure-timing';
import { toWritten } from './concert-pitch';
import { systemMarksOf } from './part-arrangement';
import type { DirectionNode, MeasureNode, PartNode, ScoreDocumentModel } from './model/types';

/*
 * A part is a view of the score, never a copy: the same notes with the same ids, a layout of its own. What
 * is corrected in the score is corrected in the part, and the other way round.
 */

export interface PartView { document: ScoreDocumentModel; xml: string }

const isEmpty = (measure: MeasureNode | undefined) => Boolean(measure) && measure!.voices.every((voice) => voice.events.every((event) => event.kind === 'rest'));

/** Whether something in or before a bar has to be seen, so that a collected rest cannot run over it. */
function startsAnew(part: PartNode, index: number, layout: PartLayout) {
  const number = part.staves[0]!.measures[index]!.measureNumber;
  if (layout.systemBreaks?.includes(number) || layout.pageBreaks?.includes(number)) return true;
  return part.staves.some((staff) => {
    const measure = staff.measures[index]!;
    const before = staff.measures[index - 1];
    return measure.directions.length > 0
      || measure.attributes.some((attribute) => attribute.time || attribute.keyFifths != null || attribute.clefs.length > 0)
      || Boolean(measure.clefChanges || measure.leftBarline || measure.leftEnding || measure.measureRepeat || measure.implicit)
      || Boolean(before && ((before.rightBarline && before.rightBarline !== 'regular') || before.rightEnding || before.implicit));
  });
}

/** Marks runs of empty bars as one rest, as MuseScore does in parts. */
function collectRests(document: ScoreDocumentModel, part: PartNode, layout: PartLayout) {
  const [first] = part.staves;
  const held = (measure: MeasureNode) => measure.voices.some((voice) => voice.events.some((event) => document.fermataEventIds.has(event.id)));
  const empty = (index: number) => part.staves.every((staff) => isEmpty(staff.measures[index]) && !held(staff.measures[index]!));
  for (let start = 0; start < first!.measures.length; start += 1) {
    if (!empty(start)) continue;
    let end = start + 1;
    while (end < first!.measures.length && empty(end) && !startsAnew(part, end, layout)) end += 1;
    for (const staff of part.staves) staff.measures[start]!.multiMeasureRest = end - start > 1 ? end - start : undefined;
    start = end - 1;
  }
}

/** Gives a part what stands over the top staff of the score for everyone. */
export function addSystemMarks(top: PartNode, part: PartNode) {
  const forAll = systemMarksOf(top);
  // The lines of the part keep their numbers; those that come in count on from there.
  const taken = Math.max(0, ...part.staves.flatMap((staff) => staff.measures).flatMap((measure) => measure.directions).flatMap((direction) => (direction.kind === 'dashes' ? [direction.number ?? 1] : [])));
  top.staves[0]?.measures.forEach((measure, index) => {
    const target = part.staves[0]?.measures[index];
    const marks = measure.directions.filter((direction) => forAll.has(direction));
    if (!target || marks.length === 0) return;
    const there = (mark: DirectionNode) => target.directions.some((direction) => direction.kind === mark.kind && direction.value === mark.value && (direction.timestampNum ?? 0) === (mark.timestampNum ?? 0));
    const timing = { from: measureDivisions(top, index), to: measureDivisions(part, index) };
    target.directions.unshift(...marks.filter((mark) => !there(mark)).map((mark) => ({
      ...mark,
      id: `${mark.id}:${top.sourcePartId}`,
      ...(mark.kind === 'dashes' && taken ? { number: (mark.number ?? 1) + taken } : {}),
      ...(mark.timestampNum && timing.from !== timing.to ? { timestampNum: (mark.timestampNum * timing.to) / timing.from, timestampDen: ((mark.timestampDen ?? 1) * timing.to) / timing.from } : {}),
    })));
  });
}

/** The score with this one part, as it is to be read and printed on its own. */
export function partViewOf(document: ScoreDocumentModel, xml: string, partId: string, options: { collectRests: boolean; forPlayer?: boolean; nameAtTheHead?: boolean }): PartView | null {
  const source = document.score.parts.find((part) => part.sourcePartId === partId);
  const top = document.score.parts[0];
  if (!source || !top) return null;
  const layout = document.partLayouts?.[partId] ?? {};
  const part = structuredClone(source);
  // On paper a part is what its player reads, also when the score is in concert pitch.
  if (options.forPlayer) toWritten(part);

  // Tempo, rehearsal marks and jumps stand over the top staff of the score and count for everyone.
  if (top !== source) addSystemMarks(top, part);
  // The breaks of the score are made for the score.
  for (const staff of part.staves) {
    for (const measure of staff.measures) {
      const newSystem = layout.systemBreaks?.includes(measure.measureNumber);
      const newPage = layout.pageBreaks?.includes(measure.measureNumber);
      measure.print = newSystem || newPage ? { ...(newSystem ? { newSystem } : {}), ...(newPage ? { newPage } : {}) } : undefined;
    }
  }
  const view: ScoreDocumentModel = {
    ...document,
    score: { ...document.score, parts: [part], partGroups: undefined },
    metadata: { ...document.metadata },
    pageSetup: pageSetupOfPart(document, partId),
    partLayouts: undefined,
    viewOfPart: partId,
    concertPitch: document.concertPitch && !options.forPlayer ? true : undefined,
    layoutHints: [
      ...document.layoutHints.filter((hint) => hint.partId === partId && hint.kind !== 'newSystem' && hint.kind !== 'newPage'),
      ...(['newSystem', 'newPage'] as const).flatMap((kind) => ((kind === 'newSystem' ? layout.systemBreaks : layout.pageBreaks) ?? []).flatMap((measureNumber) => part.staves.map((staff) => (
        { id: `layout:${partId}:${staff.staffIndex}:${measureNumber}:${kind}`, scope: 'measure' as const, measureNumber, partId, staffIndex: staff.staffIndex, kind, value: true }
      )))),
    ],
  };
  if (options.collectRests) collectRests(document, part, layout);
  else for (const staff of part.staves) for (const measure of staff.measures) measure.multiMeasureRest = undefined;
  const written = exportCoreToMusicXml(xml, view);
  return { document: view, xml: options.nameAtTheHead === false ? written : withNameAtTheHead(written, instrumentNameOnPage(part.name)) };
}

/** The page a part is drawn on: its own, else the paper of the score. */
export function pageSetupOfPart(document: ScoreDocumentModel, partId: string) {
  return document.partLayouts?.[partId]?.pageSetup ?? pageOfPart(document.pageSetup);
}

/**
 * A part without a page of its own is on the paper of the score. The size of the notes is not taken from there, as in
 * MuseScore: a score is set small to fit many staves on a page, and a player could not read a part like that.
 */
function pageOfPart(page: PageSetup | undefined): PageSetup | undefined {
  if (!page) return undefined;
  const { systemDistance: _ofTheScore, ...paper } = page;
  return { ...paper, staffSize: DEFAULT_PAGE_SETUP.staffSize };
}

function measureDivisions(part: PartNode, index: number) {
  return buildEffectiveMeasureTimingsFromStaff(part.staves[0]!)[index]?.divisions ?? 1;
}

/** A part bears its name at the top left, where a score has the author of the words. */
function withNameAtTheHead(xml: string, name: string) {
  const creator = `<creator type="lyricist">${name.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</creator>`;
  const without = xml.replace(/<creator type="lyricist">[^<]*<\/creator>/g, '');
  if (/<identification>/.test(without)) return without.replace('<identification>', () => `<identification>${creator}`);
  return without.replace(/<identification\/>|(?=<defaults|<credit|<part-list)/, () => `<identification>${creator}</identification>`);
}
