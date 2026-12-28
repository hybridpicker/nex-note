import { useEffect, useRef } from 'react';
import type { LiveEdit, LiveEditAnswer } from '@/src/nex-note/agent/live-edit';

const LIVE_ROUTE = '/api/local-agent/live';

/**
 * Listens for the edits of an agent on this computer and answers each. `onReconnect` runs when the server was away: it
 * may have started again and know nothing of the score.
 */
export function useLiveAgent({ enabled, windowId, onEdit, onReconnect }: {
  enabled: boolean;
  windowId: string;
  onEdit: (edit: LiveEdit) => LiveEditAnswer;
  onReconnect: () => void;
}) {
  const onEditRef = useRef(onEdit);
  const onReconnectRef = useRef(onReconnect);
  onEditRef.current = onEdit;
  onReconnectRef.current = onReconnect;

  useEffect(() => {
    if (!enabled || typeof EventSource === 'undefined') return;
    const source = new EventSource(`${LIVE_ROUTE}?window=${windowId}`);
    let opened = false;
    source.addEventListener('open', () => {
      if (opened) onReconnectRef.current();
      opened = true;
    });
    source.addEventListener('edit', (event) => {
      const edit = JSON.parse((event as MessageEvent<string>).data) as LiveEdit;
      let answer: LiveEditAnswer;
      try {
        answer = onEditRef.current(edit);
      } catch (error) {
        answer = { status: 'rejected', reason: error instanceof Error ? error.message : String(error) };
      }
      void fetch(LIVE_ROUTE, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ window: windowId, edit: edit.id, answer }),
      }).catch(() => {});
    });
    return () => source.close();
  }, [enabled, windowId]);
}
