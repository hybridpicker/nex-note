import type { Music } from '@/lib/live/library';
import { applyNotationFont } from '@/lib/notation-font';
import { resolveMusicXmlMetadataDrawOptions } from '@/lib/musicxml-metadata-display';
import { DEFAULT_PAGE_SETUP } from '@/src/layout/page-setup';
import { pixelsPerUnit } from '@/src/layout/screen-size';
import { importMusicXmlToCore } from '@/src/musicxml-adapter/import/import-musicxml';
import { engravedXml } from '@/src/render-bridge/osmd/engraved-xml';
import { patchEngraver } from '@/src/render-bridge/osmd/engraver-patches';
import { applyEngravingRules, applyStaffSpacing, keepBreaksOfXml, leaveGapsEmpty, leaveRhythmToTheStaff } from '@/src/render-bridge/osmd/engraving-rules';
import { installOsmdGlyphBoundsCache } from '@/src/render-bridge/osmd/glyph-bounds-cache';
import { drawNestedTupletBrackets, hasNestedTuplets, nestedTupletRenderXml } from '@/src/render-bridge/osmd/nested-tuplets';
import { collectRenderedNotes } from '@/src/render-bridge/osmd/note-selection';
import { touchUpPage } from '@/src/render-bridge/osmd/page-touch-up';
import { putPartNameBesideTitle } from '@/src/render-bridge/osmd/system-distance';
import { musicXmlHasTabClef, postProcessTabClefs } from '@/src/render-bridge/osmd/tab-clefs';
import { partViewOf } from '@/src/score-core/part-view';

/**
 * A score as the stage shows it, drawn once and then stored: engraving stops everything else for a moment, and that
 * moment must not come between two songs.
 */
export interface Drawing {
  width: number;
  height: number;
  /** The lower ends of the systems, or of the pages of a PDF, in pixels from the top. */
  ends: number[];
  svg?: string;
  pages?: Array<{ image: Blob; left: number; top: number; width: number; height: number }>;
}

export interface DrawingOptions { part?: string; zoom: number; width: number; height: number }

/** Draws a PDF; the iPad does that itself. */
export type PdfPages = (bytes: Uint8Array, width: number) => Promise<Array<{ image: Blob; width: number; height: number }>>;

/** In units of the engraver, as in the editor (`zoom-anchor.ts`). */
const NARROWEST_SHEET = 640;

export const DEFAULT_ZOOM = { xml: 150, pdf: 100 } as const;

/** Every build may draw differently: the names of its scripts tell builds apart. */
function buildName() {
  return [...document.querySelectorAll<HTMLScriptElement>('script[src*="/webpack"]')].map((script) => script.src.split('/').pop()).join() || 'dev';
}

export function drawingKey(hash: string, { part, zoom, width, height }: DrawingOptions) {
  return [hash, part ?? '', zoom, hash.startsWith('pdf-') ? `${width}x${height}` : width, buildName()].join('|');
}
export const isCurrentDrawing = (key: string, hashes: ReadonlySet<string>) => hashes.has(key.split('|')[0]) && key.endsWith(`|${buildName()}`);

interface Extent { AbsolutePosition: { y: number }; BorderTop: number; BorderBottom: number }
interface DrawnSystem { PositionAndShape: Extent; StaffLines: Array<{ PositionAndShape: Extent; StaffHeight: number }> }

/** Between two systems where nothing stands, so that neither loses its chords or its words at a turn. */
function endsOf(systems: DrawnSystem[], scale: number) {
  return systems.map((system, index) => {
    const bottom = system.PositionAndShape.AbsolutePosition.y + system.PositionAndShape.BorderBottom;
    const following = systems[index + 1]?.PositionAndShape;
    const top = following && following.AbsolutePosition.y + following.BorderTop;
    if (top == null) return bottom * scale;
    if (top >= bottom) return ((top + bottom) / 2) * scale;
    const staff = system.StaffLines[system.StaffLines.length - 1];
    return staff ? (staff.PositionAndShape.AbsolutePosition.y + staff.StaffHeight) * scale + 4 : top * scale;
  });
}

async function drawXml(xml: string, { part, zoom, width }: DrawingOptions): Promise<Drawing> {
  const engraver = await import('opensheetmusicdisplay');
  patchEngraver(engraver);
  const whole = importMusicXmlToCore(xml);
  const view = part ? partViewOf(whole, xml, part, { collectRests: true, forPlayer: true }) : null;
  const document_ = view?.document ?? whole;
  const score = view?.xml ?? xml;
  // A sheet never gets wider than the screen: bigger than this, the music would be crushed instead.
  const unitPx = Math.min(pixelsPerUnit(document_.pageSetup ?? DEFAULT_PAGE_SETUP, zoom), width / NARROWEST_SHEET);
  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.style.cssText = 'position:fixed;left:0;top:0;visibility:hidden;pointer-events:none;z-index:-1';
  const container = document.createElement('div');
  container.style.width = `${width}px`;
  host.append(container);
  document.body.append(host);
  try {
    const osmd = new engraver.OpenSheetMusicDisplay(container, {
      autoResize: false, ...resolveMusicXmlMetadataDrawOptions(score, document_),
      ...(view ? { drawPartNames: false, drawPartAbbreviations: false, drawLyricist: true } : {}),
      drawingParameters: 'default', pageFormat: 'Endless',
    });
    applyNotationFont(osmd);
    applyEngravingRules(osmd, document_.pageSetup, document_);
    if (view) putPartNameBesideTitle(osmd.EngravingRules);
    const drawn = engravedXml(nestedTupletRenderXml(score, document_));
    await osmd.load(drawn);
    keepBreaksOfXml(osmd, drawn);
    leaveGapsEmpty(osmd);
    leaveRhythmToTheStaff(osmd);
    applyStaffSpacing(osmd, document_);
    if (hasNestedTuplets(document_)) {
      osmd.EngravingRules.TupletNumberUseShowNoneXMLValue = true;
      osmd.EngravingRules.TupletsBracketedUseXMLValue = true;
    }
    installOsmdGlyphBoundsCache(osmd);
    osmd.Zoom = unitPx;
    osmd.render();
    touchUpPage(container, document_.pageSetup);
    if (hasNestedTuplets(document_)) drawNestedTupletBrackets(container, document_, collectRenderedNotes(osmd, container, document_));
    postProcessTabClefs(container, musicXmlHasTabClef(score));
    const svg = container.querySelector('svg');
    const systems = osmd.GraphicSheet.MusicPages.flatMap((page) => page.MusicSystems) as unknown as DrawnSystem[];
    if (!svg?.querySelector('path') || !systems.length) throw new Error('Nothing was drawn.');
    return { svg: svg.outerHTML, width: svg.width.baseVal.value, height: svg.height.baseVal.value, ends: endsOf(systems, 10 * unitPx) };
  } finally {
    host.remove();
  }
}

async function drawPdf(bytes: Uint8Array, { zoom, width, height }: DrawingOptions, pdfPages: PdfPages): Promise<Drawing> {
  const pages = await pdfPages(bytes, Math.round(width * zoom / 100));
  if (!pages.length) throw new Error('The PDF has no page.');
  let top = 0;
  const placed = pages.map((page) => {
    // At 100 % a whole page is in sight.
    const scale = Math.min(width / page.width, height / page.height) * zoom / 100;
    const size = { width: page.width * scale, height: page.height * scale };
    const place = { image: page.image, ...size, top, left: Math.max(0, (width - size.width) / 2) };
    top += size.height;
    return place;
  });
  return { pages: placed, width: Math.max(width, ...placed.map((page) => page.width)), height: top, ends: placed.map((page) => page.top + page.height) };
}

export function drawMusic(music: Music, options: DrawingOptions, pdfPages: PdfPages): Promise<Drawing> {
  return music.kind === 'pdf' ? drawPdf(music.bytes, options, pdfPages) : drawXml(music.xml, options);
}
