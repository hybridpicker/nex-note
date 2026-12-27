import type * as Engraver from 'opensheetmusicdisplay';
import type { BoundingBox, GraphicalMeasure, GraphicalMusicPage, GraphicalMusicSheet, MusicSystem, OpenSheetMusicDisplay, SourceMeasure, StaffLine } from 'opensheetmusicdisplay';

import type { ScoreBars } from './score-bars';
import { readLines, type SplicePlan } from './system-splice';

/*
 * The engraver's side of `system-splice.ts`: new systems take the place of old ones in a drawing that is
 * on the page. The sheet of the engraver is kept in step (systems, bars, notes, positions), so that
 * everything that reads the drawing goes on reading one sheet.
 */

const PIXELS = 10;

interface SystemBorders { BorderTop: number; BorderBottom: number; BorderMarginBottom: number }
/** Lines of one engraved slice that go on the page: the first bar of the slice, and the systems. */
interface Piece { slice: OpenSheetMusicDisplay; from: number; systems: MusicSystem[] }
interface Place { page: number; x: number; y: number }
/** The systems of the page after the splice, and where they stand. */
interface Placed { systems: MusicSystem[]; places: Place[] }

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
/** The first line now holds more bars than the slice. */
export class SliceTooShort extends SpliceRefused {}
const refuse = (reason: string): never => { throw new SpliceRefused(reason); };
const same = (left: number, right: number) => Math.abs(left - right) < 1e-6;

const putAt = (engraver: typeof Engraver, shape: BoundingBox, { x, y }: { x: number; y: number }) => {
  shape.RelativePosition = new engraver.PointF2D(x, y);
  shape.calculateAbsolutePositionsRecursive(0, 0);
};

/** The lowest point of the last system: the page of the continuous view ends below it. */
const bottomOf = (systems: MusicSystem[]) => {
  const { RelativePosition, BorderBottom } = systems.at(-1)!.PositionAndShape;
  return RelativePosition.y + BorderBottom;
};

/** What a splice did to the drawing: bars that are gone, bars that are new, and how far others moved down, in units of the drawing. */
export interface SpliceOutcome {
  gone: ReadonlySet<GraphicalMeasure>;
  fresh: ReadonlySet<GraphicalMeasure>;
  moved: ReadonlyMap<GraphicalMeasure, number>;
  /** Some systems went to another page. */
  turned: boolean;
  /** What was drawn for the new systems. */
  nodes: ReadonlySet<Element>;
}

/** Every system on its page, in the sheet and on the paper, without the `replaced` ones. Titles and page numbers stay where they are. */
function sortIntoPages(sheet: GraphicalMusicSheet, svgs: SVGSVGElement[], { systems, places }: Placed, replaced: MusicSystem[]) {
  let turned = false;
  // What stands behind the music of every page, read before anything moves.
  const ends = sheet.MusicPages.map((page) => drawnNodes.get(page.MusicSystems.at(-1)!)!.nodes.at(-1)!.nextSibling);
  // Were the old systems still there, every system above them would seem out of place and be put in again.
  replaced.forEach((system) => drawnNodes.get(system)!.nodes.forEach((node) => node.remove()));
  sheet.MusicPages.forEach((page, pageIndex) => {
    const wanted = systems.filter((_, index) => places[index]!.page === pageIndex);
    const old = page.MusicSystems;
    const shapes = page.PositionAndShape.ChildElements;
    let behind = ends[pageIndex]!;
    for (const system of [...wanted].reverse()) {
      const { nodes } = drawnNodes.get(system)!;
      if (nodes.at(-1)!.parentNode !== svgs[pageIndex] || nodes.at(-1)!.nextSibling !== behind) {
        const place = document.createDocumentFragment();
        place.append(...nodes);
        svgs[pageIndex]!.insertBefore(place, behind);
      }
      behind = nodes[0]!;
      if (system.Parent !== page) {
        if (system.Parent && sheet.MusicPages.includes(system.Parent)) turned = true;
        system.Parent = page;
      }
    }
    const first = Math.max(0, shapes.findIndex((shape) => old.some((system) => system.PositionAndShape === shape)));
    const others = shapes.filter((shape) => !old.some((system) => system.PositionAndShape === shape));
    others.splice(first, 0, ...wanted.map((system) => system.PositionAndShape));
    page.PositionAndShape.ChildElements = others;
    page.MusicSystems = wanted;
  });
  return turned;
}

/** One edit on its way to the page: `draw` engraves it slice by slice, `putInPlace` makes it part of the drawing. */
export class Splice {
  private readonly pieces: Piece[] = [];
  private readonly old: MusicSystem[];
  private readonly lines: number[][];
  private placed: Placed | null = null;
  /** The old system that follows on the new ones, once it is known. */
  private joins: number | null = null;
  /** The bar that begins the next slice. */
  start: number;

  constructor(private readonly engraver: typeof Engraver, private readonly osmd: OpenSheetMusicDisplay, private readonly before: ScoreBars, private readonly after: ScoreBars, private readonly plan: SplicePlan) {
    this.old = systemsOf(osmd.GraphicSheet);
    this.lines = barsOfSystems(osmd);
    this.start = plan.region.from;
  }

  /** Engraves a slice that begins at `from`. True when everything behind it can stay as it is. */
  draw(slice: OpenSheetMusicDisplay, from: number): boolean {
    const { engraver, osmd } = this;
    const open = inside(slice);
    let placed = false;
    // The slice is as wide as the drawing on the page, wherever it is engraved itself.
    open.fixedLayoutWidth = inside(osmd).layoutContainerWidth;
    // The engraver counts the bars of every file from 1.
    const numberOf = (index: number) => osmd.Sheet.SourceMeasures[from + index]!.MeasureNumber;
    slice.Sheet.SourceMeasures.forEach((measure, index) => { measure.MeasureNumber = numberOf(index); });
    slice.GraphicSheet.MeasureList.forEach((row, index) => row.forEach((measure) => {
      if (measure) (measure as unknown as { measureNumber: number }).measureNumber = numberOf(index);
    }));
    const refresh = open.createOrRefreshRenderBackend;
    // Between laying out and drawing.
    open.createOrRefreshRenderBackend = (width) => {
      refresh.call(open, width);
      const engraved = barsOfSystems(slice).map((bars) => bars.map((bar) => bar + from));
      const read = readLines(this.before, this.after, this.lines, this.plan, engraved, this.start);
      if (!read) throw new SliceTooShort('no line of the slice can be cut off');
      const systems = systemsOf(slice.GraphicSheet).slice(read.from, read.from + read.count);
      this.pieces.push({ slice, from, systems });
      this.start = read.next;
      this.joins = read.joins;
      this.placed = this.place();
      systems.forEach((system) => putAt(engraver, system.PositionAndShape, this.placed!.places[this.placed!.systems.indexOf(system)]!));
      open.drawer.LazyDrawSystemsFromIndex = read.from;
      open.drawer.LazyDrawSystemsToIndexExcl = read.from + read.count;
      open.drawer.LazySkipPageLabels = true;
      placed = true;
    };
    try {
      slice.render();
    } finally {
      open.createOrRefreshRenderBackend = refresh;
    }
    if (!placed) refuse('nothing was drawn');
    return this.joins !== null;
  }

  private get fresh() { return this.pieces.flatMap((piece) => piece.systems); }

  private place(): Placed {
    const { osmd, old, joins } = this;
    const { firstSystem } = this.plan;
    const { fresh } = this;
    const systems = [...old.slice(0, firstSystem), ...fresh, ...(joins === null ? [] : old.slice(joins))];
    if (fresh.some((system) => system.StaffLines.length !== old[firstSystem]!.StaffLines.length)) refuse('another number of staves');
    const places = placesOf(this.engraver, osmd.GraphicSheet, systems) ?? refuse('a system without a place');
    if (places.length !== systems.length) refuse('a system without a place');
    if (joins === null) return { systems, places };
    const pageOf = osmd.GraphicSheet.MusicPages.flatMap((page, index) => page.MusicSystems.map(() => index));
    // Systems may go to another sheet of paper, but no sheet is added or taken away.
    if (places.at(-1)!.page !== pageOf.at(-1)) refuse('another number of pages');
    if (places.slice(0, firstSystem).some((place, index) => place.page !== pageOf[index])) refuse('the systems above move');
    // On a full page the systems above make room (`system-distance.ts`). On the pages before, and on one
    // long page, they stand where they stood; if not, something else moves them.
    const { PageFormat } = osmd.EngravingRules;
    const page = PageFormat && !PageFormat.IsUndefined ? places[firstSystem]!.page : -1;
    if (old.slice(0, firstSystem).some((system, index) => pageOf[index] !== page && !same(system.PositionAndShape.RelativePosition.y, places[index]!.y))) refuse('the systems above move');
    return { systems, places };
  }

  /**
   * Shows what is engraved so far over the old drawing, which stays as it is. Returns how to take it
   * back. For the time until the lines meet again: that can take the rest of a long score.
   */
  showSoFar(): () => void {
    const svgs = inside(this.osmd).drawer.Backends.map(svgOf);
    const { systems, places } = this.placed!;
    const { firstSystem } = this.plan;
    const { fresh } = this;
    const hidden = this.old.slice(firstSystem, firstSystem + fresh.length).flatMap((system) => drawnNodes.get(system)?.nodes ?? []);
    const layers = svgs.map((svg) => svg.appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'g')));
    fresh.forEach((system, index) => {
      const { page, y } = places[firstSystem + index]!;
      const { nodes, drawnY } = drawnNodes.get(system)!;
      const layer = layers[page];
      if (!layer) return;
      const group = layer.appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'g'));
      group.setAttribute('transform', `translate(0 ${(y - drawnY) * PIXELS})`);
      group.append(...nodes);
    });
    hidden.forEach((node) => node.setAttribute('visibility', 'hidden'));
    return () => {
      layers.forEach((layer) => layer.remove());
      hidden.forEach((node) => node.removeAttribute('visibility'));
    };
  }

  /** Puts the new systems in the place of the old ones, and moves the others where they stand now. */
  putInPlace(): SpliceOutcome {
    const { engraver, osmd, old, fresh } = this;
    const placed = this.placed!;
    const { systems, places } = placed;
    const sheet = osmd.GraphicSheet;
    const replaced = old.slice(this.plan.firstSystem, this.joins!);
    const before = bottomOf(old);
    if ([...old, ...fresh].some((system) => !drawnNodes.get(system)?.nodes.length)) refuse('a system without a drawing');

    // The notes in the order of time.
    const containers = sheet.VerticalGraphicalStaffEntryContainers;
    const gone = new Set<GraphicalMeasure>(replaced.flatMap((system) => system.StaffLines.flatMap((line) => line.Measures)));
    const isOf = (set: Set<GraphicalMeasure>) => (container: (typeof containers)[number]) => container.StaffEntries.some((entry) => entry && set.has(entry.parentMeasure));
    const first = containers.findIndex(isOf(gone));
    const count = containers.filter(isOf(gone)).length;
    if (first < 0 || containers.slice(first, first + count).some((container) => !isOf(gone)(container))) refuse('the notes are not in order');
    const kept = new Set<GraphicalMeasure>(fresh.flatMap((system) => system.StaffLines.flatMap((line) => line.Measures)));

    // The bars learn their place in the whole score.
    const added: typeof containers = [];
    for (const { slice, from, systems: lines } of this.pieces) {
      const bars = new Set(lines.flatMap((system) => ownMeasures(system.StaffLines[0]!).map((measure) => measure.parentSourceMeasure)));
      slice.Sheet.SourceMeasures.forEach((measure, index) => {
        if (!bars.has(measure)) return;
        const bar = from + index;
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
        sheet.MeasureList[bar] = slice.GraphicSheet.MeasureList[index]!;
      });
      added.push(...slice.GraphicSheet.VerticalGraphicalStaffEntryContainers.filter(isOf(kept)));
    }
    containers.splice(first, count, ...added);

    const ids = old[0]!.Id;
    const turned = sortIntoPages(sheet, inside(osmd).drawer.Backends.map(svgOf), placed, replaced);
    systems.forEach((system, index) => { (system as unknown as { id: number }).id = ids + index; });

    const moved = new Map<GraphicalMeasure, number>();
    systems.forEach((system, index) => {
      if (!turned && same(system.PositionAndShape.RelativePosition.y, places[index]!.y)) return;
      const from = system.PositionAndShape.AbsolutePosition.y;
      putAt(engraver, system.PositionAndShape, places[index]!);
      for (const measure of system.StaffLines.flatMap((line) => line.Measures)) {
        const { x, y } = measure.PositionAndShape.AbsolutePosition;
        (measure as unknown as { setAbsoluteCoordinates(x: number, y: number): void }).setAbsoluteCoordinates(x * PIXELS, y * PIXELS);
        moved.set(measure, (places[index]!.y - from) * PIXELS);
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
    return { gone, fresh: kept, moved, turned, nodes: new Set(fresh.flatMap((system) => drawnNodes.get(system)!.nodes)) };
  }
}
