import type * as Engraver from 'opensheetmusicdisplay';

/*
 * Chord diagrams (`<frame>` of a chord symbol), which the engraver reads past. A diagram stands above the
 * staff, centred on its note, with the name of the chord above it. Sizes are those of MuseScore's default
 * style, in staff spaces, the unit of the engraver.
 */

export interface ChordDiagram {
  strings: number;
  frets: number;
  /** The fret of the first row. */
  first: number;
  /** Strings count from the left, rows from the top, both from 0. */
  dots: Array<{ string: number; row: number }>;
  barres: Array<{ row: number; from: number; to: number }>;
  open: number[];
  muted: number[];
}

interface XmlNode { value: string; element(name: string): XmlNode | undefined; elements(name?: string): XmlNode[]; attribute(name: string): { value: string } | undefined }

const FRET = 0.7;
const STRING = 0.7;
const LINE = 0.08;
const NUT = 0.3;
const DOT = 0.5;
const MARKER = 0.8 * STRING;
const MARKER_GAP = 0.2;
const BARRE = 0.85 * DOT;
const NUMBER_HEIGHT = 1.2;
const NUMBER_GAP = 0.4 * STRING;
/** From the staff to the lowest line, at least. */
const ABOVE_STAFF = 1;
/** From what stands below to the lowest line. */
const ABOVE_NOTES = 0.5;
/** From the top line to the base line of the chord name. */
const NAME = 1.5;

const PIXELS = 10;

export function readChordDiagram(harmony: XmlNode): ChordDiagram | null {
  const frame = harmony.element('frame');
  if (!frame) return null;
  const count = (node: XmlNode | undefined, otherwise: number) => {
    const value = Number.parseInt(node?.value ?? '', 10);
    return Number.isFinite(value) ? value : otherwise;
  };
  const strings = count(frame.element('frame-strings'), 6);
  const first = Math.max(1, count(frame.element('first-fret'), 1));
  if (strings < 2 || strings > 12) return null;
  const diagram: ChordDiagram = { strings, frets: Math.max(1, count(frame.element('frame-frets'), 4)), first, dots: [], barres: [], open: [], muted: [] };
  const barres = new Map<number, number[]>();
  const played = new Set<number>();
  for (const note of frame.elements('frame-note')) {
    const string = strings - count(note.element('string'), 0);
    const fret = count(note.element('fret'), -1);
    if (string < 0 || string >= strings || fret < 0) continue;
    played.add(string);
    if (fret === 0) { diagram.open.push(string); continue; }
    const row = fret - first;
    if (row < 0 || row > 23) continue;
    diagram.dots.push({ string, row });
    if (note.element('barre')) barres.set(row, [...(barres.get(row) ?? []), string]);
  }
  for (const [row, ends] of barres) if (ends.length > 1) diagram.barres.push({ row, from: Math.min(...ends), to: Math.max(...ends) });
  diagram.frets = Math.max(diagram.frets, ...diagram.dots.map((dot) => dot.row + 1));
  for (let string = 0; string < strings; string += 1) if (!played.has(string)) diagram.muted.push(string);
  return diagram;
}

const widthOf = (diagram: ChordDiagram) => (diagram.strings - 1) * STRING;
/** What stands left of the first string: a dot or a sign, and the number of the first fret. */
const leftOf = (diagram: ChordDiagram) => (diagram.first > 1 ? NUMBER_GAP + 0.56 * NUMBER_HEIGHT * String(diagram.first).length : MARKER / 2);

type Shape = [tag: 'path' | 'circle' | 'text', attributes: Record<string, string | number>, text?: string];

/** The drawing, with the upper end of the first string at 0/0, in pixels of the engraver. */
export function chordDiagramShapes(diagram: ChordDiagram, color: string): Shape[] {
  const px = (value: number) => Math.round(value * PIXELS * 100) / 100;
  const line = (d: string, width: number, more = {}): Shape => ['path', { d, fill: 'none', stroke: color, 'stroke-width': px(width), ...more }];
  const x = (string: number) => px(string * STRING);
  const [right, bottom] = [px(widthOf(diagram)), px(diagram.frets * FRET)];
  const middle = (row: number) => px((row + 0.5) * FRET);
  const lines = Array.from({ length: diagram.strings }, (_, string) => `M${x(string)} 0V${bottom}`)
    .concat(Array.from({ length: diagram.frets + 1 }, (_, fret) => `M${px(-LINE / 2)} ${px(fret * FRET)}H${px(widthOf(diagram) + LINE / 2)}`));
  const shapes: Shape[] = [line(lines.join(''), LINE)];
  if (diagram.first === 1) shapes.push(line(`M${px(-LINE / 2)} ${px(-NUT / 2)}H${px(widthOf(diagram) + LINE / 2)}`, NUT));
  else shapes.push(['text', { x: px(-NUMBER_GAP), y: px(FRET / 2 + 0.36 * NUMBER_HEIGHT), 'text-anchor': 'end', 'font-family': 'Arial, Helvetica, sans-serif', 'font-size': px(NUMBER_HEIGHT), fill: color, stroke: 'none' }, String(diagram.first)]);
  for (const { row, from, to } of diagram.barres) shapes.push(line(`M${x(from)} ${middle(row)}H${x(to)}`, BARRE, { 'stroke-linecap': 'round' }));
  for (const { string, row } of diagram.dots) shapes.push(['circle', { cx: x(string), cy: middle(row), r: px(DOT / 2), fill: color, stroke: 'none' }]);
  const markerY = -(diagram.first === 1 ? NUT : LINE) - MARKER_GAP - MARKER / 2;
  for (const string of diagram.open) shapes.push(['circle', { cx: x(string), cy: px(markerY), r: px(MARKER / 2), fill: 'none', stroke: color, 'stroke-width': px(1.2 * LINE) }]);
  const [up, down] = [px(markerY - MARKER / 2), px(markerY + MARKER / 2)];
  for (const string of diagram.muted) {
    const [west, east] = [px(string * STRING - MARKER / 2), px(string * STRING + MARKER / 2)];
    shapes.push(line(`M${west} ${up}L${east} ${down}M${west} ${down}L${east} ${up}`, 1.2 * LINE));
  }
  return shapes;
}

interface Point { x: number; y: number }
interface Box {
  RelativePosition: Point;
  AbsolutePosition: Point;
  Parent: Box;
  BorderLeft: number; BorderRight: number; BorderTop: number; BorderBottom: number;
  BorderMarginLeft: number; BorderMarginRight: number; BorderMarginBottom: number;
  calculateBoundingBox(): void;
}
interface NameLabel {
  PositionAndShape: Box;
  Label: { fontHeight: number };
  SVGNode?: Element;
  /** Width of the name alone. */
  nexNameWidth?: number;
  setLabelPositionAndShapeBorders(): void;
}
interface Container {
  graphicalLabel: NameLabel;
  PositionAndShape: Box;
  GetChordSymbolContainer: { nexDiagram?: ChordDiagram };
  calculateLabel(...rest: unknown[]): void;
}
interface Entry { graphicalChordContainers?: Container[] }
interface StaffLine { SkyBottomLineCalculator: { getSkyLineMinInRange(from: number, to: number): number; updateSkyLineInRange(from: number, to: number, value: number): void } }
interface Measure { staffEntries: Entry[]; ParentStaffLine: StaffLine }
interface Waiting { measure: Measure; entry: Entry; all: Container[] }
interface Calculator {
  rules: { RenderSingleHorizontalStaffline: boolean };
  nexWaiting?: Waiting[];
  calculateChordSymbols(): void;
  calculateChordSymbolsXPositions(measure: Measure, ...rest: unknown[]): void;
}

const diagramOf = (container: Container) => container.GetChordSymbolContainer.nexDiagram;
/** From the point the name is placed by, the lower edge of its line, down to the top line of the diagram. */
const nameToDiagram = (label: NameLabel) => NAME - 0.2 * label.Label.fontHeight;

/** Gives the name the room of its diagram, so that bars become wide enough and neighbours keep their distance. */
function makeRoom(label: NameLabel, diagram: ChordDiagram) {
  const measure = label.setLabelPositionAndShapeBorders;
  label.setLabelPositionAndShapeBorders = function measureWithDiagram() {
    measure.call(this);
    const box = this.PositionAndShape;
    const middle = (box.BorderLeft + box.BorderRight) / 2;
    this.nexNameWidth = box.BorderRight - box.BorderLeft;
    const [left, right] = [middle - widthOf(diagram) / 2 - leftOf(diagram), middle + widthOf(diagram) / 2 + MARKER / 2];
    box.BorderBottom = nameToDiagram(this) + diagram.frets * FRET;
    box.BorderMarginBottom = Math.max(box.BorderMarginBottom, box.BorderBottom);
    box.BorderLeft = Math.min(box.BorderLeft, left);
    box.BorderRight = Math.max(box.BorderRight, right);
    box.BorderMarginLeft = Math.min(box.BorderMarginLeft, left);
    box.BorderMarginRight = Math.max(box.BorderMarginRight, right);
  };
  label.setLabelPositionAndShapeBorders();
}

/** Diagrams of a line stand at one height, above everything below them. */
function placeDiagrams(waiting: Waiting[], line: StaffLine) {
  const sky = line.SkyBottomLineCalculator;
  const boxes = waiting.flatMap(({ all }) => all.filter(diagramOf)).map((container) => {
    const box = container.PositionAndShape;
    const origin = box.Parent.AbsolutePosition.x + box.RelativePosition.x;
    const [from, to] = [origin + box.BorderMarginLeft, origin + box.BorderMarginRight];
    return { container, from, to, rows: diagramOf(container)!.frets, below: sky.getSkyLineMinInRange(from, to) };
  });
  const lowest = Math.min(-ABOVE_STAFF, ...boxes.map((box) => box.below - ABOVE_NOTES));
  const top = lowest - Math.max(...boxes.map((box) => box.rows)) * FRET;
  for (const { container, from, to } of boxes) {
    const label = container.graphicalLabel;
    label.PositionAndShape.RelativePosition.y = top - nameToDiagram(label);
    label.setLabelPositionAndShapeBorders();
    label.PositionAndShape.calculateBoundingBox();
    sky.updateSkyLineInRange(from, to, label.PositionAndShape.RelativePosition.y + label.PositionAndShape.BorderTop);
  }
}

function drawDiagram(container: Container, color: string) {
  const diagram = diagramOf(container);
  const label = container.graphicalLabel;
  const name = label.SVGNode;
  if (!diagram || !name?.parentNode) return;
  const document = name.ownerDocument;
  const create = (tag: string, attributes: Record<string, string | number>) => {
    const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value));
    return element;
  };
  const at = label.PositionAndShape.AbsolutePosition;
  const left = at.x + ((label.nexNameWidth ?? 0) - widthOf(diagram)) / 2;
  const group = create('g', { class: 'nex-chord-diagram', transform: `translate(${(left * PIXELS).toFixed(2)} ${((at.y + nameToDiagram(label)) * PIXELS).toFixed(2)})` });
  for (const [tag, attributes, text] of chordDiagramShapes(diagram, color)) {
    const element = create(tag, attributes);
    if (text) element.textContent = text;
    group.appendChild(element);
  }
  name.parentNode.insertBefore(group, name.nextSibling);
}

/** To be called after every other change to how chord symbols are placed. */
export function patchChordDiagrams({ ChordSymbolReader, GraphicalChordSymbolContainer, MusicSheetCalculator, VexFlowMusicSheetDrawer }: typeof Engraver) {
  const reader = ChordSymbolReader as unknown as { readChordSymbol(node: XmlNode, ...rest: unknown[]): { nexDiagram?: ChordDiagram } | undefined };
  const read = reader.readChordSymbol;
  reader.readChordSymbol = function readWithDiagram(node, ...rest) {
    const chord = read.call(this, node, ...rest);
    const diagram = chord && readChordDiagram(node);
    if (diagram) chord.nexDiagram = diagram;
    return chord;
  };

  const containers = GraphicalChordSymbolContainer.prototype as unknown as Container;
  const write = containers.calculateLabel;
  containers.calculateLabel = function writeOverDiagram(...rest) {
    write.apply(this, rest);
    const diagram = diagramOf(this);
    if (!diagram) return;
    makeRoom(this.graphicalLabel, diagram);
    // The place of a chord symbol is the middle of the note head.
    this.graphicalLabel.PositionAndShape.RelativePosition.x = -(this.graphicalLabel.nexNameWidth ?? 0) / 2;
  };

  const calculator = MusicSheetCalculator.prototype as unknown as Calculator;
  const placeAcross = calculator.calculateChordSymbolsXPositions;
  calculator.calculateChordSymbolsXPositions = function placeAndSetAside(measure, ...rest) {
    placeAcross.call(this, measure, ...rest);
    for (const entry of this.nexWaiting ? measure.staffEntries : []) {
      const all = entry.graphicalChordContainers;
      if (!all?.some(diagramOf)) continue;
      this.nexWaiting!.push({ measure, entry, all });
      entry.graphicalChordContainers = all.filter((container) => !diagramOf(container));
    }
  };
  // Names without a diagram find their height first and alone: they stay near the staff, as in MuseScore.
  const placeAll = calculator.calculateChordSymbols;
  calculator.calculateChordSymbols = function placeNamesThenDiagrams() {
    const waiting: Waiting[] = [];
    this.nexWaiting = waiting;
    try {
      placeAll.call(this);
    } finally {
      this.nexWaiting = undefined;
      for (const { entry, all } of waiting) entry.graphicalChordContainers = all;
    }
    // On one endless line a high note far away must not lift them all.
    const groups = new Map<unknown, Waiting[]>();
    for (const each of waiting) {
      const key = this.rules.RenderSingleHorizontalStaffline ? each.measure : each.measure.ParentStaffLine;
      groups.set(key, [...(groups.get(key) ?? []), each]);
    }
    for (const group of groups.values()) placeDiagrams(group, group[0]!.measure.ParentStaffLine);
  };

  const drawer = VexFlowMusicSheetDrawer.prototype as unknown as { rules: { DefaultColorMusic?: string }; drawStaffEntry(entry: Entry): void };
  const draw = drawer.drawStaffEntry;
  drawer.drawStaffEntry = function drawWithDiagrams(entry) {
    draw.call(this, entry);
    for (const container of entry.graphicalChordContainers ?? []) drawDiagram(container, this.rules.DefaultColorMusic || '#000000');
  };
}
