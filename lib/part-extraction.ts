import { importMusicXmlToCore } from '@/src/musicxml-adapter/import/import-musicxml';
import { partViewOf } from '@/src/score-core/part-view';

/**
 * One part as a file of its own: what the view of the part shows, with its own breaks, page and collected rests, and
 * as its player reads it, never in concert pitch.
 */
export function extractPartMusicXml(scoreXml: string, partId: string) {
  const view = partViewOf(importMusicXmlToCore(scoreXml), scoreXml, partId, { collectRests: true, forPlayer: true, nameAtTheHead: false });
  if (!view) throw new Error(`Part ${partId} was not found in the score.`);
  return view.xml;
}

export function buildExtractedPartFilename(filename: string, partName: string) {
  const baseName = filename.replace(/\.[^.]+$/, '') || 'score';
  const extension = filename.match(/\.[^.]+$/)?.[0] ?? '.musicxml';
  const normalizedPart = partName
    .trim()
    .replace(/[^\w.-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    || 'part';
  return `${baseName}-${normalizedPart}${extension}`;
}
