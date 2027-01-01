'use client';

import { useState } from 'react';
import { looksLikeAbc } from '@/lib/abc-import';
import { useI18n } from '@/lib/i18n';
import ModalPanel from './ModalPanel';

interface Props {
  onClose: () => void;
  onOpen: (text: string) => void;
}

const EXAMPLE = 'X:1\nT:Scale\nM:4/4\nL:1/4\nK:C\n"C"C D E F | "G7"G A B c |]';

/** A tune as text, for example from the answer of a chat, becomes a score. */
export default function AbcTextDialog({ onClose, onOpen }: Props) {
  const { t } = useI18n();
  const [text, setText] = useState('');
  const readable = looksLikeAbc(text);
  const accept = () => { if (readable) onOpen(text); };
  return (
    <ModalPanel
      title={t('abcText.title')}
      testId="abc-text-dialog"
      width="max-w-xl"
      onClose={onClose}
      footer={(
        <>
          <button type="button" onClick={onClose} className="h-10 rounded-lg border border-nex-border bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50">{t('dialog.cancel')}</button>
          <button type="button" disabled={!readable} onClick={accept} className="h-10 rounded-lg bg-nex-accent px-4 text-sm font-semibold text-white hover:brightness-110 disabled:opacity-40">{t('abcText.open')}</button>
        </>
      )}
    >
      <label className="block text-sm font-semibold text-nex-ink">
        {t('abcText.label')}
        <textarea
          autoFocus rows={12} value={text} placeholder={EXAMPLE} spellCheck={false} autoCapitalize="off" autoCorrect="off"
          onChange={(event) => setText(event.target.value)}
          className="mt-2 w-full rounded-lg border border-nex-border bg-white px-3 py-2 font-mono text-sm font-normal text-nex-ink outline-none focus:border-nex-accent"
        />
      </label>
      <p role="status" className="mt-2 text-sm text-slate-600">{text.trim() && !readable ? t('abcText.notAbc') : t('abcText.hint')}</p>
    </ModalPanel>
  );
}
