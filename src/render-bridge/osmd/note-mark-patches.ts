import type * as Engraver from 'opensheetmusicdisplay';

/*
 * Marks of the file that the engraver reads past or knows without drawing them: the caesura and the
 * inflections of wind and jazz writing. Each is hung on the note as an articulation, so that it takes
 * part in the layout, stays with its system and reaches every way out (screen, print, PDF).
 */

const INFLECTIONS = ['scoop', 'plop', 'doit', 'falloff'] as const;
type Mark = typeof INFLECTIONS[number] | 'caesura';
const isInflection = (name: string): name is typeof INFLECTIONS[number] => (INFLECTIONS as readonly string[]).includes(name);

interface DrawingContext {
  save(): void;
  restore(): void;
  setLineWidth(width: number): void;
  beginPath(): void;
  moveTo(x: number, y: number): void;
  quadraticCurveTo(cx: number, cy: number, x: number, y: number): void;
  stroke(): void;
}
interface StaveNote {
  getYs(): number[];
  getNoteHeadBeginX(): number;
  getNoteHeadEndX(): number;
  getMetrics?(): { modLeftPx?: number };
  modifiers?: NoteModifier[];
  note_heads?: NoteHead[];
}
interface NoteHead { draw(): void; getAbsoluteX(): number; getWidth(): number; y: number; context: DrawingContext & { lineTo(x: number, y: number): void } }
interface NoteModifier {
  note: StaveNote;
  articulation: { code: string; between_lines: boolean };
  glyph: { constructor: new (code: string, scale: number) => NoteModifier['glyph'] };
  render_options: { font_scale: number };
  breathMarkDistance: number;
  checkContext(): DrawingContext;
  setRendered?(): void;
  draw(): void;
}
interface DrawnArticulation { articulationEnum: number; placement: number; nexMark?: Mark }
interface VoiceEntry { nexNoteMarks?: Mark[]; nexHarmonic?: boolean; Articulations: Array<{ articulationEnum: number; placement?: number }>; ParentVoice?: unknown }

/** The Gonville code of two straight slashes, which the engraver's fonts translate. */
const CAESURA_GLYPH = 'v34';
const ACCENT_GLYPH = 'v42';

/** The curve of an inflection from the note head or to it, in pixels of the engraver. */
export function inflectionCurve(mark: typeof INFLECTIONS[number], head: { left: number; right: number; y: number }) {
  const { left, right, y } = head;
  switch (mark) {
    case 'falloff': return { from: [right + 3, y], bend: [right + 12, y + 1], to: [right + 15, y + 14] } as const;
    case 'doit': return { from: [right + 3, y], bend: [right + 12, y - 1], to: [right + 15, y - 14] } as const;
    case 'plop': return { from: [left - 14, y - 14], bend: [left - 12, y - 2], to: [left - 3, y - 1] } as const;
    case 'scoop': return { from: [left - 14, y + 12], bend: [left - 12, y + 2], to: [left - 3, y + 1] } as const;
  }
}

function drawInflection(this: NoteModifier, mark: typeof INFLECTIONS[number]) {
  const context = this.checkContext();
  this.setRendered?.();
  const left = this.note.getNoteHeadBeginX() - (this.note.getMetrics?.().modLeftPx ?? 0);
  const right = this.note.getNoteHeadEndX();
  context.save();
  context.setLineWidth(1.5);
  for (const y of this.note.getYs()) {
    const { from, bend, to } = inflectionCurve(mark, { left, right, y });
    context.beginPath();
    context.moveTo(from[0], from[1]);
    context.quadraticCurveTo(bend[0], bend[1], to[0], to[1]);
    context.stroke();
  }
  context.restore();
}

/** A wave from one point to the other, half a staff space high. */
export function wavePath(from: { x: number; y: number }, to: { x: number; y: number }) {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  const halves = Math.max(2, Math.round(length / 5));
  const [dx, dy] = [(to.x - from.x) / halves, (to.y - from.y) / halves];
  const [across, down] = length ? [-(to.y - from.y) / length, (to.x - from.x) / length] : [0, 0];
  const round = (value: number) => Math.round(value * 100) / 100;
  let path = `M${round(from.x)} ${round(from.y)}`;
  for (let half = 0; half < halves; half += 1) {
    const side = half % 2 ? 4 : -4;
    const [x, y] = [from.x + dx * half, from.y + dy * half];
    path += `Q${round(x + dx / 2 + across * side)} ${round(y + dy / 2 + down * side)} ${round(x + dx)} ${round(y + dy)}`;
  }
  return path;
}

interface Line { Start: { x: number; y: number }; End: { x: number; y: number }; SVGElement?: Element }
interface Glissando { LineType?: string }

function patchGlissandi({ VexFlowMusicSheetDrawer }: typeof Engraver) {
  const drawer = VexFlowMusicSheetDrawer.prototype as unknown as { drawGlissando(line: { Line?: Line; Glissando: Glissando }, at: { x: number }): void };
  const draw = drawer.drawGlissando;
  drawer.drawGlissando = function drawWavyToo(drawn, at) {
    draw.call(this, drawn, at);
    const { Line: straight, Glissando: { LineType } } = drawn;
    const element = straight?.SVGElement;
    if (LineType !== 'wavy' || !straight || !element) return;
    const wave = element.ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'path');
    const inPixels = ({ x, y }: { x: number; y: number }) => ({ x: (x + at.x) * 10, y: y * 10 });
    wave.setAttribute('d', wavePath(inPixels(straight.Start), inPixels(straight.End)));
    wave.setAttribute('fill', 'none');
    wave.setAttribute('stroke', element.getAttribute('stroke') ?? 'black');
    wave.setAttribute('stroke-width', '1.4');
    element.replaceWith(wave);
    straight.SVGElement = wave;
  };
}

interface SlashedHead { nexSlashed?: boolean }

/** The engraver draws a slashed head, the side stick of a drum set, as a plain one. */
function patchSlashedHeads({ Notehead }: typeof Engraver) {
  const heads = Notehead.prototype as unknown as { setShapeFromXml(this: SlashedHead, name: string, filled?: boolean): void };
  const read = heads.setShapeFromXml;
  heads.setShapeFromXml = function readSlashed(name, filled) {
    read.call(this, name, filled);
    this.nexSlashed = /^slashed$/i.test(name);
  };
}

function slashHeads(note: StaveNote | undefined, entry: Engraver.VoiceEntry | undefined) {
  if (!note?.note_heads || !entry?.Notes.some((each) => (each.Notehead as SlashedHead | undefined)?.nexSlashed)) return;
  const place = (each: Engraver.Note) => (each.displayOctaveUnpitched ?? each.Pitch?.Octave ?? 0) * 12 + Number(each.displayStepUnpitched ?? each.Pitch?.FundamentalNote ?? 0);
  [...entry.Notes].sort((left, right) => place(left) - place(right)).forEach((each, index) => {
    const head = note.note_heads![index];
    if (!head || !(each.Notehead as SlashedHead | undefined)?.nexSlashed) return;
    const draw = head.draw;
    head.draw = function drawSlashed() {
      draw.call(this);
      const [left, right] = [this.getAbsoluteX() - 3, this.getAbsoluteX() + this.getWidth() + 3];
      this.context.save();
      this.context.setLineWidth(1.4);
      this.context.beginPath();
      this.context.moveTo(left, this.y + 6);
      this.context.lineTo(right, this.y - 6);
      this.context.stroke();
      this.context.restore();
    };
  });
}

interface XmlNode { elements(name?: string): XmlNode[]; element(name: string): XmlNode | undefined; name: string }
interface TabNote {
  ys: number[];
  glyph: { getWidth(): number };
  context: DrawingContext & { openGroup?(name: string): Element | undefined; closeGroup?(): void; arc(x: number, y: number, radius: number, from: number, to: number, anticlockwise: boolean): void };
  getAbsoluteX(): number;
  getStave(): { getYForLine(line: number): number };
  drawPositions(): void;
}

/** Widths of heads, in pixels of the engraver. */
const HEAD = 12;
const WHOLE_HEAD = 17.4;

/** The engraver puts a figure of tablature at the left edge of the head above it; it stands under the middle, as in MuseScore. */
function patchTabFigures({ VexFlowConverter }: typeof Engraver) {
  const converter = VexFlowConverter as unknown as { CreateTabNote(entry: { parentVoiceEntry?: Engraver.VoiceEntry; notes: Engraver.GraphicalNote[] }): TabNote };
  const create = converter.CreateTabNote;
  converter.CreateTabNote = function createUnderHead(entry) {
    const note = create.call(this, entry);
    if (entry.parentVoiceEntry?.IsGrace) return note;
    const head = (entry.notes[0]?.graphicalNoteLength.RealValue ?? 0) >= 1 ? WHOLE_HEAD : HEAD;
    const at = note.getAbsoluteX;
    note.getAbsoluteX = function middleOfHead() { return at.call(this) + (head - this.glyph.getWidth()) / 2; };
    return note;
  };
}

/** Where the circle of a harmonic stands in tablature, in pixels of the engraver: above the staff, or above a number on its first line. */
export const harmonicHeight = (topLine: number, highestNumber: number) => topLine - (highestNumber <= topLine + 1 ? 14.8 : 8.1);

/**
 * The circle of a natural harmonic. The staff has it from the engraver, which draws it for an artificial one as
 * well; MuseScore does not, and there the circle would say something else.
 */
function patchHarmonics({ ArticulationReader, ArticulationEnum, PlacementEnum, VexFlowConverter }: typeof Engraver) {
  const reader = ArticulationReader.prototype as unknown as { addTechnicalArticulations(node: XmlNode, entry: VoiceEntry, note: unknown): void };
  const read = reader.addTechnicalArticulations;
  reader.addTechnicalArticulations = function readHarmonics(node, entry, note) {
    read.call(this, node, entry, note);
    const harmonics = node.elements('harmonic');
    if (harmonics.some((harmonic) => !harmonic.element('artificial'))) {
      entry.nexHarmonic = true;
      // Above the note also where its stem goes up, and once for a chord.
      const circles = entry.Articulations.filter(({ articulationEnum }) => articulationEnum === ArticulationEnum.naturalharmonic);
      circles[0]!.placement ??= PlacementEnum.Above;
      entry.Articulations = entry.Articulations.filter((mark) => mark === circles[0] || !circles.includes(mark));
    } else if (harmonics.length && !entry.nexHarmonic && !node.element('open-string')) {
      entry.Articulations = entry.Articulations.filter(({ articulationEnum }) => articulationEnum !== ArticulationEnum.naturalharmonic);
    }
  };
  const converter = VexFlowConverter as unknown as { CreateTabNote(entry: { parentVoiceEntry?: VoiceEntry }): TabNote };
  const create = converter.CreateTabNote;
  converter.CreateTabNote = function createWithHarmonic(entry) {
    const note = create.call(this, entry);
    if (!entry.parentVoiceEntry?.nexHarmonic) return note;
    const draw = note.drawPositions;
    note.drawPositions = function drawHarmonic() {
      draw.call(this);
      this.context.save();
      this.context.openGroup?.('nex-harmonic');
      this.context.setLineWidth(1.3);
      this.context.beginPath();
      this.context.arc(this.getAbsoluteX() + this.glyph.getWidth() / 2, harmonicHeight(this.getStave().getYForLine(0), Math.min(...this.ys)), 2.8, 0, 2 * Math.PI, false);
      this.context.stroke();
      this.context.closeGroup?.();
      this.context.restore();
    };
    return note;
  };
}

export function patchNoteMarks(engraver: typeof Engraver) {
  patchGlissandi(engraver);
  patchTabFigures(engraver);
  patchHarmonics(engraver);
  patchSlashedHeads(engraver);
  const { ArticulationReader, ArticulationEnum, PlacementEnum, VexFlowConverter } = engraver;

  const reader = ArticulationReader.prototype as unknown as { addArticulationExpression(node: XmlNode | undefined, entry: VoiceEntry): void };
  const read = reader.addArticulationExpression;
  reader.addArticulationExpression = function readWithInflections(node, entry) {
    read.call(this, node, entry);
    for (const { name } of node?.elements() ?? []) if (isInflection(name)) (entry.nexNoteMarks ??= []).push(name);
  };

  const converter = VexFlowConverter as unknown as {
    getDrawnArticulations(entry: VoiceEntry): DrawnArticulation[];
    generateArticulations(note: StaveNote | undefined, ...rest: unknown[]): void;
  };
  // Every mark goes through the engraver as a breath mark, the one articulation that stands beside its
  // note, and is given its own shape afterwards.
  let waiting: Mark[] = [];
  const drawn = converter.getDrawnArticulations;
  converter.getDrawnArticulations = function withMarks(entry) {
    const all = drawn.call(this, entry);
    const caesura = all.some((articulation) => articulation.articulationEnum === ArticulationEnum.caesura);
    waiting = [...(caesura ? ['caesura' as const] : []), ...new Set(entry.nexNoteMarks ?? [])];
    return [...all, ...waiting.map((nexMark) => ({ articulationEnum: ArticulationEnum.breathmark, placement: PlacementEnum.Above, nexMark }))];
  };
  const generate = converter.generateArticulations;
  converter.generateArticulations = function generateMarks(note, ...rest) {
    waiting = [];
    generate.call(this, note, ...rest);
    slashHeads(note, (rest[0] as Engraver.GraphicalNote | undefined)?.sourceNote.ParentVoiceEntry);
    // An accent stands outside the staff, as in MuseScore; a dot or a dash may stand between its lines.
    for (const modifier of note?.modifiers ?? []) {
      if (modifier.articulation?.code === ACCENT_GLYPH) modifier.articulation = { ...modifier.articulation, between_lines: false };
    }
    const marks = waiting;
    waiting = [];
    const modifiers = (note?.modifiers ?? []).slice(-marks.length || undefined);
    if (!marks.length || modifiers.length !== marks.length) return;
    marks.forEach((mark, index) => {
      const modifier = modifiers[index]!;
      if (mark === 'caesura') modifier.glyph = new modifier.glyph.constructor(CAESURA_GLYPH, modifier.render_options.font_scale);
      else modifier.draw = function draw() { drawInflection.call(this, mark); };
    });
  };
}
