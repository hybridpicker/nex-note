import type * as Engraver from 'opensheetmusicdisplay';
import type { EngravingRules, GraphicalLabel, GraphicalMusicSheet, MusicSystem } from 'opensheetmusicdisplay';

/*
 * How far apart the systems of a page stand. The engraver always keeps five spaces free between the
 * outermost signs of two systems. MuseScore asks for much less and spreads what is left of the page
 * (`SystemLayout::minDistance` and `PageLayout::distributeStaves`; `minSystemSpread` 8.5,
 * `minVerticalDistance` 0.5), so it gets more systems on a page. Here the pages break by the least
 * distance, and what is left of a page widens the gaps up to a little more than the distance of the
 * engraver, so that a system stands clearly further from the next one than its staves from each other.
 */

/** From the last line of a system to the first line of the next one. */
const LEAST_BETWEEN_STAVES = 8.5;
/** Between the outermost signs. MuseScore has 0.5; with so little a turn stands as near to the notes above it as to its own. */
const LEAST_BETWEEN_SIGNS = 2;
/** What a gap gets where the page has room. */
const WANTED_BETWEEN_STAVES = 14;
const WANTED_BETWEEN_SIGNS = 8;

/**
 * What the staves of two players keep free between their signs, on top of the rule for all staves. With less,
 * a low note of the one and a high note of the other read as one stack of ledger lines. MuseScore spreads the
 * staves over the page instead (`PageLayout::distributeStaves`), which a change of one line cannot do alone.
 */
const MORE_BETWEEN_PLAYERS = 1.2;

/** The distance the score asks for, in spaces between the staves; kept beside the rules of the engraver. */
const chosen = new WeakMap<object, number>();
export function setSystemDistance(rules: EngravingRules, spaces: number | null) {
  if (spaces == null) chosen.delete(rules); else chosen.set(rules, spaces);
}

/** Engravers that draw one part: its name stands beside the title, as in MuseScore, not close above the first staff. */
const parts = new WeakSet<object>();
export function putPartNameBesideTitle(rules: EngravingRules) {
  parts.add(rules);
}

interface SystemBuilder {
  graphicalMusicSheet: GraphicalMusicSheet;
  rules: EngravingRules;
  calculateMusicSystemsRelativePositions(): void;
  optimizeDistanceBetweenStaffLines(system: MusicSystem): void;
  findRequiredDistanceWithSkyBottomLine(upper: MusicSystem, lower: MusicSystem): number;
  snapSystemYToCrispStaffLines(system: MusicSystem, y: number): number;
  pageTopBorder(system: MusicSystem): number;
  copyrightHeightBelowSystems(): number;
}

/** Every gap between its least and its wanted size, all by the same share, so that they fill `room` at most. */
export function gapsThatFit(least: number[], wanted: number[], room: number): number[] {
  const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
  const [shortest, longest] = [sum(least), sum(wanted)];
  if (longest <= room) return wanted;
  const share = longest > shortest ? Math.max(0, (room - shortest) / (longest - shortest)) : 0;
  return least.map((value, index) => value + (wanted[index]! - value) * share);
}

/** Part of `patchEngraver`; before `patchForSplicing`, which asks the engraver for the same places again. */
export function patchSystemDistance({ MusicSheetCalculator, MusicSystemBuilder, PointF2D }: typeof Engraver) {
  // The copyright line stood right under the last line of music. MuseScore has it at the foot of the page.
  const calculator = MusicSheetCalculator.prototype as unknown as {
    graphicalMusicSheet: { Copyright?: GraphicalLabel; Lyricist?: GraphicalLabel; Title?: GraphicalLabel };
    rules: EngravingRules;
    calculatePageLabels(page: unknown): void;
  };
  const label = calculator.calculatePageLabels;
  calculator.calculatePageLabels = function placeAtTheFoot(page) {
    label.call(this, page);
    const { graphicalMusicSheet: { Copyright: line, Lyricist: name, Title: title }, rules } = this;
    if (parts.has(rules) && name && title && rules.RenderTitle && rules.RenderLyricist) {
      const { RelativePosition: { x, y }, Size: { width, height } } = name.PositionAndShape;
      const { RelativePosition: middle, Size: { width: wide } } = title.PositionAndShape;
      // A long title needs the place beside it for itself.
      if (x + width + 2 < middle.x - wide / 2) name.PositionAndShape.RelativePosition = new PointF2D(x, Math.min(y, rules.TitleTopDistance + height));
    }
    if (!line || !rules.RenderCopyright || !rules.PageFormat || rules.PageFormat.IsUndefined) return;
    const { RelativePosition: at, BorderBottom } = line.PositionAndShape;
    line.PositionAndShape.RelativePosition = new PointF2D(at.x, Math.max(at.y, rules.PageHeight - rules.PageBottomMargin - BorderBottom));
  };

  const builder = MusicSystemBuilder.prototype as unknown as SystemBuilder;
  const optimize = builder.optimizeDistanceBetweenStaffLines;
  builder.optimizeDistanceBetweenStaffLines = function spreadStaves(system) {
    const { rules } = this;
    const staves = system.StaffLines;
    const newPlayer = (index: number) => staves[index]!.ParentStaff.ParentInstrument !== staves[index - 1]!.ParentStaff.ParentInstrument;
    const gapsNow = () => staves.slice(1).map((staff, index) => (
      staff.PositionAndShape.RelativePosition.y - staves[index]!.PositionAndShape.RelativePosition.y
    ));
    optimize.call(this, system);
    if (!staves.some((_, index) => index > 0 && newPlayer(index))) return;
    const close = gapsNow();
    const regular = rules.MinSkyBottomDistBetweenStaves;
    rules.MinSkyBottomDistBetweenStaves = regular + MORE_BETWEEN_PLAYERS;
    try {
      optimize.call(this, system);
    } finally {
      rules.MinSkyBottomDistBetweenStaves = regular;
    }
    // The staves of one player stay as close as they were.
    let extra = 0;
    gapsNow().forEach((gap, index) => {
      if (!newPlayer(index + 1)) extra += gap - close[index]!;
      staves[index + 1]!.PositionAndShape.RelativePosition.y -= extra;
    });
    system.PositionAndShape.BorderBottom -= extra;
  };

  const place = builder.calculateMusicSystemsRelativePositions;
  builder.calculateMusicSystemsRelativePositions = function placeSystems() {
    const { rules } = this;
    // One long page has room for everything.
    if (!rules.PageFormat || rules.PageFormat.IsUndefined) { place.call(this); return; }
    const signs = rules.MinSkyBottomDistBetweenSystems;
    const own = chosen.get(rules);
    const staves = own ?? Math.max(rules.MinimumDistanceBetweenSystems, LEAST_BETWEEN_STAVES);
    const regular = rules.MinimumDistanceBetweenSystems;
    rules.MinSkyBottomDistBetweenSystems = Math.min(signs, LEAST_BETWEEN_SIGNS);
    rules.MinimumDistanceBetweenSystems = staves;
    try {
      place.call(this);
    } finally {
      rules.MinSkyBottomDistBetweenSystems = signs;
      rules.MinimumDistanceBetweenSystems = regular;
    }

    // A distance of the score's own is the same on every page; only signs that need it get more.
    if (own != null) return;
    this.graphicalMusicSheet.MusicPages.forEach((page, pageIndex) => {
      const systems = page.MusicSystems;
      if (systems.length < 2) return;
      const yOf = (system: MusicSystem) => system.PositionAndShape.RelativePosition.y;
      const least = systems.slice(1).map((system, index) => yOf(system) - yOf(systems[index]!));
      const wanted = systems.slice(1).map((system, index) => {
        const upper = systems[index]!;
        const lastStaff = upper.StaffLines.at(-1)!;
        const free = this.findRequiredDistanceWithSkyBottomLine(upper, system) + Math.max(signs, WANTED_BETWEEN_SIGNS);
        return Math.max(least[index]!, lastStaff.PositionAndShape.RelativePosition.y + Math.max(free, Math.max(staves, WANTED_BETWEEN_STAVES) + lastStaff.StaffHeight));
      });
      const first = systems[0]!;
      const foot = rules.PageHeight - rules.PageBottomMargin + this.pageTopBorder(first) - (pageIndex === 0 ? this.copyrightHeightBelowSystems() : 0);
      // A tenth of a space for the rounding to whole pixels.
      const gaps = gapsThatFit(least, wanted, foot - systems.at(-1)!.PositionAndShape.BorderMarginBottom - yOf(first) - 0.1);
      let y = yOf(first);
      gaps.forEach((gap, index) => {
        const system = systems[index + 1]!;
        y = this.snapSystemYToCrispStaffLines(system, y + gap);
        system.PositionAndShape.RelativePosition = new PointF2D(system.PositionAndShape.RelativePosition.x, y);
      });
    });
  };
}
