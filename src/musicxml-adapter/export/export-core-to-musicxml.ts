import { measureRepeatMarks } from '@/src/score-core/measure-repeat';
import { linkedLanes, mergedLane } from '@/src/score-core/cross-staff';
import { changedBars, cutAtBars, snapshotForExport, type ExportSnapshot, type FileBars } from './changed-bars';
import { DOMParser, XMLSerializer, type Document as XmlDocument } from '@xmldom/xmldom';
import { partTransposition } from '@/src/score-core/query/clipboard';
import type { ClefState, DirectionNode, MeasureNode, PartGroup, PartNode, ScoreDocumentModel, TimedEvent, VoiceNode } from '@/src/score-core/model/types';
import { getEffectiveMeasureTimingFromStaff } from '@/src/score-core/measure-timing';
import { describeDirection, quarterTempo } from '@/src/score-core/model/direction-source';
import { NO_CHORD_PATTERN, parseChordSuffix, parseHarmonyRoot, splitHarmonyBass } from '../chord-symbol';
import { repeatCount } from '@/lib/playback-measure-order';
import { namedSoundId, resolveMidiInstrumentSound, resolvePartInstrumentId, SOUND_CHOICES } from '@/lib/midi-instruments';
import { barStyleOf } from '@/src/score-core/barlines';
import { barNumbersInFile, pageDefaults, readPageSetup } from '../page-defaults';
import { readPartGroups } from '../part-groups';
import { openStringName } from '@/src/score-core/tab-tuning';
import { pitchToMidi } from '@/src/score-input/guitar-fretboard';
import { restPitchAt } from '@/src/score-input/staff-pitch';
import { clefInForce } from '@/src/score-core/clefs';
import { writtenAccidentalToMusicXml } from '@/src/shared/music/accidentals';

type XmlEl = ReturnType<XmlDocument['createElement']>;

const METADATA_PLACEHOLDER_TEXT = new Set(['title', 'subtitle', 'work number', 'composer', 'arranger']);

function isMetadataPlaceholder(value: string | null | undefined) {
  const trimmed = value?.trim();
  return Boolean(trimmed && METADATA_PLACEHOLDER_TEXT.has(trimmed.toLowerCase()));
}

function serialize(doc: XmlDocument) {
  const serialized = new XMLSerializer().serializeToString(doc);
  return serialized.startsWith('<?xml') ? serialized : '<?xml version="1.0" encoding="UTF-8"?>\n' + serialized;
}

function parseXmlFragment(doc: XmlDocument, xml: string) {
  const parsed = new DOMParser().parseFromString(`<root>${xml}</root>`, 'application/xml');
  const root = parsed.documentElement;
  const cloned: XmlEl[] = [];
  if (!root) return cloned;
  for (let i = 0; i < root.childNodes.length; i += 1) {
    const child = root.childNodes[i];
    if (child.nodeType !== 1) continue;
    cloned.push(doc.importNode ? doc.importNode(child, true) as XmlEl : child.cloneNode(true) as XmlEl);
  }
  return cloned;
}

function appendPreservedXmlFragments(doc: XmlDocument, parent: XmlEl, fragments?: string[]) {
  fragments?.forEach((fragment) => {
    parseXmlFragment(doc, fragment).forEach((node) => parent.appendChild(node));
  });
}

function getOrCreateDirectChild(doc: XmlDocument, parent: XmlEl, tag: string) {
  for (let i = 0; i < parent.childNodes.length; i++) {
    const child = parent.childNodes[i] as XmlEl;
    if (child.nodeType === 1 && child.tagName === tag) return child;
  }
  const created = doc.createElement(tag);
  parent.appendChild(created);
  return created;
}

const SCORE_PARTWISE_CHILD_ORDER = [
  'work',
  'movement-number',
  'movement-title',
  'identification',
  'defaults',
  'credit',
  'part-list',
  'part',
];

function scorePartwiseChildOrder(tag: string) {
  const index = SCORE_PARTWISE_CHILD_ORDER.indexOf(tag);
  return index < 0 ? SCORE_PARTWISE_CHILD_ORDER.length : index;
}

function getDirectChild(parent: XmlEl, tag: string) {
  for (let i = 0; i < parent.childNodes.length; i++) {
    const child = parent.childNodes[i] as XmlEl;
    if (child.nodeType === 1 && child.tagName === tag) return child;
  }
  return null;
}

function appendRootChildInMusicXmlOrder(doc: XmlDocument, root: XmlEl, tag: string) {
  const created = doc.createElement(tag);
  const order = scorePartwiseChildOrder(tag);
  for (let i = 0; i < root.childNodes.length; i++) {
    const child = root.childNodes[i] as XmlEl;
    if (child.nodeType !== 1) continue;
    if (scorePartwiseChildOrder(child.tagName) > order) {
      root.insertBefore(created, child);
      return created;
    }
  }
  root.appendChild(created);
  return created;
}

function getOrCreateRootChildInMusicXmlOrder(doc: XmlDocument, root: XmlEl, tag: string) {
  return getDirectChild(root, tag) ?? appendRootChildInMusicXmlOrder(doc, root, tag);
}

function setOrCreateTextElement(doc: XmlDocument, parent: XmlEl, tag: string, value: string) {
  const element = getOrCreateDirectChild(doc, parent, tag);
  element.textContent = value;
  return element;
}

function removeDirectChildrenByTag(parent: XmlEl, tag: string) {
  const toRemove: XmlEl[] = [];
  for (let i = 0; i < parent.childNodes.length; i++) {
    const child = parent.childNodes[i] as XmlEl;
    if (child.nodeType === 1 && child.tagName === tag) toRemove.push(child);
  }
  for (const child of toRemove) parent.removeChild(child);
}

/** The copyright line stands after the creators and before `<encoding>`. */
function setRights(doc: XmlDocument, root: XmlEl, value?: string) {
  const old = getDirectChild(root, 'identification');
  const rights = old && getDirectChild(old, 'rights');
  if ((rights?.textContent?.trim() ?? '') === (value?.trim() ?? '')) return;
  if (!value?.trim()) {
    old!.removeChild(rights!);
    if (!Array.from(old!.childNodes).some((child) => child.nodeType === 1)) old!.parentNode?.removeChild(old!);
    return;
  }
  const identification = old ?? getOrCreateRootChildInMusicXmlOrder(doc, root, 'identification');
  const line = rights ?? doc.createElement('rights');
  line.textContent = value;
  if (rights) return;
  const after = Array.from(identification.childNodes).find((child) => child.nodeType === 1 && (child as XmlEl).tagName !== 'creator');
  identification.insertBefore(line, after ?? null);
}

function setCreator(doc: XmlDocument, root: XmlEl, type: 'arranger' | 'composer' | 'lyricist', value?: string) {
  let identification = getDirectChild(root, 'identification');
  if (!identification && !value?.trim()) return;
  identification ??= getOrCreateRootChildInMusicXmlOrder(doc, root, 'identification');
  const creators = Array.from(identification.getElementsByTagName('creator'));
  let creator = creators.find((entry) => entry.getAttribute('type') === type) ?? null;
  if (!value?.trim()) {
    if (creator) identification.removeChild(creator);
    if (!Array.from(identification.childNodes).some((child) => child.nodeType === 1)) {
      identification.parentNode?.removeChild(identification);
    }
    return;
  }
  if (!creator) {
    creator = doc.createElement('creator');
    creator.setAttribute('type', type);
    identification.appendChild(creator);
  }
  creator.textContent = value;
}

function removePlaceholderCreditBlocks(root: XmlEl) {
  const credits = Array.from(root.getElementsByTagName('credit')) as XmlEl[];
  for (const credit of credits) {
    const words = Array.from(credit.getElementsByTagName('credit-words'));
    if (words.some((word) => isMetadataPlaceholder(word.textContent))) {
      credit.parentNode?.removeChild(credit);
    }
  }
}

/**
 * Measures of a part by their `number`, first one wins (as a search from the start would). Built
 * once per part and export: a `getElementsByTagName` scan for every lookup made the export
 * quadratic in the number of bars. `syncPartMeasures` drops the index when it replaces the measures.
 */
const measureIndexByPart = new WeakMap<object, Map<number, XmlEl>>();

function getMeasureByXmlNumber(part: XmlEl, xmlMeasureNumber: number) {
  let index = measureIndexByPart.get(part);
  if (!index) {
    index = new Map<number, XmlEl>();
    for (const measure of directChildren(part, 'measure')) {
      const number = parseInt(measure.getAttribute('number') ?? '0', 10);
      if (!index.has(number)) index.set(number, measure);
    }
    measureIndexByPart.set(part, index);
  }
  return index.get(xmlMeasureNumber) ?? null;
}

function sourceMeasureNumberFor(measure: Pick<MeasureNode, 'measureNumber' | 'sourceMeasureNumber'>) {
  return measure.measureNumber;
}

function getMeasureForCoreMeasure(part: XmlEl, measure: Pick<MeasureNode, 'measureNumber' | 'sourceMeasureNumber'>) {
  return getMeasureByXmlNumber(part, sourceMeasureNumberFor(measure))
    ?? getMeasureByXmlNumber(part, measure.measureNumber);
}

const MEASURE_CONTENT_TAGS = new Set(['note', 'backup', 'forward', 'direction', 'harmony', 'print', 'barline']);

/**
 * A copy of a measure element without its content (notes, rests, directions and so on), which the
 * export writes anew. Same result as a deep clone followed by `stripMeasureContent`, without first
 * copying every note of the score only to remove it again: that deep clone was most of the cost of
 * an export, and an export runs on every edit.
 */
function cloneMeasureWithoutContent(measure: XmlEl): XmlEl {
  const copy = measure.cloneNode(false) as XmlEl;
  for (let i = 0; i < measure.childNodes.length; i++) {
    const child = measure.childNodes[i] as XmlEl;
    if (child.nodeType === 1 && MEASURE_CONTENT_TAGS.has(child.tagName)) continue;
    copy.appendChild(child.cloneNode(true));
  }
  return copy;
}

function findCanonicalMeasures(partNode: Pick<PartNode, 'staves'>): MeasureNode[] {
  // Use the first staff that actually has measures as canonical.
  // This prevents silent data loss when staves[0] is empty (e.g. all notes
  // happen to be on a different staff after a multi-part import or AI edit).
  for (const staff of partNode.staves) {
    if (staff.measures.length > 0) return staff.measures;
  }
  // Fallback: return staves[0] measures (empty array) if no staff has measures.
  return partNode.staves[0]?.measures ?? [];
}

/** Order of the children of <attributes> in MusicXML. */
const ATTRIBUTES_CHILD_ORDER = [
  'footnote', 'level', 'divisions', 'key', 'time', 'staves', 'part-symbol', 'instruments', 'clef',
  'staff-details', 'transpose', 'for-part', 'directive', 'measure-style',
];

function attributesChildOrder(tag: string) {
  const index = ATTRIBUTES_CHILD_ORDER.indexOf(tag);
  return index >= 0 ? index : ATTRIBUTES_CHILD_ORDER.length;
}

function insertAttributesChildInOrder(attributes: XmlEl, created: XmlEl) {
  const order = attributesChildOrder(created.tagName);
  for (let i = 0; i < attributes.childNodes.length; i++) {
    const child = attributes.childNodes[i] as XmlEl;
    if (child.nodeType === 1 && attributesChildOrder(child.tagName) > order) {
      attributes.insertBefore(created, child);
      return created;
    }
  }
  attributes.appendChild(created);
  return created;
}

/** A child of <attributes>, created at its place in the MusicXML order when it is missing. */
function getOrCreateAttributesChild(doc: XmlDocument, attributes: XmlEl, tag: string) {
  return getDirectChild(attributes, tag) ?? insertAttributesChildInOrder(attributes, doc.createElement(tag));
}

/**
 * What the first bar of a part says about the part as a whole and the model does not carry bar by
 * bar: the number of staves, the brace, the instruments, staff details, the transposition.
 */
const PER_BAR_ATTRIBUTES_TAGS = new Set(['footnote', 'level', 'divisions', 'key', 'time', 'clef', 'measure-style']);

function partWideAttributes(measure: XmlEl | null | undefined): XmlEl[] {
  const attributes = measure ? getDirectChild(measure, 'attributes') : null;
  if (!attributes) return [];
  const out: XmlEl[] = [];
  for (let i = 0; i < attributes.childNodes.length; i++) {
    const child = attributes.childNodes[i] as XmlEl;
    if (child.nodeType === 1 && !PER_BAR_ATTRIBUTES_TAGS.has(child.tagName)) out.push(child);
  }
  return out;
}

function syncPartMeasures(doc: XmlDocument, coreDocument: ScoreDocumentModel) {
  const xmlParts = partsOf(doc);
  for (const partNode of coreDocument.score.parts) {
    const xmlPart = xmlParts.find((part) => part.getAttribute('id') === partNode.sourcePartId) as XmlEl | undefined;
    if (!xmlPart) continue;

    const existingMeasures = directChildren(xmlPart, 'measure');
    const bySourceNumber = new Map<number, XmlEl>();
    for (const measure of existingMeasures) {
      const number = parseInt(measure.getAttribute('number') ?? '0', 10);
      if (Number.isFinite(number) && number >= 0) bySourceNumber.set(number, measure);
    }

    const canonicalMeasures = findCanonicalMeasures(partNode);
    const orderedMeasures: XmlEl[] = [];
    let firstBarSource: XmlEl | null = null;
    let cloneOfFirstExisting: XmlEl | null = null;
    canonicalMeasures.forEach((coreMeasure, index) => {
      const sourceMeasure = coreMeasure.sourceMeasureNumber != null
        ? bySourceNumber.get(coreMeasure.sourceMeasureNumber) ?? null
        : null;
      if (index === 0) firstBarSource = sourceMeasure;
      const template = sourceMeasure ?? orderedMeasures[index - 1] ?? existingMeasures[Math.max(0, index - 1)] ?? null;
      const measureEl = template ? cloneMeasureWithoutContent(template) : doc.createElement('measure');
      // A bar built from its neighbour must not inherit the neighbour's <attributes>: a copied
      // <divisions> states a grid this bar does not have (the neighbour's value before this export
      // updates it), and the file reopens with wrong note lengths. The bar's own attributes are
      // written from the model below.
      if (!sourceMeasure) removeDirectChildrenByTag(measureEl, 'attributes');
      measureEl.setAttribute('number', String(sourceMeasureNumberFor(coreMeasure)));
      if (coreMeasure.implicit) {
        measureEl.setAttribute('implicit', 'yes');
      } else {
        measureEl.removeAttribute('implicit');
      }
      if (sourceMeasure && sourceMeasure === existingMeasures[0]) cloneOfFirstExisting = measureEl;
      orderedMeasures.push(measureEl);
    });

    // The first bar of the part is another bar than before (a bar was inserted before it, or it was
    // deleted): what it said about the part as a whole stays with the first bar.
    const firstOrdered = orderedMeasures[0] ?? null;
    if (firstOrdered && existingMeasures[0] && firstBarSource !== existingMeasures[0]) {
      const carried = partWideAttributes(existingMeasures[0]);
      if (carried.length > 0) {
        for (const stale of partWideAttributes(cloneOfFirstExisting)) stale.parentNode?.removeChild(stale);
        const staleAttributes = cloneOfFirstExisting ? getDirectChild(cloneOfFirstExisting, 'attributes') : null;
        if (staleAttributes && !Array.from(staleAttributes.childNodes).some((child) => child.nodeType === 1)) {
          (cloneOfFirstExisting as XmlEl | null)?.removeChild(staleAttributes);
        }
        let attributes = getDirectChild(firstOrdered, 'attributes');
        if (!attributes) {
          attributes = doc.createElement('attributes');
          firstOrdered.insertBefore(attributes, firstOrdered.firstChild);
        }
        for (const child of carried) {
          if (!getDirectChild(attributes, child.tagName)) insertAttributesChildInOrder(attributes, child.cloneNode(true) as XmlEl);
        }
      }
    }

    for (const measure of existingMeasures) {
      xmlPart.removeChild(measure);
    }
    for (const measure of orderedMeasures) {
      xmlPart.appendChild(measure);
    }
    measureIndexByPart.delete(xmlPart);
  }
}

/** Sets a field of our own in `<miscellaneous>`, or takes it away. */
function writeMiscellaneousField(doc: XmlDocument, name: string, value: string | null) {
  const find = () => Array.from(doc.getElementsByTagName('miscellaneous-field')).find((field) => field.getAttribute('name') === name);
  const old = find();
  if (value === null) {
    old?.parentNode?.removeChild(old);
    return;
  }
  if (!doc.documentElement || old?.textContent === value) return;
  const identification = getOrCreateRootChildInMusicXmlOrder(doc, doc.documentElement, 'identification');
  const misc = getDirectChild(identification, 'miscellaneous') ?? identification.appendChild(doc.createElement('miscellaneous')) as XmlEl;
  const field = old ?? misc.appendChild(doc.createElement('miscellaneous-field')) as XmlEl;
  field.setAttribute('name', name);
  field.textContent = value;
}

/** Writes the page of the score where the file states another one. */
function updatePageSetup(doc: XmlDocument, coreDocument: ScoreDocumentModel) {
  const { pageSetup } = coreDocument;
  const written = readPageSetup(doc);
  if (!pageSetup || !doc.documentElement || JSON.stringify(written) === JSON.stringify(pageSetup)) return;
  if (written?.barNumbers !== pageSetup.barNumbers) {
    for (const part of Array.from(doc.documentElement.childNodes).filter((child) => (child as XmlEl).tagName === 'part') as XmlEl[]) {
      const bar = getDirectChild(part, 'measure');
      if (!bar) continue;
      const print = getDirectChild(bar, 'print') ?? bar.insertBefore(doc.createElement('print'), bar.firstChild) as XmlEl;
      removeDirectChildrenByTag(print, 'measure-numbering');
      const numbering = doc.createElement('measure-numbering');
      numbering.appendChild(doc.createTextNode(barNumbersInFile(pageSetup)));
      print.insertBefore(numbering, getDirectChild(print, 'part-name-display') ?? getDirectChild(print, 'part-abbreviation-display') ?? null);
    }
  }
  const values = pageDefaults(pageSetup);
  if (written?.systemDistance !== pageSetup.systemDistance || written?.staffSize !== pageSetup.staffSize) {
    const defaults = getOrCreateRootChildInMusicXmlOrder(doc, doc.documentElement, 'defaults');
    const before = getDirectChild(defaults, 'system-layout');
    if (before) removeDirectChildrenByTag(before, 'system-distance');
    if (values.systemDistance != null) {
      // MusicXML order: page-layout, system-layout, staff-layout; in it margins, distance, top distance.
      const layout = before ?? defaults.insertBefore(doc.createElement('system-layout'), Array.from(defaults.childNodes).find((child) => (
        child.nodeType === 1 && !['scaling', 'concert-score', 'page-layout'].includes((child as XmlEl).tagName)
      )) ?? null) as XmlEl;
      const distance = doc.createElement('system-distance');
      distance.appendChild(doc.createTextNode(values.systemDistance));
      layout.insertBefore(distance, getDirectChild(layout, 'top-system-distance') ?? getDirectChild(layout, 'system-dividers') ?? null);
    } else if (before && !Array.from(before.childNodes).some((child) => child.nodeType === 1)) {
      removeDirectChildrenByTag(defaults, 'system-layout');
    }
  }
  const onPaper = ({ width, height, margins, staffSize }: typeof pageSetup) => JSON.stringify([width, height, margins.top, margins.right, margins.bottom, margins.left, staffSize]);
  if (written && onPaper(written) === onPaper(pageSetup)) return;
  const defaults = getOrCreateRootChildInMusicXmlOrder(doc, doc.documentElement, 'defaults');
  for (const tag of ['scaling', 'page-layout']) removeDirectChildrenByTag(defaults, tag);
  const scaling = doc.createElement('scaling');
  setOrCreateTextElement(doc, scaling, 'millimeters', values.millimeters);
  setOrCreateTextElement(doc, scaling, 'tenths', values.tenths);
  const page = doc.createElement('page-layout');
  setOrCreateTextElement(doc, page, 'page-height', values.height);
  setOrCreateTextElement(doc, page, 'page-width', values.width);
  const margins = doc.createElement('page-margins');
  margins.setAttribute('type', 'both');
  for (const side of ['left', 'right', 'top', 'bottom'] as const) setOrCreateTextElement(doc, margins, `${side}-margin`, values.margins[side]);
  page.appendChild(margins);
  // MusicXML order: scaling, concert-score, page.
  const concert = getDirectChild(defaults, 'concert-score');
  const rest = concert ? concert.nextSibling : defaults.firstChild;
  defaults.insertBefore(scaling, defaults.firstChild);
  defaults.insertBefore(page, rest);
}

/** The parts of the file: which there are, their order and their brackets. Untouched where the model agrees. */
function syncParts(doc: XmlDocument, coreDocument: ScoreDocumentModel) {
  const root = doc.documentElement as XmlEl | null;
  const partList = root ? getDirectChild(root, 'part-list') : null;
  if (!root || !partList) return;
  const { parts, partGroups = [] } = coreDocument.score;
  const wanted = parts.map((part) => part.sourcePartId);
  const scoreParts = new Map(Array.from(partList.getElementsByTagName('score-part')).map((element) => [element.getAttribute('id') ?? '', element as XmlEl]));
  const partElements = new Map(Array.from(root.childNodes).filter((child): child is XmlEl => child.nodeType === 1 && (child as XmlEl).tagName === 'part').map((element) => [element.getAttribute('id') ?? '', element]));
  const sameParts = [...scoreParts.keys()].join('\n') === wanted.join('\n') && [...partElements.keys()].join('\n') === wanted.join('\n');
  const sameGroups = JSON.stringify(readPartGroups(doc)) === JSON.stringify(partGroups);

  for (const part of parts) if (part.instrumentId) setInstrumentSound(doc, partList, scoreParts, part);
  for (const part of parts) writeChosenSound(doc, scoreParts.get(part.sourcePartId), part, parts);
  if (sameParts && sameGroups) return;

  while (partList.firstChild) partList.removeChild(partList.firstChild);
  const group = (type: 'start' | 'stop', number: number, entry?: PartGroup) => {
    const element = doc.createElement('part-group');
    element.setAttribute('type', type);
    element.setAttribute('number', String(number));
    if (entry?.name) setOrCreateTextElement(doc, element, 'group-name', entry.name);
    if (entry?.abbreviation) setOrCreateTextElement(doc, element, 'group-abbreviation', entry.abbreviation);
    if (entry?.symbol) setOrCreateTextElement(doc, element, 'group-symbol', entry.symbol);
    if (entry && entry.barlines !== undefined) setOrCreateTextElement(doc, element, 'group-barline', entry.barlines ? 'yes' : 'no');
    partList.appendChild(element);
  };
  for (const part of parts) {
    partGroups.forEach((entry, index) => { if (entry.startPartId === part.sourcePartId) group('start', index + 1, entry); });
    partList.appendChild(scoreParts.get(part.sourcePartId) ?? newScorePart(doc, part.sourcePartId));
    for (let index = partGroups.length - 1; index >= 0; index -= 1) if (partGroups[index]!.endPartId === part.sourcePartId) group('stop', index + 1);
  }
  for (const element of partElements.values()) root.removeChild(element);
  for (const part of parts) {
    const element = partElements.get(part.sourcePartId) ?? doc.createElement('part');
    element.setAttribute('id', part.sourcePartId);
    root.appendChild(element);
  }
  // A new part has no sound yet: it was not in the list a moment ago.
  for (const part of parts) if (part.instrumentId && !scoreParts.has(part.sourcePartId)) setInstrumentSound(doc, partList, new Map([[part.sourcePartId, Array.from(partList.getElementsByTagName('score-part')).find((element) => element.getAttribute('id') === part.sourcePartId) as XmlEl]]), part);
}

function newScorePart(doc: XmlDocument, id: string) {
  const element = doc.createElement('score-part');
  element.setAttribute('id', id);
  element.appendChild(doc.createElement('part-name'));
  return element;
}

/** Every drum of a percussion part is an instrument of its own in the file. */
function writeDrums(doc: XmlDocument, scorePart: XmlEl, part: PartNode) {
  const written = new Set(directChildren(scorePart, 'score-instrument').map((element) => element.getAttribute('id')));
  for (const drum of part.drums ?? []) {
    if (written.has(drum.id)) continue;
    const instrument = doc.createElement('score-instrument');
    instrument.setAttribute('id', drum.id);
    setOrCreateTextElement(doc, instrument, 'instrument-name', drum.name);
    scorePart.insertBefore(instrument, getDirectChild(scorePart, 'midi-device') ?? getDirectChild(scorePart, 'midi-instrument') ?? null);
    if (drum.key == null) continue;
    const midi = doc.createElement('midi-instrument');
    midi.setAttribute('id', drum.id);
    setOrCreateTextElement(doc, midi, 'midi-channel', '10');
    setOrCreateTextElement(doc, midi, 'midi-program', '1');
    setOrCreateTextElement(doc, midi, 'midi-unpitched', String(drum.key + 1));
    scorePart.appendChild(midi);
  }
}

/** The sound of an instrument chosen in the app, as `lib/new-score.ts` writes it. */
function setInstrumentSound(doc: XmlDocument, partList: XmlEl, scoreParts: Map<string, XmlEl>, part: PartNode) {
  const scorePart = scoreParts.get(part.sourcePartId);
  if (!scorePart) return;
  if (part.drums) {
    if (scorePart.getElementsByTagName('midi-unpitched').length > 0) return;
    for (const tag of ['part-abbreviation', 'part-abbreviation-display', 'part-name-display', 'score-instrument', 'midi-device', 'midi-instrument']) removeDirectChildrenByTag(scorePart, tag);
    setOrCreateTextElement(doc, scorePart, 'part-name', part.name);
    if (part.abbreviation) setOrCreateTextElement(doc, scorePart, 'part-abbreviation', part.abbreviation);
    writeDrums(doc, scorePart, part);
    return;
  }
  const sound = resolveMidiInstrumentSound(part.instrumentId);
  const id = `${part.sourcePartId}-I1`;
  const written = getDirectChild(scorePart, 'midi-instrument');
  if (getDirectChild(scorePart, 'score-instrument')?.getAttribute('id') === id && getDirectChild(scorePart, 'part-abbreviation')?.textContent === (part.abbreviation ?? '')
    && written?.getElementsByTagName('midi-program')[0]?.textContent === String(sound.midiProgram)) return;
  for (const tag of ['part-abbreviation', 'part-abbreviation-display', 'part-name-display', 'score-instrument', 'midi-device', 'midi-instrument']) removeDirectChildrenByTag(scorePart, tag);
  setOrCreateTextElement(doc, scorePart, 'part-name', part.name);
  if (part.abbreviation) setOrCreateTextElement(doc, scorePart, 'part-abbreviation', part.abbreviation);
  const instrument = doc.createElement('score-instrument');
  instrument.setAttribute('id', id);
  setOrCreateTextElement(doc, instrument, 'instrument-name', part.instrumentName ?? part.name);
  scorePart.appendChild(instrument);
  const midi = doc.createElement('midi-instrument');
  midi.setAttribute('id', id);
  if (sound.midiChannel) setOrCreateTextElement(doc, midi, 'midi-channel', String(sound.midiChannel));
  setOrCreateTextElement(doc, midi, 'midi-program', String(sound.midiProgram));
  scorePart.appendChild(midi);
}

/** The sound chosen for a part in the mixer, where the file names another one. */
function writeChosenSound(doc: XmlDocument, scorePart: XmlEl | undefined, part: PartNode, parts: PartNode[]) {
  if (!scorePart || part.drums) return;
  let instrument = getDirectChild(scorePart, 'score-instrument');
  if (namedSoundId(part, instrument && getDirectChild(instrument, 'instrument-sound')?.textContent, parts) === part.soundId) return;
  let midi = getDirectChild(scorePart, 'midi-instrument');
  if (!instrument) {
    instrument = doc.createElement('score-instrument');
    instrument.setAttribute('id', `${part.sourcePartId}-I1`);
    setOrCreateTextElement(doc, instrument, 'instrument-name', part.instrumentName ?? part.name);
    scorePart.insertBefore(instrument, getDirectChild(scorePart, 'midi-device') ?? midi ?? null);
  }
  removeDirectChildrenByTag(instrument, 'instrument-sound');
  const choice = SOUND_CHOICES.find((entry) => entry.id === part.soundId);
  if (choice) {
    const sound = doc.createElement('instrument-sound');
    sound.appendChild(doc.createTextNode(choice.musicXml));
    instrument.insertBefore(sound, getDirectChild(instrument, 'solo') ?? getDirectChild(instrument, 'ensemble') ?? getDirectChild(instrument, 'virtual-instrument') ?? null);
  }
  if (!midi) {
    midi = doc.createElement('midi-instrument');
    midi.setAttribute('id', instrument.getAttribute('id') ?? '');
    scorePart.appendChild(midi);
  }
  const program = String(resolveMidiInstrumentSound(choice?.id ?? resolvePartInstrumentId(part, { siblings: parts })).midiProgram);
  const written = getDirectChild(midi, 'midi-program');
  if (written) { written.textContent = program; return; }
  const element = doc.createElement('midi-program');
  element.appendChild(doc.createTextNode(program));
  midi.insertBefore(element, ['midi-unpitched', 'volume', 'pan', 'elevation'].map((tag) => getDirectChild(midi!, tag)).find(Boolean) ?? null);
}

/** A part whose instrument was chosen in the app says how many staves it has. */
function updateStaveCount(doc: XmlDocument, coreDocument: ScoreDocumentModel) {
  for (const partNode of coreDocument.score.parts) {
    if (!partNode.instrumentId) continue;
    const xmlPart = partsOf(doc).find((part) => part.getAttribute('id') === partNode.sourcePartId) as XmlEl | undefined;
    const attributes = xmlPart && Array.from(xmlPart.getElementsByTagName('attributes'))[0] as XmlEl | undefined;
    if (!attributes) continue;
    const count = partNode.staves.length;
    if (count > 1) getOrCreateAttributesChild(doc, attributes, 'staves').textContent = String(count);
    else removeDirectChildrenByTag(attributes, 'staves');
    for (const details of Array.from(attributes.getElementsByTagName('staff-details'))) {
      if (Number(details.getAttribute('number') ?? 1) > count) attributes.removeChild(details);
    }
  }
}

function updatePartList(doc: XmlDocument, coreDocument: ScoreDocumentModel) {
  const scoreParts = Array.from(doc.getElementsByTagName('score-part'));
  for (const partNode of coreDocument.score.parts) {
    const scorePart = scoreParts.find((entry) => entry.getAttribute('id') === partNode.sourcePartId);
    if (!scorePart) continue;
    setOrCreateTextElement(doc, scorePart as XmlEl, 'part-name', partNode.name);
    if (partNode.abbreviation) {
      setOrCreateTextElement(doc, scorePart as XmlEl, 'part-abbreviation', partNode.abbreviation);
    }
    if (partNode.drums) writeDrums(doc, scorePart as XmlEl, partNode);
    else if (partNode.instrumentName) {
      const scoreInstrument = getOrCreateDirectChild(doc, scorePart as XmlEl, 'score-instrument');
      if (!scoreInstrument.getAttribute('id')) scoreInstrument.setAttribute('id', `${partNode.sourcePartId}-I1`);
      setOrCreateTextElement(doc, scoreInstrument, 'instrument-name', partNode.instrumentName);
    }
  }
}

function updateTranspose(doc: XmlDocument, coreDocument: ScoreDocumentModel) {
  const xmlParts = partsOf(doc);
  for (const partNode of coreDocument.score.parts) {
    const xmlPart = xmlParts.find((part) => part.getAttribute('id') === partNode.sourcePartId);
    const canonicalMeasures = findCanonicalMeasures(partNode);
    const firstMeasureRef = canonicalMeasures[0] ?? null;
    const firstMeasure = xmlPart && firstMeasureRef ? getMeasureForCoreMeasure(xmlPart as XmlEl, firstMeasureRef) : null;
    if (!firstMeasure) continue;
    const attributes = getOrCreateDirectChild(doc, firstMeasure as XmlEl, 'attributes');
    writePlayerPart(doc, attributes, partNode);
    writeChangedTranspositions(doc, xmlPart as XmlEl, partNode, canonicalMeasures);
    if (firstMeasureRef?.transposition) {
      writeTransposition(doc, attributes, firstMeasureRef.transposition);
      continue;
    }
    if (partNode.chromaticTranspose == null && partNode.diatonicTranspose == null && partNode.transposeOctaveChange == null) {
      // A part that no longer transposes must not say so any more.
      const written = getDirectChild(attributes, 'transpose');
      const moves = ['chromatic', 'octave-change'].some((tag) => Number(written?.getElementsByTagName(tag)[0]?.textContent ?? 0) !== 0);
      if (written && (moves || partNode.instrumentId || partNode.playerPart)) attributes.removeChild(written);
      continue;
    }
    const transpose = getOrCreateDirectChild(doc, attributes, 'transpose');
    // MusicXML order: diatonic?, chromatic, octave-change?, double?. Rebuild the modeled
    // children in that order and keep anything else (such as <double/>) after them.
    const readExisting = (tag: string) => transpose.getElementsByTagName(tag)[0]?.textContent ?? null;
    const sameInterval = parseInt(readExisting('chromatic') ?? '0', 10) === (partNode.chromaticTranspose ?? 0);
    const values: Array<[string, string | null]> = [
      ['diatonic', partNode.diatonicTranspose != null ? String(partNode.diatonicTranspose) : sameInterval ? readExisting('diatonic') : String(partTransposition({ chromaticTranspose: partNode.chromaticTranspose }).diatonic)],
      ['chromatic', partNode.chromaticTranspose != null ? String(partNode.chromaticTranspose) : (readExisting('chromatic') ?? '0')],
      ['octave-change', partNode.transposeOctaveChange != null ? String(partNode.transposeOctaveChange) : readExisting('octave-change')],
    ];
    const others = Array.from(transpose.childNodes).filter((child) => (
      child.nodeType === 1 && !['diatonic', 'chromatic', 'octave-change'].includes((child as XmlEl).tagName)
    ));
    while (transpose.firstChild) transpose.removeChild(transpose.firstChild);
    for (const [tag, value] of values) {
      if (value == null) continue;
      const element = doc.createElement(tag);
      element.textContent = value;
      transpose.appendChild(element);
    }
    others.forEach((child) => transpose.appendChild(child));
  }
}

type Transposition = NonNullable<MeasureNode['transposition']>;

function writeTransposition(doc: XmlDocument, attributes: XmlEl, { diatonic, chromatic, octaveChange }: Transposition) {
  const transpose = getOrCreateDirectChild(doc, attributes, 'transpose');
  while (transpose.firstChild) transpose.removeChild(transpose.firstChild);
  if (diatonic != null) setOrCreateTextElement(doc, transpose, 'diatonic', String(diatonic));
  setOrCreateTextElement(doc, transpose, 'chromatic', String(chromatic));
  if (octaveChange) setOrCreateTextElement(doc, transpose, 'octave-change', String(octaveChange));
}

/** Where the player takes another instrument, the bar says how it sounds; no other bar does. */
function writeChangedTranspositions(doc: XmlDocument, xmlPart: XmlEl, part: PartNode, measures: MeasureNode[]) {
  if (xmlPart.getElementsByTagName('transpose').length < 2 && !measures.some((measure) => measure.transposition)) return;
  const own: Transposition = { chromatic: part.chromaticTranspose ?? 0, diatonic: part.diatonicTranspose ?? 0, ...(part.transposeOctaveChange ? { octaveChange: part.transposeOctaveChange } : {}) };
  measures.forEach((measure, index) => {
    const element = getMeasureForCoreMeasure(xmlPart, measure);
    if (!element) return;
    // One place says it. A change inside a bar is said by the bar after it, from where it counts.
    for (const later of Array.from(element.childNodes).filter((child) => (child as XmlEl).tagName === 'attributes').slice(1)) removeDirectChildrenByTag(later as XmlEl, 'transpose');
    if (index === 0) return;
    const here = measure.transposition ?? own;
    const changes = JSON.stringify(here) !== JSON.stringify(measures[index - 1]!.transposition ?? own);
    const first = Array.from(element.childNodes).find((child) => ['attributes', 'note', 'forward'].includes((child as XmlEl).tagName)) as XmlEl | undefined;
    const written = first?.tagName === 'attributes' ? first : null;
    if (changes) writeTransposition(doc, written ?? element.insertBefore(doc.createElement('attributes'), element.firstChild) as XmlEl, here);
    else if (written) removeDirectChildrenByTag(written, 'transpose');
  });
}

/** The transposition and clef of the player's part, in the first bar of a part in concert pitch. */
function writePlayerPart(doc: XmlDocument, attributes: XmlEl, { playerPart }: PartNode) {
  removeDirectChildrenByTag(attributes, 'for-part');
  if (!playerPart) return;
  const forPart = getOrCreateAttributesChild(doc, attributes, 'for-part');
  if (playerPart.clef) {
    const clef = forPart.appendChild(doc.createElement('part-clef')) as XmlEl;
    setOrCreateTextElement(doc, clef, 'sign', playerPart.clef.sign);
    setOrCreateTextElement(doc, clef, 'line', String(playerPart.clef.line));
  }
  const transpose = forPart.appendChild(doc.createElement('part-transpose')) as XmlEl;
  setOrCreateTextElement(doc, transpose, 'diatonic', String(playerPart.diatonic));
  setOrCreateTextElement(doc, transpose, 'chromatic', String(playerPart.chromatic));
  if (playerPart.octaveChange) setOrCreateTextElement(doc, transpose, 'octave-change', String(playerPart.octaveChange));
}

function updateConcertScore(doc: XmlDocument, coreDocument: ScoreDocumentModel) {
  const existing = doc.getElementsByTagName('concert-score')[0];
  if (Boolean(existing) === Boolean(coreDocument.concertPitch) || !doc.documentElement) return;
  if (existing) {
    existing.parentNode?.removeChild(existing);
    return;
  }
  const defaults = getOrCreateRootChildInMusicXmlOrder(doc, doc.documentElement, 'defaults');
  // MusicXML order: scaling, concert-score, page-layout.
  const scaling = getDirectChild(defaults, 'scaling');
  defaults.insertBefore(doc.createElement('concert-score'), scaling ? scaling.nextSibling : defaults.firstChild);
}

/** The fret of the capo, in the details of the tablature or, without one, of the first staff. */
function updateCapo(doc: XmlDocument, coreDocument: ScoreDocumentModel) {
  const xmlParts = partsOf(doc);
  for (const partNode of coreDocument.score.parts) {
    const xmlPart = xmlParts.find((part) => part.getAttribute('id') === partNode.sourcePartId) as XmlEl | undefined;
    const old = Array.from(xmlPart?.getElementsByTagName('capo') ?? []) as XmlEl[];
    if (!partNode.capo) {
      old.forEach((capo) => capo.parentNode?.removeChild(capo));
      continue;
    }
    if (old.length > 0) {
      old.forEach((capo) => { capo.textContent = String(partNode.capo); });
      continue;
    }
    const firstBar = findCanonicalMeasures(partNode)[0];
    const measure = xmlPart && firstBar ? getMeasureForCoreMeasure(xmlPart, firstBar) : null;
    if (!measure) continue;
    const attributes = getOrCreateDirectChild(doc, measure as XmlEl, 'attributes');
    let details = Array.from(attributes.getElementsByTagName('staff-details')) as XmlEl[];
    if (details.length === 0) {
      const own = doc.createElement('staff-details') as XmlEl;
      insertAttributesChildInOrder(attributes, own);
      details = [own];
    }
    for (const entry of details) {
      const capo = doc.createElement('capo');
      capo.textContent = String(partNode.capo);
      entry.insertBefore(capo, getDirectChild(entry, 'staff-size'));
    }
  }
}

/** The open strings of the tablature; what the file says already stays as it is. */
function updateTabTunings(doc: XmlDocument, coreDocument: ScoreDocumentModel) {
  const xmlParts = partsOf(doc);
  for (const partNode of coreDocument.score.parts) {
    if (!partNode.tabTunings?.length) continue;
    const xmlPart = xmlParts.find((part) => part.getAttribute('id') === partNode.sourcePartId);
    const firstBar = findCanonicalMeasures(partNode)[0];
    const measure = xmlPart && firstBar ? getMeasureForCoreMeasure(xmlPart as XmlEl, firstBar) : null;
    if (!measure) continue;
    const attributes = getOrCreateDirectChild(doc, measure as XmlEl, 'attributes');
    for (const { staffIndex, strings } of partNode.tabTunings) {
      let details = Array.from(attributes.getElementsByTagName('staff-details')).find((entry) => (entry.getAttribute('number') ?? '1') === String(staffIndex)) as XmlEl | undefined;
      if (!details) {
        details = doc.createElement('staff-details') as XmlEl;
        details.setAttribute('number', String(staffIndex));
        setOrCreateTextElement(doc, details, 'staff-type', 'tab');
        setOrCreateTextElement(doc, details, 'staff-lines', String(strings.length));
        insertAttributesChildInOrder(attributes, details);
      }
      const written = strings.map((midi, index) => {
        const name = openStringName(midi);
        const tuning = doc.createElement('staff-tuning');
        tuning.setAttribute('line', String(index + 1));
        const parts = [['tuning-step', name[0]!], ...(name[1] === '#' ? [['tuning-alter', '1']] : []), ['tuning-octave', name.replace(/^[A-G]#?/, '')]];
        for (const [tag, value] of parts) {
          const child = doc.createElement(tag!);
          child.textContent = value!;
          tuning.appendChild(child);
        }
        return tuning;
      });
      const old = Array.from(details.getElementsByTagName('staff-tuning'));
      if (sameStrings(old, strings)) continue;
      const lines = getDirectChild(details, 'staff-lines');
      if (lines) lines.textContent = String(strings.length);
      const after = old.at(-1)?.nextSibling ?? lines?.nextSibling ?? null;
      written.forEach((tuning) => details!.insertBefore(tuning, after));
      old.forEach((tuning) => details!.removeChild(tuning));
    }
  }
}

function sameStrings(tunings: ArrayLike<XmlEl> | XmlEl[], strings: number[]) {
  const read = Array.from(tunings).map((tuning) => {
    const text = (tag: string) => tuning.getElementsByTagName(tag)[0]?.textContent?.trim() ?? '';
    return pitchToMidi({ step: text('tuning-step'), alter: Number(text('tuning-alter') || 0), octave: Number(text('tuning-octave')) });
  });
  return read.join() === strings.join();
}

function updateMetadata(doc: XmlDocument, coreDocument: ScoreDocumentModel) {
  const root = doc.documentElement as XmlEl | null;
  if (!root) return;
  removePlaceholderCreditBlocks(root);

  const work = root.getElementsByTagName('work')[0] as XmlEl | undefined;
  const movementTitle = root.getElementsByTagName('movement-title')[0] as XmlEl | undefined;

  if (coreDocument.metadata.title?.trim()) {
    if (work) {
      setOrCreateTextElement(doc, work, 'work-title', coreDocument.metadata.title);
      if (movementTitle?.parentNode) movementTitle.parentNode.removeChild(movementTitle);
    } else {
      const nextMovementTitle = movementTitle ?? appendRootChildInMusicXmlOrder(doc, root, 'movement-title');
      nextMovementTitle.textContent = coreDocument.metadata.title;
    }
  } else {
    if (work) removeDirectChildrenByTag(work, 'work-title');
    if (movementTitle?.parentNode) movementTitle.parentNode.removeChild(movementTitle);
  }

  if (coreDocument.metadata.subtitle?.trim()) {
    const ensuredWork = getOrCreateRootChildInMusicXmlOrder(doc, root, 'work');
    setOrCreateTextElement(doc, ensuredWork, 'work-number', coreDocument.metadata.subtitle);
  } else if (work) {
    removeDirectChildrenByTag(work, 'work-number');
  }

  if (work && !Array.from(work.childNodes).some((child) => child.nodeType === 1)) {
    work.parentNode?.removeChild(work);
  }

  setCreator(doc, root, 'composer', coreDocument.metadata.composer);
  setCreator(doc, root, 'arranger', coreDocument.metadata.arranger);
  setCreator(doc, root, 'lyricist', coreDocument.metadata.lyricist);
  setRights(doc, root, coreDocument.metadata.copyright);
}

function buildClef(doc: XmlDocument, clefData: ClefState) {
  const clef = doc.createElement('clef');
  if (clefData.staffIndex >= 1) clef.setAttribute('number', String(clefData.staffIndex));
  if (clefData.sign) setOrCreateTextElement(doc, clef, 'sign', clefData.sign);
  if (clefData.line != null) setOrCreateTextElement(doc, clef, 'line', String(clefData.line));
  if (clefData.octaveChange) setOrCreateTextElement(doc, clef, 'clef-octave-change', String(clefData.octaveChange));
  return clef;
}

/** The parts stand under the root: a search through every note of the score for them cost more than writing them. */
const partsOf = (doc: XmlDocument) => (doc.documentElement ? directChildren(doc.documentElement as XmlEl, 'part') : []);

function directChildren(parent: XmlEl, tag: string) {
  return Array.from(parent.childNodes).filter((child): child is XmlEl => child.nodeType === 1 && (child as XmlEl).tagName === tag);
}

/**
 * The clefs of the start of the bar go into its first block, each from the staff it is for (the bars of the other
 * staves only hold a copy); those inside the bar are written with its notes.
 */
function writeOpeningClefs(doc: XmlDocument, part: PartNode, first: MeasureNode, xmlMeasure: XmlEl) {
  const clefs = new Map<number, ClefState>();
  for (const staff of part.staves) {
    const measure = staff === part.staves[0] ? first : staff.measures.find((entry) => entry.measureNumber === first.measureNumber);
    for (const clef of measure?.attributes.flatMap((entry) => entry.clefs) ?? []) {
      const known = part.staves.some((entry) => entry.staffIndex === clef.staffIndex);
      if (clef.staffIndex === staff.staffIndex || !known) clefs.set(clef.staffIndex, clef);
    }
  }
  for (const block of directChildren(xmlMeasure, 'attributes')) {
    if (!directChildren(block, 'clef').length) continue;
    removeDirectChildrenByTag(block, 'clef');
    if (!Array.from(block.childNodes).some((child) => child.nodeType === 1)) xmlMeasure.removeChild(block);
  }
  if (!clefs.size) return;
  const attributes = getOrCreateDirectChild(doc, xmlMeasure, 'attributes');
  for (const clef of [...clefs.values()].sort((left, right) => left.staffIndex - right.staffIndex)) insertAttributesChildInOrder(attributes, buildClef(doc, clef));
}

/** A key that has moved to another bar is taken out of the bar of the file it stood in; the first bar keeps its own. */
function dropMovedKey(part: PartNode, first: MeasureNode, xmlMeasure: XmlEl) {
  if (first === part.staves[0]!.measures[0]) return;
  const blocks = directChildren(xmlMeasure, 'attributes').filter((block) => directChildren(block, 'key').some((key) => directChildren(key, 'fifths').length));
  if (!blocks.length || part.staves.some((staff) => staff.measures.find((entry) => entry.measureNumber === first.measureNumber)?.attributes.some((entry) => entry.keyFifths != null))) return;
  for (const block of blocks) {
    removeDirectChildrenByTag(block, 'key');
    if (!Array.from(block.childNodes).some((child) => child.nodeType === 1)) xmlMeasure.removeChild(block);
  }
}

function updateAttributes(doc: XmlDocument, coreDocument: ScoreDocumentModel) {
  const xmlParts = partsOf(doc);
  for (const partNode of coreDocument.score.parts) {
    const xmlPart = xmlParts.find((part) => part.getAttribute('id') === partNode.sourcePartId);
    if (!xmlPart) continue;

    for (const staff of partNode.staves) {
      for (const measure of staff.measures) {
        const xmlMeasure = getMeasureForCoreMeasure(xmlPart as XmlEl, measure);
        if (!xmlMeasure) continue;
        if (staff === partNode.staves[0]) {
          writeOpeningClefs(doc, partNode, measure, xmlMeasure as XmlEl);
          dropMovedKey(partNode, measure, xmlMeasure as XmlEl);
        }
        // A collected rest is told in `<attributes>`, also in a bar that states nothing else.
        const attributeSource: MeasureNode['attributes'][number] | undefined = measure.attributes[0] ?? (collectedRestBars(partNode, measure) > 1 ? { id: '', clefs: [] } : undefined);
        if (!attributeSource) continue;
        const attributes = getOrCreateDirectChild(doc, xmlMeasure as XmlEl, 'attributes');
        if (attributeSource.divisions != null) {
          getOrCreateAttributesChild(doc, attributes, 'divisions').textContent = String(attributeSource.divisions);
        }

        if (attributeSource.keyFifths != null) {
          const key = getOrCreateAttributesChild(doc, attributes, 'key');
          setOrCreateTextElement(doc, key, 'fifths', String(attributeSource.keyFifths));
          if (attributeSource.keyMode && !directChildren(key, 'mode').length) setOrCreateTextElement(doc, key, 'mode', attributeSource.keyMode);
        }

        if (attributeSource.time) {
          const time = getOrCreateAttributesChild(doc, attributes, 'time');
          const beatGroups = attributeSource.time.beatGroups;
          const hasValidBeatGroups = Boolean(
            beatGroups
            && beatGroups.length > 1
            && beatGroups.every((group) => Number.isInteger(group) && group > 0)
            && beatGroups.reduce((sum, group) => sum + group, 0) === attributeSource.time.beats,
          );
          setOrCreateTextElement(
            doc,
            time,
            'beats',
            hasValidBeatGroups ? beatGroups!.join('+') : String(attributeSource.time.beats),
          );
          setOrCreateTextElement(doc, time, 'beat-type', String(attributeSource.time.beatType));
          writeTimeSymbol(time, attributeSource.time);
        }

        // Slashes and beat repeats are not in the model: they stay as the file has them.
        for (const style of directChildren(attributes, 'measure-style')) {
          if (style.getElementsByTagName('multiple-rest').length) attributes.removeChild(style);
        }
        const collected = collectedRestBars(partNode, measure);
        if (collected > 1) {
          const measureStyle = doc.createElement('measure-style');
          setOrCreateTextElement(doc, measureStyle, 'multiple-rest', String(collected));
          insertAttributesChildInOrder(attributes, measureStyle);
        }
      }
    }
  }
}

/** How many empty bars the collected rest of this bar covers now: a note typed into one of them ends it. */
function collectedRestBars(part: PartNode | undefined, measure: MeasureNode) {
  if (!part || !measure.multiMeasureRest) return 0;
  const wanted = measure.multiMeasureRest === true ? Infinity : measure.multiMeasureRest;
  const first = part.staves[0]?.measures.findIndex((entry) => entry.measureNumber === measure.measureNumber) ?? -1;
  const empty = (index: number) => part.staves.every((staff) => {
    const bar = staff.measures[index];
    return bar && bar.voices.every((voice) => voice.events.every((event) => event.kind === 'rest'));
  });
  let count = 0;
  while (first >= 0 && count < wanted && empty(first + count)) count += 1;
  return count;
}

const WHOLE_NOTE_FRACTION_BY_TYPE: Record<string, number> = {
  breve: 2, whole: 1, half: 1 / 2, quarter: 1 / 4, eighth: 1 / 8, '16th': 1 / 16, '32nd': 1 / 32, '64th': 1 / 64, '128th': 1 / 128,
};

/**
 * Number of `<dot/>` elements to write. Two or more dots are written only while the stored duration
 * still equals that dotted value (divisions are the import convention timestampDen / 4), so an
 * edit that changed the value can never leave a stale double dot.
 */
function writtenDotCount(event: TimedEvent) {
  const single = event.isDotted ? 1 : 0;
  const count = event.dotCount ?? single;
  if (count <= 1) return single;
  const fraction = event.durationType ? WHOLE_NOTE_FRACTION_BY_TYPE[event.durationType] : undefined;
  const divisions = event.timestampDen / 4;
  if (!fraction || !Number.isInteger(divisions) || divisions <= 0) return single;
  const dotted = fraction * divisions * 4 * (2 - 1 / 2 ** count);
  return Math.abs(dotted - event.durationDivisions) < 1e-9 ? count : single;
}

function textElement(doc: XmlDocument, tag: string, text: string) {
  const element = doc.createElement(tag);
  element.textContent = text;
  return element;
}

function buildForward(doc: XmlDocument, duration: number) {
  const forward = doc.createElement('forward');
  setOrCreateTextElement(doc, forward, 'duration', String(duration));
  return forward;
}

function buildBackup(doc: XmlDocument, duration: number) {
  const backup = doc.createElement('backup');
  setOrCreateTextElement(doc, backup, 'duration', String(duration));
  return backup;
}

function getEventLyrics(coreDocument: ScoreDocumentModel, event: TimedEvent) {
  const semanticLyrics = coreDocument.lyricLines
    .filter((line) => line.eventId === event.id)
    .sort((a, b) => a.verseNumber - b.verseNumber)
    .map((line) => ({
      verseNumber: line.verseNumber,
      text: line.text,
      syllabic: line.syllabic,
      elisions: line.elisions,
      extend: line.extend,
    }));
  return semanticLyrics.length > 0
    ? semanticLyrics
    : (event.lyrics ?? []).map((lyric) => ({ ...lyric, elisions: undefined, extend: undefined }));
}

function notePitchesEqual(left: TimedEvent | undefined, right: TimedEvent | undefined) {
  if (!left || !right || left.kind !== 'note' || right.kind !== 'note') return false;
  return left.pitch.step === right.pitch.step
    && left.pitch.alter === right.pitch.alter
    && left.pitch.octave === right.pitch.octave;
}

function compareTimedEventPosition(left: TimedEvent, right: TimedEvent) {
  return left.measureNumber - right.measureNumber
    || (left.timestampNum / Math.max(left.timestampDen, 1)) - (right.timestampNum / Math.max(right.timestampDen, 1))
    || Number(left.isChord) - Number(right.isChord);
}

function compareTimedEventOnsetPosition(left: TimedEvent, right: TimedEvent) {
  return left.measureNumber - right.measureNumber
    || (left.timestampNum / Math.max(left.timestampDen, 1)) - (right.timestampNum / Math.max(right.timestampDen, 1));
}

function sameTimedEventOnset(left: TimedEvent, right: TimedEvent) {
  return left.measureNumber === right.measureNumber
    && left.timestampNum === right.timestampNum
    && left.timestampDen === right.timestampDen;
}

function findTieStopEvent(previous: TimedEvent, orderedEvents: TimedEvent[], graceEventIds: ReadonlySet<string>) {
  if (previous.kind !== 'note') return null;
  const laterNotes = orderedEvents
    .filter((event) => event.kind === 'note' && compareTimedEventOnsetPosition(event, previous) > 0)
    .sort(compareTimedEventPosition);
  const next = laterNotes[0];
  if (!next) return null;
  // A grace note of the same pitch before the tied-to note shares its onset. The tie ends on the
  // main note; which of the two is stored first must not decide it.
  const candidates = laterNotes
    .filter((event) => sameTimedEventOnset(event, next))
    .filter((event) => notePitchesEqual(previous, event));
  return candidates.find((event) => !graceEventIds.has(event.id)) ?? candidates[0] ?? null;
}

function buildTieStopEventPlacements(partNode: ScoreDocumentModel['score']['parts'][number], graceEventIds: ReadonlySet<string>) {
  const stopPlacements = new Map<string, TimedEvent['tiePlacement']>();

  for (const staff of partNode.staves) {
    const voices = new Map<number, VoiceNode[]>();
    for (const measure of [...staff.measures].sort((a, b) => a.measureNumber - b.measureNumber)) {
      for (const voice of [...measure.voices].sort((a, b) => a.voiceId - b.voiceId)) {
        const existing = voices.get(voice.voiceId) ?? [];
        existing.push(voice);
        voices.set(voice.voiceId, existing);
      }
    }

    for (const voiceGroup of voices.values()) {
      const orderedEvents = voiceGroup
        .flatMap((voice) => voice.events)
        .sort((a, b) => (
          a.measureNumber - b.measureNumber
          || a.timestampNum - b.timestampNum
          || Number(a.isChord) - Number(b.isChord)
        ));

      for (const event of orderedEvents) {
        if (!event.tieStart) continue;
        const stopEvent = findTieStopEvent(event, orderedEvents, graceEventIds);
        if (stopEvent) stopPlacements.set(stopEvent.id, event.tiePlacement);
      }
    }
  }

  return stopPlacements;
}

/** A mark in the form the file gave it (an angled fermata, a marcato that points down), or the plain one. */
function markElement(doc: XmlDocument, event: TimedEvent, tag: string) {
  const kept = event.preservedXml?.marks?.[tag];
  const mark = kept ? parseXmlFragment(doc, kept)[0] : undefined;
  mark?.removeAttribute('placement');
  return mark ?? doc.createElement(tag);
}

const ORDER_IN_NOTE = new Map([
  ['grace', 'cue'], ['chord'], ['pitch', 'unpitched', 'rest'], ['duration'], ['tie'], ['instrument'], ['footnote'], ['level'], ['voice'], ['type'], ['dot'],
  ['accidental'], ['time-modification'], ['stem'], ['notehead'], ['notehead-text'], ['staff'], ['beam'], ['notations'], ['lyric'], ['play'], ['listen'],
].flatMap((tags, index) => tags.map((tag) => [tag, index] as const)));

/** MusicXML prescribes the order of what a note consists of, and strict programs refuse a file with another one. */
function putInFormatOrder(note: XmlEl) {
  const parts = Array.from(note.childNodes);
  const place = (part: (typeof parts)[number]) => ORDER_IN_NOTE.get((part as XmlEl).tagName) ?? ORDER_IN_NOTE.size;
  if (parts.every((part, index) => index === 0 || place(parts[index - 1]!) <= place(part))) return;
  parts.sort((left, right) => place(left) - place(right)).forEach((part) => note.appendChild(part));
}

function buildEventElement(
  doc: XmlDocument,
  coreDocument: ScoreDocumentModel,
  event: TimedEvent,
  tieStopEventPlacements: Map<string, TimedEvent['tiePlacement']>,
  chord = false,
  wholeBarRest?: 'typed' | 'untyped',
  clef: () => ClefState | null = () => null,
) {
  const note = doc.createElement('note');
  if (event.hidden) note.setAttribute('print-object', 'no');
  if (event.hidden && event.gap) note.setAttribute('print-spacing', 'no');
  for (const [name, value] of Object.entries(event.preservedXml?.attributes ?? {})) note.setAttribute(name, value);
  if (event.silent) note.setAttribute('dynamics', '0');
  if (event.color) note.setAttribute('color', event.color);
  const grace = coreDocument.graceNotes.find((entry) => entry.eventId === event.id);
  if (grace) {
    const graceEl = doc.createElement('grace');
    if (grace.slash) graceEl.setAttribute('slash', 'yes');
    note.appendChild(graceEl);
  }
  appendPreservedXmlFragments(doc, note, event.preservedXml?.beforePitch);
  if (chord && event.kind === 'note') note.appendChild(doc.createElement('chord'));

  if (event.kind === 'note' && event.unpitched) {
    const unpitched = doc.createElement('unpitched');
    setOrCreateTextElement(doc, unpitched, 'display-step', event.pitch.step);
    setOrCreateTextElement(doc, unpitched, 'display-octave', String(event.pitch.octave));
    note.appendChild(unpitched);
  } else if (event.kind === 'note') {
    const pitch = doc.createElement('pitch');
    setOrCreateTextElement(doc, pitch, 'step', event.pitch.step);
    const alter = event.pitch.alter + (event.pitch.quarter ?? 0);
    if (alter !== 0) setOrCreateTextElement(doc, pitch, 'alter', String(alter));
    setOrCreateTextElement(doc, pitch, 'octave', String(event.pitch.octave));
    note.appendChild(pitch);
  } else {
    const rest = doc.createElement('rest');
    if (wholeBarRest) rest.setAttribute('measure', 'yes');
    if (event.place != null) {
      const height = restPitchAt(clef(), event.place);
      setOrCreateTextElement(doc, rest, 'display-step', height.step);
      setOrCreateTextElement(doc, rest, 'display-octave', String(height.octave));
    }
    note.appendChild(rest);
  }

  if (!grace) {
    setOrCreateTextElement(doc, note, 'duration', String(event.durationDivisions));
  }
  appendPreservedXmlFragments(doc, note, event.preservedXml?.afterDuration);
  setOrCreateTextElement(doc, note, 'voice', String(event.voiceId));
  if (wholeBarRest !== 'untyped') {
    if (event.durationType) setOrCreateTextElement(doc, note, 'type', event.durationType);
    for (let dot = 0; dot < writtenDotCount(event); dot += 1) note.appendChild(doc.createElement('dot'));
  }
  if (event.kind === 'note' && event.writtenAccidental) {
    const accidental = setOrCreateTextElement(doc, note, 'accidental', writtenAccidentalToMusicXml(event.writtenAccidental));
    if (event.accidentalCautionary) accidental.setAttribute('cautionary', 'yes');
    if (event.accidentalEnclosure === 'round') accidental.setAttribute('parentheses', 'yes');
    if (event.accidentalEnclosure === 'square') accidental.setAttribute('bracket', 'yes');
  }
  if (event.notehead === 'slash') setOrCreateTextElement(doc, note, 'notehead', 'slash');
  if (event.stem) setOrCreateTextElement(doc, note, 'stem', event.stem);
  // The sign of a quarter tone goes when the note gets another pitch.
  const quarterTone = event.kind === 'note' && event.pitch.quarter;
  appendPreservedXmlFragments(doc, note, event.preservedXml?.afterType?.filter((fragment) => quarterTone || !/^\s*<accidental[^>]*>[^<]*quarter/.test(fragment)));
  const beams = writtenBeamsForEvent(coreDocument, event.id);
  beams.forEach((beam) => {
    const beamEl = doc.createElement('beam');
    beamEl.setAttribute('number', String(beam.number));
    if (beam.fan && beam.eventIds[0] === event.id) beamEl.setAttribute('fan', beam.fan);
    const index = beam.eventIds.indexOf(event.id);
    if (beam.eventIds.length === 1 && beam.hook) {
      beamEl.textContent = beam.hook === 'forward' ? 'forward hook' : 'backward hook';
    } else if (index === 0) {
      beamEl.textContent = 'begin';
    } else if (index === beam.eventIds.length - 1) {
      beamEl.textContent = 'end';
    } else {
      beamEl.textContent = 'continue';
    }
    note.appendChild(beamEl);
  });

  const eventTuplets = coreDocument.tuplets.filter(entry => entry.eventIds.includes(event.id));
  if (eventTuplets.length) {
    const timeModification = doc.createElement('time-modification');
    setOrCreateTextElement(doc, timeModification, 'actual-notes', String(eventTuplets.reduce((n, t) => n * (t.actualNotes ?? 1), 1)));
    setOrCreateTextElement(doc, timeModification, 'normal-notes', String(eventTuplets.reduce((n, t) => n * (t.normalNotes ?? 1), 1)));
    note.appendChild(timeModification);
  }
  const hasTieStop = tieStopEventPlacements.has(event.id);
  if (hasTieStop) {
    const tie = doc.createElement('tie');
    tie.setAttribute('type', 'stop');
    note.appendChild(tie);
  }
  if (event.tieStart) {
    const tie = doc.createElement('tie');
    tie.setAttribute('type', 'start');
    note.appendChild(tie);
  }

  // A fixed order (ends before starts, then by number), so the file does not depend on the order in
  // which the slurs were made.
  const eventSlurs = coreDocument.slurs
    .filter((slur) => slur.startEventId === event.id || slur.stopEventId === event.id)
    .sort((left, right) => (
      Number(left.startEventId === event.id) - Number(right.startEventId === event.id)
      || left.number - right.number
    ));
  const guitarTechniques = event.kind === 'note' ? new Set(event.guitar?.techniques ?? []) : new Set<string>();
  // Only write a tuplet notation element for the first and last note of the span;
  // middle notes carry only <time-modification> and do not need a <notations> block.
  const boundaryTuplets = eventTuplets.filter(t => t.eventIds[0] === event.id || t.eventIds.at(-1) === event.id);
  const hasTupletNotation = boundaryTuplets.length > 0;
  const hasGuitarTechnical = event.kind === 'note' && Boolean(event.guitar);
  const hasFermata = coreDocument.fermataEventIds.has(event.id);
  const eventTremolo = coreDocument.tremolos.find((t) => t.eventId === event.id);
  const eventGlissandos = coreDocument.glissandos.filter(
    (g) => g.startEventId === event.id || g.stopEventId === event.id,
  );
  const eventArpeggio = coreDocument.arpeggios.find((a) => a.eventId === event.id);
  if ((event.articulations?.length ?? 0) > 0 || hasTieStop || event.tieStart || eventSlurs.length > 0 || hasTupletNotation || hasGuitarTechnical || hasFermata || eventTremolo || eventGlissandos.length > 0 || eventArpeggio || (event.preservedXml?.notationChildren?.length ?? 0) > 0) {
    const notations = doc.createElement('notations');
    if ((event.articulations?.length ?? 0) > 0) {
      const articulations = doc.createElement('articulations');
      event.articulations?.forEach((articulation) => {
        const articulationEl = markElement(doc, event, articulation);
        const placement = event.articulationPlacements?.[articulation];
        if (placement) articulationEl.setAttribute('placement', placement);
        articulations.appendChild(articulationEl);
      });
      notations.appendChild(articulations);
    }
    if (hasTieStop) {
      const tied = doc.createElement('tied');
      tied.setAttribute('type', 'stop');
      const stopPlacement = tieStopEventPlacements.get(event.id);
      if (stopPlacement) tied.setAttribute('placement', stopPlacement);
      notations.appendChild(tied);
    }
    if (event.tieStart) {
      const tied = doc.createElement('tied');
      tied.setAttribute('type', 'start');
      if (event.tiePlacement) tied.setAttribute('placement', event.tiePlacement);
      notations.appendChild(tied);
    }
    eventSlurs.forEach((slur) => {
      const slurEl = doc.createElement('slur');
      slurEl.setAttribute('number', String(slur.number));
      slurEl.setAttribute('type', slur.startEventId === event.id ? 'start' : 'stop');
      if (slur.placement) slurEl.setAttribute('placement', slur.placement);
      if (slur.lineType && slur.startEventId === event.id) slurEl.setAttribute('line-type', slur.lineType);
      notations.appendChild(slurEl);
    });
    for (const tuplet of boundaryTuplets) {
      for (const type of ['start', 'stop'] as const) {
        if ((type === 'start' ? tuplet.eventIds[0] : tuplet.eventIds.at(-1)) !== event.id) continue;
        const tupletEl = doc.createElement('tuplet');
        tupletEl.setAttribute('number', String(tuplet.number));
        tupletEl.setAttribute('type', type);
        if (tuplet.bracket != null) tupletEl.setAttribute('bracket', tuplet.bracket ? 'yes' : 'no');
        if (tuplet.showNumber) tupletEl.setAttribute('show-number', tuplet.showNumber);
        if (tuplet.placement) tupletEl.setAttribute('placement', tuplet.placement);
        if (type === 'start') {
          for (const [tag, count] of [['tuplet-actual', tuplet.actualNotes], ['tuplet-normal', tuplet.normalNotes]] as const) {
            const ratio = doc.createElement(tag);
            setOrCreateTextElement(doc, ratio, 'tuplet-number', String(count ?? 1));
            tupletEl.appendChild(ratio);
          }
        }
        notations.appendChild(tupletEl);
      }
    }
    if (event.kind === 'note' && guitarTechniques.has('slide')) {
      const slide = doc.createElement('slide');
      slide.setAttribute('type', 'start');
      notations.appendChild(slide);
    }
    if (event.kind === 'note' && guitarTechniques.has('vibrato')) {
      const ornaments = doc.createElement('ornaments');
      const wavy = doc.createElement('wavy-line');
      wavy.setAttribute('type', 'start');
      ornaments.appendChild(wavy);
      notations.appendChild(ornaments);
    }
    if (event.kind === 'note' && event.guitar) {
      const technical = doc.createElement('technical');
      setOrCreateTextElement(doc, technical, 'string', String(event.guitar.string));
      setOrCreateTextElement(doc, technical, 'fret', String(event.guitar.fret));
      if (guitarTechniques.has('hammer-on')) {
        const hammerOn = doc.createElement('hammer-on');
        hammerOn.setAttribute('type', 'start');
        hammerOn.textContent = 'H';
        technical.appendChild(hammerOn);
      }
      if (guitarTechniques.has('hammer-on-stop')) {
        const hammerOn = doc.createElement('hammer-on');
        hammerOn.setAttribute('type', 'stop');
        hammerOn.textContent = 'H';
        technical.appendChild(hammerOn);
      }
      if (guitarTechniques.has('pull-off')) {
        const pullOff = doc.createElement('pull-off');
        pullOff.setAttribute('type', 'start');
        pullOff.textContent = 'P';
        technical.appendChild(pullOff);
      }
      if (guitarTechniques.has('pull-off-stop')) {
        const pullOff = doc.createElement('pull-off');
        pullOff.setAttribute('type', 'stop');
        pullOff.textContent = 'P';
        technical.appendChild(pullOff);
      }
      if (guitarTechniques.has('bend')) {
        const bend = doc.createElement('bend');
        setOrCreateTextElement(doc, bend, 'bend-alter', String(event.kind === 'note' ? event.guitar?.bendAlter ?? 1 : 1));
        technical.appendChild(bend);
      }
      if (guitarTechniques.has('tap')) technical.appendChild(doc.createElement('tap'));
      if (guitarTechniques.has('harmonic')) {
        appendPreservedXmlFragments(doc, technical, [event.guitar.harmonic ?? '<harmonic><natural/></harmonic>']);
      }
      if (guitarTechniques.has('dead-note')) technical.appendChild(doc.createElement('mute'));
      if (guitarTechniques.has('pick-up')) technical.appendChild(doc.createElement('up-bow'));
      if (guitarTechniques.has('pick-down')) technical.appendChild(doc.createElement('down-bow'));
      if (guitarTechniques.has('palm-mute')) {
        const other = doc.createElement('other-technical');
        other.textContent = 'p.m.';
        technical.appendChild(other);
      }
      if (guitarTechniques.has('let-ring')) {
        const other = doc.createElement('other-technical');
        other.textContent = 'let ring';
        technical.appendChild(other);
      }
      notations.appendChild(technical);
    }
    if (hasFermata) {
      const fermata = markElement(doc, event, 'fermata');
      const placement = event.articulationPlacements?.fermata;
      if (placement) fermata.setAttribute('placement', placement);
      notations.appendChild(fermata);
    }
    if (eventTremolo) {
      const tremolo = doc.createElement('tremolo');
      tremolo.textContent = String(eventTremolo.lines);
      tremolo.setAttribute('type', eventTremolo.type);
      // MusicXML knows it only as an ornament; elsewhere no program reads it.
      const ornaments = doc.createElement('ornaments');
      ornaments.appendChild(tremolo);
      notations.appendChild(ornaments);
    }
    eventGlissandos.forEach((gliss) => {
      const glissando = doc.createElement('glissando');
      glissando.setAttribute('type', gliss.startEventId === event.id ? 'start' : 'stop');
      glissando.setAttribute('number', String(gliss.number));
      if (gliss.lineType) glissando.setAttribute('line-type', gliss.lineType);
      if (gliss.text) glissando.textContent = gliss.text;
      notations.appendChild(glissando);
    });
    if (eventArpeggio) {
      const arpeggiate = doc.createElement('arpeggiate');
      if (eventArpeggio.direction) arpeggiate.setAttribute('direction', eventArpeggio.direction);
      if (eventArpeggio.nonArpeggiate) arpeggiate.setAttribute('non-arpeggiate', 'yes');
      notations.appendChild(arpeggiate);
    }
    appendPreservedXmlFragments(doc, notations, event.preservedXml?.notationChildren);
    note.appendChild(notations);
  }
  getEventLyrics(coreDocument, event).forEach((lyricData) => {
    const lyric = doc.createElement('lyric');
    if (lyricData.verseNumber != null && lyricData.verseNumber !== 1) lyric.setAttribute('number', String(lyricData.verseNumber));
    if (lyricData.text || !lyricData.extend) {
      if (lyricData.syllabic) lyric.appendChild(textElement(doc, 'syllabic', lyricData.syllabic));
      lyric.appendChild(textElement(doc, 'text', lyricData.text));
      for (const part of lyricData.elisions ?? []) {
        lyric.appendChild(textElement(doc, 'elision', part.elision));
        if (part.syllabic) lyric.appendChild(textElement(doc, 'syllabic', part.syllabic));
        lyric.appendChild(textElement(doc, 'text', part.text));
      }
    }
    if (lyricData.extend) {
      const extend = doc.createElement('extend');
      if (lyricData.extend !== 'plain') extend.setAttribute('type', lyricData.extend);
      lyric.appendChild(extend);
    }
    note.appendChild(lyric);
  });
  setOrCreateTextElement(doc, note, 'staff', String(event.staffIndex));
  putInFormatOrder(note);
  return note;
}

function buildDirectionElement(
  doc: XmlDocument,
  kind: string,
  value: string,
  staffIndex: number,
  placement?: string,
  spanNumber?: number,
  onDownbeat = false,
  tempo?: Pick<DirectionNode, 'text' | 'beatUnit' | 'beatUnitDots'>,
) {
  const tempoText = tempo?.text;
  if (kind === 'harmony') {
    if (NO_CHORD_PATTERN.test(value)) {
      // MuseScore form: an empty-text root with kind "none" and the display text.
      const harmony = doc.createElement('harmony');
      const rootEl = doc.createElement('root');
      const rootStep = doc.createElement('root-step');
      rootStep.setAttribute('text', '');
      rootStep.textContent = 'C';
      rootEl.appendChild(rootStep);
      harmony.appendChild(rootEl);
      const kindEl = doc.createElement('kind');
      kindEl.setAttribute('text', 'N.C.');
      kindEl.textContent = 'none';
      harmony.appendChild(kindEl);
      return harmony;
    }
    const [rootPart, bassPart] = splitHarmonyBass(value);
    const root = parseHarmonyRoot(rootPart);
    if (!root) {
      const harmony = doc.createElement('harmony');
      const rootEl = doc.createElement('root');
      const rootStep = doc.createElement('root-step');
      rootStep.textContent = value.charAt(0).toUpperCase();
      rootEl.appendChild(rootStep);
      harmony.appendChild(rootEl);
      return harmony;
    }
    const harmony = doc.createElement('harmony');
    const rootEl = doc.createElement('root');
    const rootStep = doc.createElement('root-step');
    rootStep.textContent = root.step;
    rootEl.appendChild(rootStep);
    if (root.alter !== 0) {
      const rootAlter = doc.createElement('root-alter');
      rootAlter.textContent = String(root.alter);
      rootEl.appendChild(rootAlter);
    }
    harmony.appendChild(rootEl);
    const { kind: chordKind, text: kindText, degrees, bracketed } = parseChordSuffix(root.suffix);
    const kindEl = doc.createElement('kind');
    if (kindText) kindEl.setAttribute('text', kindText);
    if (bracketed) kindEl.setAttribute('parentheses-degrees', 'yes');
    kindEl.textContent = chordKind;
    harmony.appendChild(kindEl);
    if (bassPart?.trim()) {
      const bassRoot = parseHarmonyRoot(bassPart);
      if (bassRoot && !bassRoot.suffix.trim()) {
        const bass = doc.createElement('bass');
        const bassStep = doc.createElement('bass-step');
        bassStep.textContent = bassRoot.step;
        bass.appendChild(bassStep);
        if (bassRoot.alter !== 0) {
          const bassAlter = doc.createElement('bass-alter');
          bassAlter.textContent = String(bassRoot.alter);
          bass.appendChild(bassAlter);
        }
        harmony.appendChild(bass);
      }
    }
    degrees.forEach((entry) => {
      const degree = doc.createElement('degree');
      setOrCreateTextElement(doc, degree, 'degree-value', entry.value);
      setOrCreateTextElement(doc, degree, 'degree-alter', String(entry.alter));
      setOrCreateTextElement(doc, degree, 'degree-type', entry.type);
      harmony.appendChild(degree);
    });
    if (staffIndex > 1) setOrCreateTextElement(doc, harmony, 'staff', String(staffIndex));
    return harmony;
  }

  const direction = doc.createElement('direction');
  if (placement) direction.setAttribute('placement', placement);
  const directionType = doc.createElement('direction-type');

  if (kind === 'wedge') {
    const wedge = doc.createElement('wedge');
    wedge.setAttribute('type', value || 'crescendo');
    if (spanNumber != null) wedge.setAttribute('number', String(spanNumber));
    directionType.appendChild(wedge);
    direction.appendChild(directionType);
    setOrCreateTextElement(doc, direction, 'staff', String(staffIndex));
    return direction;
  }

  if (kind === 'octave-shift') {
    const [shiftType, shiftSize] = (value || 'down:8').split(':');
    const octaveShift = doc.createElement('octave-shift');
    octaveShift.setAttribute('type', shiftType || 'down');
    if (shiftSize) octaveShift.setAttribute('size', shiftSize);
    if (spanNumber != null) octaveShift.setAttribute('number', String(spanNumber));
    directionType.appendChild(octaveShift);
    direction.appendChild(directionType);
    setOrCreateTextElement(doc, direction, 'staff', String(staffIndex));
    return direction;
  }

  if (kind === 'pedal' || kind === 'dashes') {
    const pedal = doc.createElement(kind);
    pedal.setAttribute('type', value || 'start');
    if (spanNumber != null) pedal.setAttribute('number', String(spanNumber));
    // The page shows a line with hooks; without this a program may write "Ped." and a star instead.
    if (kind === 'pedal') { pedal.setAttribute('line', 'yes'); pedal.setAttribute('sign', 'no'); }
    directionType.appendChild(pedal);
    direction.appendChild(directionType);
    setOrCreateTextElement(doc, direction, 'staff', String(staffIndex));
    return direction;
  }

  if (kind === 'segno') {
    directionType.appendChild(doc.createElement('segno'));
  } else if (kind === 'coda') {
    directionType.appendChild(doc.createElement('coda'));
  } else if (kind === 'dynamics') {
    const dynamics = doc.createElement('dynamics');
    dynamics.appendChild(doc.createElement(value));
    directionType.appendChild(dynamics);
  } else if (kind === 'metronome') {
    const metronome = doc.createElement('metronome');
    metronome.setAttribute('parentheses', 'no');
    setOrCreateTextElement(doc, metronome, 'beat-unit', tempo?.beatUnit ?? 'quarter');
    for (let dot = 0; dot < (tempo?.beatUnitDots ?? 0); dot += 1) metronome.appendChild(doc.createElement('beat-unit-dot'));
    setOrCreateTextElement(doc, metronome, 'per-minute', value);
    directionType.appendChild(metronome);
  } else {
    const safeKind = /^[A-Za-z_][\w.-]*$/.test(kind) ? kind : 'words';
    const words = doc.createElement(safeKind);
    words.textContent = value;
    // The page shows an expression under the staff in italics; other programs only do when told.
    if (safeKind === 'words' && placement === 'below') words.setAttribute('font-style', 'italic');
    directionType.appendChild(words);
  }
  if (kind === 'metronome' && tempoText) {
    // "Allegro ♩ = 120": the word and the number are one direction, as MuseScore and Finale write it.
    const wordsType = doc.createElement('direction-type');
    const words = doc.createElement('words');
    words.setAttribute('font-weight', 'bold');
    words.textContent = tempoText;
    wordsType.appendChild(words);
    direction.appendChild(wordsType);
  }
  direction.appendChild(directionType);
  if (onDownbeat) setOrCreateTextElement(doc, direction, 'offset', '0');
  setOrCreateTextElement(doc, direction, 'staff', String(staffIndex));
  if (kind === 'metronome') {
    const quarters = quarterTempo({ value, ...tempo });
    const sound = doc.createElement('sound');
    sound.setAttribute('tempo', quarters === null ? value : String(Math.round(quarters * 1000) / 1000));
    direction.appendChild(sound);
  }
  const jump = jumpSound(kind, value);
  if (jump) {
    // What a player obeys: the words alone are only text for another program.
    const sound = doc.createElement('sound');
    sound.setAttribute(...jump);
    direction.appendChild(sound);
  }
  return direction;
}

function jumpSound(kind: string, value: string): [string, string] | null {
  if (kind === 'segno' || kind === 'coda') return [kind, kind];
  if (kind !== 'words') return null;
  if (/^D\.C\./.test(value)) return ['dacapo', 'yes'];
  if (/^D\.S\./.test(value)) return ['dalsegno', 'segno'];
  if (value === 'To Coda') return ['tocoda', 'coda'];
  return value === 'Fine' ? ['fine', 'yes'] : null;
}

/** Parsed once per text: a score repeats its directions from edit to edit. */
const parsedSources = new Map<string, XmlEl | null>();

function parseSource(xml: string) {
  if (!parsedSources.has(xml)) {
    if (parsedSources.size > 5000) parsedSources.clear();
    parsedSources.set(xml, new DOMParser().parseFromString(xml, 'application/xml').documentElement as XmlEl | null);
  }
  return parsedSources.get(xml) ?? null;
}

/**
 * A direction of the document as MusicXML: the element of the file while the document still says the
 * same, with a new word in the old dress where only the word changed, else built from the document.
 */
/**
 * A mark set on the first beat says so with `<offset>0</offset>`; without it the reader takes the mark
 * for one of the whole bar, so the difference has to survive writing.
 */
function writeDirection(doc: XmlDocument, direction: DirectionNode) {
  const onDownbeat = direction.timestampNum === 0;
  const source = direction.source ? parseSource(direction.source.xml) : null;
  const unchanged = source && direction.source!.says === describeDirection(direction);
  const oneText = source && ['words', 'rehearsal'].includes(direction.kind) && source.getElementsByTagName(direction.kind).length === 1
    && source.getElementsByTagName('direction-type').length === 1 && Boolean(direction.value);
  if (!source || !(unchanged || oneText)) {
    const built = buildDirectionElement(doc, direction.kind, direction.value ?? '', direction.staffIndex ?? 1, direction.placement, direction.number, onDownbeat, direction);
    if (direction.forSystem) built.setAttribute('system', 'only-top');
    return built;
  }
  const element = doc.importNode(source, true) as XmlEl;
  if (element.tagName === 'direction' && !element.getElementsByTagName('direction-type').length) {
    // A tempo that is heard and not seen: the format wants a sign in every direction, if only one that is not printed.
    const type = doc.createElement('direction-type');
    const sign = doc.createElement('other-direction');
    sign.setAttribute('print-object', 'no');
    type.appendChild(sign);
    element.insertBefore(type, element.firstChild);
  }
  if (!unchanged) {
    element.getElementsByTagName(direction.kind)[0]!.textContent = direction.value!;
    if (direction.placement) element.setAttribute('placement', direction.placement);
  }
  if (onDownbeat && element.tagName === 'direction') {
    const offset = doc.createElement('offset');
    offset.textContent = '0';
    const types = element.getElementsByTagName('direction-type');
    element.insertBefore(offset, types[types.length - 1]?.nextSibling ?? null);
  }
  const staff = getDirectChild(element, 'staff');
  if (staff && direction.staffIndex) staff.textContent = String(direction.staffIndex);
  return element;
}

function gcd(left: number, right: number): number {
  let a = Math.abs(left);
  let b = Math.abs(right);
  while (b > 0) {
    const next = a % b;
    a = b;
    b = next;
  }
  return a || 1;
}

function swingRatioToMusicXmlPair(ratio: number) {
  if (Math.abs(ratio - (2 / 3)) < 0.01) return { first: 2, second: 1 };
  if (Math.abs(ratio - (3 / 4)) < 0.01) return { first: 3, second: 1 };
  if (Math.abs(ratio - (1 / 4)) < 0.01) return { first: 1, second: 3 };

  const clamped = Math.max(0.01, Math.min(0.99, ratio));
  const first = Math.max(1, Math.round(clamped * 1000));
  const second = Math.max(1, Math.round((1 - clamped) * 1000));
  const divisor = gcd(first, second);
  return {
    first: Math.max(1, Math.round(first / divisor)),
    second: Math.max(1, Math.round(second / divisor)),
  };
}

/** How eighths are played, for the playback alone: a word about it on the page is a text somebody wrote. */
function buildSwingSoundElement(doc: XmlDocument, coreDocument: ScoreDocumentModel) {
  if (coreDocument.swingRatio == null) return null;
  const pair = swingRatioToMusicXmlPair(coreDocument.swingRatio);
  const sound = doc.createElement('sound');
  const swing = doc.createElement('swing');
  setOrCreateTextElement(doc, swing, 'first', String(pair.first));
  setOrCreateTextElement(doc, swing, 'second', String(pair.second));
  setOrCreateTextElement(doc, swing, 'swing-type', coreDocument.swingUnit ?? 'eighth');
  sound.appendChild(swing);
  return sound;
}

function groupEventsByTimestamp(voice: VoiceNode) {
  const groups = new Map<number, TimedEvent[]>();
  const ordered = [...voice.events].sort((a, b) => a.timestampNum - b.timestampNum || Number(a.isChord) - Number(b.isChord));
  for (const event of ordered) {
    const key = event.timestampNum;
    const existing = groups.get(key) ?? [];
    existing.push(event);
    groups.set(key, existing);
  }
  return Array.from(groups.entries()).sort((a, b) => a[0] - b[0]);
}

function isGraceEvent(coreDocument: ScoreDocumentModel, eventId: string) {
  return coreDocument.graceNotes.some((entry) => entry.eventId === eventId);
}

function getRenderableEventsAtTimestamp(eventsAtTimestamp: TimedEvent[]) {
  const notes = eventsAtTimestamp.filter((event) => event.kind === 'note');
  if (notes.length > 0) return notes;
  const primaryEvent = eventsAtTimestamp.find((event) => !event.isChord) ?? eventsAtTimestamp[0];
  return primaryEvent ? [primaryEvent] : [];
}

function shouldWriteChordMarker(eventsAtTimestamp: TimedEvent[], eventIndex: number, coreDocument: ScoreDocumentModel) {
  const event = eventsAtTimestamp[eventIndex];
  if (event?.kind !== 'note') return false;
  if (eventIndex === 0) return false;
  if (isGraceEvent(coreDocument, event.id)) return false;

  // Grace notes often share the same semantic timestamp as their anchor note,
  // but they must stay sequential in MusicXML rather than becoming a chord.
  return eventsAtTimestamp.slice(0, eventIndex).some((entry) => (
    entry.kind === 'note' && !isGraceEvent(coreDocument, entry.id)
  ));
}

function maxMeasureDuration(coreDocument: ScoreDocumentModel, partIndex: number, measureNumber: number) {
  const part = coreDocument.score.parts[partIndex];
  let maxDuration = 0;
  for (const staff of part.staves) {
    const measure = staff.measures.find((entry) => entry.measureNumber === measureNumber);
    if (!measure) continue;
    for (const voice of measure.voices) {
      for (const event of voice.events) {
        maxDuration = Math.max(maxDuration, event.timestampNum + event.durationDivisions);
      }
    }
  }
  return maxDuration;
}

function getMeasureLayoutHints(
  coreDocument: ScoreDocumentModel,
  partId: string,
  measureNumber: number,
  staffIndex?: number,
) {
  return coreDocument.layoutHints.filter((hint) => (
    hint.measureNumber === measureNumber
    && (!hint.partId || hint.partId === partId)
    && (hint.staffIndex == null || staffIndex == null || hint.staffIndex === staffIndex)
  ));
}

type AcrossStaves = ReturnType<typeof linkedLanes>;
type TieStopPlacements = ReturnType<typeof buildTieStopEventPlacements>;

function tieStopsByPart(coreDocument: ScoreDocumentModel): TieStopPlacements[] {
  const graceEventIds = new Set((coreDocument.graceNotes ?? []).map((entry) => entry.eventId));
  return coreDocument.score.parts.map((part) => buildTieStopEventPlacements(part, graceEventIds));
}

function updateMeasureContent(doc: XmlDocument, coreDocument: ScoreDocumentModel, tieStops: TieStopPlacements[]) {
  const xmlParts = partsOf(doc);
  const acrossStaves = linkedLanes(coreDocument);
  coreDocument.score.parts.forEach((partNode, partIndex) => {
    const xmlPart = xmlParts.find((part) => part.getAttribute('id') === partNode.sourcePartId) as XmlEl | undefined;
    if (!xmlPart) return;
    const canonicalMeasures = findCanonicalMeasures(partNode);
    canonicalMeasures.forEach((measureRef) => {
      const xmlMeasure = getMeasureForCoreMeasure(xmlPart, measureRef) as XmlEl | null;
      if (xmlMeasure) writeMeasureContent(doc, coreDocument, partIndex, canonicalMeasures, measureRef, xmlMeasure, tieStops[partIndex]!, acrossStaves);
    });
  });
}

function writeMeasureContent(
  doc: XmlDocument,
  coreDocument: ScoreDocumentModel,
  partIndex: number,
  canonicalMeasures: MeasureNode[],
  measureRef: MeasureNode,
  xmlMeasure: XmlEl,
  tieStopEventPlacements: TieStopPlacements,
  acrossStaves: AcrossStaves,
) {
  const partNode = coreDocument.score.parts[partIndex]!;
  const nonContentChildren: XmlEl[] = [];
  for (let i = 0; i < xmlMeasure.childNodes.length; i++) {
    const child = xmlMeasure.childNodes[i] as XmlEl;
    if (child.nodeType === 1 && !['note', 'backup', 'forward'].includes(child.tagName)) {
      // The document says how eighths swing, not the file it came from.
      const swings = child.tagName === 'sound' ? Array.from(child.getElementsByTagName('swing')) : [];
      swings.forEach((swing) => child.removeChild(swing));
      if (swings.length && !child.attributes.length && !child.getElementsByTagName('*').length) continue;
      nonContentChildren.push(child);
    }
  }
  while (xmlMeasure.firstChild) {
    xmlMeasure.removeChild(xmlMeasure.firstChild);
  }
  nonContentChildren.forEach((child) => xmlMeasure.appendChild(child));

  const layoutHints = getMeasureLayoutHints(coreDocument, partNode.sourcePartId, measureRef.measureNumber);
  const newSystem = measureRef.print?.newSystem || layoutHints.some((hint) => hint.kind === 'newSystem' && hint.value === true);
  const newPage = measureRef.print?.newPage || layoutHints.some((hint) => hint.kind === 'newPage' && hint.value === true);
  const staffSpacing = layoutHints.find((hint) => hint.kind === 'staffSpacing' && typeof hint.value === 'number');

  if (newSystem || newPage || staffSpacing) {
    const print = doc.createElement('print');
    if (newSystem) print.setAttribute('new-system', 'yes');
    if (newPage) print.setAttribute('new-page', 'yes');
    if (staffSpacing) {
      const staffLayout = doc.createElement('staff-layout');
      setOrCreateTextElement(doc, staffLayout, 'staff-distance', String(staffSpacing.value));
      print.appendChild(staffLayout);
    }
    xmlMeasure.appendChild(print);
  }

  if (measureRef.leftBarline === 'repeat-start' || measureRef.leftEnding) {
    const barline = doc.createElement('barline');
    barline.setAttribute('location', 'left');
    if (measureRef.leftBarline === 'repeat-start') {
      const repeat = doc.createElement('repeat');
      repeat.setAttribute('direction', 'forward');
      barline.appendChild(repeat);
    }
    if (measureRef.leftEnding) {
      const ending = doc.createElement('ending');
      ending.setAttribute('number', measureRef.leftEnding.number);
      ending.setAttribute('type', measureRef.leftEnding.type);
      if (measureRef.leftEnding.text) ending.textContent = measureRef.leftEnding.text;
      barline.appendChild(ending);
    }
    xmlMeasure.appendChild(barline);
  }

  const timingStaff = partNode.staves.find((staff) => staff.measures.some((measure) => measure.id === measureRef.id)) ?? partNode.staves[0];
  const measureTiming = timingStaff
    ? getEffectiveMeasureTimingFromStaff(timingStaff, {
      measureId: measureRef.id,
      measureNumber: measureRef.measureNumber,
    })
    : null;
  const measureDivisions = measureTiming?.divisions ?? 1;
  const firstDocumentMeasure = partIndex === 0 && canonicalMeasures[0]?.measureNumber === measureRef.measureNumber;

  if (firstDocumentMeasure) {
    const swingSound = buildSwingSoundElement(doc, coreDocument);
    if (swingSound) xmlMeasure.appendChild(swingSound);
  }

  // Directions live on the measure of the staff they belong to. A staff-less direction is
  // imported into every staff of the part under one id, so the union is de-duplicated by id.
  const partMeasureDirections = new Map<string, DirectionNode>();
  for (const staff of partNode.staves) {
    const staffMeasure = staff.measures.find((entry) => entry.measureNumber === measureRef.measureNumber);
    for (const direction of staffMeasure?.directions ?? []) {
      if (!partMeasureDirections.has(direction.id)) partMeasureDirections.set(direction.id, direction);
    }
  }
  const directionPosition = (direction: DirectionNode) => (
    typeof direction.timestampNum === 'number' && direction.timestampNum > 0
      ? Math.max(0, Math.round((direction.timestampNum / Math.max(direction.timestampDen ?? 1, 1)) * measureDivisions * 4))
      : 0
  );
  const orderedDirections = [...partMeasureDirections.values()]
    .map((direction, order) => ({ direction, order, position: directionPosition(direction) }))
    .sort((left, right) => left.position - right.position || left.order - right.order);

  for (const { direction, position } of orderedDirections) {
    if (position !== 0) continue;
    xmlMeasure.appendChild(writeDirection(doc, direction));
  }

  // Mid-measure directions are written once each at their exact position: <forward> to the
  // position, the direction, then one <backup> to the measure start before the voices.
  let directionCursor = 0;
  for (const { direction, position } of orderedDirections) {
    if (position === 0) continue;
    if (position > directionCursor) {
      xmlMeasure.appendChild(buildForward(doc, position - directionCursor));
      directionCursor = position;
    }
    xmlMeasure.appendChild(writeDirection(doc, direction));
  }
  if (directionCursor > 0) xmlMeasure.appendChild(buildBackup(doc, directionCursor));

  const measureDuration = maxMeasureDuration(coreDocument, partIndex, measureRef.measureNumber);
  let firstSequence = true;

  partNode.staves.forEach((staff) => {
    const measure = staff.measures.find((entry) => entry.measureNumber === measureRef.measureNumber);
    if (!measure) return;
    const voices = [...measure.voices].sort((a, b) => a.voiceId - b.voiceId);
    // A clef inside the bar stands before a note of the staff that begins there, in the first voice that has one.
    const clefsInside = (measure.clefChanges ?? []).map((change) => ({
      change,
      position: Math.round((change.timestampNum / Math.max(change.timestampDen, 1)) * measureDivisions * 4),
    }));
    const writeClef = (entry: typeof clefsInside[number]) => {
      clefsInside.splice(clefsInside.indexOf(entry), 1);
      const attributes = doc.createElement('attributes');
      attributes.appendChild(buildClef(doc, entry.change));
      xmlMeasure.appendChild(attributes);
    };
    voices.forEach((ownVoice) => {
      const lane = acrossStaves.get(`${partNode.id}:${measureRef.measureNumber}:${ownVoice.voiceId}`);
      // One line on two staves is one voice in the file; it is written with the first of them.
      if (lane && lane[0]!.staff !== staff && lane.some((entry) => entry.staff === staff)) return;
      const voice = lane?.[0]!.staff === staff ? mergedLane(lane) : ownVoice;
      // A voice that writes no event must leave nothing behind: its <backup> would stand alone at
      // the end of the measure and disappear on the next import (F14).
      const sequenceStart = xmlMeasure.lastChild;
      if (!firstSequence && measureDuration > 0) {
        xmlMeasure.appendChild(buildBackup(doc, measureDuration));
      }

      let cursor = 0;
      const eventGroups = new Map(groupEventsByTimestamp(voice));
      const timestamps = [...eventGroups.keys()].sort((a, b) => a - b);
      for (const timestamp of timestamps) {
        const events = eventGroups.get(timestamp) ?? [];
        if (timestamp > cursor) {
          xmlMeasure.appendChild(buildForward(doc, timestamp - cursor));
          cursor = timestamp;
        }
        const clefHere = clefsInside.find((entry) => entry.position === timestamp);
        if (clefHere) writeClef(clefHere);

        // A MusicXML grace note belongs to the note after it, so graces precede the main note
        // and its chord tones at the same onset (stable, keeping the grace order).
        const atOnset = getRenderableEventsAtTimestamp(events);
        const renderableEvents = [
          ...atOnset.filter((event) => isGraceEvent(coreDocument, event.id)),
          ...atOnset.filter((event) => !isGraceEvent(coreDocument, event.id)),
        ];
        renderableEvents.forEach((event, index) => {
          xmlMeasure.appendChild(buildEventElement(
            doc,
            coreDocument,
            event,
            tieStopEventPlacements,
            shouldWriteChordMarker(renderableEvents, index, coreDocument),
            // The mark holds as long as the rest fills its bar.
            event.kind === 'rest' && event.timestampNum === 0 && event.durationDivisions === measureDuration ? event.measureRest : undefined,
            () => clefInForce(partNode.staves.find((entry) => entry.staffIndex === event.staffIndex) ?? staff, measureRef.measureNumber, event),
          ));
        });
        const rhythmicEvent = renderableEvents.find((event) => (
          !event.isChord && !isGraceEvent(coreDocument, event.id)
        ));
        cursor += rhythmicEvent?.durationDivisions ?? 0;
      }

      let wroteEvent = false;
      for (let node = xmlMeasure.lastChild; node && node !== sequenceStart; node = node.previousSibling) {
        if (node.nodeType === 1 && (node as unknown as Element).tagName === 'note') { wroteEvent = true; break; }
      }
      if (!wroteEvent) {
        while (xmlMeasure.lastChild && xmlMeasure.lastChild !== sequenceStart) xmlMeasure.removeChild(xmlMeasure.lastChild);
        return;
      }

      if (voice !== ownVoice && cursor < measureDuration) xmlMeasure.appendChild(buildForward(doc, measureDuration - cursor));
      firstSequence = false;
    });
    // No note begins there any more: the clef keeps its place all the same.
    for (const entry of [...clefsInside]) {
      const end = firstSequence ? 0 : measureDuration;
      if (entry.position < end) xmlMeasure.appendChild(buildBackup(doc, end - entry.position));
      writeClef(entry);
      if (entry.position < end) xmlMeasure.appendChild(buildForward(doc, end - entry.position));
    }
  });

  const rightBarline = measureRef.rightBarline;
  if ((rightBarline && rightBarline !== 'regular') || measureRef.rightEnding) {
    const barline = doc.createElement('barline');
    barline.setAttribute('location', 'right');
    if (rightBarline && rightBarline !== 'regular') {
      const barStyle = doc.createElement('bar-style');
      barStyle.textContent = barStyleOf(rightBarline);
      barline.appendChild(barStyle);
    }
    if (measureRef.rightEnding) {
      const ending = doc.createElement('ending');
      ending.setAttribute('number', measureRef.rightEnding.number);
      ending.setAttribute('type', measureRef.rightEnding.type);
      if (measureRef.rightEnding.text) ending.textContent = measureRef.rightEnding.text;
      barline.appendChild(ending);
    }
    if (rightBarline === 'repeat-end') {
      const repeat = doc.createElement('repeat');
      repeat.setAttribute('direction', 'backward');
      // Other programs play a repeat twice unless the file says more: endings "1.2." and "3." make it three times, the text "x4" four.
      const { measures } = partNode.staves[0]!;
      const times = repeatCount(measures, measures.findIndex((entry) => entry.measureNumber === measureRef.measureNumber));
      if (times > 2) repeat.setAttribute('times', String(times));
      barline.appendChild(repeat);
    }
    if (rightBarline === 'repeat-start') {
      const repeat = doc.createElement('repeat');
      repeat.setAttribute('direction', 'forward');
      barline.appendChild(repeat);
    }
    xmlMeasure.appendChild(barline);
  }
}

/**
 * The parsed document of the last export, with the XML it serialized to. An edit exports from the XML
 * of the edit before it, so the next whole export finds its source already parsed; parsing the whole
 * score again was a quarter of the cost of an edit in a large score. The document is mutated in place and
 * re-serialized, so the pair stays consistent. Any other source is parsed as before.
 */
let lastExport: { xml: string; doc: XmlDocument } | null = null;

/** What was exported before, so that the next export from it writes only the bars that changed. Undo goes back to an older one. */
interface KnownExport { xml: string; snapshot: ExportSnapshot; bars: FileBars }
const KNOWN_EXPORTS = 6;
let knownExports: KnownExport[] = [];

/**
 * Run `work` with exports that parse their source afresh and write every bar, then put back what was
 * kept. For checks that compare the short way with an independent export without disturbing it.
 */
export function withFreshMusicXmlExport<T>(work: () => T): T {
  const kept = { lastExport, knownExports };
  lastExport = null;
  knownExports = [];
  try {
    return work();
  } finally {
    ({ lastExport, knownExports } = kept);
  }
}

function remember(entry: KnownExport) {
  knownExports = [entry, ...knownExports.filter((known) => known.xml !== entry.xml)].slice(0, KNOWN_EXPORTS);
}

/** The file with only the changed bars written anew, or null when it has to be written as a whole. */
function exportChangedBars(sourceXml: string, coreDocument: ScoreDocumentModel, snapshot: ExportSnapshot, tieStops: TieStopPlacements[]): string | null {
  const known = knownExports.find((entry) => entry.xml === sourceXml);
  const changed = known && changedBars(known.snapshot, snapshot);
  if (!known || !changed) return null;
  if (changed.length === 0) {
    remember({ ...known, snapshot });
    return known.xml;
  }
  // A bar that is not where the file has it was inserted, moved or numbered anew.
  if (coreDocument.score.parts.some((part) => part.staves.some((staff) => staff.measures.some((bar) => bar.sourceMeasureNumber !== bar.measureNumber)))) return null;

  const acrossStaves = linkedLanes(coreDocument);
  const text = [...known.bars.text];
  const doc = lastExport?.xml === sourceXml ? lastExport.doc : null;
  const written: Array<{ part: number; bar: number; element: XmlEl }> = [];
  writtenBeamIndex = null;
  try {
    for (const { part, bar } of changed) {
      const partNode = coreDocument.score.parts[part]!;
      // Such a bar has <attributes> among its notes, which are not told from those at its start here.
      if (partNode.staves.some((staff) => staff.measures[bar]?.clefChanges?.length)) return null;
      const place = known.bars.places[part]?.[bar];
      if (place === undefined) return null;
      const parsed = new DOMParser().parseFromString(text[place]!, 'application/xml');
      const element = cloneMeasureWithoutContent(parsed.documentElement as XmlEl);
      const canonicalMeasures = findCanonicalMeasures(partNode);
      writeMeasureContent(parsed, coreDocument, part, canonicalMeasures, canonicalMeasures[bar]!, element, tieStops[part]!, acrossStaves);
      const barText = new XMLSerializer().serializeToString(element);
      // A name space is declared at the root of the file and would be declared again here.
      if (barText.includes(' xmlns')) return null;
      text[place] = barText;
      written.push({ part, bar, element });
    }
  } finally {
    writtenBeamIndex = null;
  }

  const xml = text.join('');
  if (doc) {
    const xmlParts = partsOf(doc);
    for (const { part, bar, element } of written) {
      const xmlPart = xmlParts[part]!;
      const old = directChildren(xmlPart, 'measure')[bar]!;
      xmlPart.replaceChild(doc.importNode(element, true), old);
      measureIndexByPart.delete(xmlPart);
    }
    lastExport = { xml, doc };
  }
  remember({ xml, snapshot, bars: { text, places: known.bars.places } });
  return xml;
}

/**
 * The export numbers the bars of the file as the document counts them. A document that goes on living
 * beside the exported file must name its bars by those numbers: the next export finds each bar of the
 * file by `sourceMeasureNumber`. Without this a file read with a pickup numbered 0, or a document with
 * an inserted or deleted bar, built every bar of the next export from a neighbouring bar (O5 in
 * docs/note-entry-mastery-ledger.md). Changes the document in place; call it on the document that is
 * stored with the exported XML.
 */
export function adoptExportedMeasureNumbers(coreDocument: ScoreDocumentModel) {
  for (const part of coreDocument.score.parts) {
    for (const staff of part.staves) {
      for (const measure of staff.measures) {
        if (measure.sourceMeasureNumber !== measure.measureNumber) measure.sourceMeasureNumber = measure.measureNumber;
      }
    }
  }
  return coreDocument;
}

type CoreBeam = ScoreDocumentModel['beams'][number];

/** Built once per export (reset in `exportCoreToMusicXml`): beams can change in place between exports. */
let writtenBeamIndex: { beams: CoreBeam[]; byEvent: Map<string, CoreBeam[]> } | null = null;

/**
 * The beams a note is written with. A note has one beam per level in MusicXML: where an edit left
 * two groups of one level over the same note, the larger group is written (the other would start
 * a second, never-ended beam on that note), and a group of one note is written only as a hook.
 * Otherwise a reopened file groups the notes differently from the file that was saved.
 */
function writtenBeamsForEvent(coreDocument: ScoreDocumentModel, eventId: string): CoreBeam[] {
  let byEvent = writtenBeamIndex?.beams === coreDocument.beams ? writtenBeamIndex.byEvent : null;
  if (!byEvent) {
    byEvent = new Map<string, CoreBeam[]>();
    const claimed = new Set<string>();
    const ordered = coreDocument.beams
      .map((beam, order) => ({ beam, order }))
      .filter(({ beam }) => beam.eventIds.length > 1 || Boolean(beam.hook))
      .sort((left, right) => right.beam.eventIds.length - left.beam.eventIds.length || left.order - right.order);
    for (const { beam } of ordered) {
      if (beam.eventIds.some((id) => claimed.has(`${beam.number}:${id}`))) continue;
      for (const id of beam.eventIds) {
        claimed.add(`${beam.number}:${id}`);
        byEvent.set(id, [...(byEvent.get(id) ?? []), beam]);
      }
    }
    for (const beams of byEvent.values()) beams.sort((left, right) => left.number - right.number);
    writtenBeamIndex = { beams: coreDocument.beams, byEvent };
  }
  return byEvent.get(eventId) ?? [];
}

/**
 * The grid a reader applies to a bar's durations is the last <divisions> it has read. Durations
 * are written on the core document's effective divisions of each bar, so the written
 * <divisions> must agree with that grid in every bar: a value kept from the preserved source
 * file (a bar that no longer states divisions in the model, a bar moved by an insert or delete)
 * would make the file reopen with other note lengths. The same holds for a kept <time> that is
 * not the bar's effective meter. Runs after the bar content is written, over the final bar order.
 */
function reconcileWrittenTiming(doc: XmlDocument, coreDocument: ScoreDocumentModel) {
  const xmlParts = partsOf(doc);
  for (const partNode of coreDocument.score.parts) {
    const xmlPart = xmlParts.find((part) => part.getAttribute('id') === partNode.sourcePartId) as XmlEl | undefined;
    if (!xmlPart) continue;
    let readerDivisions: number | null = null;
    let readerTime: string | null = null;
    for (const measureRef of findCanonicalMeasures(partNode)) {
      const xmlMeasure = getMeasureForCoreMeasure(xmlPart, measureRef) as XmlEl | null;
      if (!xmlMeasure) continue;
      // The same staff and lookup the bar's durations were written with (updateMeasureContent).
      const timingStaff = partNode.staves.find((staff) => staff.measures.some((measure) => measure.id === measureRef.id)) ?? partNode.staves[0];
      const timing = timingStaff
        ? getEffectiveMeasureTimingFromStaff(timingStaff, { measureId: measureRef.id, measureNumber: measureRef.measureNumber })
        : null;
      const blocks: XmlEl[] = [];
      for (let i = 0; i < xmlMeasure.childNodes.length; i++) {
        const child = xmlMeasure.childNodes[i] as XmlEl;
        if (child.nodeType === 1 && child.tagName === 'attributes') blocks.push(child);
      }
      const ensureAttributes = () => {
        if (blocks[0]) return blocks[0];
        const created = doc.createElement('attributes');
        xmlMeasure.insertBefore(created, xmlMeasure.firstChild);
        blocks.unshift(created);
        return created;
      };

      const divisions = timing?.divisions;
      const declaredDivisions = blocks.flatMap((block) => {
        const found: XmlEl[] = [];
        for (let i = 0; i < block.childNodes.length; i++) {
          const child = block.childNodes[i] as XmlEl;
          if (child.nodeType === 1 && child.tagName === 'divisions') found.push(child);
        }
        return found;
      });
      if (divisions && divisions > 0) {
        // The model has no change of divisions inside a bar: one value, at the start of the bar.
        declaredDivisions.slice(1).forEach((stale) => stale.parentNode?.removeChild(stale));
        if (declaredDivisions[0]) {
          declaredDivisions[0].textContent = String(divisions);
        } else if (readerDivisions !== divisions) {
          getOrCreateAttributesChild(doc, ensureAttributes(), 'divisions').textContent = String(divisions);
        }
        readerDivisions = divisions;
      } else if (declaredDivisions[0]) {
        readerDivisions = Number(declaredDivisions.at(-1)!.textContent) || readerDivisions;
      }

      const time = timing?.timeSignature;
      if (time && time.beats > 0 && time.beatType > 0) {
        const groups = time.beatGroups;
        const beatsText = groups && groups.length > 1 && groups.every((group) => Number.isInteger(group) && group > 0)
          && groups.reduce((sum, group) => sum + group, 0) === time.beats
          ? groups.join('+')
          : String(time.beats);
        const wanted = `${time.beats}/${time.beatType}`;
        const declaredTime = blocks.map((block) => getDirectChild(block, 'time')).find((entry): entry is XmlEl => Boolean(entry)) ?? null;
        // A meter the score no longer changes to here is no sign any more.
        const signGone = declaredTime && readerTime === wanted && !partNode.staves.some((staff) => (
          staff.measures.find((entry) => entry.measureNumber === measureRef.measureNumber)?.attributes.some((entry) => entry.time)
        ));
        if (signGone) {
          const block = declaredTime.parentNode as XmlEl;
          block.removeChild(declaredTime);
          if (!Array.from(block.childNodes).some((child) => child.nodeType === 1)) xmlMeasure.removeChild(block);
        } else if (declaredTime) {
          const beats = (getDirectChild(declaredTime, 'beats')?.textContent ?? '')
            .split('+').reduce((sum, part) => sum + (Number(part) || 0), 0);
          const beatType = Number(getDirectChild(declaredTime, 'beat-type')?.textContent ?? '');
          if (`${beats}/${beatType}` !== wanted) {
            setOrCreateTextElement(doc, declaredTime, 'beats', beatsText);
            setOrCreateTextElement(doc, declaredTime, 'beat-type', String(time.beatType));
            writeTimeSymbol(declaredTime, time);
          }
        } else if (readerTime !== wanted) {
          const created = getOrCreateAttributesChild(doc, ensureAttributes(), 'time');
          setOrCreateTextElement(doc, created, 'beats', beatsText);
          setOrCreateTextElement(doc, created, 'beat-type', String(time.beatType));
          writeTimeSymbol(created, time);
        }
        readerTime = wanted;
      }
    }
  }
}

function writeTimeSymbol(time: XmlEl, { symbol }: { symbol?: string }) {
  if (symbol) time.setAttribute('symbol', symbol);
  else if (['common', 'cut'].includes(time.getAttribute('symbol') ?? '')) time.removeAttribute('symbol');
}

/** The signs that repeat bars (%), from where they begin to the first bar without them. */
function updateMeasureRepeats(doc: XmlDocument, coreDocument: ScoreDocumentModel) {
  for (const sign of Array.from(doc.getElementsByTagName('measure-repeat'))) {
    const style = sign.parentNode;
    style?.parentNode?.removeChild(style);
  }
  for (const part of coreDocument.score.parts) {
    const marks = part.staves.map((staff) => ({ staff, marks: measureRepeatMarks(staff) })).filter((entry) => entry.marks.size > 0);
    if (marks.length === 0) continue;
    const partNode = partsOf(doc).find((entry) => entry.getAttribute('id') === part.sourcePartId) as XmlEl | undefined;
    if (!partNode) continue;
    const bars = directChildren(partNode, 'measure');
    for (const { staff, marks: signs } of marks) {
      staff.measures.forEach((measure, index) => {
        const mark = signs.get(measure);
        if (!mark || !bars[index]) return;
        const style = doc.createElement('measure-style');
        if (part.staves.length > 1) style.setAttribute('number', String(staff.staffIndex));
        const sign = doc.createElement('measure-repeat');
        sign.setAttribute('type', mark.type);
        if (mark.type === 'start') {
          if (mark.count > 1) sign.setAttribute('slashes', String(mark.count));
          sign.textContent = String(mark.count);
        }
        style.appendChild(sign);
        insertAttributesChildInOrder(getOrCreateDirectChild(doc, bars[index]!, 'attributes'), style);
      });
    }
  }
}

export function exportCoreToMusicXml(sourceXml: string, coreDocument: ScoreDocumentModel) {
  const tieStops = tieStopsByPart(coreDocument);
  const snapshot = snapshotForExport(coreDocument, tieStops);
  const short = snapshot && exportChangedBars(sourceXml, coreDocument, snapshot, tieStops);
  if (short) return short;

  const cached = lastExport && lastExport.xml === sourceXml ? lastExport.doc : null;
  lastExport = null;
  const doc = cached ?? new DOMParser().parseFromString(sourceXml, 'application/xml');
  syncParts(doc, coreDocument);
  syncPartMeasures(doc, coreDocument);
  updateMetadata(doc, coreDocument);
  if (coreDocument.accidentalPolicy) writeMiscellaneousField(doc, 'nex-note:accidental-policy', coreDocument.accidentalPolicy);
  const layouts = coreDocument.partLayouts && Object.keys(coreDocument.partLayouts).length > 0 ? JSON.stringify(coreDocument.partLayouts) : null;
  writeMiscellaneousField(doc, 'nex-note:part-layouts', layouts);

  updatePageSetup(doc, coreDocument);
  updateConcertScore(doc, coreDocument);
  updatePartList(doc, coreDocument);
  updateTranspose(doc, coreDocument);
  updateTabTunings(doc, coreDocument);
  updateCapo(doc, coreDocument);
  updateAttributes(doc, coreDocument);
  updateMeasureRepeats(doc, coreDocument);
  updateStaveCount(doc, coreDocument);
  writtenBeamIndex = null;
  updateMeasureContent(doc, coreDocument, tieStops);
  writtenBeamIndex = null;
  reconcileWrittenTiming(doc, coreDocument);
  // <swing> came with version 4.0.
  const root = doc.documentElement;
  if (coreDocument.swingRatio != null && Number.parseFloat(root?.getAttribute('version') || '1.0') < 4) root?.setAttribute('version', '4.0');
  const xml = serialize(doc);
  lastExport = { xml, doc };
  const bars = snapshot && cutAtBars(xml);
  const sameBars = bars && bars.places.length === snapshot.frames.length && bars.places.every((places, part) => places.length === snapshot.frames[part]!.length);
  if (sameBars) remember({ xml, snapshot, bars });
  return xml;
}
