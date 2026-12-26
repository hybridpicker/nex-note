import type { ScoreDocumentModel } from '../model/types';
import { buildSemanticSelectionEntries, type SemanticSelectionEntry } from './note-editor';

/** What the notes to select have in common with the selected one. */
export interface SelectMoreCriteria {
  pitch: boolean;
  noteName: boolean;
  value: boolean;
  beat: boolean;
  voice: boolean;
  staff: boolean;
  /** Of a chord: every note, or only its highest or lowest one. */
  tones: 'all' | 'top' | 'bottom';
}

const STEPS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const height = (note: SemanticSelectionEntry) => note.octave * 12 + (STEPS[note.step] ?? 0) + note.alter;
const onset = (note: SemanticSelectionEntry) => note.timestampNum / Math.max(note.timestampDen, 1);
const chordOf = (note: SemanticSelectionEntry) => `${note.corePartId}|${note.staffIndex}|${note.voiceId}|${note.measureNumber}|${onset(note).toFixed(6)}`;

/**
 * The notes like `reference` (rests, when it is a rest), as in MuseScore's Select > More. `within`
 * limits them to a selection; without it the whole score is searched.
 */
export function selectMore(document: ScoreDocumentModel, reference: SemanticSelectionEntry, criteria: SelectMoreCriteria, within?: ReadonlySet<string>): SemanticSelectionEntry[] {
  const graceIds = new Set((document.graceNotes ?? []).map((grace) => grace.eventId));
  const isGrace = graceIds.has(reference.coreEntityId);
  const candidates = buildSemanticSelectionEntries(document).filter((note) => note.isRest === reference.isRest && graceIds.has(note.coreEntityId) === isGrace);
  const ends = new Map<string, SemanticSelectionEntry>();
  if (criteria.tones !== 'all' && !reference.isRest) {
    const direction = criteria.tones === 'top' ? 1 : -1;
    for (const note of candidates) {
      const end = ends.get(chordOf(note));
      if (!end || direction * (height(note) - height(end)) > 0) ends.set(chordOf(note), note);
    }
  }
  return candidates.filter((note) => (
    (!within || within.has(note.coreEntityId))
    && (!criteria.staff || (note.corePartId === reference.corePartId && note.staffIndex === reference.staffIndex))
    && (!criteria.voice || note.voiceId === reference.voiceId)
    && (!criteria.value || (note.durationType === reference.durationType && Boolean(note.isDotted) === Boolean(reference.isDotted)))
    && (!criteria.beat || Math.abs(onset(note) - onset(reference)) < 1e-6)
    && (reference.isRest || !criteria.noteName || note.step === reference.step)
    && (reference.isRest || !criteria.pitch || (note.drumKey === reference.drumKey && height(note) === height(reference)))
    && (ends.size === 0 || ends.get(chordOf(note)) === note)
  ));
}
