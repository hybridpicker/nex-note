/*
 * The bars of a MusicXML file as text, for drawing a part of the score (see `system-splice.ts`).
 * Reading them again after an edit reuses every bar whose text is the same, so what changed is seen
 * by comparing objects, and nothing is parsed.
 */

export interface ScoreBar {
  text: string;
  /** Lines and ties that begin or end in the bar: what is open behind it depends on what was open before it. */
  spans: ReadonlyArray<readonly [name: string, open: boolean]>;
  /** The text of its <attributes>, in the order of the bar. */
  attributes: string[];
}

export interface ScoreBarsPart { open: string; bars: ScoreBar[] }
export interface ScoreBars { head: string; parts: ScoreBarsPart[]; tail: string }

const SPAN = /<(slur|tied|tie|wedge|octave-shift|pedal|wavy-line|bracket|dashes|glissando|slide|ending|extend|tuplet)\b([^>]*)>|<syllabic>(\w+)</g;
const CLOSES = new Set(['stop', 'discontinue']);
const GOES_ON = new Set(['continue', 'change', 'let-ring', 'resume']);

function spansOf(text: string): ScoreBar['spans'] {
  const spans: Array<readonly [string, boolean]> = [];
  for (const [, tag, attributes, syllabic] of text.matchAll(SPAN)) {
    if (syllabic) { spans.push(['lyric', syllabic === 'begin' || syllabic === 'middle']); continue; }
    const type = /\btype=["']([\w-]+)["']/.exec(attributes!)?.[1];
    // An <extend/> without a type is a line up to the next syllable, wherever that is.
    if (!type) { if (tag === 'extend') spans.push(['extend', true]); continue; }
    if (GOES_ON.has(type)) continue;
    const number = tag === 'tie' || tag === 'tied' ? '' : /\bnumber=["']([^"']*)["']/.exec(attributes!)?.[1] ?? '1';
    spans.push([tag === 'tied' ? 'tie' : `${tag}${number}`, !CLOSES.has(type)]);
  }
  return spans;
}

function readBar(text: string): ScoreBar {
  return { text, spans: spansOf(text), attributes: text.match(/<attributes\b[^>]*>[\s\S]*?<\/attributes>/g) ?? [] };
}

/** Null when the file is not laid out part by part, as the export writes it. */
export function readScoreBars(xml: string, previous?: ScoreBars | null): ScoreBars | null {
  const first = xml.indexOf('<part ');
  if (first < 0) return null;
  const parts: ScoreBarsPart[] = [];
  let cursor = first;
  for (;;) {
    const start = xml.indexOf('<part ', cursor);
    if (start < 0) break;
    const end = xml.indexOf('</part>', start);
    const firstBar = xml.indexOf('<measure', start);
    if (end < 0 || firstBar < 0 || firstBar > end) return null;
    const known = previous?.parts[parts.length]?.bars;
    const bars: ScoreBar[] = [];
    let from = firstBar;
    while (from >= 0 && from < end) {
      const close = xml.indexOf('</measure>', from);
      const openEnd = xml.indexOf('>', from);
      if (openEnd < 0 || xml[openEnd - 1] === '/' || close < 0 || close > end) return null;
      const next = xml.indexOf('<measure', close);
      // The white space behind a bar belongs to it.
      const until = next >= 0 && next < end ? next : end;
      const text = xml.slice(from, until);
      const same = known?.[bars.length];
      bars.push(same?.text === text ? same : readBar(text));
      from = until === end ? -1 : until;
    }
    parts.push({ open: xml.slice(start, firstBar), bars });
    cursor = end + '</part>'.length;
  }
  return { head: xml.slice(0, first), parts, tail: xml.slice(cursor) };
}

/** What is open behind the bars before `index` in a part. */
export function openSpansBefore(part: ScoreBarsPart, index: number) {
  const open = new Set<string>();
  for (let bar = 0; bar < index; bar += 1) {
    for (const [name, opens] of part.bars[bar]!.spans) {
      if (opens) open.add(name);
      else open.delete(name);
      // A new syllable ends the line of the one before it.
      if (name === 'lyric') open.delete('extend');
    }
  }
  return open;
}

const CARRIED = ['divisions', 'key', 'time', 'staves', 'part-symbol', 'instruments', 'clef', 'staff-details', 'transpose', 'for-part'] as const;
const ATTRIBUTE = new RegExp(`<(${CARRIED.join('|')})\\b([^>]*?)(?:/>|>[\\s\\S]*?</\\1>)`, 'g');

/** What the bars before `index` say about key, clefs and the like, as the <attributes> of a bar. */
export function attributesBefore(part: ScoreBarsPart, index: number) {
  const said = new Map<string, string>();
  for (let bar = 0; bar < index; bar += 1) {
    for (const block of part.bars[bar]!.attributes) {
      for (const [text, tag, attributes] of block.matchAll(ATTRIBUTE)) {
        // The time signature holds from an earlier bar on; it is not printed again.
        const written = tag === 'time' ? text.replace(/^<time\b[^>]*>/, '<time print-object="no">') : text;
        said.set(`${tag}${/\bnumber=["']([^"']*)["']/.exec(attributes!)?.[1] ?? ''}`, written);
      }
    }
  }
  const written = CARRIED.flatMap((tag) => [...said].filter(([key]) => key.replace(/\d+$/, '') === tag).sort(([left], [right]) => left.localeCompare(right)).map(([, text]) => text));
  return written.length ? `<attributes>${written.join('')}</attributes>` : '';
}

/** Puts `inner` at the beginning of a bar. */
export function atStartOfBar(text: string, inner: string) {
  const at = text.indexOf('>') + 1;
  return `${text.slice(0, at)}${inner}${text.slice(at)}`;
}
