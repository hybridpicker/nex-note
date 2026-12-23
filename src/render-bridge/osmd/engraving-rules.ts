import type { OpenSheetMusicDisplay } from 'opensheetmusicdisplay';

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
