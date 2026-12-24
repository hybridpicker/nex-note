import { scoreFingerprint } from '@/src/score-core/score-fingerprint';
import { resolveScoreSessionXml, storeScoreSession } from '@/src/nex-note/server/score-session-cache';

export interface ScoreRequestPayload {
  xml?: string;
  scoreKey?: string | null;
  scoreRevision?: number | null;
  /** The score the client has open; without it another window with a file of the same name could answer. */
  scoreFingerprint?: string | null;
}

export function resolveScoreRequestXml(payload: ScoreRequestPayload) {
  const directXml = typeof payload.xml === 'string' && payload.xml.trim().length > 0
    ? payload.xml
    : null;

  if (directXml) {
    if (payload.scoreKey) {
      storeScoreSession({
        scoreKey: payload.scoreKey,
        revision: typeof payload.scoreRevision === 'number' ? payload.scoreRevision : 0,
        xml: directXml,
      });
    }
    return directXml;
  }

  const sessionXml = resolveScoreSessionXml(
    payload.scoreKey,
    typeof payload.scoreRevision === 'number' ? payload.scoreRevision : null,
  );
  return sessionXml && payload.scoreFingerprint && scoreFingerprint(sessionXml) !== payload.scoreFingerprint ? null : sessionXml;
}
