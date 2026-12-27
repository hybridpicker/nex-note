'use client';

import { useEffect, useState } from 'react';

import type { CommandCenterAction } from '@/components/CommandCenter';
import { useI18n } from '@/lib/i18n';
import { cellLabel, getKeySheet, KEY_SHEET_EVENT, setKeySheet } from '@/src/score-input/key-sheets';

/** The keypad layout or the letters that are open now: every key with what it does, also to click. */
export default function KeySheetPanel({ actions }: { actions: CommandCenterAction[] }) {
  const { t } = useI18n();
  const [sheet, setSheet] = useState(getKeySheet);
  useEffect(() => {
    const read = () => setSheet(getKeySheet());
    window.addEventListener(KEY_SHEET_EVENT, read);
    return () => window.removeEventListener(KEY_SHEET_EVENT, read);
  }, []);
  if (!sheet) return null;
  return (
    <section className="nex-key-sheet" aria-label={t(sheet.title)} data-testid="key-sheet">
      <header>
        <strong role="status">{t(sheet.title)}</strong>
        <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => setKeySheet(null)}>
          {t('panel.close')} <kbd>{sheet.once ? 'esc' : 'F7'}</kbd>
        </button>
      </header>
      <div>
        {Object.entries(sheet.keys).map(([cell, id]) => {
          const action = actions.find((entry) => entry.id === id);
          return action && (
            <button
              key={cell}
              type="button"
              disabled={action.disabled}
              title={action.disabledReason}
              // The score keeps the focus, so that the next key still reaches it.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                if (sheet.once) setKeySheet(null);
                action.onRun();
              }}
            >
              <kbd>{cellLabel(sheet, cell)}</kbd>
              <span>{action.title}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
