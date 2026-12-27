import type { PartGroup } from './model/types';

export interface ArrangedGroup { from: number; to: number; symbol: NonNullable<PartGroup['symbol']>; barlines: boolean }

const BRACKETED = new Set(['Woodwinds', 'Brass', 'Strings', 'Voices']);

/** Brackets as MuseScore sets them: neighbours of one family, with barlines through all but the voices. */
export function familyGroups(families: Array<string | null>): ArrangedGroup[] {
  const groups: ArrangedGroup[] = [];
  for (let from = 0; from < families.length; from += 1) {
    const family = families[from];
    let to = from;
    while (family && families[to + 1] === family) to += 1;
    if (family && BRACKETED.has(family) && to > from) groups.push({ from, to, symbol: 'bracket', barlines: family !== 'Voices' });
    from = to;
  }
  return groups;
}
