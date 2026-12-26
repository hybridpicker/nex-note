import type { PartNode } from './model/types';

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

/** The fret a text such as "Capo 2" or "Kapodaster III" names, 0 for "Capo 0"; null when it is about no capo ("Barré II" is a grip). */
export function capoFret(text: string | undefined): number | null {
  const found = /^\s*(?:capo(?:dastro)?|kapo(?:daster)?)\.?\s*(\d{1,2}|[IVX]+)\b/i.exec(text ?? '');
  if (!found) return null;
  const fret = /^\d/.test(found[1]!) ? Number(found[1]) : ROMAN.indexOf(found[1]!.toUpperCase());
  return fret >= 0 && fret <= 12 ? fret : null;
}

/** The capo goes with its text: without "Capo 2" on the page the part sounds as written again. */
export function forgetCapoOf(part: PartNode, removedText: string | undefined) {
  const fret = capoFret(removedText);
  if (!fret || part.capo !== fret) return;
  const left = part.staves.flatMap((staff) => staff.measures.flatMap((measure) => measure.directions.map((direction) => capoFret(direction.value)))).find((other) => other);
  part.capo = left ?? undefined;
}
