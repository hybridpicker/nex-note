import type { MusicSystemBuilder, OpenSheetMusicDisplay } from 'opensheetmusicdisplay';

// Times has no flat sign. Without a font named here the browser takes one from a font for Chinese
// or Japanese, twice as wide as a letter.
const TEXT_FONTS = 'Times New Roman, STIX Two Text, STIXGeneral, STIX Two Math, Apple Symbols, Segoe UI Symbol, Noto Music, DejaVu Serif';

/** How the page of this app differs from the defaults of the engraver, on the screen and in print. */
export function applyEngravingRules(osmd: OpenSheetMusicDisplay) {
  const rules = osmd.EngravingRules;
  rules.DefaultFontFamily = TEXT_FONTS;
  rules.RenderMeasureNumbersOnlyAtSystemStart = true;
  // Empty bars stay bars of their own; a rest over several bars is what the file asks for.
  rules.AutoGenerateMultipleRestMeasuresFromRestMeasures = false;
  // Breaks set by the user or the file are drawn. One endless line has none, and without pages a page
  // break begins a new system, as in MuseScore's continuous view (vertical).
  const oneLine = rules.RenderSingleHorizontalStaffline;
  const pages = !rules.PageFormat.IsUndefined;
  rules.NewSystemAtXMLNewSystemAttribute = !oneLine;
  rules.NewSystemAtXMLNewPageAttribute = !oneLine && !pages;
  rules.NewPageAtXMLNewPageAttribute = !oneLine && pages;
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

/**
 * The engraver draws a double barline before every change of key. The page shows the barlines of the
 * score, as MuseScore does; a double one there is the user's to set.
 */
export function drawBarlinesOfScore(builder: typeof MusicSystemBuilder) {
  Object.assign(builder.prototype, { nextMeasureHasKeyInstructionChange: () => false });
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

/** MuseScore's page: A4 with a staff space of 1.75 mm is 120 spaces wide, a space is 10 px here. */
export const PRINT_PAGE_WIDTH = 1200;
/** 15 mm on every side. */
const PRINT_MARGIN = 15 / 1.75;

export function applyPrintPageRules(osmd: OpenSheetMusicDisplay) {
  const rules = osmd.EngravingRules;
  rules.PageLeftMargin = PRINT_MARGIN;
  rules.PageRightMargin = PRINT_MARGIN;
  rules.PageTopMargin = PRINT_MARGIN;
  rules.PageTopMarginNarrow = PRINT_MARGIN;
  rules.PageBottomMargin = PRINT_MARGIN;
}
