import type { OpenSheetMusicDisplay } from 'opensheetmusicdisplay';
import { unitsPerMillimetre, type PageSetup } from '@/src/layout/page-setup';
import type { ScoreDocumentModel } from '@/src/score-core/model/types';
import { NOT_SHOWN } from './engraved-xml';
import { shownBarNumbers } from '@/src/score-core/bar-numbers';
import { setPrintedBarNumbers } from './printed-bar-numbers';
import { setSystemDistance } from './system-distance';
import { BETWEEN_SYLLABLES } from './note-spacing';

// Times has no flat sign. Without a font named here the browser takes one from a font for Chinese
// or Japanese, twice as wide as a letter.
const TEXT_FONTS = 'Times New Roman, STIX Two Text, STIXGeneral, STIX Two Math, Apple Symbols, Segoe UI Symbol, Noto Music, DejaVu Serif';

/** How the page of this app differs from the defaults of the engraver, on the screen and in print. */
export function applyEngravingRules(osmd: OpenSheetMusicDisplay, setup?: PageSetup, document?: ScoreDocumentModel | null) {
  const rules = osmd.EngravingRules;
  setPrintedBarNumbers(rules, document ? shownBarNumbers(document) : null);
  rules.DefaultFontFamily = TEXT_FONTS;
  rules.RenderMeasureNumbers = setup?.barNumbers !== 'none';
  rules.RenderMeasureNumbersOnlyAtSystemStart = setup?.barNumbers !== 'bar';
  rules.MeasureNumberLabelOffset = setup?.barNumbers === 'bar' ? 1 : 2;
  // A hyphen is as wide as the engraver's own distance between two syllables and touched them.
  // A finger stood on the bracket of a tuplet; MuseScore keeps half a space between them.
  rules.FingeringOffsetY = 0.3;
  rules.BetweenSyllableMinimumDistance = BETWEEN_SYLLABLES;
  // Bold letters, so a little smaller than MuseScore's; the engraver has them at half that size.
  rules.RehearsalMarkFontSize = 18;
  // Four spaces are less than a bar with one note has.
  rules.MultipleRestMeasureDefaultWidth = 9;
  // Empty bars stay bars of their own; a rest over several bars is what the file asks for.
  rules.AutoGenerateMultipleRestMeasuresFromRestMeasures = false;
  // The engraver puts signs up to two spaces apart on one level. A hairpin to the end of its bar and the
  // dynamic it leads to stand further apart, with the barline between them.
  rules.DynamicExpressionMaxDistance = 4;
  // Every triplet has its 3, as in MuseScore; the engraver leaves it out after the second one.
  rules.TupletNumberLimitConsecutiveRepetitions = false;
  // A drum staff has the lines its part says, five or one, and not one line where few drums play.
  rules.PercussionOneLineCutoff = 0;
  rules.PercussionForceVoicesOneLineCutoff = 0;
  // Breaks set by the user or the file are drawn. One endless line has none, and without pages a page
  // break begins a new system, as in MuseScore's continuous view (vertical).
  const oneLine = rules.RenderSingleHorizontalStaffline;
  const pages = !rules.PageFormat.IsUndefined;
  // The copyright line stands at the foot of the first page, as in MuseScore; without pages there is none.
  rules.RenderCopyright = pages && Boolean(document?.metadata.copyright);
  rules.NewSystemAtXMLNewSystemAttribute = !oneLine;
  rules.NewSystemAtXMLNewPageAttribute = !oneLine && !pages;
  rules.NewPageAtXMLNewPageAttribute = !oneLine && pages;
}

/** On the screen of the editor hidden notes and rests stand in grey, as in MuseScore. Print leaves them out. */
export function showHiddenNotes(osmd: OpenSheetMusicDisplay) {
  osmd.EngravingRules.RenderHiddenNotes = true;
  osmd.EngravingRules.HiddenNotesColor = '#A3ABBA';
}

/** Rests that only fill a gap of the file stay unseen all the same. To be called between `load` and `render`. */
export function leaveGapsEmpty(osmd: OpenSheetMusicDisplay) {
  for (const measure of osmd.Sheet?.SourceMeasures ?? []) {
    for (const entry of measure.VerticalSourceStaffEntryContainers.flatMap((container) => container.StaffEntries)) {
      for (const note of entry?.VoiceEntries.flatMap((voice) => voice.Notes) ?? []) {
        if (!note.PrintObject && note.isRest() && note.NoteheadColorXml === NOT_SHOWN) note.isVisible = () => false;
      }
    }
  }
}

/**
 * For a coda sign the engraver sets a system break of its own, one bar too early. Only the breaks in the
 * XML count. To be called between `load` and `render`.
 */
export function keepBreaksOfXml(osmd: OpenSheetMusicDisplay, xml: string) {
  const broken = barsWithSystemBreak(xml);
  osmd.Sheet?.SourceMeasures.forEach((measure, index) => { measure.printNewSystemXml = broken.has(index); });
}

/**
 * Tablature under a staff of the same instrument shows no beams: that staff has the rhythm, and beams
 * without the stems of the longer notes would tell half of it. Tablature on its own keeps them. To be
 * called between `load` and `render`.
 */
export function leaveRhythmToTheStaff(osmd: OpenSheetMusicDisplay) {
  osmd.EngravingRules.TabBeamsRendered = !osmd.Sheet?.Instruments.some((instrument) => (
    instrument.Staves.some((staff) => staff.isTab) && instrument.Staves.some((staff) => !staff.isTab)
  ));
}

/** The bars, counted from 0, that begin a new system in the XML. A text scan: this runs with every drawing. */
export function barsWithSystemBreak(xml: string) {
  const bars = new Set<number>();
  let bar = -1;
  for (const [tag] of xml.matchAll(/<part\s|<measure[\s>]|<print\s[^>]*\bnew-system=["']yes["']/g)) {
    if (tag.startsWith('<part')) bar = -1;
    else if (tag.startsWith('<measure')) bar += 1;
    else bars.add(bar);
  }
  return bars;
}

/** Paper and margins of the score; to be called before `load`. The container then has the width of the page. */
export function applyPageSetup(osmd: OpenSheetMusicDisplay, setup: PageSetup) {
  const rules = osmd.EngravingRules;
  const spaces = unitsPerMillimetre(setup) / 10;
  osmd.setCustomPageFormat(setup.width, setup.height);
  rules.PageLeftMargin = setup.margins.left * spaces;
  rules.PageRightMargin = setup.margins.right * spaces;
  rules.PageTopMargin = setup.margins.top * spaces;
  rules.PageTopMarginNarrow = setup.margins.top * spaces;
  rules.PageBottomMargin = setup.margins.bottom * spaces;
  setSystemDistance(rules, setup.systemDistance != null ? setup.systemDistance * spaces : null);
  // The title starts at the margin like everything else on the page.
  rules.TitleTopDistance = setup.margins.top * spaces;
  // The engraver adds the upper margin once more between title and music, more than MuseScore leaves there.
  rules.TitleBottomDistance = 1 - Math.min(2.6, Math.max(0, rules.PageTopMargin - 5));
}

/** The distance between the staves, in tenths, if every bar of every part asks for the same one. */
export function uniformStaffSpacing(document: ScoreDocumentModel | null | undefined): number | null {
  if (!document) return null;
  const spacing = new Map(document.layoutHints.flatMap((hint) => (
    hint.kind === 'staffSpacing' && typeof hint.value === 'number' ? [[`${hint.partId}:${hint.measureNumber}`, hint.value] as const] : []
  )));
  const values = new Set(document.score.parts.flatMap((part) => part.staves.flatMap((staff) => (
    staff.measures.map((measure) => spacing.get(`${part.sourcePartId}:${measure.measureNumber}`) ?? null)
  ))));
  const [value] = values;
  return values.size === 1 ? value ?? null : null;
}

const hasLyrics = (osmd: OpenSheetMusicDisplay) => Boolean(osmd.Sheet?.Instruments.some((instrument) => instrument.HasLyrics));

/**
 * Narrower or wider staves for the whole score. The engraver knows no distance for a single bar, so only
 * one that holds everywhere is drawn. 84 to 96 is its own distance: tidying the layout writes 84.
 * To be called between `load` and `render`.
 */
export function applyStaffSpacing(osmd: OpenSheetMusicDisplay, document: ScoreDocumentModel | null | undefined) {
  const value = uniformStaffSpacing(document) ?? 90;
  const extra = value < 84 ? (value - 84) / 10 : value > 96 ? (value - 96) / 10 : 0;
  osmd.EngravingRules.MinimumStaffLineDistance = Math.max(2, 5 + extra);
  osmd.EngravingRules.MinSkyBottomDistBetweenStaves = Math.max(0.4, (hasLyrics(osmd) ? 2.5 : 0.8) + extra);
}
