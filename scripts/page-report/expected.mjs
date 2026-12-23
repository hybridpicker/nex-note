// What a MusicXML file says has to be on the page. Read straight from the file, without the app's own
// import, so that a loss in the import shows as a difference. Times are in quarters from the start.
import { DOMParser } from '@xmldom/xmldom';

const children = (node, name) => Array.from(node?.childNodes ?? []).filter((child) => child.nodeType === 1 && (!name || child.tagName === name));
const child = (node, name) => children(node, name)[0] ?? null;
const text = (node, name) => (name ? child(node, name) : node)?.textContent?.trim() ?? '';
const all = (node, name) => Array.from(node.getElementsByTagName(name));

const KIND_SUFFIX = {
  major: '', minor: 'm', augmented: '+', diminished: 'dim', dominant: '7', 'major-seventh': 'maj7', 'minor-seventh': 'm7',
  'diminished-seventh': 'dim7', 'augmented-seventh': '+7', 'half-diminished': 'm7b5', 'major-minor': 'm(maj7)', 'major-sixth': '6',
  'minor-sixth': 'm6', 'dominant-ninth': '9', 'major-ninth': 'maj9', 'minor-ninth': 'm9', 'suspended-second': 'sus2', 'suspended-fourth': 'sus4',
};
const SIGN = { '-2': 'bb', '-1': 'b', 0: '', 1: '#', 2: '##' };

/** One spelling for a chord symbol, however a program writes it: C7(b9), C7♭9 and Cdom7b9 are the same. */
export function normalizeChord(value) {
  return value.replace(/[♭𝄬]/gu, 'b').replace(/♯/g, '#').replace(/[()\s,]/g, '').replace(/Δ7?|M7|Maj7/g, 'maj7').replace(/ø7?/g, 'm7b5')
    .replace(/°7|o7/g, 'dim7').replace(/aug/g, '+').replace(/min|-(?=\d|$)/g, 'm').replace(/7sus$/, '7sus4').replace(/mi7/g, 'm7');
}

function chordName(harmony) {
  const root = child(harmony, 'root');
  const kind = child(harmony, 'kind');
  if (!root || !kind) return null;
  const degrees = children(harmony, 'degree').map((degree) => ({
    value: text(degree, 'degree-value'), alter: Number(text(degree, 'degree-alter') || 0), type: text(degree, 'degree-type'),
  }));
  let suffix = KIND_SUFFIX[text(kind)] ?? kind.getAttribute('text') ?? '';
  for (const { value, alter, type } of degrees) {
    if (type === 'subtract') continue;
    if (value === '7' && suffix.startsWith('sus')) suffix = `7${suffix}`;
    else if (alter === 0) suffix += suffix === '' || suffix === 'm' ? `add${value}` : value;
    else suffix += `${SIGN[alter]}${value}`;
  }
  const bass = child(harmony, 'bass');
  const pitch = (node, prefix) => `${text(node, `${prefix}-step`)}${SIGN[Number(text(node, `${prefix}-alter`) || 0)]}`;
  return normalizeChord(`${pitch(root, 'root')}${suffix}${bass ? `/${pitch(bass, 'bass')}` : ''}`);
}

export function readExpected(xml) {
  const doc = new DOMParser().parseFromString(xml, 'text/xml');
  const items = { tempos: [], words: [], marks: [], chords: [], dynamics: [], wedges: [], ottavas: [], pedals: [], slurs: [], signs: [], multiRests: [], noteMarks: [], lyrics: [], notes: [], bars: [], barlines: [], endings: [], beams: [] };
  let firstStaff = 0;
  const parts = children(doc.documentElement, 'part');
  parts.forEach((part, partIndex) => {
    let divisions = 1;
    let staves = 1;
    let barStart = 0;
    let restUntil = 0;
    const open = {};
    const voices = {};
    children(part, 'measure').forEach((measure, bar) => {
      let cursor = 0;
      let length = 0;
      let last = 0;
      let beam = {};
      const quarters = (value) => Number(value || 0) / divisions;
      for (const item of children(measure)) {
        if (item.tagName === 'attributes') {
          divisions = Number(text(item, 'divisions') || divisions);
          staves = Number(text(item, 'staves') || staves);
          for (const style of children(item, 'measure-style')) {
            const bars = Number(text(style, 'multiple-rest') || 0);
            if (bars > 1) { restUntil = bar + bars; items.multiRests.push({ value: String(bars), bar, staff: firstStaff }); }
          }
        } else if (item.tagName === 'backup') cursor -= quarters(text(item, 'duration'));
        else if (item.tagName === 'forward') cursor += quarters(text(item, 'duration'));
        else if (item.tagName === 'barline' && partIndex === 0) {
          const repeat = child(item, 'repeat')?.getAttribute('direction');
          const style = { 'light-light': 'double', 'light-heavy': 'final' }[text(item, 'bar-style')];
          const value = repeat ? `repeat ${repeat === 'forward' ? 'start' : 'end'}` : style;
          if (value) items.barlines.push({ value, bar, staff: 0 });
          const ending = child(item, 'ending');
          if (ending?.getAttribute('type') === 'start') items.endings.push({ value: (text(ending) || ending.getAttribute('number')).replace(/[.\s]+$/, ''), bar, staff: 0 });
        }
        else if (item.tagName === 'harmony') {
          const name = chordName(item);
          if (name) items.chords.push({ value: name, bar, staff: firstStaff + Number(text(item, 'staff') || 1) - 1, time: barStart + cursor + quarters(text(item, 'offset')) });
        } else if (item.tagName === 'direction') {
          const at = { bar, staff: firstStaff + Number(text(item, 'staff') || 1) - 1, time: barStart + cursor + quarters(text(item, 'offset')) };
          const line = (type, element, start) => {
            const key = `${type}${element.getAttribute('number') || 1}${at.staff}`;
            const kind = element.getAttribute('type');
            if (start.includes(kind)) open[key] = { kind, ...at };
            else if (kind === 'stop' && open[key]) { items[type].push({ ...open[key], end: at.time, endBar: bar }); delete open[key]; }
          };
          for (const type of children(item, 'direction-type')) for (const element of children(type)) {
            switch (element.tagName) {
              case 'words': if (text(element)) items.words.push({ value: text(element), ...at }); break;
              case 'rehearsal': items.marks.push({ value: text(element), ...at }); break;
              case 'metronome': items.tempos.push({ value: text(element, 'per-minute'), word: all(item, 'words').map((words) => text(words)).find(Boolean), ...at }); break;
              case 'dynamics': items.dynamics.push({ value: children(element).map((mark) => mark.tagName).join(''), ...at }); break;
              case 'wedge': line('wedges', element, ['crescendo', 'diminuendo']); break;
              case 'octave-shift': line('ottavas', element, ['up', 'down']); break;
              case 'pedal': line('pedals', element, ['start']); break;
              case 'segno': case 'coda': items.signs.push({ value: element.tagName, ...at }); break;
              default:
            }
          }
        } else if (item.tagName === 'note') {
          const staff = firstStaff + Number(text(item, 'staff') || 1) - 1;
          const voice = `${partIndex}:${text(item, 'voice') || 1}`;
          const grace = Boolean(child(item, 'grace'));
          const chord = Boolean(child(item, 'chord'));
          const duration = grace ? 0 : quarters(text(item, 'duration'));
          const onset = chord ? last : cursor;
          const time = barStart + onset;
          const rest = Boolean(child(item, 'rest'));
          const at = { bar, staff, voice, time };
          if (!chord && bar >= restUntil) items.notes.push({ ...at, rest, grace, duration, type: text(item, 'type') });
          voices[voice] ??= staff;
          for (const notations of children(item, 'notations')) for (const mark of children(notations)) {
            if (mark.tagName === 'fermata') items.noteMarks.push({ value: 'fermata', ...at });
            if (['articulations', 'ornaments'].includes(mark.tagName)) children(mark).forEach((element) => {
              if (!['accidental-mark', 'other-ornament', 'other-articulation'].includes(element.tagName)) items.noteMarks.push({ value: element.tagName, ...at });
            });
            if (mark.tagName === 'slur') {
              const key = `slur${mark.getAttribute('number') || 1}${voice}`;
              if (mark.getAttribute('type') === 'start') open[key] = at;
              else if (mark.getAttribute('type') === 'stop' && open[key]) { items.slurs.push({ ...open[key], end: time, endBar: bar }); delete open[key]; }
            }
          }
          children(item, 'lyric').forEach((lyric) => { if (text(lyric, 'text')) items.lyrics.push({ value: text(lyric, 'text'), ...at }); });
          if (!chord && !grace) {
            const state = children(item, 'beam').find((entry) => (entry.getAttribute('number') || '1') === '1');
            const kind = state ? text(state) : '';
            if (kind === 'begin') beam[voice] = [time];
            else if (kind && beam[voice]) beam[voice].push(time);
            if (kind === 'end' && beam[voice]) { items.beams.push({ bar, staff, voice, times: beam[voice] }); delete beam[voice]; }
          }
          if (!chord && !grace) { last = cursor; cursor += duration; }
        }
        length = Math.max(length, cursor);
      }
      if (partIndex === 0) items.bars.push({ start: barStart, length });
      barStart += length;
    });
    firstStaff += staves;
  });
  items.staves = firstStaff;
  return items;
}
