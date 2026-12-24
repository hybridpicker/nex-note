import { unitsPerMillimetre, type PageSetup } from './page-setup';

/*
 * At 100 % the score has the size of the print, as in MuseScore: a staff of 7 mm is 26.5 px high on a
 * screen with the 96 px per inch of the web. The engraver counts ten units for a staff space.
 */

const DESKTOP_INCH = 96;
/** A page on an iPad has 132 px to the inch; with 96 the staves would come out a quarter too small for a finger. */
const TABLET_INCH = 132;

function pixelsPerInch() {
  if (typeof window === 'undefined') return DESKTOP_INCH;
  // An iPad calls itself a Macintosh, but no Mac has touch points.
  const appleTablet = /Macintosh|iPad/.test(navigator.userAgent) && navigator.maxTouchPoints > 1;
  return appleTablet || window.matchMedia?.('(pointer: coarse)').matches ? TABLET_INCH : DESKTOP_INCH;
}

/** Pixels for one unit of the engraver, which is also what its `Zoom` takes. */
export function pixelsPerUnit(setup: PageSetup, zoomPercent: number, inch = pixelsPerInch()) {
  return (inch / 25.4 / unitsPerMillimetre(setup)) * (zoomPercent / 100);
}
