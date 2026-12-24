import type { MidiImportAnalysis } from '@/src/nex-note/midi/analyze-midi';
import type { ParsedIntentJson } from '@/src/nex-note/intent/parse-intent-json';
import type { ScoreDocumentModel } from '@/src/score-core/model/types';
import type { ScoreCommand } from '@/src/shared/schemas/score-command';

export interface MidiReconstructionIntent extends ParsedIntentJson {
  commands: ScoreCommand[];
}

function titleFromFilename(filename?: string | null) {
  if (!filename) return null;
  const stem = filename.replace(/\.[^.]+$/, '').replace(/\s*\(\d+\)\s*$/, '').trim();
  return stem || null;
}

function primaryPartId(document: ScoreDocumentModel) {
  return document.score.parts[0]?.sourcePartId ?? document.score.parts[0]?.id ?? null;
}

function buildProfileCommands(document: ScoreDocumentModel, analysis?: MidiImportAnalysis | null, filename?: string | null): ScoreCommand[] {
  const commands: ScoreCommand[] = [];
  const title = titleFromFilename(filename);
  if (title && !document.metadata.title) commands.push({ type: 'setTitle', title });
  if (analysis?.tempoBpm) commands.push({ type: 'setTempo', bpm: analysis.tempoBpm });
  if (analysis?.timeSignature) {
    const firstMeasure = document.score.parts[0]?.staves[0]?.measures[0];
    const current = firstMeasure?.attributes.find((attribute) => attribute.time)?.time;
    if (!current || current.beats !== analysis.timeSignature.beats || current.beatType !== analysis.timeSignature.beatType) {
      commands.push({
        type: 'setTimeSignature',
        beats: analysis.timeSignature.beats,
        beatType: analysis.timeSignature.beatType,
        measureNumber: firstMeasure?.measureNumber ?? 1,
      });
    }
  }

  const partId = primaryPartId(document);
  if (partId && analysis?.profile === 'piano' && document.score.parts.length === 1) {
    commands.push({ type: 'setPartName', partId, name: 'Piano' });
    commands.push({ type: 'setInstrumentName', partId, instrumentName: 'Piano' });
  }
  if (partId && analysis?.profile === 'lead-sheet' && document.score.parts.length === 1) {
    commands.push({ type: 'setPartName', partId, name: 'Lead' });
  }

  return commands;
}

export function generateMidiReconstructionIntent(
  document: ScoreDocumentModel,
  params?: { analysis?: MidiImportAnalysis | null; filename?: string | null; locale?: string | null },
): MidiReconstructionIntent {
  const analysis = params?.analysis ?? null;
  // Breaks and staff distances are no part of a MIDI file: the bars fill the lines by themselves (FB3).
  const commands = buildProfileCommands(document, analysis, params?.filename);
  const german = params?.locale === 'de';
  const summary = analysis?.summary ?? 'MIDI import analyzed after conversion.';
  return {
    commands,
    explanation: german
      ? `MIDI-Rekonstruktion vorbereitet: ${summary}`
      : `MIDI reconstruction prepared: ${summary}`,
    confidence: 'high',
    ambiguities: analysis?.warnings ?? [],
    plan: [
      'Analyze MIDI tracks and timing',
      `Apply ${analysis?.quantization ?? 'auto'} readability target`,
      'Normalize metadata and tempo',
      'Keep the converted notes editable',
    ],
  };
}
