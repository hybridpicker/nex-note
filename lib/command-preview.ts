import { DOMParser } from '@xmldom/xmldom';
import type { ScoreCommand } from '@/lib/score-commands';

/*
 * What a prepared batch of commands changes, in the words of the score: the value that stands there
 * now and the one that would replace it. Only commands with one clear value get a row; the caller
 * counts the rest (`otherCount`) instead of guessing.
 */

export type ChangeKind = 'tempo' | 'key' | 'time' | 'title' | 'subtitle' | 'composer' | 'arranger' | 'transpose';

export interface CommandChange {
  kind: ChangeKind;
  measureNumber: number | null;
  /** Empty when the score has no such value yet. */
  before: string;
  after: string;
}

export interface CommandPreview {
  changes: CommandChange[];
  otherCount: number;
}

type XmlDocument = ReturnType<DOMParser['parseFromString']>;
type XmlElement = NonNullable<XmlDocument['documentElement']>;

function firstText(root: XmlDocument | XmlElement, tag: string) {
  return root.getElementsByTagName(tag)[0]?.textContent?.trim() ?? '';
}

/** The last value `read` finds from the first bar up to `measureNumber` in the first part. */
function valueAt(doc: XmlDocument, measureNumber: number, read: (measure: XmlElement) => string) {
  const part = doc.getElementsByTagName('part')[0];
  let value = '';
  for (const measure of Array.from(part?.getElementsByTagName('measure') ?? [])) {
    const number = Number.parseInt(measure.getAttribute('number') ?? '', 10);
    if (Number.isFinite(number) && number > measureNumber) break;
    value = read(measure as XmlElement) || value;
  }
  return value;
}

function creator(doc: XmlDocument, type: string) {
  return Array.from(doc.getElementsByTagName('creator')).find((entry) => entry.getAttribute('type') === type)?.textContent?.trim() ?? '';
}

function readTempo(doc: XmlDocument) {
  const sound = Array.from(doc.getElementsByTagName('sound')).find((entry) => entry.getAttribute('tempo'));
  const tempo = Number.parseFloat(sound?.getAttribute('tempo') ?? '') || Number.parseFloat(firstText(doc, 'per-minute'));
  return Number.isFinite(tempo) ? String(Math.round(tempo * 100) / 100) : '';
}

export function describeCommandChanges(xml: string, commands: readonly ScoreCommand[]): CommandPreview {
  let doc: XmlDocument | null = null;
  try {
    doc = xml.trim() ? new DOMParser().parseFromString(xml, 'application/xml') : null;
  } catch {
    doc = null;
  }
  const changes: CommandChange[] = [];
  let otherCount = 0;
  const add = (kind: ChangeKind, measureNumber: number | null, before: string, after: string) => changes.push({ kind, measureNumber, before, after });

  for (const command of commands) {
    switch (command.type) {
      case 'setTempo': add('tempo', 1, doc ? readTempo(doc) : '', String(command.bpm)); break;
      case 'setKey': {
        const measure = command.measureNumber ?? 1;
        add('key', measure, doc ? valueAt(doc, measure, (entry) => firstText(entry, 'fifths')) : '', String(command.fifths));
        break;
      }
      case 'setTimeSignature': {
        const measure = command.measureNumber ?? 1;
        const before = doc ? valueAt(doc, measure, (entry) => (firstText(entry, 'beats') ? `${firstText(entry, 'beats')}/${firstText(entry, 'beat-type')}` : '')) : '';
        add('time', measure, before, `${command.beats}/${command.beatType}`);
        break;
      }
      case 'setTitle': add('title', null, doc ? firstText(doc, 'movement-title') || firstText(doc, 'work-title') : '', command.title); break;
      case 'setSubtitle': add('subtitle', null, doc ? firstText(doc, 'work-number') : '', command.subtitle); break;
      case 'setComposer': add('composer', null, doc ? creator(doc, 'composer') : '', command.composer); break;
      case 'setArranger': add('arranger', null, doc ? creator(doc, 'arranger') : '', command.arranger); break;
      case 'transposeDocumentChromatic': add('transpose', null, '', `${command.semitones > 0 ? '+' : '−'}${Math.abs(command.semitones)}`); break;
      case 'transposeByInterval': add('transpose', null, '', command.chromatic == null ? `${command.diatonic > 0 ? '+' : '−'}${Math.abs(command.diatonic)}` : `${command.chromatic > 0 ? '+' : '−'}${Math.abs(command.chromatic)}`); break;
      default: otherCount += 1;
    }
  }
  return { changes, otherCount };
}
