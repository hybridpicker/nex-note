import { useEffect, useRef } from 'react';
import { ActionRefused, type LiveAction, type LiveActionAnswer } from '@/src/nex-note/agent/live-action';
import type { LiveEdit, LiveEditAnswer } from '@/src/nex-note/agent/live-edit';

const LIVE_ROUTE = '/api/local-agent/live';

function toServer(body: Record<string, unknown>) {
  return fetch(LIVE_ROUTE, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }).catch(() => null);
}

/**
 * Listens for the edits and requests of an agent on this computer and answers each. `onReconnect` runs when the server
 * was away: it may have started again and know nothing of the score.
 */
export function useLiveAgent({ enabled, windowId, hasScore, onEdit, onAction, onReconnect }: {
  enabled: boolean;
  windowId: string;
  hasScore: boolean;
  onEdit: (edit: LiveEdit) => LiveEditAnswer;
  onAction: (action: LiveAction) => Promise<Record<string, unknown>>;
  onReconnect: () => void;
}) {
  const handlersRef = useRef({ onEdit, onAction, onReconnect });
  handlersRef.current = { onEdit, onAction, onReconnect };

  useEffect(() => {
    if (!enabled || typeof EventSource === 'undefined') return;
    const source = new EventSource(`${LIVE_ROUTE}?window=${windowId}`);
    let opened = false;
    // One after the other: an agent may ask for a page while the score is still being opened.
    let actions = Promise.resolve();
    source.addEventListener('open', () => {
      if (opened) handlersRef.current.onReconnect();
      opened = true;
    });
    source.addEventListener('edit', (event) => {
      const edit = JSON.parse((event as MessageEvent<string>).data) as LiveEdit;
      let answer: LiveEditAnswer;
      try {
        answer = handlersRef.current.onEdit(edit);
      } catch (error) {
        answer = { status: 'rejected', reason: error instanceof Error ? error.message : String(error) };
      }
      void toServer({ window: windowId, edit: edit.id, answer });
    });
    source.addEventListener('action', (event) => {
      const action = JSON.parse((event as MessageEvent<string>).data) as LiveAction;
      actions = actions.then(async () => {
        let answer: LiveActionAnswer;
        try {
          answer = { status: 'done', result: await handlersRef.current.onAction(action) };
        } catch (error) {
          if (!(error instanceof ActionRefused)) console.error('Agent action failed:', error);
          answer = { status: 'refused', reason: error instanceof Error ? error.message : String(error) };
        }
        await toServer({ window: windowId, action: action.id, answer });
      });
    });
    return () => source.close();
  }, [enabled, windowId]);

  // A score is announced with its music (`/api/score-session`); that it is closed only here.
  useEffect(() => {
    if (!enabled || !hasScore) return;
    return () => { void toServer({ window: windowId, closed: true }); };
  }, [enabled, hasScore, windowId]);
}
