/** Barlines that have no name of their own in the app bear the one of MusicXML `<bar-style>`. */
export const PLAIN_BAR_STYLES = ['dashed', 'dotted', 'heavy', 'heavy-light', 'heavy-heavy', 'tick', 'short', 'none'] as const;
export type BarlineKind = 'regular' | 'double' | 'final' | 'repeat-start' | 'repeat-end' | typeof PLAIN_BAR_STYLES[number];

const NAMED: Record<string, BarlineKind> = { 'light-light': 'double', 'light-heavy': 'final' };

/** A barline by the name of the app or of MusicXML; undefined for a plain one and for no barline at all. */
export function barlineKind(name: string | null | undefined): BarlineKind | undefined {
  const value = NAMED[name ?? ''] ?? name;
  return value === 'double' || value === 'final' || value === 'repeat-start' || value === 'repeat-end' || PLAIN_BAR_STYLES.includes(value as 'dashed') ? value as BarlineKind : undefined;
}

export function barStyleOf(kind: string): string {
  if (kind === 'double') return 'light-light';
  if (kind === 'final' || kind === 'repeat-end') return 'light-heavy';
  return kind === 'repeat-start' ? 'heavy-light' : kind;
}
