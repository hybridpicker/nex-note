import type * as Engraver from 'opensheetmusicdisplay';
import type { BoundingBox, GraphicalMeasure, GraphicalMusicPage, GraphicalMusicSheet, MusicSystem, OpenSheetMusicDisplay, SourceMeasure, StaffLine } from 'opensheetmusicdisplay';

import { expectedSystems, type SplicePlan } from './system-splice';

/*
 * The engraver's side of `system-splice.ts`: new systems take the place of old ones in a drawing that is
 * on the page. The sheet of the engraver is kept in step (systems, bars, notes, positions), so that
 * everything that reads the drawing goes on reading one sheet.
 */

const PIXELS = 10;

interface SystemBorders { BorderTop: number; BorderBottom: number; BorderMarginBottom: number }
interface SystemInPlace extends SystemBorders { breaksPage: boolean }
interface NodesOfSystem { nodes: Element[]; drawnY: number; moved: boolean }

/** What a system measured when its place on the page was looked for; braces and lines come later. */
const placedWith = new WeakMap<MusicSystem, SystemInPlace>();
const drawnNodes = new WeakMap<MusicSystem, NodesOfSystem>();

interface SystemBuilder {
  musicSystems: MusicSystem[];
  graphicalMusicSheet: GraphicalMusicSheet;
  rules: Engraver.EngravingRules;
  calculateMusicSystemsRelativePositions(): void;
  pageTopBorder(system: MusicSystem): number;
}
interface SheetDrawer {
  LazyDrawSystemsFromIndex: number;
  LazyDrawSystemsToIndexExcl: number;
  LazySkipPageLabels: boolean;
  Backends: Engraver.VexFlowBackend[];
  drawMusicSystem(system: MusicSystem): void;
}
/** Members of the engraver that its types keep to themselves. */
interface OpenOsmd {
  drawer: SheetDrawer;
  createOrRefreshRenderBackend(width: number): void;
  fixedLayoutWidth?: number;
  layoutContainerWidth: number;
}
const inside = (osmd: OpenSheetMusicDisplay) => osmd as unknown as OpenOsmd;
const svgOf = (backend: Engraver.VexFlowBackend) => (backend as unknown as { getSvgElement(): SVGSVGElement }).getSvgElement();

/** Notes with every drawing what belongs to which system. Part of `patchEngraver`. */
export function patchForSplicing(engraver: typeof Engraver) {
  const builder = engraver.MusicSystemBuilder.prototype as unknown as SystemBuilder;
  const place = builder.calculateMusicSystemsRelativePositions;
  builder.calculateMusicSystemsRelativePositions = function noteBorders() {
    for (const system of this.musicSystems) {
      const { BorderTop, BorderBottom, BorderMarginBottom } = system.PositionAndShape;
      if (system.PositionAndShape instanceof engraver.BoundingBox) placedWith.set(system, { BorderTop, BorderBottom, BorderMarginBottom, breaksPage: system.breaksPage });
    }
    place.call(this);
  };
  const drawer = engraver.VexFlowMusicSheetDrawer.prototype as unknown as SheetDrawer & { backend: Engraver.VexFlowBackend };
  const draw = drawer.drawMusicSystem;
  drawer.drawMusicSystem = function noteNodes(system) {
    const svg = svgOf(this.backend);
    const before = svg.lastChild;
    draw.call(this, system);
    const nodes: Element[] = [];
    for (let node = before ? before.nextSibling : svg.firstChild; node; node = node.nextSibling) if (node instanceof Element) nodes.push(node);
    drawnNodes.set(system, { nodes, drawnY: system.PositionAndShape.AbsolutePosition.y, moved: false });
  };
}

const systemsOf = (sheet: GraphicalMusicSheet) => sheet.MusicPages.flatMap((page) => page.MusicSystems);
const ownMeasures = (line: StaffLine) => line.Measures.filter((measure) => !(measure as unknown as { IsExtraGraphicalMeasure?: boolean }).IsExtraGraphicalMeasure);

/** The bars of every system on the page, counted from 0. */
export function barsOfSystems(osmd: OpenSheetMusicDisplay): number[][] {
  const index = new Map<SourceMeasure, number>(osmd.Sheet.SourceMeasures.map((measure, bar) => [measure, bar]));
  return systemsOf(osmd.GraphicSheet).map((system) => ownMeasures(system.StaffLines[0]!).map((measure) => index.get(measure.parentSourceMeasure) ?? -1));
}

/** Where the engraver puts these systems, page by page. Nothing is changed. */
function placesOf(engraver: typeof Engraver, sheet: GraphicalMusicSheet, systems: MusicSystem[]) {
  const standIns = systems.map((system) => {
    const borders = placedWith.get(system);
    if (!borders) return null;
    const { breaksPage, ...rest } = borders;
    return { StaffLines: system.StaffLines, GraphicalMeasures: system.GraphicalMeasures, breaksPage, PositionAndShape: { ...rest, RelativePosition: null as { x: number; y: number } | null }, Parent: null };
  });
  if (standIns.some((entry) => !entry)) return null;
  const pages: GraphicalMusicPage[] = [];
  const builder = Object.create(engraver.MusicSystemBuilder.prototype) as SystemBuilder;
  builder.graphicalMusicSheet = Object.create(sheet, { MusicPages: { value: pages } }) as GraphicalMusicSheet;
  builder.rules = sheet.ParentMusicSheet.Rules;
  builder.musicSystems = standIns as unknown as MusicSystem[];
  builder.calculateMusicSystemsRelativePositions();
  return pages.flatMap((page, pageIndex) => {
    const top = builder.pageTopBorder(page.MusicSystems[0]!);
    return page.MusicSystems.map(({ PositionAndShape: { RelativePosition } }) => ({ page: pageIndex, x: RelativePosition.x, y: RelativePosition.y - top }));
  });
}

export class SpliceRefused extends Error {}
const refuse = (reason: string): never => { throw new SpliceRefused(reason); };
const same = (left: number, right: number) => Math.abs(left - right) < 1e-6;

/** The systems of the page after the splice, and where they stand. */
interface Placed { systems: MusicSystem[]; places: Array<{ page: number; x: number; y: number }>; fresh: MusicSystem[] }

function placeSlice(engraver: typeof Engraver, osmd: OpenSheetMusicDisplay, slice: OpenSheetMusicDisplay, plan: SplicePlan): Placed {
  const expected = expectedSystems(plan);
  const drawn = barsOfSystems(slice).map((bars) => bars.map((bar) => bar + plan.slice.from));
  if (JSON.stringify(drawn) !== JSON.stringify(expected)) refuse('the lines break elsewhere');
  const skipped = plan.slice.from < plan.region.from ? 1 : 0;
  const fresh = systemsOf(slice.GraphicSheet).slice(skipped, skipped + plan.systems.length);
  const old = systemsOf(osmd.GraphicSheet);
  const systems = [...old.slice(0, plan.firstSystem), ...fresh, ...old.slice(plan.firstSystem + fresh.length)];
  if (fresh.some((system, index) => system.StaffLines.length !== old[plan.firstSystem + index]!.StaffLines.length)) refuse('another number of staves');
  const places = placesOf(engraver, osmd.GraphicSheet, systems) ?? refuse('a system without a place');
  const pageOf = osmd.GraphicSheet.MusicPages.flatMap((page, index) => page.MusicSystems.map(() => index));
  if (places.length !== systems.length || places.some((place, index) => place.page !== pageOf[index])) refuse('the pages break elsewhere');
  // On a full page the systems above make room (`system-distance.ts`). On the pages before, and on one
  // long page, they stand where they stood; if not, something else moves them.
  const { PageFormat } = osmd.EngravingRules;
  const page = PageFormat && !PageFormat.IsUndefined ? pageOf[plan.firstSystem] : -1;
  if (old.slice(0, plan.firstSystem).some((system, index) => pageOf[index] !== page && !same(system.PositionAndShape.RelativePosition.y, places[index]!.y))) refuse('the systems above move');
  return { systems, places, fresh };
}

const putAt = (engraver: typeof Engraver, shape: BoundingBox, { x, y }: { x: number; y: number }) => {
  shape.RelativePosition = new engraver.PointF2D(x, y);
  shape.calculateAbsolutePositionsRecursive(0, 0);
};

/** Engraves the slice, with its systems at the place they get on the page. */
export function drawSlice(engraver: typeof Engraver, osmd: OpenSheetMusicDisplay, slice: OpenSheetMusicDisplay, plan: SplicePlan): Placed {
  let placed: Placed | null = null;
  const open = inside(slice);
  // The slice is as wide as the drawing on the page, wherever it is engraved itself.
  open.fixedLayoutWidth = inside(osmd).layoutContainerWidth;
  // The engraver counts the bars of every file from 1.
  slice.Sheet.SourceMeasures.forEach((measure, index) => { measure.MeasureNumber = osmd.Sheet.SourceMeasures[plan.slice.from + index]!.MeasureNumber; });
  slice.GraphicSheet.MeasureList.forEach((row, index) => row.forEach((measure) => {
    if (measure) (measure as unknown as { measureNumber: number }).measureNumber = osmd.Sheet.SourceMeasures[plan.slice.from + index]!.MeasureNumber;
  }));
  const refresh = open.createOrRefreshRenderBackend;
  // Between laying out and drawing.
  open.createOrRefreshRenderBackend = function placeAndDraw(this: OpenOsmd, width) {
    refresh.call(this, width);
    placed = placeSlice(engraver, osmd, slice, plan);
    const from = systemsOf(slice.GraphicSheet).indexOf(placed.fresh[0]!);
    placed.fresh.forEach((system, index) => {
      putAt(engraver, system.PositionAndShape, placed!.places[plan.firstSystem + index]!);
      (system as unknown as { id: number }).id = systemsOf(osmd.GraphicSheet)[plan.firstSystem + index]!.Id;
    });
    open.drawer.LazyDrawSystemsFromIndex = from;
    open.drawer.LazyDrawSystemsToIndexExcl = from + placed.fresh.length;
    open.drawer.LazySkipPageLabels = true;
  };
  try {
    slice.render();
  } finally {
    open.createOrRefreshRenderBackend = refresh;
  }
  return placed ?? refuse('nothing was drawn');
}

/** The lowest point of the last system: the page of the continuous view ends below it. */
const bottomOf = (systems: MusicSystem[]) => {
  const { RelativePosition, BorderBottom } = systems.at(-1)!.PositionAndShape;
  return RelativePosition.y + BorderBottom;
};

/** Puts the systems of the slice in the place of the old ones, and moves the others where they stand now. True when any moved. */
export function putInPlace(engraver: typeof Engraver, osmd: OpenSheetMusicDisplay, slice: OpenSheetMusicDisplay, plan: SplicePlan, { systems, places, fresh }: Placed): boolean {
  const sheet = osmd.GraphicSheet;
  const old = systemsOf(sheet);
  const replaced = old.slice(plan.firstSystem, plan.firstSystem + fresh.length);
  const before = bottomOf(old);
  if ([...replaced, ...fresh].some((system) => !drawnNodes.get(system)?.nodes.length)) refuse('a system without a drawing');

  // The notes in the order of time.
  const containers = sheet.VerticalGraphicalStaffEntryContainers;
  const gone = new Set<GraphicalMeasure>(replaced.flatMap((system) => system.StaffLines.flatMap((line) => line.Measures)));
  const isOf = (set: Set<GraphicalMeasure>) => (container: (typeof containers)[number]) => container.StaffEntries.some((entry) => entry && set.has(entry.parentMeasure));
  const first = containers.findIndex(isOf(gone));
  const count = containers.filter(isOf(gone)).length;
  if (first < 0 || containers.slice(first, first + count).some((container) => !isOf(gone)(container))) refuse('the notes are not in order');
  const kept = new Set<GraphicalMeasure>(fresh.flatMap((system) => system.StaffLines.flatMap((line) => line.Measures)));

  // The bars learn their place in the whole score.
  for (let bar = plan.region.from; bar <= plan.region.to; bar += 1) {
    const measure = slice.Sheet.SourceMeasures[bar - plan.slice.from]!;
    const was = osmd.Sheet.SourceMeasures[bar]!;
    const shift = engraver.Fraction.minus(was.AbsoluteTimestamp, measure.AbsoluteTimestamp);
    for (const container of slice.GraphicSheet.VerticalGraphicalStaffEntryContainers) {
      if (container.StaffEntries.some((entry) => entry?.parentMeasure?.parentSourceMeasure === measure)) {
        (container as unknown as { absoluteTimestamp: Engraver.Fraction }).absoluteTimestamp = engraver.Fraction.plus(container.AbsoluteTimestamp, shift);
      }
    }
    measure.AbsoluteTimestamp = was.AbsoluteTimestamp.clone();
    measure.measureListIndex = was.measureListIndex;
    osmd.Sheet.SourceMeasures[bar] = measure;
    sheet.MeasureList[bar] = slice.GraphicSheet.MeasureList[bar - plan.slice.from]!;
  }
  containers.splice(first, count, ...slice.GraphicSheet.VerticalGraphicalStaffEntryContainers.filter(isOf(kept)));

  fresh.forEach((system, index) => {
    const oldSystem = replaced[index]!;
    const page = oldSystem.Parent;
    const at = page.MusicSystems.indexOf(oldSystem);
    system.Parent = page;
    page.MusicSystems[at] = system;
    const siblings = page.PositionAndShape.ChildElements;
    siblings.splice(siblings.indexOf(oldSystem.PositionAndShape), 1);
    const { nodes } = drawnNodes.get(oldSystem)!;
    nodes[0]!.before(...drawnNodes.get(system)!.nodes);
    nodes.forEach((node) => node.remove());
  });

  let moved = false;
  systems.forEach((system, index) => {
    if (fresh.includes(system) || same(system.PositionAndShape.RelativePosition.y, places[index]!.y)) return;
    moved = true;
    putAt(engraver, system.PositionAndShape, places[index]!);
    for (const measure of system.StaffLines.flatMap((line) => line.Measures)) {
      const { x, y } = measure.PositionAndShape.AbsolutePosition;
      (measure as unknown as { setAbsoluteCoordinates(x: number, y: number): void }).setAbsoluteCoordinates(x * PIXELS, y * PIXELS);
    }
    const drawing = drawnNodes.get(system)!;
    const dy = (places[index]!.y - drawing.drawnY) * PIXELS;
    for (const node of drawing.nodes) {
      if (same(dy, 0)) node.removeAttribute('transform');
      else node.setAttribute('transform', `translate(0 ${dy})`);
    }
  });

  // One long page grows and shrinks with its music; paper does not.
  const after = bottomOf(systems);
  const { PageFormat } = osmd.EngravingRules;
  if ((!PageFormat || PageFormat.IsUndefined) && !same(before, after)) {
    const backend = inside(osmd).drawer.Backends[0]!;
    const svg = svgOf(backend);
    const width = Number.parseFloat(svg.getAttribute('width') ?? '');
    const height = Number.parseFloat(svg.getAttribute('height') ?? '');
    if (Number.isFinite(width) && Number.isFinite(height)) {
      backend.resize(width, height + (after - before) * PIXELS * osmd.Zoom);
      backend.scale(osmd.Zoom);
    }
  }
  return moved;
}
