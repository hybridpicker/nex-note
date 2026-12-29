/** The lines the palette sets over the selection. A pedal line and the three octave lines players meet most. */
export const PALETTE_LINES = ['8va', '8vb', '15ma', 'pedal'] as const;
export type PaletteLine = typeof PALETTE_LINES[number];
