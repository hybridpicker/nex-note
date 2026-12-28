/**
 * Chord symbols as text ("Eb7#11/G") and as MusicXML (`<kind>` with `<degree>`). The document holds the
 * text; both directions of the adapter share the tables below, so what one writes the other reads.
 */

export interface ChordDegree {
  value: string;
  alter: number;
  type: 'add' | 'alter' | 'subtract';
}

export interface ChordQuality {
  /** MusicXML `<kind>`; `other` when the suffix is not understood. */
  kind: string;
  /** What `<kind text>` says: the suffix without the degrees that follow it. */
  text: string;
  degrees: ChordDegree[];
  /** The degrees stand in brackets: "7(b9)". MusicXML has `parentheses-degrees` for it. */
  bracketed?: boolean;
}

const SUFFIX_KIND: Record<string, string> = {
  '': 'major', maj: 'major', M: 'major',
  m: 'minor', min: 'minor', mi: 'minor', '-': 'minor',
  aug: 'augmented', '+': 'augmented',
  dim: 'diminished', o: 'diminished', '°': 'diminished',
  '7': 'dominant',
  m7: 'minor-seventh', min7: 'minor-seventh', mi7: 'minor-seventh', '-7': 'minor-seventh',
  maj7: 'major-seventh', ma7: 'major-seventh', M7: 'major-seventh', delta7: 'major-seventh', 'Δ': 'major-seventh', 'Δ7': 'major-seventh',
  dim7: 'diminished-seventh', o7: 'diminished-seventh', '°7': 'diminished-seventh',
  aug7: 'augmented-seventh', '+7': 'augmented-seventh',
  m7b5: 'half-diminished', 'm7(b5)': 'half-diminished', min7b5: 'half-diminished', 'min7(b5)': 'half-diminished', '-7b5': 'half-diminished', 'ø': 'half-diminished', 'ø7': 'half-diminished',
  'mΔ': 'major-minor', 'mΔ7': 'major-minor', 'm(maj7)': 'major-minor', 'min(maj7)': 'major-minor', mM7: 'major-minor', mMaj7: 'major-minor', mmaj7: 'major-minor',
  '6': 'major-sixth', m6: 'minor-sixth', min6: 'minor-sixth', '-6': 'minor-sixth',
  '9': 'dominant-ninth', maj9: 'major-ninth', ma9: 'major-ninth', M9: 'major-ninth', m9: 'minor-ninth', min9: 'minor-ninth', '-9': 'minor-ninth',
  '11': 'dominant-11th', maj11: 'major-11th', ma11: 'major-11th', m11: 'minor-11th', min11: 'minor-11th', '-11': 'minor-11th',
  '13': 'dominant-13th', maj13: 'major-13th', ma13: 'major-13th', M13: 'major-13th', m13: 'minor-13th', min13: 'minor-13th', '-13': 'minor-13th',
  sus2: 'suspended-second', sus4: 'suspended-fourth', sus: 'suspended-fourth',
  '5': 'power',
  '(9)': 'dominant',
  '7alt': 'dominant', alt: 'dominant', '7(alt)': 'dominant',
};

/** Suffixes whose added ninth is part of the name: 6/9 is a sixth chord with a ninth. */
const SIX_NINE: Record<string, string> = { '6/9': 'major-sixth', '69': 'major-sixth', 'm6/9': 'minor-sixth', m69: 'minor-sixth' };

const SUFFIX_CANONICAL: Record<string, string> = {
  'm7(b5)': 'm7b5', min7b5: 'm7b5', 'min7(b5)': 'm7b5', mal7b5: 'm7b5', mal7: 'm7',
};

/** The suffix a `<kind>` stands for when it has no text of its own. */
const KIND_TEXT: Record<string, string> = {
  major: '', minor: 'min', augmented: 'aug', diminished: 'dim', dominant: '7', 'major-seventh': 'maj7', 'minor-seventh': 'min7',
  'diminished-seventh': 'dim7', 'augmented-seventh': 'aug7', 'half-diminished': 'm7b5', 'major-minor': 'm(maj7)', 'major-sixth': '6',
  'minor-sixth': 'min6', 'dominant-ninth': '9', 'major-ninth': 'maj9', 'minor-ninth': 'min9', 'dominant-11th': '11', 'major-11th': 'maj11',
  'minor-11th': 'min11', 'dominant-13th': '13', 'major-13th': 'maj13', 'minor-13th': 'min13', 'suspended-second': 'sus2',
  'suspended-fourth': 'sus4', power: '5', none: '',
};

/** Which degrees above the triad a kind already holds; altering one of them is `alter`, any other is `add`. */
const HELD_DEGREES: [RegExp, string[]][] = [
  [/13th$/, ['5', '7', '9', '11', '13']],
  [/11th$/, ['5', '7', '9', '11']],
  [/ninth$/, ['5', '7', '9']],
  [/seventh$|^dominant$|^half-diminished$|^major-minor$/, ['5', '7']],
];
const ACCIDENTAL: Record<string, number> = { bb: -2, b: -1, '': 0, '#': 1, '##': 2 };

function plain(suffix: string) {
  return suffix.trim().replace(/\s+/g, '').replace(/♭/g, 'b').replace(/♯/g, '#').replace(/[△∆]/g, 'Δ');
}

function lookUp(table: Record<string, string>, suffix: string): string | undefined {
  if (Object.hasOwn(table, suffix)) return table[suffix];
  // Upper case matters in "M7" against "m7" only.
  const lower = suffix.toLowerCase();
  return !/M/.test(suffix) || /[a-z]/i.test(suffix.replace(/M/g, '')) ? (Object.hasOwn(table, lower) ? table[lower] : undefined) : undefined;
}

export function parseChordSuffix(suffix: string): ChordQuality {
  const compact = plain(suffix);
  const text = SUFFIX_CANONICAL[compact.toLowerCase()] ?? compact;
  const sixNine = lookUp(SIX_NINE, text);
  if (sixNine) return { kind: sixNine, text, degrees: [{ value: '9', alter: 0, type: 'add' }] };

  // "7b9sus4", "9sus", "sus4add9": the fourth or second in place of the third, and what stands before it.
  const suspended = text.match(/^(.*?)sus([24]?)(.*)$/i);
  if (suspended && (suspended[1] || suspended[3])) {
    const before = suspended[1] ? parseChordSuffix(suspended[1]) : null;
    const after = suspended[3] ? parseChordSuffix(suspended[3]) : null;
    const sevenths: Record<string, string[]> = { dominant: ['7'], 'dominant-ninth': ['7', '9'], 'dominant-11th': ['7', '9'], 'dominant-13th': ['7', '9', '13'] };
    const stacked = before ? sevenths[before.kind] : [];
    if (stacked && (!after || after.kind === 'major')) {
      const degrees = [
        ...stacked.map((value): ChordDegree => ({ value, alter: 0, type: 'add' })),
        ...[...(before?.degrees ?? []), ...(after?.degrees ?? [])].map((degree): ChordDegree => ({ ...degree, type: degree.value === '5' ? 'alter' : degree.type === 'subtract' ? 'subtract' : 'add' })),
      ];
      return { kind: suspended[2] === '2' ? 'suspended-second' : 'suspended-fourth', text, degrees };
    }
  }

  const found: { value: string; alter: number; mark: string }[] = [];
  let base = text;
  while (lookUp(SUFFIX_KIND, base) === undefined) {
    const degree = base.match(/^(.*?)[(,]*(add|no|omit)?(bb|##|b|#)?(2|4|5|6|7|9|11|13|3)\)*$/i);
    if (!degree || (!degree[2] && !degree[3])) return { kind: 'other', text, degrees: [] };
    found.unshift({ value: degree[4]!, alter: ACCIDENTAL[degree[3] ?? '']!, mark: (degree[2] ?? '').toLowerCase() });
    base = degree[1]!;
  }
  const kind = lookUp(SUFFIX_KIND, base)!;
  const held = HELD_DEGREES.find(([pattern]) => pattern.test(kind))?.[1] ?? ['5'];
  return {
    kind,
    text: base,
    ...(found.length && text.slice(base.length).startsWith('(') ? { bracketed: true } : {}),
    degrees: found.map(({ value, alter, mark }) => ({ value, alter, type: mark === 'no' || mark === 'omit' ? 'subtract' : mark !== 'add' && held.includes(value) ? 'alter' : 'add' })),
  };
}

/** The suffix of a chord from its MusicXML parts. A `text` that already names a degree is not told twice. */
export function chordSuffixText(kind: string, kindText: string | null, degrees: ChordDegree[], bracketed = false) {
  const given = plain(kindText ?? '');
  let suffix = given || (KIND_TEXT[kind] ?? (kind === 'other' ? '' : kind));
  const suspended = /sus/i.test(suffix);
  const named = suspended && /^\d/.test(given);
  let stacked = '';
  const inBrackets: string[] = [];
  for (const { value, alter, type } of degrees) {
    const accidental = Object.keys(ACCIDENTAL).find((key) => ACCIDENTAL[key] === alter) ?? '';
    const token = `${accidental}${value}`;
    if (given && given.replace(/[()]/g, '').replace(accidental ? '' : /[b#]\d+/g, '').includes(token)) continue;
    if (named && alter === 0 && ['7', '9', '13'].includes(value)) continue; // "9sus4" says 7 and 9
    if (bracketed && !suspended) inBrackets.push(type === 'subtract' ? `no${value}` : alter === 0 ? `add${value}` : token);
    else if (type === 'subtract') suffix += `no${value}`;
    else if (suspended && alter === 0 && ['7', '9', '13'].includes(value)) stacked = value;
    else if (alter === 0) suffix += /(^|\D)6$/.test(suffix) && value === '9' ? '/9' : `add${value}`;
    else suffix += token;
  }
  return `${stacked}${suffix}${inBrackets.length ? `(${inBrackets.join(',')})` : ''}`;
}

/** "N.C.", "NC" and "no chord" (MusicXML kind "none"). */
export const NO_CHORD_PATTERN = /^\s*(?:N\.?\s?C\.?|no\s+chord)\s*$/i;

/**
 * Splits a chord symbol into root part and bass. A slash is a bass note only when a note name
 * follows ("Am7/G"); "C6/9" keeps its suffix.
 */
export function splitHarmonyBass(value: string): [string, string | undefined] {
  const slash = value.lastIndexOf('/');
  if (slash <= 0) return [value, undefined];
  const candidate = value.slice(slash + 1);
  const bass = parseHarmonyRoot(candidate);
  if (!bass || bass.suffix.trim()) return [value, undefined];
  return [value.slice(0, slash), candidate];
}

const GERMAN_HARMONY_ROOTS: Record<string, { step: string; alter: number }> = {
  cis: { step: 'C', alter: 1 },
  ces: { step: 'C', alter: -1 },
  des: { step: 'D', alter: -1 },
  dis: { step: 'D', alter: 1 },
  es: { step: 'E', alter: -1 },
  ees: { step: 'E', alter: -1 },
  eis: { step: 'E', alter: 1 },
  fes: { step: 'F', alter: -1 },
  fis: { step: 'F', alter: 1 },
  ges: { step: 'G', alter: -1 },
  gis: { step: 'G', alter: 1 },
  as: { step: 'A', alter: -1 },
  aes: { step: 'A', alter: -1 },
  ais: { step: 'A', alter: 1 },
  h: { step: 'B', alter: 0 },
};

function suffixResolvesToKnownKind(suffix: string) {
  return parseChordSuffix(suffix).kind !== 'other';
}

function parseGermanHarmonyRoot(value: string) {
  const compact = value.trim();
  const rootMatch = compact.match(/^(cis|ces|des|dis|ees|eis|fes|fis|ges|gis|aes|ais|es|as|h)(.*)$/i);
  if (!rootMatch) return null;
  const [, rootName, suffix = ''] = rootMatch;
  if ((rootName.toLowerCase() === 'as' || rootName.toLowerCase() === 'es') && /^us/i.test(suffix)) return null;
  const root = GERMAN_HARMONY_ROOTS[rootName.toLowerCase()];
  if (!root) return null;
  return { ...root, suffix };
}

function parseEnglishHarmonyRoot(value: string) {
  const rootMatch = value.trim().replace('♭', 'b').replace('♯', '#').match(/^([A-Ga-g])(##|bb|#|b)?(.*)$/);
  if (!rootMatch) return null;
  const [, step, accidental, suffix = ''] = rootMatch;
  return {
    step: step.toUpperCase(),
    alter: { '##': 2, '#': 1, b: -1, bb: -2 }[accidental ?? ''] ?? 0,
    suffix,
  };
}

export function parseHarmonyRoot(value: string) {
  const english = parseEnglishHarmonyRoot(value);
  const german = parseGermanHarmonyRoot(value);
  if (!german) return english;
  if (!english) return german;
  if (!suffixResolvesToKnownKind(english.suffix) && suffixResolvesToKnownKind(german.suffix)) return german;
  return english;
}

/** "B", "Eb", "F##": a note name as the document writes it. */
export function harmonyRootName({ step, alter }: { step: string; alter: number }) {
  return `${step}${alter < 0 ? 'b'.repeat(-alter) : '#'.repeat(alter)}`;
}

/** Why a text cannot stand as a chord symbol; null when it can. A MusicXML file knows a chord by its root only. */
export function chordSymbolProblem(value: string) {
  const text = value.trim();
  if (NO_CHORD_PATTERN.test(text)) return null;
  if (!parseHarmonyRoot(splitHarmonyBass(text)[0])) return `"${text}" is not a chord symbol. It begins with the name of a note: Am7, F#dim, C/E; or N.C.`;
  if (/\s[A-H](?![A-Z])/.test(text) && !/\smaj/i.test(text)) return `"${text}" is more than one chord. Space goes on to the next note.`;
  return null;
}

/** A chord symbol as typed, with English note names and plain signs: "H7", "Es7" and "B♭/D" become "B7", "Eb7" and "Bb/D". */
export function canonicalChordSymbol(value: string) {
  const text = value.trim();
  const [rootPart, bassPart] = splitHarmonyBass(text);
  const root = NO_CHORD_PATTERN.test(text) ? null : parseHarmonyRoot(rootPart);
  if (!root) return text;
  const bass = bassPart ? parseHarmonyRoot(bassPart) : null;
  return `${harmonyRootName(root)}${root.suffix}${bass ? `/${harmonyRootName(bass)}` : ''}`;
}
