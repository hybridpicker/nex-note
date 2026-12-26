/** The paper a score is written on, in millimetres; the file keeps it as MusicXML `<defaults>`. */
export interface PageSetup {
  width: number;
  height: number;
  margins: { top: number; right: number; bottom: number; left: number };
  /** Height of a staff of five lines. */
  staffSize: number;
  /** Bar numbers over every bar or over none; without it they stand at the beginning of each system. */
  barNumbers?: 'bar' | 'none';
  /** From the last line of a system to the first line of the next one; without it the page decides. */
  systemDistance?: number;
}

/** What MuseScore Studio 4 gives a new score. */
export const DEFAULT_PAGE_SETUP: PageSetup = { width: 210, height: 297, margins: { top: 15, right: 15, bottom: 15, left: 15 }, staffSize: 7 };

/** Upright sizes; a page on its side has them exchanged. */
export const PAPER_SIZES = [
  { id: 'a4', name: 'A4', width: 210, height: 297 },
  { id: 'a3', name: 'A3', width: 297, height: 420 },
  { id: 'a5', name: 'A5', width: 148, height: 210 },
  { id: 'b4', name: 'B4', width: 250, height: 353 },
  { id: 'b5', name: 'B5', width: 176, height: 250 },
  { id: 'letter', name: 'Letter', width: 215.9, height: 279.4 },
  { id: 'legal', name: 'Legal', width: 215.9, height: 355.6 },
  { id: 'tabloid', name: 'Tabloid', width: 279.4, height: 431.8 },
] as const;

export const STAFF_SIZES = [4.5, 5, 5.5, 6, 6.5, 7, 7.5, 8, 9] as const;

export const SYSTEM_DISTANCES = [6, 8, 10, 12, 15, 20, 25] as const;
export const systemDistanceFits = (value: number) => value >= 2 && value <= 80;

export const isLandscape = (setup: PageSetup) => setup.width > setup.height;

/** The paper by its name; files round their sizes, so half a millimetre does not matter. */
export function paperOf(setup: PageSetup) {
  const [short, long] = [Math.min(setup.width, setup.height), Math.max(setup.width, setup.height)];
  return PAPER_SIZES.find((paper) => Math.abs(paper.width - short) < 0.6 && Math.abs(paper.height - long) < 0.6) ?? null;
}

/** Why a page cannot be used, or null: there has to be room for music between the margins. */
export function pageSetupProblem(setup: PageSetup): string | null {
  const { width, height, margins, staffSize } = setup;
  if (setup.barNumbers != null && !['bar', 'none'].includes(setup.barNumbers)) return 'Bar numbers are written over every bar (bar) or over none (none).';
  if (setup.systemDistance != null && !systemDistanceFits(setup.systemDistance)) return 'The distance between systems must be between 2 and 80 mm.';
  const values = [width, height, staffSize, margins?.top, margins?.right, margins?.bottom, margins?.left];
  if (values.some((value) => typeof value !== 'number' || !Number.isFinite(value) || value < 0)) return 'The page needs a size and margins in millimetres.';
  if (width < 70 || height < 70 || width > 1200 || height > 1200) return 'The paper must be between 70 and 1200 mm.';
  if (staffSize < 2 || staffSize > 20) return 'The staff size must be between 2 and 20 mm.';
  if (width - margins.left - margins.right < Math.max(50, staffSize * 8) || height - margins.top - margins.bottom < Math.max(40, staffSize * 5)) return 'The margins leave too little room for the music.';
  return null;
}

/** Ten units are one staff space, in MusicXML (tenths) and in the drawing (pixels at 100 %). */
export const unitsPerMillimetre = (setup: PageSetup) => 40 / setup.staffSize;
export const pageWidthInUnits = (setup: PageSetup) => setup.width * unitsPerMillimetre(setup);
