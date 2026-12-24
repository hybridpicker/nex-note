import type { ScoreDocumentModel } from '@/src/score-core/model/types';

/** True when something in the score is different; counting up the revision alone is not. */
export function coreDocumentsDifferIgnoringRevision(
  current: ScoreDocumentModel | null,
  next: ScoreDocumentModel | null,
) {
  if (current == null || next == null) return current !== next;
  const { revision: _currentRevision, ...currentValue } = current;
  const { revision: _nextRevision, ...nextValue } = next;
  return JSON.stringify(currentValue) !== JSON.stringify(nextValue);
}
