import { isVoiceProgram, namedSoundId } from '@/lib/midi-instruments';
import { drumKeyFromInstrumentName } from '@/src/score-core/drums';
import { barlineKind } from '@/src/score-core/barlines';
import { readPageSetup } from '../page-defaults';
import { readPartLayout, type PartLayout } from '@/src/layout/part-layout';
import { readPartGroups } from '../part-groups';
import { DOMParser, XMLSerializer, type Document as XmlDocument } from '@xmldom/xmldom';
import { describeDuration, isRepresentableDuration } from '@/src/score-core/duration-utils';
import type {
  ArpeggioMark,
  BeamGroup,
  ChordGroup,
  DirectionNode,
  GlissandoLine,
  GraceNoteLink,
  GuitarTechniqueKind,
  LayoutHint,
  LyricLine,
  ClefState,
  MeasureAttributes,
  MeasureNode,
  PartNode,
  ScoreDocumentModel,
  SlurSpan,
  StaffNode,
  TimedEvent,
  TimeSymbol,
  TremoloSpan,
  TupletSpan,
  VoiceNode,
} from '@/src/score-core/model/types';
import { addDefaultBeams } from '@/src/score-core/beaming';
import { clefInForce } from '@/src/score-core/clefs';
import { restPlaceOf } from '@/src/score-input/staff-pitch';
import { describeDirection } from '@/src/score-core/model/direction-source';
import { spreadMeasureRepeats } from '@/src/score-core/measure-repeat';
import { timeSymbol } from '@/src/score-core/measure-timing';
import { chordSuffixText, type ChordDegree } from '../chord-symbol';
import { musicXmlToWrittenAccidental } from '@/src/shared/music/accidentals';

type XmlElement = ReturnType<XmlDocument['createElement']>;

interface SemanticCollectors {
  /** Which event a `<note>` became. */
  noteEvents: Map<XmlElement, string>;
  slurs: SlurSpan[];
  /** Slurs that have started and not stopped yet, per part: a slur may cross a barline. */
  openSlursByPart: Map<string, Map<string, SlurSpan>>;
  beams: BeamGroup[];
  tuplets: TupletSpan[];
  chordGroups: ChordGroup[];
  graceNotes: GraceNoteLink[];
  lyricLines: LyricLine[];
  layoutHints: LayoutHint[];
  tremolos: TremoloSpan[];
  glissandos: GlissandoLine[];
  arpeggios: ArpeggioMark[];
  fermataEventIds: Set<string>;
}

function makeId(...parts: Array<string | number>) {
  return parts.join(':');
}

function parseIntSafe(value: string | null | undefined, fallback = 0) {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function normalizePlacement(value: string | null | undefined): 'above' | 'below' | undefined {
  if (value === 'above' || value === 'over') return 'above';
  if (value === 'below' || value === 'under') return 'below';
  return undefined;
}

function normalizeFermataPlacement(element: XmlElement | undefined): 'above' | 'below' | undefined {
  if (!element) return undefined;
  const explicit = normalizePlacement(element.getAttribute('placement') ?? element.getAttribute('orientation'));
  if (explicit) return explicit;
  const type = element.getAttribute('type');
  if (type === 'upright') return 'above';
  if (type === 'inverted') return 'below';
  return undefined;
}

function readArticulationElements(note: XmlElement) {
  const articulations: string[] = [];
  const placements: Record<string, 'above' | 'below'> = {};

  for (const container of Array.from(note.getElementsByTagName('articulations'))) {
    for (const child of Array.from(container.childNodes)) {
      if (child.nodeType !== 1) continue;
      const element = child as XmlElement;
      articulations.push(element.tagName);
      const placement = normalizePlacement(
        element.getAttribute('placement')
          ?? element.getAttribute('orientation')
          ?? element.getAttribute('direction'),
      );
      if (placement) placements[element.tagName] = placement;
    }
  }

  return {
    articulations,
    placements: Object.keys(placements).length > 0 ? placements : undefined,
  };
}

function serializeElement(element: XmlElement) {
  return new XMLSerializer().serializeToString(element);
}

const METADATA_PLACEHOLDER_TEXT = new Set(['title', 'subtitle', 'work number', 'composer', 'arranger']);

function readConcreteMetadataText(value: string | null | undefined) {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  return METADATA_PLACEHOLDER_TEXT.has(trimmed.toLowerCase()) ? undefined : trimmed;
}

function readHarmonySuffix(harmony: XmlElement) {
  const kind = directChildrenByTag(harmony, 'kind')[0];
  const degrees = directChildrenByTag(harmony, 'degree').map((degree): ChordDegree => {
    const type = degree.getElementsByTagName('degree-type')[0]?.textContent?.trim();
    return {
      value: degree.getElementsByTagName('degree-value')[0]?.textContent?.trim() ?? '',
      alter: parseIntSafe(degree.getElementsByTagName('degree-alter')[0]?.textContent, 0),
      type: type === 'alter' || type === 'subtract' ? type : 'add',
    };
  });
  return chordSuffixText((kind?.textContent ?? '').trim() || 'major', kind?.getAttribute('text') ?? null, degrees, kind?.getAttribute('parentheses-degrees') === 'yes');
}

/** MuseScore writes a tempo inside a piece as text, with the note from its music font (SMuFL metronome notes). */
const METRONOME_GLYPHS: Record<string, string> = {
  '\ueca2': 'whole', '\ueca3': 'half', '\ueca4': 'half', '\ueca5': 'quarter', '\ueca6': 'quarter', '\ueca7': 'eighth', '\ueca8': 'eighth',
  '\ueca9': '16th', '\uecaa': '16th', '\uecab': '32nd', '\uecac': '32nd',
};

/** MuseScore writes the signs of jumps as text from its music font too (SMuFL segno, coda and their variants). */
const SEGNO_GLYPH = /^[\ue047\ue04a\ue04b]$/;
const CODA_GLYPH = /[\ue048\ue049]/;

/** A direction whose words are a segno or coda sign becomes that sign; "D.S. al" with the sign becomes "D.S. al Coda". */
function readJumpSigns(direction: XmlElement) {
  const types = directChildrenByTag(direction, 'direction-type');
  const words = types.flatMap((type) => directChildrenByTag(type, 'words'));
  if (!words.length || types.some((type) => directChildrenByTag(type, 'words').length !== Array.from(type.childNodes).filter((node) => node.nodeType === 1).length)) return;
  const text = words.map((word) => word.textContent ?? '').join('').trim();
  const sign = SEGNO_GLYPH.test(text) ? 'segno' : text.length === 1 && CODA_GLYPH.test(text) ? 'coda' : null;
  if (!sign && !CODA_GLYPH.test(text)) return;
  const [first, ...rest] = words;
  rest.forEach((word) => word.parentNode!.removeChild(word));
  types.filter((type) => !firstElementChild(type)).forEach((type) => direction.removeChild(type));
  if (sign) first!.parentNode!.replaceChild(direction.ownerDocument!.createElement(sign), first!);
  else first!.textContent = text.replace(/\s*[\ue048\ue049]\s*/, ' Coda ').trim();
}

function readTempoText(direction: XmlElement) {
  if (direction.getElementsByTagName('metronome').length > 0) return null;
  const match = Array.from(direction.getElementsByTagName('words')).map((words) => words.textContent ?? '').join('')
    .match(/^([^\ueca0-\uecb7]*)([\ueca2-\uecac])\s*(\uecb7*)\s*=\s*(\d+(?:[.,]\d+)?)\s*$/);
  if (!match) return null;
  return { text: match[1]!.trim(), beatUnit: METRONOME_GLYPHS[match[2]!]!, dots: match[3]!.length, value: match[4]!.replace(',', '.') };
}

/** The element as it stands in the file, without its position: that belongs to the document. */
function directionSource(element: XmlElement, direction: DirectionNode): DirectionNode {
  const copy = element.cloneNode(true) as XmlElement;
  directChildrenByTag(copy, 'offset').forEach((offset) => copy.removeChild(offset));
  return { ...direction, source: { xml: serializeElement(copy), says: describeDirection(direction) } };
}

const GUITAR_TECHNICAL_TAGS = new Set([
  'tap',
  'string',
  'fret',
  'hammer-on',
  'pull-off',
  'bend',
  'harmonic',
  'mute',
  'up-bow',
  'down-bow',
  'other-technical',
]);

function modeledOtherTechnicalText(element: XmlElement) {
  const text = (element.textContent ?? '').trim().toLowerCase();
  return text.includes('p.m')
    || text.includes('palm')
    || text.includes('let ring')
    || text.includes('vib');
}

/** `#RRGGBB` of a coloured note, or of its head; other programs write black out, and an alpha before or behind. */
function noteColor(note: XmlElement) {
  const written = note.getAttribute('color') || note.getElementsByTagName('notehead')[0]?.getAttribute('color') || '';
  const digits = /^#(?:[0-9a-f]{2})?([0-9a-f]{6})$/i.exec(written.trim())?.[1]?.toUpperCase();
  return digits && digits !== '000000' ? `#${digits}` : undefined;
}

/** Semitones, and the quarter tone on top of them. */
function readAlter(text: string | null | undefined) {
  const value = Number.parseFloat(text ?? '');
  if (!Number.isFinite(value)) return { alter: 0 };
  const alter = Math.trunc(value);
  return Math.abs(value - alter) === 0.5 ? { alter, quarter: value - alter } : { alter: parseIntSafe(text, 0) };
}

function collectPreservedNoteXml(note: XmlElement, options?: { omitSlashNotehead?: boolean; omitStem?: string; omitAccidental?: boolean; omitGuitarTechnical?: boolean; omitGuitarSlide?: boolean; omitGuitarVibrato?: boolean }) {
  const beforePitch: string[] = [];
  const afterDuration: string[] = [];
  const afterType: string[] = [];
  const notationChildren: string[] = [];
  const attributes = Object.fromEntries(['dynamics', 'end-dynamics', 'attack', 'release'].flatMap((name) => {
    const value = note.getAttribute(name);
    return value && !(name === 'dynamics' && Number(value) === 0) ? [[name, value]] : [];
  }));
  const marks = Object.fromEntries(['fermata', 'strong-accent'].flatMap((tag) => {
    const mark = note.getElementsByTagName(tag)[0];
    return mark && (mark.getAttribute('type') || (mark.textContent?.trim() || 'normal') !== 'normal') ? [[tag, serializeElement(mark)]] : [];
  }));

  for (let i = 0; i < note.childNodes.length; i += 1) {
    const child = note.childNodes[i];
    if (child.nodeType !== 1) continue;
    const element = child as XmlElement;
    if (element.tagName === 'cue') {
      beforePitch.push(serializeElement(element));
      continue;
    }
    if (element.tagName === 'instrument') {
      afterDuration.push(serializeElement(element));
      continue;
    }
    if (element.tagName === 'notehead' && options?.omitSlashNotehead && (element.textContent ?? '').trim() === 'slash') {
      continue;
    }
    if (element.tagName === 'stem' && options?.omitStem && (element.textContent ?? '').trim() === options.omitStem) {
      continue;
    }
    if (element.tagName === 'accidental') {
      if (!options?.omitAccidental) afterType.push(serializeElement(element));
      continue;
    }
    if (element.tagName === 'notehead' || element.tagName === 'stem') {
      afterType.push(serializeElement(element));
      continue;
    }
    if (element.tagName !== 'notations') continue;

    for (let notationIndex = 0; notationIndex < element.childNodes.length; notationIndex += 1) {
      const notationChild = element.childNodes[notationIndex];
      if (notationChild.nodeType !== 1) continue;
      const notationElement = notationChild as XmlElement;
      if (notationElement.tagName === 'tied' && notationElement.getAttribute('type') === 'let-ring') {
        notationChildren.push(serializeElement(notationElement));
        continue;
      }
      if (['articulations', 'tied', 'slur', 'tuplet', 'fermata', 'tremolo', 'glissando', 'arpeggiate'].includes(notationElement.tagName)) continue;
      if (notationElement.tagName === 'slide' && options?.omitGuitarSlide) continue;
      // The tremolo is part of the model, and so is the vibrato of a guitar.
      if (notationElement.tagName === 'ornaments' && (options?.omitGuitarVibrato || notationElement.getElementsByTagName('tremolo').length > 0)) {
        const ownerDocument = note.ownerDocument ?? notationElement.ownerDocument;
        if (!ownerDocument) continue;
        const ornaments = ownerDocument.createElement('ornaments') as XmlElement;
        for (let childIndex = 0; childIndex < notationElement.childNodes.length; childIndex += 1) {
          const ornamentChild = notationElement.childNodes[childIndex];
          if (ornamentChild.nodeType !== 1) continue;
          const childElement = ornamentChild as XmlElement;
          if (childElement.tagName === 'tremolo' || (childElement.tagName === 'wavy-line' && options?.omitGuitarVibrato)) continue;
          ornaments.appendChild(childElement.cloneNode(true));
        }
        if (ornaments.childNodes.length > 0) notationChildren.push(serializeElement(ornaments));
        continue;
      }
      if (notationElement.tagName === 'technical' && options?.omitGuitarTechnical) {
        const ownerDocument = note.ownerDocument ?? notationElement.ownerDocument;
        if (!ownerDocument) continue;
        const technical = ownerDocument.createElement('technical') as XmlElement;
        for (let childIndex = 0; childIndex < notationElement.childNodes.length; childIndex += 1) {
          const technicalChild = notationElement.childNodes[childIndex];
          if (technicalChild.nodeType !== 1) continue;
          const childElement = technicalChild as XmlElement;
          if (childElement.tagName === 'other-technical') {
            if (modeledOtherTechnicalText(childElement)) continue;
            technical.appendChild(childElement.cloneNode(true));
            continue;
          }
          if (GUITAR_TECHNICAL_TAGS.has(childElement.tagName)) continue;
          technical.appendChild(childElement.cloneNode(true));
        }
        if (technical.childNodes.length > 0) notationChildren.push(serializeElement(technical));
        continue;
      }
      notationChildren.push(serializeElement(notationElement));
    }
  }

  const kept = { ...(Object.keys(attributes).length ? { attributes } : {}), ...(Object.keys(marks).length ? { marks } : {}) };
  if (beforePitch.length === 0 && afterDuration.length === 0 && afterType.length === 0 && notationChildren.length === 0 && !Object.keys(kept).length) return undefined;
  return { beforePitch, ...(afterDuration.length > 0 ? { afterDuration } : {}), afterType, notationChildren, ...kept };
}

function readGuitarTechnical(note: XmlElement): { string: 1 | 2 | 3 | 4 | 5 | 6; fret: number; tuning?: string; techniques?: GuitarTechniqueKind[] } | undefined {
  const technical = note.getElementsByTagName('technical')[0];
  const stringValue = technical ? parseIntSafe(technical.getElementsByTagName('string')[0]?.textContent, 0) : 0;
  const fretValue = technical ? parseIntSafe(technical.getElementsByTagName('fret')[0]?.textContent, -1) : -1;
  const techniques = new Set<GuitarTechniqueKind>();
  if (technical) {
    for (const hammerOn of Array.from(technical.getElementsByTagName('hammer-on'))) {
      techniques.add(hammerOn.getAttribute('type') === 'stop' ? 'hammer-on-stop' : 'hammer-on');
    }
    for (const pullOff of Array.from(technical.getElementsByTagName('pull-off'))) {
      techniques.add(pullOff.getAttribute('type') === 'stop' ? 'pull-off-stop' : 'pull-off');
    }
    if (technical.getElementsByTagName('bend').length > 0) techniques.add('bend');
    if (technical.getElementsByTagName('tap').length > 0) techniques.add('tap');
    if (technical.getElementsByTagName('harmonic').length > 0) techniques.add('harmonic');
    if (technical.getElementsByTagName('mute').length > 0) techniques.add('dead-note');
    if (technical.getElementsByTagName('up-bow').length > 0) techniques.add('pick-up');
    if (technical.getElementsByTagName('down-bow').length > 0) techniques.add('pick-down');
    for (const other of Array.from(technical.getElementsByTagName('other-technical'))) {
      const text = (other.textContent ?? '').trim().toLowerCase();
      if (text.includes('p.m') || text.includes('palm')) techniques.add('palm-mute');
      if (text.includes('let ring')) techniques.add('let-ring');
      if (text.includes('vib')) techniques.add('vibrato');
      if (text.includes('gp:bend-')) techniques.add('bend');
      if (text.includes('gp:slide-')) techniques.add('slide');
      if (text.includes('gp:harmonic-')) techniques.add('harmonic');
      if (text.includes('gp:dead-note')) techniques.add('dead-note');
    }
  }
  // The end of a slide belongs to the note before; it is not the start of another.
  if (Array.from(note.getElementsByTagName('slide')).some((slide) => slide.getAttribute('type') !== 'stop')) techniques.add('slide');
  if (note.getElementsByTagName('wavy-line').length > 0) techniques.add('vibrato');
  // Guitar data needs a real string and fret. Without them the techniques stay in the preserved
  // notation XML: a violin trill line (<wavy-line>) or a hammer-on mark in standard notation must
  // not become string 1, fret 0.
  if (stringValue < 1 || stringValue > 6 || fretValue < 0) return undefined;
  const harmonic = technical?.getElementsByTagName('harmonic')[0];
  const saysMore = harmonic && (harmonic.attributes.length > 0 || Array.from(harmonic.getElementsByTagName('*')).some((child) => child.tagName !== 'natural'));
  const bendAlter = Number.parseFloat(technical?.getElementsByTagName('bend-alter')[0]?.textContent ?? '');
  return {
    string: stringValue as 1 | 2 | 3 | 4 | 5 | 6,
    fret: Math.max(0, Math.min(24, fretValue)),
    techniques: [...techniques],
    ...(Number.isFinite(bendAlter) && bendAlter !== 1 && techniques.has('bend') ? { bendAlter } : {}),
    ...(saysMore ? { harmonic: serializeElement(harmonic) } : {}),
  };
}

function fractionFromOffset(offset: number, divisions: number) {
  const denominator = Math.max(divisions * 4, 1);
  return { timestampNum: offset, timestampDen: denominator };
}

function expectedMeasureDuration(beats: number, beatType: number, divisions: number) {
  return Math.round((beats * 4 * divisions) / beatType);
}

function directChildrenByTag(parent: XmlElement, tagName: string): XmlElement[] {
  const result: XmlElement[] = [];
  for (let i = 0; i < parent.childNodes.length; i++) {
    const child = parent.childNodes[i];
    if (child.nodeType === 1 && (child as XmlElement).tagName === tagName) {
      result.push(child as XmlElement);
    }
  }
  return result;
}

function parseTimeSignatureElement(time: XmlElement | null | undefined): {
  beats: number;
  beatType: number;
  beatGroups?: number[];
  symbol?: TimeSymbol;
} | null {
  if (!time) return null;
  const beatsText = directChildrenByTag(time, 'beats')[0]?.textContent?.trim() ?? '';
  const beatType = parseIntSafe(directChildrenByTag(time, 'beat-type')[0]?.textContent, 0);
  const beatGroups = beatsText
    .split('+')
    .map((value) => parseIntSafe(value, 0));
  const beats = beatGroups.reduce((sum, value) => sum + value, 0);
  return {
    beats,
    beatType,
    ...(beatGroups.length > 1 ? { beatGroups } : {}),
    ...timeSymbol(time.getAttribute('symbol'), beats, beatType),
  };
}

function isUsableTimeSignature(time: NonNullable<ReturnType<typeof parseTimeSignatureElement>>) {
  if (time.beats <= 0 || time.beatType <= 0) return false;
  if (!time.beatGroups) return true;
  return time.beatGroups.length > 1
    && time.beatGroups.every((group) => Number.isInteger(group) && group > 0)
    && time.beatGroups.reduce((sum, group) => sum + group, 0) === time.beats;
}

function firstElementChild(parent?: XmlElement | null): XmlElement | null {
  if (!parent) return null;
  for (let i = 0; i < parent.childNodes.length; i++) {
    const child = parent.childNodes[i];
    if (child.nodeType === 1) return child as XmlElement;
  }
  return null;
}

function readMetadata(doc: XmlDocument) {
  const title = readConcreteMetadataText(doc.getElementsByTagName('movement-title')[0]?.textContent)
    ?? readConcreteMetadataText(doc.getElementsByTagName('work-title')[0]?.textContent)
    ?? readConcreteMetadataText(doc.getElementsByTagName('credit-words')[0]?.textContent);
  const subtitle = readConcreteMetadataText(doc.getElementsByTagName('work-number')[0]?.textContent)
    ?? readConcreteMetadataText(doc.getElementsByTagName('credit-words')[1]?.textContent);

  let arranger: string | undefined;
  let composer: string | undefined;
  let lyricist: string | undefined;
  const creators = Array.from(doc.getElementsByTagName('creator'));
  for (const creator of creators) {
    const type = creator.getAttribute('type');
    if (type === 'arranger' && !arranger) arranger = readConcreteMetadataText(creator.textContent);
    if (type === 'lyricist' && !lyricist) lyricist = readConcreteMetadataText(creator.textContent);
    if (type === 'composer' && !composer) composer = readConcreteMetadataText(creator.textContent);
  }

  const copyright = doc.getElementsByTagName('rights')[0]?.textContent?.trim() || undefined;
  return { title, subtitle, arranger, composer, lyricist, copyright };
}

/** What a bar says at its start, and the clefs that begin inside it (`positions` in divisions). */
function buildMeasureAttributes(measure: XmlElement, measureNumber: number): { attributes: MeasureAttributes[]; inside: Array<ClefState & { position: number }> } {
  const positions = measureChildCursorPositions(measure);
  const inside: Array<ClefState & { position: number }> = [];
  const attributes = directChildrenByTag(measure, 'attributes').map((attributesEl, index) => {
    const position = positions.get(attributesEl) ?? 0;
    const keyFifths = parseIntSafe(attributesEl.getElementsByTagName('fifths')[0]?.textContent, 0);
    const parsedTime = parseTimeSignatureElement(directChildrenByTag(attributesEl, 'time')[0]);
    const hasKey = attributesEl.getElementsByTagName('key').length > 0;
    const mode = attributesEl.getElementsByTagName('mode')[0]?.textContent?.trim();
    const clefs = Array.from(attributesEl.getElementsByTagName('clef')).map((clef, clefIndex) => {
      const octaveChange = parseIntSafe(clef.getElementsByTagName('clef-octave-change')[0]?.textContent, 0);
      return {
        staffIndex: parseIntSafe(clef.getAttribute('number'), clefIndex + 1),
        sign: clef.getElementsByTagName('sign')[0]?.textContent ?? undefined,
        line: parseIntSafe(clef.getElementsByTagName('line')[0]?.textContent, 0) || undefined,
        ...(octaveChange !== 0 ? { octaveChange } : {}),
      };
    });
    if (position > 0) inside.push(...clefs.map((clef) => ({ ...clef, position })));

    return {
      id: makeId('attr', measureNumber, index),
      divisions: parseIntSafe(attributesEl.getElementsByTagName('divisions')[0]?.textContent, 0) || undefined,
      keyFifths: hasKey ? keyFifths : undefined,
      ...(hasKey && mode ? { keyMode: mode } : {}),
      time: parsedTime ?? undefined,
      clefs: position > 0 ? [] : clefs,
    };
  });
  return { attributes, inside };
}

/** The height a file gives a rest, as the note that would stand there. Its place needs the clef, see `readRestPlaces`. */
function restHeight(note: XmlElement) {
  const rest = note.getElementsByTagName('rest')[0];
  const step = rest?.getElementsByTagName('display-step')[0]?.textContent?.trim().toUpperCase();
  const octave = Number.parseInt(rest?.getElementsByTagName('display-octave')[0]?.textContent ?? '', 10);
  return step && /^[A-G]$/.test(step) && Number.isFinite(octave) ? { place: octave * 7 + 'CDEFGAB'.indexOf(step) } : {};
}

/** From heights to places on the staff, once all clefs are known. */
function readRestPlaces(staff: StaffNode) {
  for (const measure of staff.measures) for (const voice of measure.voices) for (const event of voice.events) {
    if (event.kind !== 'rest' || event.place == null) continue;
    event.place = restPlaceOf(clefInForce(staff, measure.measureNumber, event), 'C', 0) + event.place;
  }
}

/** A clef written after the last note of a bar is the clef of the next bar. */
function carryClefsOverBarlines(measures: MeasureNode[], staffIndex: number) {
  measures.forEach((measure, index) => {
    const end = Math.max(0, ...measure.voices.flatMap((voice) => voice.events.map((event) => event.timestampNum + (event.isChord ? 0 : event.durationDivisions))));
    const last = measure.clefChanges?.filter((change) => change.timestampNum >= end).at(-1);
    if (!last) return;
    measure.clefChanges = measure.clefChanges!.filter((change) => change.timestampNum < end);
    if (measure.clefChanges.length === 0) delete measure.clefChanges;
    const next = measures[index + 1];
    if (!next || next.attributes.some((attribute) => attribute.clefs.some((clef) => clef.staffIndex === staffIndex))) return;
    const { timestampNum: _num, timestampDen: _den, ...clef } = last;
    if (next.attributes[0]) next.attributes[0].clefs.push(clef);
    else next.attributes.push({ id: makeId('attr', next.measureNumber, 0), clefs: [clef] });
  });
}

function clampSwingRatio(value: number) {
  if (!Number.isFinite(value)) return undefined;
  return Math.max(0.01, Math.min(0.99, value));
}

function readSwingFromSound(sound: XmlElement): Pick<ScoreDocumentModel, 'swingRatio' | 'swingUnit'> | null {
  const swing = sound.getElementsByTagName('swing')[0] as XmlElement | undefined;
  if (!swing) return null;
  if (swing.getElementsByTagName('straight').length > 0) return { swingRatio: undefined, swingUnit: undefined };

  const first = parseIntSafe(swing.getElementsByTagName('first')[0]?.textContent, 0);
  const second = parseIntSafe(swing.getElementsByTagName('second')[0]?.textContent, 0);
  if (first <= 0 || second <= 0) return null;

  const rawSwingType = (swing.getElementsByTagName('swing-type')[0]?.textContent ?? 'eighth').trim();
  const swingUnit = rawSwingType === '16th' ? '16th' : 'eighth';
  return {
    swingRatio: clampSwingRatio(first / (first + second)),
    swingUnit,
  };
}

/** The swing of the score, taken out of the music: the document holds it once, and a word beside it stays a text. */
function takeSwingPlayback(doc: XmlDocument): Pick<ScoreDocumentModel, 'swingRatio' | 'swingUnit'> {
  let found: ReturnType<typeof readSwingFromSound> = null;
  for (const sound of Array.from(doc.getElementsByTagName('sound'))) {
    const swings = Array.from(sound.getElementsByTagName('swing'));
    if (!swings.length) continue;
    found ??= readSwingFromSound(sound as XmlElement);
    swings.forEach((swing) => swing.parentNode?.removeChild(swing));
    if (!sound.attributes.length && !sound.getElementsByTagName('*').length) sound.parentNode?.removeChild(sound);
  }
  return found ?? {};
}

/**
 * MusicXML positions a direction or harmony by the running cursor of the measure: notes advance it
 * (chord tones and grace notes do not), `<backup>` and `<forward>` move it. Returns that position in
 * divisions for every direction and harmony child.
 */
function measureChildCursorPositions(measure: XmlElement) {
  const positions = new Map<XmlElement, number>();
  let cursor = 0;
  for (let i = 0; i < measure.childNodes.length; i++) {
    const child = measure.childNodes[i];
    if (child.nodeType !== 1) continue;
    const element = child as XmlElement;
    const duration = () => parseIntSafe(element.getElementsByTagName('duration')[0]?.textContent, 0);
    if (element.tagName === 'backup') {
      cursor = Math.max(0, cursor - duration());
    } else if (element.tagName === 'forward') {
      cursor += duration();
    } else if (element.tagName === 'note') {
      const isChord = element.getElementsByTagName('chord').length > 0;
      const isGrace = element.getElementsByTagName('grace').length > 0;
      if (!isChord && !isGrace) cursor += duration();
    } else if (element.tagName === 'direction' || element.tagName === 'harmony' || element.tagName === 'attributes') {
      positions.set(element, cursor);
    }
  }
  return positions;
}

const FREE_DIRECTIONS = new Set(['words', 'metronome', 'dynamics', 'rehearsal', 'segno', 'coda']);

/**
 * Nex Note before 0.1 wrote the position of a direction twice: as the running cursor and as an equal
 * `<offset>`. Such a file has an offset on every text, tempo and dynamic, each equal to its cursor; other
 * programs write one only where it moves the direction.
 */
function offsetsRepeatTheCursor(doc: XmlDocument) {
  let seen = 0;
  for (const measure of Array.from(doc.getElementsByTagName('measure'))) {
    const directions = directChildrenByTag(measure, 'direction')
      .filter((direction) => FREE_DIRECTIONS.has(firstElementChild(direction.getElementsByTagName('direction-type')[0])?.tagName ?? ''));
    if (directions.length === 0) continue;
    const cursors = measureChildCursorPositions(measure);
    for (const direction of directions) {
      const offset = directChildrenByTag(direction, 'offset')[0];
      if (!offset || parseIntSafe(offset.textContent, 0) !== (cursors.get(direction) ?? 0)) return false;
      seen += 1;
    }
  }
  return seen > 0;
}

/**
 * Musical position of a direction or chord symbol: the measure cursor where it appears plus its
 * `<offset>`, as MuseScore writes and reads it. Null keeps the historical "measure start" meaning.
 */
function directionTimestamp(element: XmlElement, cursorPositions: Map<XmlElement, number>, divisions: number, ignoreOffset = false) {
  const offsetElement = directChildrenByTag(element, 'offset')[0];
  const offset = ignoreOffset ? 0 : parseIntSafe(offsetElement?.textContent, 0);
  const position = Math.max(0, (cursorPositions.get(element) ?? 0) + offset);
  if (position === 0) return offsetElement ? fractionFromOffset(0, divisions) : null;
  return fractionFromOffset(position, divisions);
}

function buildDirections(measure: XmlElement, measureNumber: number, divisions: number, offsetsRepeatCursor: boolean): DirectionNode[] {
  const cursorPositions = measureChildCursorPositions(measure);
  const directions = directChildrenByTag(measure, 'direction').map((direction, index): DirectionNode | null => {
    readJumpSigns(direction);
    const directionTypes = Array.from(direction.getElementsByTagName('direction-type'));
    // A tempo mark is a word and a metronome number in one direction ("Allegro ♩ = 120"). It is one
    // metronome direction that carries the word; read as its first part alone it lost the number.
    const tempoWords = directionTypes.length === 2
      && firstElementChild(directionTypes[0])?.tagName === 'words'
      && firstElementChild(directionTypes[1])?.tagName === 'metronome'
      ? (firstElementChild(directionTypes[0])?.textContent ?? '').trim()
      : '';
    const directionType = tempoWords ? directionTypes[1] : directionTypes[0];
    const firstChild = firstElementChild(directionType);
    const tempo = readTempoText(direction);
    const unseen = firstChild?.tagName === 'other-direction' && firstChild.getAttribute('print-object') === 'no';
    const kind = tempo ? 'metronome' : unseen ? 'direction' : firstChild?.tagName ?? 'direction';
    let value: string | undefined;
    let spanNumber: number | undefined;
    if (kind === 'dynamics') {
      const dynChild = firstElementChild(firstChild);
      value = dynChild?.tagName ?? undefined;
    } else if (tempo) {
      value = tempo.value;
    } else if (kind === 'metronome') {
      value = direction.getElementsByTagName('per-minute')[0]?.textContent
        ?? direction.getElementsByTagName('sound')[0]?.getAttribute('tempo')
        ?? undefined;
    } else if (kind === 'wedge') {
      // value carries the MusicXML wedge type: crescendo, diminuendo, or stop.
      value = firstChild?.getAttribute('type') ?? undefined;
      spanNumber = parseIntSafe(firstChild?.getAttribute('number'), 0) || undefined;
    } else if (kind === 'octave-shift') {
      // Encode as "type:size" so both attributes survive the round-trip.
      const shiftType = firstChild?.getAttribute('type') ?? 'down';
      const shiftSize = firstChild?.getAttribute('size') ?? '8';
      value = `${shiftType}:${shiftSize}`;
      spanNumber = parseIntSafe(firstChild?.getAttribute('number'), 0) || undefined;
    } else if (kind === 'pedal' || kind === 'dashes') {
      // value carries the MusicXML pedal type: start, stop, change, continue, ...
      value = firstChild?.getAttribute('type') ?? 'start';
      spanNumber = parseIntSafe(firstChild?.getAttribute('number'), 0) || undefined;
    } else if (!unseen) {
      value = firstChild?.textContent ?? undefined;
    }
    const staffIndex = parseIntSafe(direction.getElementsByTagName('staff')[0]?.textContent, 0) || undefined;
    const timestamp = directionTimestamp(direction, cursorPositions, divisions, offsetsRepeatCursor);
    const metronome = tempo || kind !== 'metronome' ? undefined : direction.getElementsByTagName('metronome')[0];
    const counted = metronome?.getElementsByTagName('per-minute').length ? directChildrenByTag(metronome, 'beat-unit')[0]?.textContent?.trim() : tempo?.beatUnit;
    const dots = metronome ? directChildrenByTag(metronome, 'beat-unit-dot').length : tempo?.dots ?? 0;
    const words = tempo?.text || tempoWords;
    const node: DirectionNode = {
      id: makeId('dir', measureNumber, index),
      kind,
      value,
      ...(words ? { text: words } : {}),
      ...(counted && (counted !== 'quarter' || dots) ? { beatUnit: counted, ...(dots ? { beatUnitDots: dots } : {}) } : {}),
      number: spanNumber,
      placement: direction.getAttribute('placement') ?? undefined,
      ...((kind === 'words' || kind === 'dashes') && /^(only|also)-top$/.test(direction.getAttribute('system') ?? '') ? { forSystem: true } : {}),
      measureNumber,
      staffIndex,
      timestampNum: timestamp?.timestampNum,
      timestampDen: timestamp?.timestampDen,
    };
    return tempo ? node : directionSource(direction, node);
  }).filter((direction): direction is DirectionNode => Boolean(direction));

  const harmonies = directChildrenByTag(measure, 'harmony').map((harmony, index) => {
    const pitchName = (step: string, alter: string) => {
      const letters: Record<string, string> = { '-2': 'bb', '-1': 'b', 1: '#', 2: '##' };
      return `${harmony.getElementsByTagName(step)[0]?.textContent?.trim() ?? ''}${letters[parseIntSafe(harmony.getElementsByTagName(alter)[0]?.textContent, 0)] ?? ''}`;
    };
    const bass = pitchName('bass-step', 'bass-alter');
    const staffIndex = parseIntSafe(directChildrenByTag(harmony, 'staff')[0]?.textContent, 0) || undefined;
    const timestamp = directionTimestamp(harmony, cursorPositions, divisions);
    const noChord = (harmony.getElementsByTagName('kind')[0]?.textContent ?? '').trim() === 'none';
    return directionSource(harmony, {
      id: makeId('harmony', measureNumber, index),
      kind: 'harmony',
      // MusicXML kind "none" is "no chord"; its root is only a placeholder.
      value: noChord
        ? (harmony.getElementsByTagName('kind')[0]?.getAttribute('text')?.trim() || 'N.C.')
        : `${pitchName('root-step', 'root-alter')}${readHarmonySuffix(harmony)}${bass ? `/${bass}` : ''}`,
      measureNumber,
      ...(staffIndex ? { staffIndex } : {}),
      ...(timestamp ? { timestampNum: timestamp.timestampNum, timestampDen: timestamp.timestampDen } : {}),
    });
  });

  return [...directions, ...harmonies];
}

/** The beams and tuplets a note belongs to. */
function collectGroups(
  note: XmlElement,
  eventId: string,
  measureNumber: number,
  staffIndex: number,
  voiceId: number,
  collectors: Pick<SemanticCollectors, 'beams' | 'tuplets'>,
  state: { beamGroups: Map<string, BeamGroup>; tupletGroups: Map<string, TupletSpan>; tupletsOfChord?: TupletSpan[] },
) {
  const notations = note.getElementsByTagName('notations')[0];
  for (const beamEl of Array.from(note.getElementsByTagName('beam'))) {
    const number = parseIntSafe(beamEl.getAttribute('number'), 1) || 1;
    const type = (beamEl.textContent ?? '').trim();
    const key = `${measureNumber}:${staffIndex}:${voiceId}:${number}`;
    let group = state.beamGroups.get(key);
    if (!group) {
      group = { id: makeId('beam', measureNumber, staffIndex, voiceId, number), number, eventIds: [] };
      state.beamGroups.set(key, group);
      collectors.beams.push(group);
    }
    if (!group.eventIds.includes(eventId)) group.eventIds.push(eventId);
    const fan = beamEl.getAttribute('fan');
    if (fan && fan !== 'none') group.fan ??= fan;
    if (type === 'forward hook') group.hook = 'forward';
    if (type === 'backward hook') group.hook = 'backward';
    if (['end', 'forward hook', 'backward hook'].includes(type)) state.beamGroups.delete(key);
  }

  const timeModification = note.getElementsByTagName('time-modification')[0];
  const tupletElements = Array.from(notations?.getElementsByTagName('tuplet') ?? []);
  const lanePrefix = `${measureNumber}:${staffIndex}:${voiceId}:`;
  const endTuplets = () => {
    for (const element of tupletElements.filter(element => element.getAttribute('type') === 'stop')) {
      state.tupletGroups.delete(`${lanePrefix}${parseIntSafe(element.getAttribute('number'), 1) || 1}`);
    }
  };
  // The tones of a chord belong to the tuplets of its first note, whichever of them carries the sign for the end (MU27).
  if (timeModification && state.tupletsOfChord?.length && note.getElementsByTagName('chord').length > 0) {
    for (const group of state.tupletsOfChord) if (!group.eventIds.includes(eventId)) group.eventIds.push(eventId);
    endTuplets();
    return;
  }
  const starts = tupletElements.filter(element => element.getAttribute('type') === 'start');
  // Explicit nested brackets carry their individual ratio; time-modification is the product.
  for (const element of starts) {
    const number = parseIntSafe(element.getAttribute('number'), 1) || 1;
    const actual = element.getElementsByTagName('tuplet-actual')[0]?.getElementsByTagName('tuplet-number')[0];
    const normal = element.getElementsByTagName('tuplet-normal')[0]?.getElementsByTagName('tuplet-number')[0];
    const group: TupletSpan = {
      id: makeId('tuplet', measureNumber, staffIndex, voiceId, number, eventId), number, eventIds: [],
      actualNotes: parseIntSafe(actual?.textContent ?? timeModification?.getElementsByTagName('actual-notes')[0]?.textContent, 0) || undefined,
      normalNotes: parseIntSafe(normal?.textContent ?? timeModification?.getElementsByTagName('normal-notes')[0]?.textContent, 0) || undefined,
      bracket: { yes: true, no: false }[element.getAttribute('bracket') ?? ''],
      showNumber: (element.getAttribute('show-number') as TupletSpan['showNumber']) ?? undefined,
      placement: { above: 'above' as const, below: 'below' as const }[element.getAttribute('placement') ?? ''],
    };
    state.tupletGroups.set(`${lanePrefix}${number}`, group);
    collectors.tuplets.push(group);
  }
  if (timeModification && ![...state.tupletGroups.keys()].some(key => key.startsWith(lanePrefix))) {
    const number = parseIntSafe(tupletElements[0]?.getAttribute('number'), 1) || 1;
    const group: TupletSpan = {
      id: makeId('tuplet', measureNumber, staffIndex, voiceId, number, eventId), number, eventIds: [],
      actualNotes: parseIntSafe(timeModification.getElementsByTagName('actual-notes')[0]?.textContent, 0) || undefined,
      normalNotes: parseIntSafe(timeModification.getElementsByTagName('normal-notes')[0]?.textContent, 0) || undefined,
    };
    state.tupletGroups.set(`${lanePrefix}${number}`, group);
    collectors.tuplets.push(group);
  }
  for (const [key, group] of state.tupletGroups) {
    if (timeModification && key.startsWith(lanePrefix) && !group.eventIds.includes(eventId)) group.eventIds.push(eventId);
  }
  state.tupletsOfChord = [...state.tupletGroups.values()].filter((group) => group.eventIds.includes(eventId));
  endTuplets();
}

/**
 * A voice may go from one staff of a part to another. The staves are read one by one, so what holds such a line
 * together (beams, tuplets and slurs) is put together here, in the order of the file.
 */
function joinAcrossStaves(document: ScoreDocumentModel, collectors: SemanticCollectors, doc: XmlDocument) {
  const staffOf = new Map<string, number>();
  const timeOf = new Map<string, number>();
  for (const part of document.score.parts) if (part.staves.length > 1) for (const staff of part.staves) for (const measure of staff.measures) for (const voice of measure.voices) for (const event of voice.events) {
    staffOf.set(event.id, staff.staffIndex);
    timeOf.set(event.id, measure.measureNumber + (event.timestampNum / Math.max(event.timestampDen, 1)) / 100);
  }
  if (!staffOf.size) return;
  for (const measure of Array.from(doc.getElementsByTagName('measure'))) {
    const voices = new Map<number, Array<{ note: XmlElement; id: string }>>();
    for (const note of Array.from(measure.getElementsByTagName('note'))) {
      const id = collectors.noteEvents.get(note);
      if (!id || !staffOf.has(id)) continue;
      const voiceId = parseIntSafe(note.getElementsByTagName('voice')[0]?.textContent, 1);
      voices.set(voiceId, [...(voices.get(voiceId) ?? []), { note, id }]);
    }
    for (const [voiceId, notes] of voices) {
      if (new Set(notes.map(({ id }) => staffOf.get(id))).size < 2) continue;
      const here = new Set(notes.map(({ id }) => id));
      const joined: Pick<SemanticCollectors, 'beams' | 'tuplets'> = { beams: [], tuplets: [] };
      const state = { beamGroups: new Map<string, BeamGroup>(), tupletGroups: new Map<string, TupletSpan>() };
      const measureNumber = Math.floor(timeOf.get(notes[0]!.id)!);
      for (const { note, id } of notes) collectGroups(note, id, measureNumber, 0, voiceId, joined, state);
      // Without a beam in the file the default ones stand.
      if (joined.beams.length) document.beams = [...document.beams.filter((beam) => !beam.eventIds.some((id) => here.has(id))), ...joined.beams.map((beam) => ({ ...beam, id: `${beam.id}:${beam.eventIds[0]}` }))];
      document.tuplets = [...document.tuplets.filter((tuplet) => !tuplet.eventIds.some((id) => here.has(id))), ...joined.tuplets];
    }
  }

  // A slur from one hand to the other.
  for (const part of document.score.parts) {
    if (part.staves.length < 2) continue;
    const own = new Set(part.staves.flatMap((staff) => staff.measures.flatMap((measure) => measure.voices.flatMap((voice) => voice.events.map((event) => event.id)))));
    const slurs = document.slurs.filter((slur) => own.has(slur.startEventId ?? slur.stopEventId ?? ''));
    for (const number of new Set(slurs.map((slur) => slur.number))) {
      const ofNumber = slurs.filter((slur) => slur.number === number);
      if (!ofNumber.some((slur) => !slur.startEventId) || !ofNumber.some((slur) => !slur.stopEventId)) continue;
      const ends = ofNumber.flatMap((slur) => (slur.stopEventId ? [{ id: slur.stopEventId, slur }] : [])).sort((left, right) => timeOf.get(left.id)! - timeOf.get(right.id)!);
      const open = ofNumber.filter((slur) => slur.startEventId).sort((left, right) => timeOf.get(left.startEventId!)! - timeOf.get(right.startEventId!)!);
      open.forEach((slur) => { slur.stopEventId = undefined; });
      for (const end of ends) {
        const start = open.filter((slur) => !slur.stopEventId && timeOf.get(slur.startEventId!)! < timeOf.get(end.id)!).at(-1);
        if (!start) continue;
        start.stopEventId = end.id;
        if (!end.slur.startEventId) document.slurs = document.slurs.filter((slur) => slur !== end.slur);
      }
    }
  }
}

function collectNotationSemantics(
  note: XmlElement,
  eventId: string,
  measureNumber: number,
  staffIndex: number,
  voiceId: number,
  collectors: SemanticCollectors,
  state: {
    openSlurs: Map<string, SlurSpan>;
    beamGroups: Map<string, BeamGroup>;
    tupletGroups: Map<string, TupletSpan>;
    tupletsOfChord?: TupletSpan[];
  },
) {
  const notations = note.getElementsByTagName('notations')[0];

  for (const lyric of Array.from(note.getElementsByTagName('lyric'))) {
    // MusicXML lyric: (syllabic?, text), (elision, syllabic?, text)*, extend?  |  extend alone.
    const parts: Array<{ elision?: string; syllabic?: LyricLine['syllabic']; text: string }> = [];
    let pendingSyllabic: LyricLine['syllabic'] | undefined;
    let pendingElision: string | undefined;
    let extend: LyricLine['extend'];
    for (let index = 0; index < lyric.childNodes.length; index += 1) {
      const child = lyric.childNodes[index];
      if (child.nodeType !== 1) continue;
      const element = child as XmlElement;
      if (element.tagName === 'syllabic') pendingSyllabic = (element.textContent ?? '').trim() as LyricLine['syllabic'];
      else if (element.tagName === 'elision') pendingElision = element.textContent ?? '';
      else if (element.tagName === 'text') {
        parts.push({ elision: pendingElision, syllabic: pendingSyllabic, text: element.textContent ?? '' });
        pendingSyllabic = undefined;
        pendingElision = undefined;
      } else if (element.tagName === 'extend') {
        const type = element.getAttribute('type');
        extend = type === 'start' || type === 'stop' || type === 'continue' ? type : 'plain';
      }
    }
    const [first, ...rest] = parts;
    if (!first?.text && !extend) continue;
    const verseNumber = parseIntSafe(lyric.getAttribute('number'), 1) || 1;
    collectors.lyricLines.push({
      id: makeId('lyric', eventId, verseNumber),
      verseNumber,
      eventId,
      text: first?.text ?? '',
      syllabic: first?.syllabic,
      ...(rest.length > 0 ? { elisions: rest.map((part) => ({ elision: part.elision ?? '', syllabic: part.syllabic, text: part.text })) } : {}),
      ...(extend ? { extend } : {}),
    });
  }

  for (const slurEl of Array.from(notations?.getElementsByTagName('slur') ?? [])) {
    const number = parseIntSafe(slurEl.getAttribute('number'), 1) || 1;
    const type = slurEl.getAttribute('type') ?? 'start';
    const key = `${staffIndex}:${voiceId}:${number}`;
    if (type === 'start') {
      const span: SlurSpan = {
        id: makeId('slur', measureNumber, staffIndex, voiceId, number, eventId),
        number,
        startEventId: eventId,
        placement: slurEl.getAttribute('placement') ?? undefined,
        ...(slurEl.getAttribute('line-type') ? { lineType: slurEl.getAttribute('line-type')! } : {}),
      };
      state.openSlurs.set(key, span);
      collectors.slurs.push(span);
    } else if (type === 'stop') {
      const existing = state.openSlurs.get(key);
      if (existing) {
        existing.stopEventId = eventId;
        state.openSlurs.delete(key);
      } else {
        collectors.slurs.push({
          id: makeId('slur-stop', measureNumber, staffIndex, voiceId, number, eventId),
          number,
          stopEventId: eventId,
          placement: slurEl.getAttribute('placement') ?? undefined,
        });
      }
    }
  }

  collectGroups(note, eventId, measureNumber, staffIndex, voiceId, collectors, state);

  const grace = note.getElementsByTagName('grace')[0];
  if (grace) {
    collectors.graceNotes.push({
      id: makeId('grace', eventId),
      eventId,
      slash: grace.getAttribute('slash') === 'yes' || undefined,
    });
  }

  // Parse fermata
  const fermataEl = Array.from(notations?.childNodes ?? []).find(
    (child) => child.nodeType === 1 && (child as XmlElement).tagName === 'fermata',
  ) as XmlElement | undefined;
  if (fermataEl) {
    collectors.fermataEventIds.add(eventId);
  }

  // Parse tremolo
  const tremoloEl = Array.from(notations?.getElementsByTagName('tremolo') ?? [])[0];
  if (tremoloEl) {
    const lines = parseIntSafe(tremoloEl.textContent, 1) || 1;
    collectors.tremolos.push({
      id: makeId('tremolo', eventId),
      eventId,
      lines: (Math.min(Math.max(lines, 1), 3) as 1 | 2 | 3),
      type: (tremoloEl.getAttribute('type') ?? 'single') as 'single' | 'start' | 'stop',
    });
  }

  // A note can end one glissando and begin the next: the ends first, so that they find their own line.
  const glissandoEls = Array.from(notations?.getElementsByTagName('glissando') ?? []);
  const isStop = (element: XmlElement) => element.getAttribute('type') === 'stop';
  for (const glissandoEl of [...glissandoEls.filter(isStop), ...glissandoEls.filter((element) => !isStop(element))]) {
    const number = parseIntSafe(glissandoEl.getAttribute('number'), 1) || 1;
    const lineType = (glissandoEl.getAttribute('line-type') ?? undefined) as GlissandoLine['lineType'];
    const type = glissandoEl.getAttribute('type') ?? 'start';
    if (type === 'start') {
      collectors.glissandos.push({
        id: makeId('gliss', measureNumber, staffIndex, voiceId, number, eventId),
        number,
        startEventId: eventId,
        lineType,
        text: glissandoEl.textContent?.trim() || undefined,
      });
    } else {
      // Find existing glissando with same number to complete the span
      const existing = collectors.glissandos.find(
        (g) => g.number === number && !g.stopEventId,
      );
      if (existing) {
        existing.stopEventId = eventId;
      } else {
        collectors.glissandos.push({
          id: makeId('gliss-stop', eventId, number),
          number,
          stopEventId: eventId,
          lineType,
          text: glissandoEl.textContent?.trim() || undefined,
        });
      }
    }
  }

  // Parse arpeggio
  const arpeggiateEl = Array.from(notations?.getElementsByTagName('arpeggiate') ?? [])[0];
  if (arpeggiateEl) {
    collectors.arpeggios.push({
      id: makeId('arpeggio', eventId),
      eventId,
      direction: (arpeggiateEl.getAttribute('direction') ?? undefined) as ArpeggioMark['direction'],
      nonArpeggiate: arpeggiateEl.getAttribute('non-arpeggiate') === 'yes' || undefined,
    });
  }
}

/** How far the running cursor of a bar gets. */
function cursorLength(children: XmlElement[]) {
  let [cursor, longest] = [0, 0];
  for (const element of children) {
    const length = parseIntSafe(element.getElementsByTagName('duration')[0]?.textContent, 0);
    if (element.tagName === 'backup') cursor = Math.max(0, cursor - length);
    else if (element.tagName === 'forward' || (element.tagName === 'note' && !element.getElementsByTagName('chord').length)) cursor += length;
    longest = Math.max(longest, cursor);
  }
  return longest;
}

/**
 * Whether a note of the bar begins later than the end of its voice in its staff: a voice that comes from
 * the other staff (a piano run through both hands), or one that starts inside the bar after a short
 * `<backup>`. Its place is then the running cursor. A file whose cursor runs past the bar (a missing
 * `<backup>`) is no guide; there a voice keeps following its own notes.
 */
function cursorPlacesNotes(children: XmlElement[], barLength: number) {
  const ends = new Map<string, number>();
  let cursor = 0;
  let later = false;
  for (const element of children) {
    const length = parseIntSafe(element.getElementsByTagName('duration')[0]?.textContent, 0);
    if (element.tagName === 'backup') cursor = Math.max(0, cursor - length);
    if (element.tagName === 'forward') cursor += length;
    if (element.tagName !== 'note' || element.getElementsByTagName('chord').length || element.getElementsByTagName('grace').length) continue;
    const lane = `${element.getElementsByTagName('staff')[0]?.textContent ?? 1} ${element.getElementsByTagName('voice')[0]?.textContent ?? 1}`;
    if (cursor !== (ends.get(lane) ?? 0)) later = true;
    cursor += length;
    if (cursor > barLength) return false;
    ends.set(lane, cursor);
  }
  return later;
}

function buildVoices(
  measure: XmlElement,
  partId: string,
  measureNumber: number,
  staffIndex: number,
  divisions: number,
  collectors: SemanticCollectors,
  expectedDuration?: number,
): VoiceNode[] {
  const eventsByVoice = new Map<number, TimedEvent[]>();
  const openSlurs = collectors.openSlursByPart.get(partId) ?? new Map<string, SlurSpan>();
  collectors.openSlursByPart.set(partId, openSlurs);
  const beamGroups = new Map<string, BeamGroup>();
  const tupletGroups = new Map<string, TupletSpan>();
  const groupState = { openSlurs, beamGroups, tupletGroups };
  let cursor = 0;

  const voiceEnd = (voiceId: number) => {
    const events = eventsByVoice.get(voiceId) ?? [];
    return events.reduce((end, event) => (
      event.isChord ? end : Math.max(end, event.timestampNum + event.durationDivisions)
    ), 0);
  };

  const addHiddenRest = (voiceId: number, start: number, end: number) => {
    if (end <= start) return;
    const { timestampNum, timestampDen } = fractionFromOffset(start, divisions);
    const durationDivisions = end - start;
    const duration = describeDuration(durationDivisions, divisions);
    const representableDuration = isRepresentableDuration(durationDivisions, divisions);
    const rest: TimedEvent = {
      id: makeId('event', partId, measureNumber, staffIndex, voiceId, 'hidden-rest', start, end),
      kind: 'rest',
      measureNumber,
      staffIndex,
      voiceId,
      timestampNum,
      timestampDen,
      durationDivisions,
      durationType: representableDuration ? duration.type : undefined,
      isDotted: representableDuration ? duration.dotted : undefined,
      isChord: false,
      hidden: true,
      gap: true,
    };
    const existing = eventsByVoice.get(voiceId) ?? [];
    existing.push(rest);
    eventsByVoice.set(voiceId, existing);
  };

  const measureChildren = Array.from(measure.childNodes).filter((child): child is XmlElement => child.nodeType === 1);
  // A pickup lasts as long as its music.
  const barLength = expectedDuration ?? cursorLength(measureChildren);
  const shouldRepairCursorGaps = (expectedDuration != null && measureChildren.some((element) => element.tagName === 'forward'))
    || cursorPlacesNotes(measureChildren, barLength);
  for (const element of measureChildren) {
    if (element.tagName === 'backup') {
      cursor = Math.max(0, cursor - parseIntSafe(element.getElementsByTagName('duration')[0]?.textContent, 0));
      continue;
    }

    if (element.tagName === 'forward') {
      cursor += parseIntSafe(element.getElementsByTagName('duration')[0]?.textContent, 0);
      continue;
    }

    if (element.tagName !== 'note') continue;

    const note = element;
    const noteStaff = parseIntSafe(note.getElementsByTagName('staff')[0]?.textContent, 1);

    const voiceId = parseIntSafe(note.getElementsByTagName('voice')[0]?.textContent, 1);
    const rawDurationDivisions = parseIntSafe(note.getElementsByTagName('duration')[0]?.textContent, 0);
    const isChord = note.getElementsByTagName('chord').length > 0;
    const previousVoiceEvent = eventsByVoice.get(voiceId)?.[eventsByVoice.get(voiceId)!.length - 1];
    const currentOffset = shouldRepairCursorGaps
      ? (
          isChord
            ? (previousVoiceEvent?.timestampNum ?? cursor)
            : cursor
        )
      : (
          isChord
            ? (previousVoiceEvent?.timestampNum ?? voiceEnd(voiceId))
            : voiceEnd(voiceId)
        );

    if (noteStaff !== staffIndex) {
      if (shouldRepairCursorGaps && !isChord) cursor += rawDurationDivisions;
      continue;
    }

    if (expectedDuration != null && !isChord && currentOffset >= expectedDuration) {
      cursor += rawDurationDivisions;
      continue;
    }

    const durationDivisions = expectedDuration != null
      && currentOffset < expectedDuration
      && currentOffset + rawDurationDivisions > expectedDuration
      ? expectedDuration - currentOffset
      : rawDurationDivisions;
    if (shouldRepairCursorGaps && !isChord) {
      addHiddenRest(voiceId, voiceEnd(voiceId), Math.min(currentOffset, barLength));
    }

    const { timestampNum, timestampDen } = fractionFromOffset(currentOffset, divisions);
    const repairedDuration = durationDivisions !== rawDurationDivisions
      ? describeDuration(durationDivisions, divisions)
      : null;
    const durationType = repairedDuration?.type ?? note.getElementsByTagName('type')[0]?.textContent ?? undefined;
    // A rest for the whole bar may come without a type; the document then names the value it fills.
    const wholeBarRest = note.getElementsByTagName('rest')[0]?.getAttribute('measure') === 'yes';
    const filledValue = !wholeBarRest || durationType ? null
      : isRepresentableDuration(durationDivisions, divisions) ? describeDuration(durationDivisions, divisions) : { type: 'whole', dotted: false };
    const noteheadText = (note.getElementsByTagName('notehead')[0]?.textContent ?? '').trim();
    const stemText = (note.getElementsByTagName('stem')[0]?.textContent ?? '').trim();
    const modeledStem = stemText === 'none' || stemText === 'up' || stemText === 'down' ? stemText : undefined;
    const guitar = readGuitarTechnical(note);
    const eventId = makeId('event', partId, measureNumber, staffIndex, voiceId, timestampNum, timestampDen, eventsByVoice.get(voiceId)?.length ?? 0);
    const notations = note.getElementsByTagName('notations')[0];
    const fermataEl = Array.from(notations?.childNodes ?? []).find(
      (child) => child.nodeType === 1 && (child as XmlElement).tagName === 'fermata',
    ) as XmlElement | undefined;
    const tiedStart = Array.from(notations?.getElementsByTagName('tied') ?? [])
      .find((tied) => tied.getAttribute('type') === 'start');
    const tieStart = Array.from(note.getElementsByTagName('tie')).some((tie) => tie.getAttribute('type') === 'start')
      || Boolean(tiedStart);
    const articulationInfo = readArticulationElements(note);
    const fermataPlacement = normalizeFermataPlacement(fermataEl);
    const articulationPlacements = {
      ...(articulationInfo.placements ?? {}),
      ...(fermataPlacement ? { fermata: fermataPlacement } : {}),
    };

    const accidentalElement = note.getElementsByTagName('accidental')[0];
    const writtenAccidental = musicXmlToWrittenAccidental(accidentalElement?.textContent);
    const accidentalCautionary = accidentalElement?.getAttribute('cautionary') === 'yes' || undefined;
    const accidentalEnclosure = accidentalElement?.getAttribute('bracket') === 'yes'
      ? 'square' as const
      : accidentalElement?.getAttribute('parentheses') === 'yes'
        ? 'round' as const
        : undefined;
    const baseEvent = {
      id: eventId,
      measureNumber,
      staffIndex,
      voiceId,
      timestampNum,
      timestampDen,
      durationDivisions,
      durationType,
      isDotted: repairedDuration?.dotted ?? (note.getElementsByTagName('dot').length > 0),
      ...(!repairedDuration && note.getElementsByTagName('dot').length > 1
        ? { dotCount: note.getElementsByTagName('dot').length }
        : {}),
      isChord,
      hidden: note.getAttribute('print-object') === 'no' || undefined,
      gap: (note.getElementsByTagName('rest').length > 0 && note.getAttribute('print-object') === 'no' && note.getAttribute('print-spacing') === 'no') || undefined,
      silent: note.hasAttribute('dynamics') && Number(note.getAttribute('dynamics')) === 0 || undefined,
      ...(noteColor(note) ? { color: noteColor(note) } : {}),
      notehead: noteheadText === 'slash' ? 'slash' : undefined,
      stem: modeledStem,
      articulations: articulationInfo.articulations,
      articulationPlacements: Object.keys(articulationPlacements).length > 0 ? articulationPlacements : undefined,
      tieStart,
      tiePlacement: tieStart
        ? normalizePlacement(tiedStart?.getAttribute('placement') ?? tiedStart?.getAttribute('orientation'))
        : undefined,
      lyrics: Array.from(note.getElementsByTagName('lyric')).map((lyric) => ({
        verseNumber: parseIntSafe(lyric.getAttribute('number'), 1) || 1,
        text: lyric.getElementsByTagName('text')[0]?.textContent ?? '',
        syllabic: (lyric.getElementsByTagName('syllabic')[0]?.textContent ?? undefined) as 'single' | 'begin' | 'middle' | 'end' | undefined,
      })).filter((lyric) => lyric.text),
      preservedXml: collectPreservedNoteXml(note, {
        omitSlashNotehead: noteheadText === 'slash',
        omitStem: modeledStem,
        omitAccidental: Boolean(writtenAccidental),
        omitGuitarTechnical: Boolean(guitar),
        omitGuitarSlide: Boolean(guitar?.techniques?.includes('slide')),
        omitGuitarVibrato: Boolean(guitar?.techniques?.includes('vibrato')),
      }),
    } as const;

    const pitch = note.getElementsByTagName('pitch')[0];
    const unpitchedEl = pitch ? undefined : note.getElementsByTagName('unpitched')[0];
    const unpitchedDisplay = unpitchedEl
      ? {
        step: (unpitchedEl.getElementsByTagName('display-step')[0]?.textContent ?? 'C').trim().toUpperCase(),
        octave: parseIntSafe(unpitchedEl.getElementsByTagName('display-octave')[0]?.textContent, 4),
      }
      : undefined;
    const event: TimedEvent = pitch
      ? {
        ...baseEvent,
        kind: 'note',
        pitch: {
          step: pitch.getElementsByTagName('step')[0]?.textContent ?? 'C',
          ...readAlter(pitch.getElementsByTagName('alter')[0]?.textContent),
          octave: parseIntSafe(pitch.getElementsByTagName('octave')[0]?.textContent, 4),
        },
        writtenAccidental,
        accidentalCautionary,
        accidentalEnclosure,
        guitar,
      }
      : unpitchedDisplay ? {
        ...baseEvent,
        kind: 'note',
        pitch: { ...unpitchedDisplay, alter: 0 },
        unpitched: { at: `${unpitchedDisplay.step}${unpitchedDisplay.octave}` },
      }
      : {
        ...baseEvent,
        kind: 'rest',
        ...restHeight(note),
        ...(wholeBarRest ? { measureRest: durationType ? 'typed' as const : 'untyped' as const } : {}),
        ...(filledValue ? { durationType: filledValue.type, isDotted: filledValue.dotted } : {}),
      };

    const existing = eventsByVoice.get(voiceId) ?? [];
    existing.push(event);
    eventsByVoice.set(voiceId, existing);

    collectors.noteEvents.set(note, eventId);
    collectNotationSemantics(note, eventId, measureNumber, staffIndex, voiceId, collectors, groupState);

    if (!isChord) cursor += rawDurationDivisions;
  }

  if (shouldRepairCursorGaps) {
    for (const voiceId of eventsByVoice.keys()) {
      addHiddenRest(voiceId, voiceEnd(voiceId), barLength);
    }
  }

  return Array.from(eventsByVoice.entries()).map(([voiceId, events]) => {
    // The notes of one moment are a chord. A grace note stands at the time of its main note and is no tone of
    // its chord, nor is one of two grace notes a tone of the other.
    const moments = new Map<string, { at: TimedEvent; eventIds: string[]; isChord: boolean }>();
    let grace = '';
    for (const event of events) {
      const timestamp = `${event.timestampNum}/${event.timestampDen}`;
      const isGrace = event.kind === 'note' && event.durationDivisions === 0;
      if (isGrace && !event.isChord) grace = event.id;
      const key = isGrace ? `${timestamp} ${grace}` : timestamp;
      const moment = moments.get(key) ?? { at: event, eventIds: [], isChord: false };
      moment.eventIds.push(event.id);
      moment.isChord ||= event.isChord;
      moments.set(key, moment);
    }

    for (const [key, { at, eventIds, isChord }] of moments) {
      if (eventIds.length <= 1 && !isChord) continue;
      collectors.chordGroups.push({
        id: makeId('chord', partId, measureNumber, staffIndex, voiceId, key.replace(' ', ':')),
        measureNumber,
        staffIndex,
        voiceId,
        timestampNum: at.timestampNum,
        timestampDen: at.timestampDen,
        eventIds,
      });
    }

    return {
      id: makeId('voice', measureNumber, staffIndex, voiceId),
      voiceId,
      events,
    };
  });
}

function buildStaffs(part: XmlElement, collectors: SemanticCollectors, offsetsRepeatCursor: boolean): StaffNode[] {
  const measures = Array.from(part.getElementsByTagName('measure'));
  const sourceMeasureNumbers = measures.map((measure, index) => parseIntSafe(measure.getAttribute('number'), index + 1));
  const hasImplicitZeroPickup = measures[0]?.getAttribute('implicit') === 'yes' && sourceMeasureNumbers[0] === 0;
  const explicitStaffCount = measures.reduce((maxStaff, measure) => {
    const staffValues = Array.from(measure.getElementsByTagName('staff')).map((staff) => parseIntSafe(staff.textContent, 1));
    return Math.max(maxStaff, ...staffValues, 1);
  }, 1);
  const effectiveTimingByMeasure = new Map<XmlElement, {
    divisions: number;
    time?: MeasureAttributes['time'];
  }>();
  let currentDivisions = 1;
  let currentTime: MeasureAttributes['time'];
  for (const measure of measures) {
    const attributes = directChildrenByTag(measure, 'attributes');
    const explicitDivisions = attributes.reduce((value, attribute) => (
      parseIntSafe(attribute.getElementsByTagName('divisions')[0]?.textContent, 0) || value
    ), 0);
    if (explicitDivisions > 0) currentDivisions = explicitDivisions;
    for (const attribute of attributes) {
      const time = attribute.getElementsByTagName('time')[0];
      if (!time) continue;
      const parsedTime = parseTimeSignatureElement(time);
      if (parsedTime && isUsableTimeSignature(parsedTime)) currentTime = parsedTime;
    }
    effectiveTimingByMeasure.set(measure, { divisions: currentDivisions, time: currentTime });
  }

  return Array.from({ length: explicitStaffCount }, (_, index) => {
    const staffIndex = index + 1;
    const measureNodes: MeasureNode[] = measures.map((measure, measureIndex) => {
      const sourceMeasureNumber = sourceMeasureNumbers[measureIndex] ?? measureIndex + 1;
      const measureNumber = hasImplicitZeroPickup ? measureIndex + 1 : sourceMeasureNumber;
      const implicit = measure.getAttribute('implicit') === 'yes' || undefined;
      const timing = effectiveTimingByMeasure.get(measure);
      const divisions = timing?.divisions ?? 1;
      const expectedDuration = implicit || !timing?.time
        ? undefined
        : expectedMeasureDuration(timing.time.beats, timing.time.beatType, divisions);
      const print = measure.getElementsByTagName('print')[0];

      if (print?.getAttribute('new-system') === 'yes') {
        collectors.layoutHints.push({
          id: makeId('layout', part.getAttribute('id') ?? 'P?', staffIndex, measureNumber, 'newSystem'),
          scope: 'measure',
          measureNumber,
          partId: part.getAttribute('id') ?? undefined,
          staffIndex,
          kind: 'newSystem',
          value: true,
        });
      }
      if (print?.getAttribute('new-page') === 'yes') {
        collectors.layoutHints.push({
          id: makeId('layout', part.getAttribute('id') ?? 'P?', staffIndex, measureNumber, 'newPage'),
          scope: 'page',
          measureNumber,
          partId: part.getAttribute('id') ?? undefined,
          staffIndex,
          kind: 'newPage',
          value: true,
        });
      }

      const staffDistance = parseIntSafe(print?.getElementsByTagName('staff-distance')[0]?.textContent, 0);
      if (staffDistance > 0) {
        collectors.layoutHints.push({
          id: makeId('layout', part.getAttribute('id') ?? 'P?', staffIndex, measureNumber, 'staffSpacing'),
          scope: 'staff',
          measureNumber,
          partId: part.getAttribute('id') ?? undefined,
          staffIndex,
          kind: 'staffSpacing',
          value: staffDistance,
        });
      }

      const { attributes, inside } = buildMeasureAttributes(measure, measureNumber);
      const clefChanges = inside.filter((clef) => clef.staffIndex === staffIndex)
        .map(({ position, ...clef }) => ({ ...clef, ...fractionFromOffset(position, divisions) }));
      return {
        id: makeId('measure', part.getAttribute('id') ?? 'P?', staffIndex, measureNumber),
        measureNumber,
        sourceMeasureNumber,
        implicit,
        voices: buildVoices(measure, part.getAttribute('id') ?? 'P?', measureNumber, staffIndex, divisions, collectors, expectedDuration),
        directions: buildDirections(measure, measureNumber, divisions, offsetsRepeatCursor).filter((direction) => !direction.staffIndex || direction.staffIndex === staffIndex),
        attributes,
        ...(clefChanges.length > 0 ? { clefChanges } : {}),
        multiMeasureRest: directChildrenByTag(measure, 'attributes')
          .flatMap((attributes) => Array.from(attributes.getElementsByTagName('multiple-rest')))
          .map((entry) => parseIntSafe(entry.textContent, 0)).find((bars) => bars > 1),
        print: {
          newSystem: print?.getAttribute('new-system') === 'yes' || undefined,
          newPage: print?.getAttribute('new-page') === 'yes' || undefined,
        },
        leftBarline: Array.from(measure.getElementsByTagName('barline')).find((barline) => barline.getAttribute('location') === 'left')
          ?.getElementsByTagName('repeat')[0]?.getAttribute('direction') === 'forward'
          ? 'repeat-start'
          : undefined,
        rightBarline: Array.from(measure.getElementsByTagName('barline')).find((barline) => barline.getAttribute('location') === 'right')
          ?.getElementsByTagName('repeat')[0]?.getAttribute('direction') === 'backward'
          ? 'repeat-end'
          : Array.from(measure.getElementsByTagName('barline')).find((barline) => barline.getAttribute('location') === 'right')
            ?.getElementsByTagName('repeat')[0]?.getAttribute('direction') === 'forward'
            ? 'repeat-start'
            : barlineKind(Array.from(measure.getElementsByTagName('barline')).find((barline) => barline.getAttribute('location') === 'right')
              ?.getElementsByTagName('bar-style')[0]?.textContent?.trim()),
        leftEnding: (() => {
          const leftBarlineEl = Array.from(measure.getElementsByTagName('barline'))
            .find((barline) => barline.getAttribute('location') === 'left');
          const endingEl = leftBarlineEl ? directChildrenByTag(leftBarlineEl as XmlElement, 'ending')[0] : undefined;
          return endingEl
            ? {
              // Normalize "1, 2" → "1,2" so multi-number endings are consistently formatted.
              number: (endingEl.getAttribute('number') ?? '').split(',').map((n) => n.trim()).join(','),
              type: (endingEl.getAttribute('type') ?? 'start') as 'start' | 'stop' | 'discontinue',
              ...(endingEl.textContent?.trim() ? { text: endingEl.textContent.trim() } : {}),
            }
            : undefined;
        })(),
        rightEnding: (() => {
          const rightBarlineEl = Array.from(measure.getElementsByTagName('barline'))
            .find((barline) => barline.getAttribute('location') === 'right');
          const endingEl = rightBarlineEl ? directChildrenByTag(rightBarlineEl as XmlElement, 'ending')[0] : undefined;
          return endingEl
            ? {
              number: (endingEl.getAttribute('number') ?? '').split(',').map((n) => n.trim()).join(','),
              type: (endingEl.getAttribute('type') ?? 'start') as 'start' | 'stop' | 'discontinue',
              ...(endingEl.textContent?.trim() ? { text: endingEl.textContent.trim() } : {}),
            }
            : undefined;
        })(),
      };
    });

    carryClefsOverBarlines(measureNodes, staffIndex);
    readRestPlaces({ staffIndex, measures: measureNodes } as StaffNode);
    spreadMeasureRepeats(measures.map((measure) => {
      const signs = Array.from(measure.getElementsByTagName('measure-style'))
        .filter((style) => !style.getAttribute('number') || parseIntSafe(style.getAttribute('number'), 1) === staffIndex)
        .flatMap((style) => Array.from(style.getElementsByTagName('measure-repeat')));
      const sign = signs.find((entry) => entry.getAttribute('type') !== 'stop') ?? signs[0];
      return sign && { type: sign.getAttribute('type') ?? 'start', count: parseIntSafe(sign.textContent, 0) };
    })).forEach((count, index) => { if (count) measureNodes[index]!.measureRepeat = count; });
    return {
      id: makeId('staff', part.getAttribute('id') ?? 'P?', staffIndex),
      staffIndex,
      measures: measureNodes,
    };
  });
}

/** Versions up to 0.1.1 wrote these instruments upside down: a clarinet that sounds above its notes. */
const UPSIDE_DOWN: Record<string, { wrong: string; chromatic: number; diatonic: number }> = {
  'Clarinet in Bb': { wrong: '1 2', chromatic: -2, diatonic: -1 },
  'Trumpet in Bb': { wrong: '1 2', chromatic: -2, diatonic: -1 },
  'Horn in F': { wrong: '4 7', chromatic: -7, diatonic: -4 },
  'Alto Saxophone in Eb': { wrong: '6 9', chromatic: -9, diatonic: -5 },
  'Alto Sax in Eb': { wrong: '6 9', chromatic: -9, diatonic: -5 },
};

function readTransposition(transpose: XmlElement | undefined, names: string[]) {
  if (!transpose) return {};
  const read = (tag: string) => transpose.getElementsByTagName(tag)[0]?.textContent?.trim();
  const repair = names.map((name) => UPSIDE_DOWN[name]).find((entry) => entry?.wrong === `${read('diatonic')} ${read('chromatic')}`);
  return {
    chromaticTranspose: repair?.chromatic ?? (parseIntSafe(read('chromatic'), 0) || undefined),
    diatonicTranspose: repair?.diatonic ?? (parseIntSafe(read('diatonic'), 0) || undefined),
    transposeOctaveChange: parseIntSafe(read('octave-change'), 0) || undefined,
  };
}

/** The `<transpose>` a bar begins with, rests before it included, and the last one after its first note. */
function transpositionsOf(measure: XmlElement): { atStart?: XmlElement; later?: XmlElement } {
  const found: { atStart?: XmlElement; later?: XmlElement } = {};
  let played = false;
  for (const child of Array.from(measure.childNodes) as XmlElement[]) {
    if (child.nodeType !== 1) continue;
    if (child.tagName === 'note' && child.getElementsByTagName('rest').length === 0) played = true;
    const transpose = child.tagName === 'attributes' ? child.getElementsByTagName('transpose')[0] : undefined;
    if (transpose && played) found.later = transpose;
    else if (transpose) found.atStart = transpose;
  }
  return found;
}

/** How the player of a part in a concert score reads it: `<for-part>` in its first bar. */
function readPlayerPart(part: XmlElement): Pick<PartNode, 'playerPart'> {
  const forPart = part.getElementsByTagName('for-part')[0];
  const read = (parent: string, tag: string) => forPart?.getElementsByTagName(parent)[0]?.getElementsByTagName(tag)[0]?.textContent?.trim();
  const chromatic = parseIntSafe(read('part-transpose', 'chromatic'), 0);
  if (!chromatic || !isConcertScore(part.ownerDocument)) return {};
  const octaveChange = parseIntSafe(read('part-transpose', 'octave-change'), 0);
  const sign = read('part-clef', 'sign');
  return { playerPart: {
    chromatic,
    diatonic: parseIntSafe(read('part-transpose', 'diatonic'), Math.round((chromatic * 7) / 12)),
    ...(octaveChange ? { octaveChange } : {}),
    ...(sign ? { clef: { sign, line: parseIntSafe(read('part-clef', 'line'), 2) } } : {}),
  } };
}

const isConcertScore = (doc: XmlDocument | null) => Boolean(doc?.getElementsByTagName('concert-score').length);

const STEP_SEMITONES: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** The open strings each tablature staff begins with. */
function readTabTunings(part: XmlElement): Pick<PartNode, 'tabTunings' | 'capo'> {
  const tunings = new Map<number, number[]>();
  for (const details of Array.from(part.getElementsByTagName('staff-details'))) {
    const staffIndex = parseIntSafe(details.getAttribute('number'), 1);
    if (tunings.has(staffIndex)) continue;
    const strings = Array.from(details.getElementsByTagName('staff-tuning')).map((tuning) => {
      const read = (tag: string) => tuning.getElementsByTagName(tag)[0]?.textContent?.trim();
      const octave = parseIntSafe(read('tuning-octave'), Number.NaN);
      return { line: parseIntSafe(tuning.getAttribute('line'), 0), midi: (octave + 1) * 12 + (STEP_SEMITONES[read('tuning-step') ?? ''] ?? Number.NaN) + parseIntSafe(read('tuning-alter'), 0) };
    }).sort((left, right) => left.line - right.line);
    if (strings.length > 0 && strings.every((string) => Number.isFinite(string.midi))) tunings.set(staffIndex, strings.map((string) => string.midi));
  }
  const capo = parseIntSafe(part.getElementsByTagName('capo')[0]?.textContent, 0);
  return {
    ...(tunings.size > 0 ? { tabTunings: [...tunings].map(([staffIndex, strings]) => ({ staffIndex, strings })) } : {}),
    ...(capo > 0 ? { capo } : {}),
  };
}

export const PART_LAYOUTS_FIELD = 'nex-note:part-layouts';

/** MusicXML knows one layout per file; those of the parts are kept in a field of our own. */
function readPartLayouts(doc: XmlDocument): Record<string, PartLayout> | undefined {
  const field = Array.from(doc.getElementsByTagName('miscellaneous-field')).find((entry) => entry.getAttribute('name') === PART_LAYOUTS_FIELD);
  if (!field) return undefined;
  try {
    const layouts = Object.entries(JSON.parse(field.textContent ?? '') as Record<string, unknown>)
      .flatMap(([id, value]) => { const layout = readPartLayout(value); return layout ? [[id, layout] as const] : []; });
    return layouts.length > 0 ? Object.fromEntries(layouts) : undefined;
  } catch {
    return undefined;
  }
}

/** The instruments of a percussion part; the one name such a part would show is that of its first drum. */
function readDrums(part: XmlElement, scorePart: XmlElement | undefined): Pick<PartNode, 'drums' | 'instrumentName'> {
  const percussion = part.getElementsByTagName('unpitched').length > 0
    || Array.from(part.getElementsByTagName('clef')).some((clef) => /percussion/i.test(clef.getElementsByTagName('sign')[0]?.textContent ?? ''));
  if (!percussion) return {};
  const keys = new Map(Array.from(scorePart?.getElementsByTagName('midi-instrument') ?? []).map((element) => [
    element.getAttribute('id') ?? '', parseIntSafe(element.getElementsByTagName('midi-unpitched')[0]?.textContent, 0) - 1] as const));
  const drums = Array.from(scorePart?.getElementsByTagName('score-instrument') ?? []).map((element) => {
    const id = element.getAttribute('id') ?? '';
    const name = element.getElementsByTagName('instrument-name')[0]?.textContent?.trim() ?? '';
    const key = keys.get(id) ?? -1;
    return { id, name, key: key >= 0 ? key : drumKeyFromInstrumentName(name) };
  });
  return { drums, ...(drums.length > 1 ? { instrumentName: undefined } : {}) };
}

function buildParts(doc: XmlDocument, collectors: SemanticCollectors): PartNode[] {
  const scoreParts = Array.from(doc.getElementsByTagName('score-part'));
  const parts = Array.from(doc.getElementsByTagName('part'));
  const offsetsRepeatCursor = offsetsRepeatTheCursor(doc);

  const partNames = (sourcePartId: string) => {
    const scorePart = scoreParts.find((entry) => entry.getAttribute('id') === sourcePartId);
    return ['part-name', 'instrument-name'].map((tag) => scorePart?.getElementsByTagName(tag)[0]?.textContent?.trim() ?? '');
  };

  const nodes = parts.map((part): PartNode => {
    const sourcePartId = part.getAttribute('id') ?? 'P?';
    const scorePart = scoreParts.find((entry) => entry.getAttribute('id') === sourcePartId);
    const firstBar = directChildrenByTag(part, 'measure')[0];
    const transpose = firstBar && transpositionsOf(firstBar).atStart;
    const names = partNames(sourcePartId);
    return {
      id: makeId('part', sourcePartId),
      sourcePartId,
      name: scorePart?.getElementsByTagName('part-name')[0]?.textContent ?? sourcePartId,
      abbreviation: scorePart?.getElementsByTagName('part-abbreviation')[0]?.textContent ?? undefined,
      instrumentName: scorePart?.getElementsByTagName('instrument-name')[0]?.textContent ?? undefined,
      ...(isVoiceProgram(Number(scorePart?.getElementsByTagName('midi-program')[0]?.textContent)) ? { sings: true } : {}),
      ...readDrums(part, scorePart),
      ...readTransposition(transpose, names),
      ...readPlayerPart(part),
      ...readTabTunings(part),
      staves: buildStaffs(part, collectors, offsetsRepeatCursor),
    };
  });
  parts.forEach((part, index) => {
    if (part.getElementsByTagName('transpose').length === 0) return;
    const node = nodes[index]!;
    let own: MeasureNode['transposition'];
    directChildrenByTag(part, 'measure').forEach((measure, bar) => {
      const { atStart, later } = transpositionsOf(measure);
      const change = (transpose: XmlElement | undefined) => {
        if (!transpose) return;
        const read = readTransposition(transpose, partNames(node.sourcePartId));
        const { chromaticTranspose: chromatic = 0, diatonicTranspose: diatonic, transposeOctaveChange: octaveChange } = read;
        const asBefore = chromatic === (node.chromaticTranspose ?? 0) && (diatonic ?? 0) === (node.diatonicTranspose ?? 0) && octaveChange === node.transposeOctaveChange;
        own = asBefore ? undefined : { chromatic, ...(diatonic || !chromatic ? { diatonic: diatonic ?? 0 } : {}), ...(octaveChange ? { octaveChange } : {}) };
      };
      if (bar > 0) change(atStart);
      if (own) for (const staff of node.staves) if (staff.measures[bar]) staff.measures[bar]!.transposition = { ...own };
      // A change inside a bar holds from the next bar on; the rest of this one keeps the instrument it began with.
      change(later);
    });
  });
  for (const node of nodes) {
    const scorePart = scoreParts.find((entry) => entry.getAttribute('id') === node.sourcePartId);
    const soundId = node.drums ? undefined : namedSoundId(node, scorePart?.getElementsByTagName('instrument-sound')[0]?.textContent, nodes);
    if (soundId) node.soundId = soundId;
  }
  return nodes;
}

export function importMusicXmlToCore(xml: string): ScoreDocumentModel {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xml, 'application/xml');
  const metadata = readMetadata(doc);
  const collectors: SemanticCollectors = {
    noteEvents: new Map(),
    slurs: [],
    openSlursByPart: new Map(),
    beams: [],
    tuplets: [],
    chordGroups: [],
    graceNotes: [],
    lyricLines: [],
    layoutHints: [],
    tremolos: [],
    glissandos: [],
    arpeggios: [],
    fermataEventIds: new Set(),
  };
  const swingPlayback = takeSwingPlayback(doc);
  const parts = buildParts(doc, collectors);

  const measureIds: Record<number, string[]> = {};
  const voiceIds: Record<string, string> = {};
  const eventIds: Record<string, string> = {};

  for (const part of parts) {
    for (const staff of part.staves) {
      for (const measure of staff.measures) {
        measureIds[measure.measureNumber] = [...(measureIds[measure.measureNumber] ?? []), measure.id];
        for (const voice of measure.voices) {
          voiceIds[`${part.sourcePartId}:${staff.staffIndex}:${measure.measureNumber}:${voice.voiceId}`] = voice.id;
          for (const event of voice.events) {
            eventIds[`${measure.measureNumber}:${staff.staffIndex}:${voice.voiceId}:${event.timestampNum}/${event.timestampDen}`] = event.id;
          }
        }
      }
    }
  }

  const partGroups = readPartGroups(doc);
  const pageSetup = readPageSetup(doc);
  const partLayouts = readPartLayouts(doc);
  const document: ScoreDocumentModel = {
    score: { id: 'score:root', parts, ...(partGroups.length > 0 ? { partGroups } : {}) },
    accidentalPolicy: (() => { const value = Array.from(doc.getElementsByTagName('miscellaneous-field')).find(field => field.getAttribute('name') === 'nex-note:accidental-policy')?.textContent; return value === 'always' || value === 'barline' || value === 'none' ? value : undefined; })(),
    metadata,
    ...(pageSetup ? { pageSetup } : {}),
    ...(partLayouts ? { partLayouts } : {}),
    ...(isConcertScore(doc) ? { concertPitch: true } : {}),
    index: { measureIds, voiceIds, eventIds },
    slurs: collectors.slurs,
    beams: collectors.beams,
    tuplets: collectors.tuplets,
    chordGroups: collectors.chordGroups,
    graceNotes: collectors.graceNotes,
    lyricLines: collectors.lyricLines,
    layoutHints: collectors.layoutHints,
    tremolos: collectors.tremolos,
    glissandos: collectors.glissandos,
    arpeggios: collectors.arpeggios,
    fermataEventIds: collectors.fermataEventIds,
    swingRatio: swingPlayback.swingRatio,
    swingUnit: swingPlayback.swingUnit,
    revision: 1,
  };
  // A program that writes beams leaves a note without one on purpose; a file without any says nothing.
  if (doc.getElementsByTagName('beam').length === 0) addDefaultBeams(document);
  joinAcrossStaves(document, collectors, doc);
  return document;
}
