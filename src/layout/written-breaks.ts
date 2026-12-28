import type { ScoreDocumentModel } from '@/src/score-core/model/types';
import type { ScoreCommand } from '@/src/shared/schemas/score-command';

export interface WrittenBreak { measureNumber: number; kind: 'system' | 'page' }

/** Breaks written into the score, or into the layout of one part, not the ones the page needs anyway. */
export function writtenBreaksOf(document: ScoreDocumentModel | null | undefined, partId?: string | null): WrittenBreak[] {
  const breaks = new Map<number, WrittenBreak['kind']>();
  if (partId) {
    const layout = document?.partLayouts?.[partId];
    layout?.systemBreaks?.forEach((bar) => breaks.set(bar, 'system'));
    layout?.pageBreaks?.forEach((bar) => breaks.set(bar, 'page'));
    return [...breaks].map(([measureNumber, kind]) => ({ measureNumber, kind }));
  }
  document?.score.parts.forEach((part) => part.staves.forEach((staff) => staff.measures.forEach((measure) => {
    if (measure.print?.newPage) breaks.set(measure.measureNumber, 'page');
    else if (measure.print?.newSystem && !breaks.has(measure.measureNumber)) breaks.set(measure.measureNumber, 'system');
  })));
  return [...breaks].map(([measureNumber, kind]) => ({ measureNumber, kind }));
}

/** Takes every break of the score away, in one step for undo. */
export function removeBreaks(breaks: readonly WrittenBreak[]): ScoreCommand[] {
  return breaks.flatMap(({ measureNumber, kind }): ScoreCommand[] => [
    { type: 'setSystemBreak', measureNumber, value: false },
    ...(kind === 'page' ? [{ type: 'setPageBreak', measureNumber, value: false } as const] : []),
  ]);
}
