'use client';

import { useMemo, useState } from 'react';
import { useI18n } from '@/lib/i18n';
import type { ScoreDocumentModel } from '@/src/score-core/model/types';
import type { SemanticSelectionEntry } from '@/src/score-core/query/note-editor';
import { selectMore, type SelectMoreCriteria } from '@/src/score-core/query/select-more';
import ModalPanel from './ModalPanel';

interface Props {
  document: ScoreDocumentModel;
  /** The selected note the others are compared with. */
  reference: SemanticSelectionEntry;
  /** The entities of the present selection. */
  selection: ReadonlySet<string>;
  onClose: () => void;
  onSelect: (notes: SemanticSelectionEntry[]) => void;
}

const SAME = ['pitch', 'noteName', 'value', 'beat', 'voice', 'staff'] as const;

/** Select more notes like the selected one, or fewer of a selection. */
export default function SelectMoreDialog({ document, reference, selection, onClose, onSelect }: Props) {
  const { t } = useI18n();
  const several = selection.size > 1;
  const [within, setWithin] = useState(several);
  const [criteria, setCriteria] = useState<SelectMoreCriteria>({ pitch: !several, noteName: false, value: false, beat: false, voice: false, staff: !several, tones: several ? 'top' : 'all' });
  const found = useMemo(() => selectMore(document, reference, criteria, within ? selection : undefined), [criteria, document, reference, selection, within]);
  const accept = () => { if (found.length) onSelect(found); };
  return (
    <ModalPanel
      title={t('selectMore.title')}
      testId="select-more-dialog"
      width="max-w-md"
      onClose={onClose}
      onSubmit={accept}
      footer={(
        <>
          <p role="status" className="mr-auto text-sm text-slate-600">{t(reference.isRest ? 'selectMore.rests' : 'selectMore.notes', { count: String(found.length) })}</p>
          <button type="button" onClick={onClose} className="h-10 rounded-lg border border-nex-border bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50">{t('dialog.cancel')}</button>
          <button type="button" disabled={!found.length} onClick={accept} className="h-10 rounded-lg bg-nex-accent px-4 text-sm font-semibold text-white hover:brightness-110 disabled:opacity-40">{t('selectMore.select')}</button>
        </>
      )}
    >
      <fieldset>
        <legend className="text-sm font-semibold text-nex-ink">{t(reference.isRest ? 'selectMore.sameRest' : 'selectMore.sameNote')}</legend>
        <div className="mt-2 grid grid-cols-2 gap-x-4">
          {SAME.filter((name) => !reference.isRest || (name !== 'pitch' && name !== 'noteName')).map((name) => (
            <label key={name} className="flex h-9 items-center gap-2.5 text-sm text-nex-ink">
              <input type="checkbox" className="h-4 w-4 accent-nex-accent" checked={criteria[name]} onChange={(event) => { const { checked } = event.target; setCriteria((current) => ({ ...current, [name]: checked })); }} />
              {t(`selectMore.${name}`)}
            </label>
          ))}
        </div>
      </fieldset>
      {!reference.isRest && (
        <fieldset className="mt-4 border-t border-nex-border pt-4">
          <legend className="sr-only">{t('selectMore.tones')}</legend>
          <p aria-hidden="true" className="text-sm font-semibold text-nex-ink">{t('selectMore.tones')}</p>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {(['all', 'top', 'bottom'] as const).map((tones) => (
              <button key={tones} type="button" aria-pressed={criteria.tones === tones} onClick={() => setCriteria((current) => ({ ...current, tones }))}
                className={`h-10 rounded-lg px-2 text-sm font-medium ${criteria.tones === tones ? 'bg-nex-accent-muted text-nex-accent' : 'text-nex-ink hover:bg-nex-surface'}`}>
                {t(`selectMore.tones.${tones}`)}
              </button>
            ))}
          </div>
        </fieldset>
      )}
      <label className={`mt-4 flex items-center gap-2.5 border-t border-nex-border pt-4 text-sm text-nex-ink ${several ? '' : 'opacity-50'}`}>
        <input type="checkbox" className="h-4 w-4 accent-nex-accent" disabled={!several} checked={within} onChange={(event) => setWithin(event.target.checked)} />
        {t('selectMore.within')}
      </label>
    </ModalPanel>
  );
}
