/*
 * The last step before the engraver, for the screen and the print view: rewrites what OSMD would
 * draw differently from common engraving practice, or cannot read. The file of the user is not
 * touched.
 */

import { TEMPO_CHANGE, TEMPO_NAME } from '@/src/shared/music/tempo-words';
import { chordSuffixText, type ChordDegree } from '@/src/musicxml-adapter/chord-symbol';

// "più f", "sempre p", "poco f": the word belongs before the dynamic.
const WORD_BEFORE_DYNAMIC = /^(pi[uù]|meno|molto|poco|un poco|sempre|subito|quasi|assai|ancora)(?=[\s.]|$)/i;
// What stands after the stem in a <note>.
const AFTER_STEM = new Set(['notehead', 'notehead-text', 'staff', 'beam', 'notations', 'lyric', 'play', 'listen']);

const childrenOf = (element: Element) => Array.from(element.childNodes).filter((node): node is Element => node.nodeType === 1);
const childOf = (element: Element, tag: string) => childrenOf(element).find((child) => child.tagName === tag) ?? null;
const numberIn = (element: Element, tag: string, fallback: number) => {
  const value = Number.parseFloat(childOf(element, tag)?.textContent ?? '');
  return Number.isFinite(value) ? value : fallback;
};
/** What a direction shows: the elements inside its direction-types. */
const shownBy = (direction: Element) => childrenOf(direction).filter((child) => child.tagName === 'direction-type').flatMap(childrenOf);

/** A gap of the file has no rest of its own on the page; the engraver reads the mark in `leaveGapsEmpty`. */
export const NOT_SHOWN = '#00000000';
function markGaps(doc: Document) {
  for (const note of Array.from(doc.getElementsByTagName('note'))) {
    if (note.getAttribute('print-spacing') === 'no' && note.getAttribute('print-object') === 'no') note.setAttribute('color', NOT_SHOWN);
  }
}

/** How far the line of a melisma goes, in whole notes from its syllable to its last note. The engraver knows its beginning only. */
export const MELISMA_LENGTH = 'data-melisma';
function measureMelismas(doc: Document) {
  if (!doc.getElementsByTagName('extend').length) return;
  for (const part of Array.from(doc.getElementsByTagName('part'))) {
    let divisions = 1;
    let barStart = 0;
    const open = new Map<string, { extend: Element; onset: number }>();
    for (const measure of childrenOf(part)) {
      let [at, onset, barEnd] = [0, 0, 0];
      for (const element of childrenOf(measure)) {
        if (element.tagName === 'attributes') divisions = numberIn(element, 'divisions', divisions);
        const length = numberIn(element, 'duration', 0) / (divisions * 4);
        if (element.tagName === 'backup') at -= length;
        if (element.tagName === 'forward') at += length;
        if (element.tagName === 'note') {
          if (!childOf(element, 'chord')) {
            onset = at;
            if (!childOf(element, 'grace')) at += length;
          }
          for (const lyric of childrenOf(element).filter((child) => child.tagName === 'lyric')) {
            const key = `${childOf(element, 'voice')?.textContent ?? 1}:${lyric.getAttribute('number') ?? 1}`;
            const extend = childOf(lyric, 'extend');
            const begun = open.get(key);
            if (extend?.getAttribute('type') === 'stop' && begun) begun.extend.setAttribute(MELISMA_LENGTH, String(barStart + onset - begun.onset));
            if (childOf(lyric, 'text') || extend?.getAttribute('type') === 'stop') open.delete(key);
            if (extend && childOf(lyric, 'text')) open.set(key, { extend, onset: barStart + onset });
          }
        }
        barEnd = Math.max(barEnd, at);
      }
      barStart += barEnd;
    }
  }
}

function dropWhatCannotBeDrawn(doc: Document) {
  for (const sound of Array.from(doc.getElementsByTagName('sound'))) {
    sound.removeAttribute('tempo');
    if (!sound.attributes.length) sound.parentNode?.removeChild(sound);
  }
  for (const direction of Array.from(doc.getElementsByTagName('direction'))) {
    for (const type of childrenOf(direction)) {
      if (type.tagName === 'direction-type' && childrenOf(type).length === 0) direction.removeChild(type);
    }
    if (shownBy(direction).length === 0) direction.parentNode?.removeChild(direction);
  }
  for (const note of Array.from(doc.getElementsByTagName('note'))) {
    const pitch = childOf(note, 'pitch');
    if (childOf(note, 'unpitched') || (pitch && childOf(pitch, 'step') && childOf(pitch, 'octave'))) continue;
    childrenOf(note).filter((child) => child.tagName === 'chord').forEach((chord) => note.removeChild(chord));
  }
}

/**
 * OSMD draws a dynamic and words of the same time on one line in the order of the file. "p dolce" is
 * right in either order in the file, so the dynamic goes first unless the words modify it.
 */
const NOTE_SIGNS: Record<string, string> = { whole: '𝅝', half: '𝅗𝅥', quarter: '♩', eighth: '♪', '16th': '𝅘𝅥𝅯' };

/** "♩ = ♪.": the engraver knows a note value with a number only, so the two values go in as text. */
function writeModulationsAsText(doc: Document) {
  for (const metronome of Array.from(doc.getElementsByTagName('metronome'))) {
    if (childrenOf(metronome).filter((child) => child.tagName === 'beat-unit').length !== 2) continue;
    const text = childrenOf(metronome).reduce((sofar, child) => {
      if (child.tagName === 'beat-unit-dot') return `${sofar}.`;
      return child.tagName === 'beat-unit' ? `${sofar && `${sofar} = `}${NOTE_SIGNS[child.textContent?.trim() ?? ''] ?? child.textContent}` : sofar;
    }, '');
    const type = metronome.parentNode as Element;
    const direction = type.parentNode as Element;
    const before = childrenOf(direction).filter((child) => child !== type && child.tagName === 'direction-type').flatMap(childrenOf).find((child) => child.tagName === 'words');
    if (before) {
      before.textContent = `${before.textContent} ${text}`;
      direction.removeChild(type);
    } else {
      const words = doc.createElement('words');
      words.setAttribute('font-weight', 'bold');
      words.appendChild(doc.createTextNode(text));
      type.replaceChild(words, metronome);
    }
    direction.setAttribute('placement', 'above');
  }
}

/** Ends the word of a tempo without a number, so that the page does not give it the number of another tempo in its bar. */
export const WITHOUT_NUMBER = '\u2060\u2060';

/** The engraver takes these for a tempo by itself, and leaves less room above them than above other words. */
const OTHER_TEMPO = /^più mosso\b/i;

/**
 * The engraver knows some tempo words and puts others below unless it is told. "Più mosso" and "Lively" it takes for
 * a change of tempo, in italics on a line of their own; beside a metronome mark they are its words, as any other.
 */
function putTempoMarksAbove(measure: Element) {
  for (const direction of Array.from(measure.getElementsByTagName('direction'))) {
    if (direction.getElementsByTagName('metronome').length === 0) continue;
    if (!direction.getAttribute('placement')) direction.setAttribute('placement', 'above');
    for (const words of Array.from(direction.getElementsByTagName('words'))) {
      const text = words.textContent?.trim() ?? '';
      if (text && !text.startsWith('\u2060') && !TEMPO_NAME.test(text) && !TEMPO_CHANGE.test(text) && !OTHER_TEMPO.test(text)) words.textContent = `\u2060${text}`;
      if (!words.getAttribute('font-weight')) words.setAttribute('font-weight', 'bold');
      if (!words.getAttribute('font-style')) words.setAttribute('font-style', 'normal');
    }
  }
}

/**
 * A text without a style of its own has one look and begins at its note. The engraver sets some it knows from its
 * lists ("poco meno mosso", "a little faster") in italics or in bold, and in the middle of the note.
 */
function leaveTextsPlain(measure: Element) {
  for (const direction of childrenOf(measure)) {
    if (direction.tagName !== 'direction' || direction.getAttribute('placement') !== 'above' || !shownBy(direction).every((shown) => shown.tagName === 'words')) continue;
    for (const words of shownBy(direction)) {
      const text = words.textContent?.trim() ?? '';
      if (!text || text.startsWith('\u2060') || JUMP.test(text)) continue;
      // A tempo of its own is bold in the file. One without a number was in italics ("Meno mosso") or in the middle of the note.
      if (words.getAttribute('font-weight') !== 'bold' && (TEMPO_CHANGE.test(text) || TEMPO_NAME.test(text))) continue;
      words.textContent = `\u2060${text}${words.getAttribute('font-weight') === 'bold' ? WITHOUT_NUMBER : ''}`;
    }
  }
}

/**
 * The engraver sets a word like "rit." above the staff in bold, wherever the file puts it. Below the
 * staff an invisible character keeps it a text with its own place and style.
 */
function leaveTempoWordsBelow(measure: Element) {
  for (const direction of childrenOf(measure)) {
    if (direction.tagName !== 'direction' || direction.getAttribute('placement') !== 'below' || direction.getElementsByTagName('metronome').length > 0) continue;
    for (const words of Array.from(direction.getElementsByTagName('words'))) {
      const text = words.textContent ?? '';
      if (TEMPO_CHANGE.test(text.trim())) words.textContent = `\u2060${text.trim()}`;
    }
  }
}

const JUMP = /^(to coda|fine|d\. ?[cs]\.?|d[cs]|da capo|dal segno)\b/i;

/**
 * A jump is made at the end of its bar, and there it stands. The engraver takes one that is written before
 * the first note for the end of the bar before; the playhead and MuseScore keep it in its own bar.
 */
function putJumpsAtTheEnd(measure: Element) {
  for (const child of childrenOf(measure)) {
    if (child.tagName === 'note' || child.tagName === 'forward') return;
    if (child.tagName !== 'direction' || !shownBy(child).some((shown) => shown.tagName === 'words' && JUMP.test(shown.textContent?.trim() ?? ''))) continue;
    measure.insertBefore(child, childrenOf(measure).find((other) => other.tagName === 'barline' && other.getAttribute('location') === 'right') ?? null);
  }
}

function putDynamicsBeforeWords(measure: Element) {
  const children = childrenOf(measure);
  for (let index = 0; index + 1 < children.length; index += 1) {
    const [first, second] = [children[index]!, children[index + 1]!];
    if (first.tagName !== 'direction' || second.tagName !== 'direction') continue;
    const words = shownBy(first);
    const dynamics = shownBy(second);
    // A hairpin begins behind the dynamic of its note. Written before it, it pushed the dynamic down.
    const hairpin = words.every((shown) => shown.tagName === 'wedge' && shown.getAttribute('type') !== 'stop');
    if (
      !(hairpin || words.every((shown) => shown.tagName === 'words')) || !dynamics.every((shown) => shown.tagName === 'dynamics')
      || (!hairpin && WORD_BEFORE_DYNAMIC.test(words[0]!.textContent?.trim() ?? ''))
      || numberIn(first, 'offset', 0) !== 0 || numberIn(second, 'offset', 0) !== 0
      || numberIn(first, 'staff', 1) !== numberIn(second, 'staff', 1)
      || first.getAttribute('placement') !== second.getAttribute('placement')
    ) continue;
    measure.insertBefore(second, first);
    index += 1;
  }
}

interface Sounding { staff: number; voice: number; start: number; end: number; notes: Element[]; hidden: boolean }

function readMeasure(measure: Element) {
  const events: Sounding[] = [];
  const directions: Array<{ element: Element; time: number }> = [];
  let time = 0;
  for (const child of childrenOf(measure)) {
    if (child.tagName === 'backup') time -= numberIn(child, 'duration', 0);
    else if (child.tagName === 'forward') time += numberIn(child, 'duration', 0);
    else if (child.tagName === 'direction') directions.push({ element: child, time });
    else if (child.tagName === 'note' && !childOf(child, 'grace')) {
      if (childOf(child, 'chord')) { events.at(-1)?.notes.push(child); continue; }
      const start = time;
      time += numberIn(child, 'duration', 0);
      events.push({
        staff: numberIn(child, 'staff', 1),
        voice: numberIn(child, 'voice', 1),
        start,
        end: time,
        notes: [child],
        hidden: child.getAttribute('print-object') === 'no',
      });
    }
  }
  return { events, directions };
}

type MeasureContent = ReturnType<typeof readMeasure>;

/**
 * The export writes the end of a hairpin or an octave line before the notes of its bar. OSMD then
 * ends the line at the first note, so the end goes behind the note it belongs to. A line that ends
 * where a bar begins ends with the bar before; OSMD would draw it on to the first note of the bar.
 */
function putLineEndsBehindTheirNotes({ events, directions }: MeasureContent, before: MeasureContent | null) {
  for (const { element, time } of directions) {
    if (childOf(element, 'offset')) continue;
    if (!shownBy(element).every((shown) => (shown.tagName === 'wedge' || shown.tagName === 'octave-shift') && shown.getAttribute('type') === 'stop')) continue;
    const staff = numberIn(element, 'staff', 1);
    // A hairpin over a last note with a dynamic of its own leads to that dynamic and ends before it, as in MuseScore.
    // The engraver drew it on over the dynamic, which gave way downwards.
    const over = events.find((event) => event.staff === staff && Math.abs(event.end - time) < 1e-6);
    const at = (tag: string, onset: number) => directions.some((other) => numberIn(other.element, 'staff', 1) === staff && Math.abs(other.time - onset) < 1e-6
      && shownBy(other.element).some((shown) => shown.tagName === tag && shown.getAttribute('type') !== 'stop'));
    const leadsTo = shownBy(element).some((shown) => shown.tagName === 'wedge') && over && at('dynamics', over.start) && !at('wedge', over.start);
    const goal = leadsTo ? over.start : time;
    const candidates = (goal > 0 ? events : before?.events ?? []).toSorted((left, right) => right.start - left.start);
    const end = goal > 0 ? goal : Math.max(0, ...candidates.map((event) => event.end));
    const last = candidates.find((event) => event.staff === staff && Math.abs(event.end - end) < 1e-6)?.notes.at(-1);
    if (last) last.parentNode!.insertBefore(element, last.nextSibling);
  }
}

function writeStem(note: Element, direction: 'up' | 'down') {
  if (childOf(note, 'rest') || childOf(note, 'stem') || note.getElementsByTagName('fret').length > 0) return;
  const stem = note.ownerDocument.createElement('stem');
  stem.textContent = direction;
  note.insertBefore(stem, childrenOf(note).find((child) => AFTER_STEM.has(child.tagName)) ?? null);
}

/** A beam with notes on two staves lies between them, so the stems of the upper ones go down and of the lower ones up. */
function pointStemsAtBeamBetweenStaves(events: Sounding[]) {
  for (const voice of new Set(events.map((event) => event.voice))) {
    let beam: Sounding[] = [];
    for (const event of events) {
      if (event.voice !== voice) continue;
      const mark = childrenOf(event.notes[0]!).find((child) => child.tagName === 'beam' && (child.getAttribute('number') ?? '1') === '1')?.textContent?.trim();
      if (mark === 'begin') beam = [];
      if (mark) beam.push(event);
      if (mark !== 'end') continue;
      const upper = Math.min(...beam.map((entry) => entry.staff));
      if (beam.some((entry) => entry.staff !== upper)) for (const entry of beam) for (const note of entry.notes) writeStem(note, entry.staff === upper ? 'down' : 'up');
    }
  }
}

/** Two or more short grace notes in a row share a beam, as in MuseScore. A file that has beams of its own keeps them. */
const FLAGS: Record<string, number> = { eighth: 1, '16th': 2, '32nd': 3, '64th': 4 };
function beamGraceNotes(measure: Element) {
  const flush = (run: Element[]) => {
    if (run.length < 2 || run.some((note) => childOf(note, 'beam'))) return;
    const flags = run.map((note) => FLAGS[childOf(note, 'type')?.textContent?.trim() ?? ''] ?? 0);
    const least = Math.min(...flags);
    run.forEach((note, index) => {
      for (let number = 1; number <= least; number += 1) {
        const beam = note.ownerDocument.createElement('beam');
        beam.setAttribute('number', String(number));
        beam.textContent = index === 0 ? 'begin' : index === run.length - 1 ? 'end' : 'continue';
        note.insertBefore(beam, childrenOf(note).find((child) => ['notations', 'lyric', 'play', 'listen'].includes(child.tagName)) ?? null);
      }
    });
  };
  let run: Element[] = [];
  const voiceOf = (note: Element) => `${numberIn(note, 'voice', 1)}:${numberIn(note, 'staff', 1)}`;
  for (const child of childrenOf(measure)) {
    if (child.tagName === 'note' && childOf(child, 'grace')) {
      if (childOf(child, 'chord')) continue;
      if (run.length && voiceOf(run[0]!) !== voiceOf(child)) { flush(run); run = []; }
      run.push(child);
      continue;
    }
    if (child.tagName !== 'note' && child.tagName !== 'backup' && child.tagName !== 'forward') continue;
    flush(run);
    run = [];
  }
  flush(run);
}

/** Where two voices sound together, the upper one has its stems up and the lower one down. */
function pointStemsApart(events: Sounding[]) {
  for (const staff of new Set(events.map((event) => event.staff))) {
    const own = events.filter((event) => event.staff === staff && !event.hidden);
    const voices = [...new Set(own.map((event) => event.voice))].sort((left, right) => left - right);
    if (voices.length < 2) continue;
    for (const event of own) {
      if (!own.some((other) => other.voice !== event.voice && other.start < event.end - 1e-6 && other.end > event.start + 1e-6)) continue;
      for (const note of event.notes) writeStem(note, voices.indexOf(event.voice) % 2 === 0 ? 'up' : 'down');
    }
  }
}

const ACCIDENTAL: Record<number, string> = { [-2]: 'bb', [-1]: 'b', 1: '#', 2: '##' };
const pitchName = (element: Element, prefix: 'root' | 'bass') => `${childOf(element, `${prefix}-step`)?.textContent?.trim() ?? ''}${ACCIDENTAL[numberIn(element, `${prefix}-alter`, 0)] ?? ''}`;
const ACCIDENTAL_SIGNS: Array<[RegExp, string]> = [[/bb/g, '𝄫'], [/##/g, '𝄪'], [/b/g, '♭'], [/#/g, '♯']];

/** The text of a chord symbol as the page shows it: "B♭7♯11/D". */
export function chordOnPage(harmony: Element) {
  const root = childOf(harmony, 'root');
  const kind = childOf(harmony, 'kind');
  if (!root || !kind) return null;
  const given = kind.getAttribute('text');
  if (kind.textContent?.trim() === 'none') return given?.trim() || 'N.C.';
  const degrees = childrenOf(harmony).filter((child) => child.tagName === 'degree').map((degree): ChordDegree => ({
    value: childOf(degree, 'degree-value')?.textContent?.trim() ?? '',
    alter: numberIn(degree, 'degree-alter', 0),
    type: (childOf(degree, 'degree-type')?.textContent?.trim() ?? 'add') as ChordDegree['type'],
  }));
  const suffix = chordSuffixText(kind.textContent?.trim() ?? '', given, degrees, kind.getAttribute('parentheses-degrees') === 'yes');
  const bass = childOf(harmony, 'bass');
  const text = `${pitchName(root, 'root')}${given ? suffix : suffix.replace(/^min/, 'm')}${bass ? `/${pitchName(bass, 'bass')}` : ''}`;
  return ACCIDENTAL_SIGNS.reduce((value, [letters, sign]) => value.replace(letters, sign), text);
}

/** OSMD writes chord symbols its own way ("C7(alt ♭5)", "C(9)"), except for a numeral, which it takes as it is. */
function writeChordsOut(doc: Document) {
  for (const harmony of Array.from(doc.getElementsByTagName('harmony'))) {
    const text = childOf(harmony, 'numeral') ? null : chordOnPage(harmony);
    if (!text) continue;
    const numeral = doc.createElement('numeral');
    const root = doc.createElement('numeral-root');
    root.setAttribute('text', text);
    root.textContent = '1';
    numeral.appendChild(root);
    harmony.insertBefore(numeral, harmony.firstChild);
  }
}

/** "Clarinet in Bb" and "Eb Horn" with the sign, as MuseScore prints them; "Db." is a double bass. The document keeps its letters. */
export function instrumentNameOnPage(name: string) {
  return name.replace(/(^|\s|\()([A-G])([b#])(?=$|[\s),])/g, (_, before: string, step: string, sign: string) => `${before}${step}${sign === 'b' ? '♭' : '♯'}`);
}

function writeInstrumentNamesOut(doc: Document) {
  for (const tag of ['part-name', 'part-abbreviation']) {
    for (const element of Array.from(doc.getElementsByTagName(tag))) {
      const name = element.textContent ?? '';
      const shown = instrumentNameOnPage(name);
      if (shown !== name) element.textContent = shown;
    }
  }
}

/**
 * A word that is not finished, as before a repeat where each verse goes on with another word, keeps its hyphen. The
 * engraver draws one between two syllables only.
 */
function writeOpenHyphens(doc: Document) {
  for (const part of Array.from(doc.getElementsByTagName('part'))) {
    const open = new Map<string, Element>();
    const close = (text: Element | undefined) => { if (text) text.textContent = `${text.textContent ?? ''}\u2060-`; };
    for (const lyric of Array.from(part.getElementsByTagName('lyric'))) {
      const text = childrenOf(lyric).findLast((child) => child.tagName === 'text');
      if (!text) continue;
      const key = `${childOf(lyric.parentNode as Element, 'voice')?.textContent ?? 1}:${lyric.getAttribute('number') ?? 1}`;
      const syllabic = childrenOf(lyric).filter((child) => child.tagName === 'syllabic').map((child) => child.textContent);
      if (syllabic[0] !== 'middle' && syllabic[0] !== 'end') close(open.get(key));
      if (syllabic.at(-1) === 'begin' || syllabic.at(-1) === 'middle') open.set(key, text);
      else open.delete(key);
    }
    open.forEach(close);
  }
}

/** The engraver leaves out the white space between elements when it reads a file as text; a document has to come without it. */
export function withoutIndents(xml: string) {
  if (xml.includes('<![CDATA[') || xml.includes('<!ENTITY')) return xml;
  return xml.replace(/>\s+(?=<[^/])/g, '>').replace(/(<\/[^<>]*>|\/>)\s+(?=<\/)/g, '$1');
}

/** The same as `engravedXml` as a document, for an engraver that can read it at once. Throws where that gives the file back as it is. */
export function engravedDocument(xml: string) {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  dropWhatCannotBeDrawn(doc);
  markGaps(doc);
  measureMelismas(doc);
  writeOpenHyphens(doc);
  writeModulationsAsText(doc);
  writeChordsOut(doc);
  writeInstrumentNamesOut(doc);
  for (const part of Array.from(doc.getElementsByTagName('part'))) {
    let before: MeasureContent | null = null;
    for (const measure of childrenOf(part)) {
      if (measure.tagName !== 'measure') continue;
      putJumpsAtTheEnd(measure);
      beamGraceNotes(measure);
      const read = readMeasure(measure);
      putLineEndsBehindTheirNotes(read, before);
      putDynamicsBeforeWords(measure);
      leaveTempoWordsBelow(measure);
      leaveTextsPlain(measure);
      putTempoMarksAbove(measure);
      pointStemsAtBeamBetweenStaves(read.events);
      pointStemsApart(read.events);
      before = read;
    }
  }
  return doc;
}

export function engravedXml(xml: string) {
  try {
    return new XMLSerializer().serializeToString(engravedDocument(xml));
  } catch {
    return xml;
  }
}
