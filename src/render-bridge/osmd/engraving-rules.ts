import type { OpenSheetMusicDisplay } from 'opensheetmusicdisplay';
import { unitsPerMillimetre, type PageSetup } from '@/src/layout/page-setup';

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
}
