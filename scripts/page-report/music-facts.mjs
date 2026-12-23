// The music of a MusicXML file as a list of facts, for comparing two files: what each element says, where
// in the music it stands, and nothing about where it stands on the paper. Two files with the same facts
// are the same music in the same notation, whatever order or `divisions` they are written with.
import { DOMParser } from '@xmldom/xmldom';

const elements = (node, name) => Array.from(node?.childNodes ?? []).filter((child) => child.nodeType === 1 && (!name || child.tagName === name));
const text = (node, name) => elements(node, name)[0]?.textContent?.trim() ?? '';
const LAYOUT_ATTRIBUTES = /^(default-|relative-|width$|height$|bezier-|color$|font-size$|font-family$|id$|halign$|valign$|justify$|spread$|print-spacing$|xml:|dash-length$|space-length$)/;
/** Said twice, or a statement about the program that wrote the file. */
const IGNORED = new Set(['print', 'duration', 'voice', 'staff', 'offset', 'chord', 'footnote', 'level', 'play', 'instrument', 'miscellaneous', 'divisions']);
/** Each program numbers these as it likes. */
const NUMBERED = new Set(['slur', 'wedge', 'octave-shift', 'pedal', 'tuplet', 'glissando', 'slide', 'dashes', 'bracket', 'lyric']);
const DEFAULTS = { placement: null, 'print-object': 'yes', cancel: null, 'line-shape': null, 'line-type': 'solid', 'print-frame': 'no', 'show-number': null, bracket: null, sign: null, line: null };
/** Said or left out, it means the same. */
const SAME_AS_NOTHING = new Set(['clef number=1', 'key number=1', 'time number=1', 'lyric number=1', 'fermata type=upright', 'kind text=', 'words font-weight=normal', 'words font-style=normal', 'kind use-symbols=no', 'metronome parentheses=no']);

function say(node) {
  const attributes = Array.from(node.attributes ?? [])
    .filter(({ name, value }) => !LAYOUT_ATTRIBUTES.test(name) && !(name === 'number' && NUMBERED.has(node.tagName) && node.tagName !== 'lyric') && !(name in DEFAULTS && (DEFAULTS[name] === null || DEFAULTS[name] === value)))
    .map(({ name, value }) => `${name}=${value}`).filter((entry) => !SAME_AS_NOTHING.has(`${node.tagName} ${entry}`)).sort().join(' ');
  // A tuplet repeats what the time modification of its notes says; a repeat has its bar style.
  const repeated = (child) => (node.tagName === 'tuplet') || (child.tagName === 'bar-style' && elements(node, 'repeat').length > 0);
  const inside = elements(node).filter((child) => !IGNORED.has(child.tagName) && !repeated(child)).map(say).join(' ') || (elements(node).length ? '' : node.textContent.trim());
  return `${node.tagName}${attributes ? `[${attributes}]` : ''}${inside ? `(${inside})` : ''}`;
}

export function musicFacts(xml) {
  const doc = new DOMParser().parseFromString(xml, 'text/xml');
  const facts = [];
  const list = elements(doc.documentElement, 'part-list')[0];
  elements(list, 'score-part').forEach((part, index) => facts.push({ part: index, bar: -1, kind: 'part', fact: `part ${text(part, 'part-name')}` }));
  elements(doc.documentElement, 'part').forEach((part, partIndex) => {
    let divisions = 1;
    elements(part, 'measure').forEach((measure, bar) => {
      let cursor = 0;
      let last = 0;
      const add = (kind, at, fact, staff = '1') => facts.push({ part: partIndex, bar, kind, fact: `@${Math.round(at * 1000) / 1000} staff ${staff} ${fact}` });
      for (const item of elements(measure)) {
        const length = Number(text(item, 'duration') || 0) / divisions;
        const staff = text(item, 'staff') || '1';
        const offset = Number(text(item, 'offset') || 0) / divisions;
        switch (item.tagName) {
          case 'attributes':
            divisions = Number(text(item, 'divisions') || divisions);
            elements(item).filter((entry) => !['divisions', 'staves', 'instruments'].includes(entry.tagName)).forEach((entry) => add(entry.tagName, cursor, say(entry), entry.getAttribute('number') || '1'));
            break;
          case 'backup': cursor -= length; break;
          case 'forward': cursor += length; break;
          case 'harmony': add('harmony', cursor + offset, say(item), staff); break;
          case 'direction':
            elements(item, 'direction-type').flatMap((type) => elements(type))
              // MuseScore ends every tempo with an empty text.
              .filter((entry) => entry.tagName !== 'words' || entry.textContent.trim()).forEach((entry) => add(entry.tagName, cursor + offset, say(entry), staff));
            break;
          case 'barline': add('barline', item.getAttribute('location') === 'left' ? 0 : -1, say(item)); break;
          case 'note': {
            const chord = elements(item, 'chord').length > 0;
            const at = chord ? last : cursor;
            const grace = elements(item, 'grace').length > 0;
            const name = `v${text(item, 'voice') || 1} ${elements(item, 'rest').length ? (elements(item, 'rest')[0].getAttribute('measure') === 'yes' ? 'rest of the bar' : 'rest') : say(elements(item, 'pitch')[0] ?? elements(item, 'unpitched')[0] ?? item)}`;
            add('note', at, `${name} length ${grace ? 'grace' : Math.round(length * 1000) / 1000}`, staff);
            elements(item).filter((entry) => !IGNORED.has(entry.tagName) && !['pitch', 'unpitched', 'rest', 'grace'].includes(entry.tagName)).forEach((entry) => {
              if (entry.tagName === 'notations') elements(entry).forEach((mark) => {
                if (['articulations', 'ornaments', 'technical'].includes(mark.tagName)) elements(mark).forEach((one) => add(one.tagName, at, `${name} ${say(one)}`, staff));
                else add(mark.tagName, at, `${name} ${say(mark)}`, staff);
              });
              else add(entry.tagName, at, `${name} ${say(entry)}`, staff);
            });
            if (!chord) { last = at; if (!grace) cursor += length; }
            break;
          }
          default:
        }
      }
    });
  });
  return facts;
}

/** What is in the one file and not in the other, as `lost` and `added`. */
export function compareMusic(before, after, options = {}) {
  // A file without beams gets the default groups when it is opened.
  const ignore = [...(options.ignore ?? []), ...(before.includes('<beam') ? [] : ['beam'])];
  const count = new Map();
  const key = (entry) => `part ${entry.part + 1} bar ${entry.bar + 1} ${entry.fact}`;
  const wanted = (entry) => !ignore.includes(entry.kind);
  const a = musicFacts(before).filter(wanted);
  const b = musicFacts(after).filter(wanted);
  b.forEach((entry) => count.set(key(entry), (count.get(key(entry)) ?? 0) + 1));
  const lost = [];
  for (const entry of a) {
    const left = count.get(key(entry)) ?? 0;
    if (left) count.set(key(entry), left - 1); else lost.push({ kind: entry.kind, what: key(entry) });
  }
  const added = [];
  for (const entry of b) {
    const left = count.get(key(entry)) ?? 0;
    if (left) { added.push({ kind: entry.kind, what: key(entry) }); count.set(key(entry), left - 1); }
  }
  return { lost, added };
}
