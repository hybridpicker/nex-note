// Compares what a file says (expected.mjs) with what is drawn (drawn.mjs). Every check gives a list of
// findings; an empty list means clean. No browser, no files: the unit test plants the defects.
import { normalizeChord } from './expected.mjs';

const SPACE = 10; // one staff space in SVG units
const round = (value) => Math.round(value * 1000) / 1000;
const squash = (value) => value.replace(/\s+/g, ' ').trim();
const where = (item) => `bar ${item.bar + 1}, staff ${item.staff + 1}`;

/** Expected values that are not among the drawn ones, each drawn one used once. */
function missing(expected, drawn, key = (item) => item.value) {
  const left = new Map();
  for (const item of drawn) left.set(key(item), (left.get(key(item)) ?? 0) + 1);
  return expected.filter((item) => {
    const count = left.get(key(item)) ?? 0;
    if (count > 0) left.set(key(item), count - 1);
    return count === 0;
  });
}

function overlap(a, b, margin = 1.5) {
  if (a.page !== b.page) return false;
  return Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > margin && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > margin;
}

/** Where a moment stands on the page: the notes of the staff, else of any staff, else the barline. */
function positions(drawn) {
  const sounding = drawn.notes.filter((note) => !note.grace && note.x !== null);
  const barOf = (bar, staff) => drawn.bars.find((entry) => entry.bar === bar && entry.staff === staff);
  return {
    at(time, staff) {
      const same = sounding.filter((note) => Math.abs(note.time - time) < 0.001);
      const pick = same.filter((note) => note.staff === staff);
      const from = pick.length ? pick : same;
      return from.length ? { x: Math.min(...from.map((note) => note.x)), system: from[0].system } : null;
    },
    lastBefore(time, staff) {
      const before = sounding.filter((note) => note.staff === staff && note.time < time - 0.001);
      if (!before.length) return null;
      const last = Math.max(...before.map((note) => note.time));
      const notes = before.filter((note) => note.time === last);
      return { x: Math.min(...notes.map((note) => note.x)), system: notes[0].system, bar: notes[0].bar };
    },
    barEnd: (bar, staff) => barOf(bar, staff)?.end ?? null,
  };
}

function checkLines(kind, expected, drawn, place) {
  const findings = [];
  const rest = [...drawn];
  for (const line of expected) {
    const start = place.at(line.time, line.staff);
    // The drawn line of this staff that starts nearest.
    const candidates = rest.filter((entry) => entry.segments[0].staff === line.staff && (!start || entry.segments[0].system === start.system));
    candidates.sort((a, b) => Math.abs(a.segments[0].x - (start?.x ?? 0)) - Math.abs(b.segments[0].x - (start?.x ?? 0)));
    const found = candidates[0];
    if (!found) { findings.push(`${kind} from ${where(line)} is not drawn`); continue; }
    rest.splice(rest.indexOf(found), 1);
    const first = found.segments[0];
    const last = found.segments.at(-1);
    if (start && Math.abs(first.x - start.x) > 3 * SPACE) findings.push(`${kind} from ${where(line)} starts ${Math.round((first.x - start.x) / SPACE)} spaces from its note`);
    // It has to reach the last note it covers and must not run past what follows.
    const covered = kind === 'slur' ? place.at(line.end, line.staff) : place.lastBefore(line.end, line.staff);
    if (!covered) continue;
    if (last.system !== covered.system || last.end < covered.x - SPACE) {
      findings.push(`${kind} from ${where(line)} ends before the last note it covers`);
      continue;
    }
    const next = place.at(line.end, line.staff);
    const limit = next && next.system === covered.system ? next.x : place.barEnd(covered.bar ?? line.endBar, line.staff);
    if (limit !== null && last.end > limit + 2.5 * SPACE) findings.push(`${kind} from ${where(line)} runs ${Math.round((last.end - limit) / SPACE)} spaces past its end`);
  }
  if (rest.length) findings.push(`${rest.length} ${kind} drawn that the file does not have`);
  return findings;
}

export function comparePage(expected, drawn, { beams = null } = {}) {
  const place = positions(drawn);
  const texts = drawn.texts.map((entry) => ({ ...entry, value: squash(entry.value) }));
  const pageText = squash(texts.map((entry) => entry.value).join(' '));
  const report = {};
  const lost = (name, items) => items.map((item) => `${name} "${item.value}" at ${where(item)}`);

  const drawnTempos = new Set(drawn.tempos.map((item) => item.value));
  const signWords = drawn.signs.map((sign) => sign.value);
  const wordDrawn = (word) => {
    const value = squash(word.value);
    if (texts.some((entry) => entry.value === value) || pageText.includes(value)) return true;
    return (/^to coda$/i.test(value) && signWords.includes('to-coda')) || (/^d\.? ?s\.? al coda$/i.test(value) && signWords.includes('ds-al-coda'))
      || (/^d\.? ?c\.? al coda$/i.test(value) && signWords.includes('dc-al-coda')) || (/^d\.? ?c\.? al fine$/i.test(value) && signWords.includes('dc-al-fine'));
  };
  const drawnChords = drawn.chords.map((chord) => ({ ...chord, value: normalizeChord(chord.value) }));
  const byBar = (item) => `${item.bar}:${item.value}`;
  report.missing = [
    ...lost('tempo', expected.tempos.filter((item) => !drawnTempos.has(item.value) && !pageText.includes(`= ${item.value}`) && !pageText.includes(`=${item.value}`))),
    ...lost('text', expected.words.filter((word) => !wordDrawn(word))),
    ...lost('rehearsal mark', missing(expected.marks, texts)),
    ...lost('chord symbol', missing(expected.chords, drawnChords, byBar)),
    ...lost('rest over several bars', missing(expected.multiRests, drawn.multiRests, byBar)),
    ...lost('sign', missing(expected.signs, drawn.signs)),
    ...lost('mark', missing(expected.noteMarks, drawn.noteMarks, byBar)),
    ...lost('lyric', missing(expected.lyrics, texts)),
  ];
  report.barlines = [
    ...lost('no barline', missing(expected.barlines, drawn.barlines, byBar)),
    ...lost('extra barline', missing(drawn.barlines, expected.barlines, byBar)),
    ...lost('no ending', missing(expected.endings, drawn.endings, byBar)),
    ...lost('extra ending', missing(drawn.endings, expected.endings, byBar)),
  ];
  const count = (items) => { const counts = {}; items.forEach((item) => { counts[item.staff] = (counts[item.staff] ?? 0) + 1; }); return counts; };
  const dynamicsDrawn = count(drawn.dynamics);
  for (const [staff, wanted] of Object.entries(count(expected.dynamics))) {
    if ((dynamicsDrawn[staff] ?? 0) !== wanted) report.missing.push(`dynamics on staff ${Number(staff) + 1}: ${dynamicsDrawn[staff] ?? 0} of ${wanted} drawn`);
  }
  const noteKey = (note) => `${note.bar}:${note.staff}:${round(note.time)}:${note.rest ? 'r' : 'n'}`;
  const drawnNotes = drawn.notes.filter((note) => !note.grace);
  report.missing.push(...missing(expected.notes.filter((note) => !note.grace), drawnNotes, noteKey).map((note) => `${note.rest ? 'rest' : 'note'} at ${where(note)}, quarter ${round(note.time - expected.bars[note.bar].start) + 1}`));

  const wanted = beams ?? expected.beams;
  const beamKey = (beam) => `${beam.bar}:${beam.staff}:${beam.times.map(round).join(' ')}`;
  const drawnBeams = drawn.beams.filter((beam) => !beam.tab);
  const tabStaves = new Set(drawn.notes.filter((note) => note.tab).map((note) => note.staff));
  const wantedBeams = wanted.filter((beam) => !tabStaves.has(beam.staff));
  const shape = (beam) => `${where(beam)}: ${beam.times.length} notes from quarter ${round(beam.times[0] - expected.bars[beam.bar].start) + 1}`;
  report.beams = [
    ...missing(wantedBeams, drawnBeams, beamKey).map((beam) => `no beam ${shape(beam)}`),
    ...missing(drawnBeams, wantedBeams, beamKey).map((beam) => `extra beam ${shape(beam)}`),
  ];

  report.lines = [
    ...checkLines('hairpin', expected.wedges, drawn.wedges, place),
    ...checkLines('octave line', expected.ottavas, drawn.ottavas, place),
    ...checkLines('pedal', expected.pedals, drawn.pedals, place),
    ...checkLines('slur', expected.slurs, drawn.slurs, place),
  ];

  report.stems = [];
  const groups = new Map();
  for (const note of drawnNotes.filter((entry) => !entry.rest && !entry.tab)) {
    const key = `${note.bar}:${note.staff}`;
    groups.set(key, [...(groups.get(key) ?? []), note]);
  }
  for (const notes of groups.values()) {
    const voices = [...new Set(notes.map((note) => note.voice))].sort((a, b) => a - b);
    if (voices.length !== 2) continue;
    for (const note of notes) {
      const right = note.voice === voices[0] ? 1 : -1;
      if (note.stem && note.stem !== right) report.stems.push(`stem ${note.stem > 0 ? 'up' : 'down'} in ${right > 0 ? 'upper' : 'lower'} voice at ${where(note)}, quarter ${round(note.time - expected.bars[note.bar].start) + 1}`);
    }
  }

  report.overlaps = [];
  const letters = texts.filter((entry) => /[\p{L}\p{N}]/u.test(entry.value));
  letters.forEach((a, index) => letters.slice(index + 1).forEach((b) => { if (overlap(a, b)) report.overlaps.push(`"${a.value}" on "${b.value}"`); }));
  const wedgeBoxes = drawn.wedges.flatMap((wedge) => wedge.segments.map((part) => ({ page: part.page, x: part.x, y: part.y, w: part.end - part.x, h: Math.max(4, part.bottom - part.y) })));
  for (const label of letters) {
    const touches = (box) => !box.points?.length || box.points.some(([x, y]) => x > label.x + 1 && x < label.x + label.w - 1 && y > label.y + 1 && y < label.y + label.h - 1);
    for (const box of drawn.boxes) if (overlap(label, box, 2) && touches(box)) report.overlaps.push(`"${label.value}" on a ${box.kind}`);
    for (const box of wedgeBoxes) if (overlap(label, box, 2)) report.overlaps.push(`"${label.value}" on a hairpin`);
    for (const curve of drawn.curves) {
      if (curve.page === label.page && curve.points.some(([x, y]) => x > label.x + 1 && x < label.x + label.w - 1 && y > label.y + 1 && y < label.y + label.h - 1)) report.overlaps.push(`"${label.value}" on a ${curve.kind}`);
    }
  }
  for (const wedge of wedgeBoxes) for (const box of [...drawn.boxes.filter((entry) => entry.kind === 'notehead'), ...drawn.dynamics]) {
    if (overlap(wedge, box, 3)) report.overlaps.push(`hairpin on ${box.kind ? `a ${box.kind}` : 'a dynamic'}`);
  }

  report.spelling = drawn.chords.filter((chord) => /[A-G]b|b\d|#/.test(chord.value)).map((chord) => `chord symbol "${chord.value}" at ${where(chord)} has letters for its accidentals`);
  report.spelling.push(...texts.filter((entry) => /(^| in )[A-G][b#]( |$)/.test(entry.value)).map((entry) => `"${entry.value}" has letters for its accidentals`));

  report.placement = [];
  const left = [...drawnChords];
  for (const chord of expected.chords) {
    const index = left.findIndex((entry) => entry.bar === chord.bar && entry.value === chord.value);
    if (index < 0) continue;
    const [found] = left.splice(index, 1);
    const before = place.at(chord.time, chord.staff);
    if (before && Math.abs(found.x - before.x) > 3.5 * SPACE) report.placement.push(`chord symbol "${chord.value}" at ${where(chord)} stands ${Math.round((found.x - before.x) / SPACE)} spaces from its beat`);
    if (!before) {
      // Between two notes: right of the one before it by a share of the way.
      const previous = place.lastBefore(chord.time, chord.staff);
      if (previous && previous.system === found.system && found.x < previous.x + 2 * SPACE) report.placement.push(`chord symbol "${chord.value}" at ${where(chord)} stands on an earlier beat`);
      else if (previous && found.x < previous.x + 2 * SPACE) report.placement.push(`chord symbol "${chord.value}" at ${where(chord)} stands on an earlier beat`);
    }
  }
  for (const tempo of expected.tempos.filter((item) => item.word)) {
    const words = texts.filter((entry) => entry.value === tempo.word);
    const numbers = texts.filter((entry) => entry.value === `= ${tempo.value}`);
    if (words.length && numbers.length && !words.some((word) => numbers.some((number) => word.page === number.page && Math.abs(word.y + word.h - number.y - number.h) < SPACE / 2))) {
      report.placement.push(`tempo word "${tempo.word}" at ${where(tempo)} is not on one line with its number`);
    }
  }
  // Two symbols on one spot are always wrong.
  drawn.systems.forEach((system, index) => {
    const numbers = drawn.barNumbers.filter((number) => number.system === index).map((number) => Number(number.value));
    const right = system.firstBar <= 1 ? [] : [system.firstBar];
    const wrong = numbers.filter((number) => !right.includes(number) && number !== 1);
    if (wrong.length) report.placement.push(`system ${index + 1} has bar numbers inside: ${wrong.join(', ')}`);
    if (right.some((number) => !numbers.includes(number))) report.placement.push(`system ${index + 1} has no bar number at its start`);
  });
  return report;
}

/** Sizes in millimetres. The PDF is cut into pages of `height`; a system must lie on one of them. */
export function checkPrint(expectedReport, printReport, layout) {
  const findings = [];
  // The PDF itself: its pages, and the words of the drawing that are not in it.
  layout.pages.forEach((words, index) => { if (!words.length) findings.push(`page ${index + 1} is empty`); });
  const split = (value) => value.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).map((word) => ({ value: word }));
  const cut = missing(layout.texts.flatMap(split), layout.pages.flat().flatMap(split));
  if (cut.length) findings.push(`${cut.length} words are cut off: ${cut.slice(0, 6).map((word) => word.value).join(' ')}`);
  for (const kind of ['missing', 'lines', 'barlines']) {
    findings.push(...missing((printReport[kind] ?? []).map((value) => ({ value })), (expectedReport[kind] ?? []).map((value) => ({ value }))).map((item) => `only in the PDF: ${item.value}`));
  }
  layout.systems.forEach((system, index) => {
    if (Math.floor(system.top / layout.height) !== Math.floor((system.bottom - 0.01) / layout.height)) findings.push(`system ${index + 1} is cut by a page break`);
    if (system.right > layout.width + 0.5 || system.left < -0.5) findings.push(`system ${index + 1} is wider than the page`);
  });
  return findings;
}
