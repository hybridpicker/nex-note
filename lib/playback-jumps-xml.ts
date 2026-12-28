// MuseScore's importer keeps "D.S. al Coda" as plain text and its MIDI export plays on. A score
// with jumps is therefore written out bar by bar, in the order the playhead uses, before any
// renderer sees it. Scores without jumps are left alone: both renderers unroll repeats themselves.
import type { Document, Element } from '@xmldom/xmldom';
import { importMusicXmlToCore } from '@/src/musicxml-adapter/import/import-musicxml';
import { buildJumpOrder } from './playback-measure-order';

const MAY_JUMP = /D\.?\s?[CS]\b|Da\s+Capo|Dal\s+Segno/i;
const JUMP_WORDS = /^\s*(d\. ?[cs]\.?|d[cs]\b|da capo\b|dal segno\b|to coda\b|fine\b)/i;
const STATE_TAGS = ['divisions', 'key', 'time', 'transpose'];

/** What is in force at a place of a part: attributes by tag and staff, dynamics by staff, the tempo. */
type State = Map<string, Element>;

const childrenOf = (element: Element) => Array.from(element.childNodes).filter((node) => node.nodeType === 1) as Element[];
const has = (element: Element, tag: string) => element.getElementsByTagName(tag).length > 0;

/** What a direction sets for the playback: the dynamic of a staff, the tempo. */
function soundKeysOf(direction: Element) {
  return [
    ...(has(direction, 'dynamics') ? [`dynamics:${direction.getElementsByTagName('staff')[0]?.textContent ?? ''}`] : []),
    ...(has(direction, 'metronome') || Array.from(direction.getElementsByTagName('sound')).some((sound) => sound.getAttribute('tempo')) ? ['tempo:'] : []),
  ];
}

/** What a bar sets itself on its first beat. Of two tempi at one place MuseScore plays the wrong one. */
function setAtItsStart(measure: Element) {
  const keys = new Set<string>();
  let position = 0;
  for (const child of childrenOf(measure)) {
    const duration = Number(child.getElementsByTagName('duration')[0]?.textContent ?? 0);
    if (child.tagName === 'backup') position -= duration;
    else if (child.tagName === 'forward' || (child.tagName === 'note' && !has(child, 'chord'))) position += duration;
    else if (child.tagName === 'direction' && position === 0 && !has(child, 'offset')) soundKeysOf(child).forEach((key) => keys.add(key));
  }
  return keys;
}

function advance(state: State, measure: Element): State {
  const next = new Map(state);
  for (const child of childrenOf(measure)) {
    if (child.tagName === 'attributes') {
      for (const entry of childrenOf(child)) {
        if (STATE_TAGS.includes(entry.tagName)) next.set(`${entry.tagName}:${entry.getAttribute('number') ?? ''}`, entry);
      }
    } else if (child.tagName === 'direction') {
      for (const key of soundKeysOf(child)) next.set(key, child);
    }
  }
  return next;
}

function withoutJumps(measure: Element) {
  const copy = measure.cloneNode(true) as Element;
  for (const child of childrenOf(copy)) {
    if (child.tagName === 'barline') {
      for (const entry of childrenOf(child)) if (['repeat', 'ending'].includes(entry.tagName)) child.removeChild(entry);
    } else if (child.tagName === 'direction') {
      const types = childrenOf(child).filter((entry) => entry.tagName === 'direction-type');
      const kept = types.filter((type) => {
        const jumps = has(type, 'segno') || has(type, 'coda')
          || Array.from(type.getElementsByTagName('words')).some((words) => JUMP_WORDS.test(words.textContent ?? ''));
        if (jumps) child.removeChild(type);
        return !jumps;
      });
      if (types.length && !kept.length) copy.removeChild(child);
    }
  }
  return copy;
}

/** Puts what is in force before `target` at the start of its copy, where it differs from what was just played. */
function restoreState(doc: Document, copy: Element, wanted: State, current: State) {
  const own = setAtItsStart(copy);
  const changed = [...wanted].filter(([key, element]) => current.get(key) !== element && !own.has(key));
  const first = copy.firstChild;
  const attributes = doc.createElement('attributes');
  for (const tag of STATE_TAGS) {
    for (const [key, element] of changed) if (key.startsWith(`${tag}:`)) attributes.appendChild(element.cloneNode(true));
  }
  if (attributes.firstChild) copy.insertBefore(attributes, first);
  for (const [key, element] of changed) {
    if (key.startsWith('dynamics:') || key === 'tempo:') copy.insertBefore(element.cloneNode(true), first);
  }
  if (current.has('tempo:') && !wanted.has('tempo:') && !own.has('tempo:')) {
    // The score names no tempo before the target, so it goes at the 120 every renderer starts with.
    const direction = doc.createElement('direction');
    const type = doc.createElement('direction-type');
    const metronome = doc.createElement('metronome');
    for (const [tag, text] of [['beat-unit', 'quarter'], ['per-minute', '120']] as const) {
      metronome.appendChild(doc.createElement(tag)).textContent = text;
    }
    type.appendChild(metronome);
    direction.appendChild(type);
    const sound = doc.createElement('sound');
    sound.setAttribute('tempo', '120');
    direction.appendChild(sound);
    copy.insertBefore(direction, first);
  }
}

/** Writes the bars of every part in the order they sound; returns whether the score had jumps. */
export function writeOutJumps(doc: Document, xml: string): boolean {
  if (!MAY_JUMP.test(xml)) return false;
  const order = buildJumpOrder(importMusicXmlToCore(xml).score.parts);
  if (!order) return false;
  for (const part of Array.from(doc.getElementsByTagName('part'))) {
    const measures = childrenOf(part).filter((child) => child.tagName === 'measure');
    const before: State[] = [new Map()];
    measures.forEach((measure, index) => before.push(advance(before[index]!, measure)));
    const played = order.filter((index) => measures[index]).map((index, place, all) => {
      const copy = withoutJumps(measures[index]!);
      const previous = all[place - 1];
      if (previous != null && index !== previous + 1) restoreState(doc, copy, before[index]!, before[previous + 1]!);
      return copy;
    });
    for (const measure of measures) part.removeChild(measure);
    for (const measure of played) part.appendChild(measure);
  }
  return true;
}
