'use client';

import { useState } from 'react';
import { useI18n } from '@/lib/i18n';
import { DEFAULT_PAGE_SETUP, isLandscape, PAPER_SIZES, pageSetupProblem, paperOf, STAFF_SIZES, type PageSetup } from '@/src/layout/page-setup';
import ModalPanel from './ModalPanel';

interface Props {
  setup: PageSetup | undefined;
  onClose: () => void;
  onApply: (setup: PageSetup) => void;
}

const FIELD = 'h-9 w-full rounded-lg border border-nex-border bg-white px-3 text-sm text-nex-ink outline-none focus:border-nex-accent';
const SIDES = ['top', 'left', 'right', 'bottom'] as const;
const PLACE = { top: 'col-start-2 row-start-1', left: 'col-start-1 row-start-2 self-center', right: 'col-start-3 row-start-2 self-center', bottom: 'col-start-2 row-start-3' } as const;

/** Paper, orientation, margins and staff size of the open score. */
export default function PageSetupDialog({ setup, onClose, onApply }: Props) {
  const { t, locale } = useI18n();
  const [page, setPage] = useState<PageSetup>(() => structuredClone(setup ?? DEFAULT_PAGE_SETUP));
  // What is typed, until it is a number: "1" on the way to "15" must not be corrected.
  const [typed, setTyped] = useState(() => Object.fromEntries(SIDES.map((side) => [side, String((setup ?? DEFAULT_PAGE_SETUP).margins[side])])) as Record<typeof SIDES[number], string>);
  const paper = paperOf(page);
  const problem = pageSetupProblem(page);
  const mm = (value: number) => `${value.toLocaleString(locale, { maximumFractionDigits: 1 })} mm`;
  const apply = () => { if (!problem) onApply(page); };
  const setMargin = (side: typeof SIDES[number], text: string) => {
    setTyped((current) => ({ ...current, [side]: text }));
    const value = text.trim() === '' ? Number.NaN : Number(text.replace(',', '.'));
    setPage((current) => ({ ...current, margins: { ...current.margins, [side]: value } }));
  };
  const scale = 96 / Math.max(page.width, page.height);
  const inner = (value: number) => (Number.isFinite(value) ? Math.max(0, value) * scale : 0);

  return (
    <ModalPanel
      title={t('pageSetup.title')}
      testId="page-setup-dialog"
      width="max-w-md"
      onClose={onClose}
      onSubmit={apply}
      footer={(
        <>
          <button
            type="button"
            className="mr-auto h-10 rounded-lg px-2 text-sm font-medium text-slate-600 hover:text-nex-ink"
            onClick={() => {
              setPage(structuredClone(DEFAULT_PAGE_SETUP));
              setTyped(Object.fromEntries(SIDES.map((side) => [side, String(DEFAULT_PAGE_SETUP.margins[side])])) as Record<typeof SIDES[number], string>);
            }}
          >
            {t('pageSetup.reset')}
          </button>
          <button type="button" className="h-10 rounded-lg border border-nex-border bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50" onClick={onClose}>{t('dialog.cancel')}</button>
          <button type="button" disabled={Boolean(problem)} className="h-10 rounded-lg bg-nex-accent px-4 text-sm font-semibold text-white hover:brightness-110 disabled:opacity-40" onClick={apply}>{t('instruments.apply')}</button>
        </>
      )}
    >
      <label className="block text-sm font-semibold text-nex-ink">
        {t('pageSetup.paper')}
        <select
          className={`mt-2 font-normal ${FIELD}`}
          value={paper?.id ?? 'custom'}
          onChange={(event) => {
            const next = PAPER_SIZES.find((entry) => entry.id === event.target.value);
            if (next) setPage((current) => ({ ...current, ...(isLandscape(current) ? { width: next.height, height: next.width } : { width: next.width, height: next.height }) }));
          }}
        >
          {PAPER_SIZES.map((entry) => <option key={entry.id} value={entry.id}>{`${entry.name} (${entry.width.toLocaleString(locale)} × ${entry.height.toLocaleString(locale)} mm)`}</option>)}
          {!paper && <option value="custom">{`${t('pageSetup.custom')} (${page.width.toLocaleString(locale)} × ${page.height.toLocaleString(locale)} mm)`}</option>}
        </select>
      </label>
      <label className="mt-3 block text-sm font-semibold text-nex-ink">
        {t('pageSetup.orientation')}
        <select
          className={`mt-2 font-normal ${FIELD}`}
          value={isLandscape(page) ? 'landscape' : 'portrait'}
          onChange={(event) => setPage((current) => (isLandscape(current) === (event.target.value === 'landscape') ? current : { ...current, width: current.height, height: current.width }))}
        >
          <option value="portrait">{t('pageSetup.portrait')}</option>
          <option value="landscape">{t('pageSetup.landscape')}</option>
        </select>
      </label>

      <fieldset className="mt-5 border-t border-nex-border pt-4">
        <legend className="sr-only">{t('pageSetup.margins')}</legend>
        <p aria-hidden="true" className="text-sm font-semibold text-nex-ink">{t('pageSetup.margins')} <span className="font-normal text-slate-600">(mm)</span></p>
        <div className="mx-auto mt-3 grid w-fit grid-cols-[72px_112px_72px] grid-rows-[auto_112px_auto] justify-items-center gap-3">
          {SIDES.map((side) => (
            <input
              key={side}
              type="text"
              inputMode="decimal"
              aria-label={t(`pageSetup.${side}`)}
              title={t(`pageSetup.${side}`)}
              value={typed[side]}
              aria-invalid={!Number.isFinite(page.margins[side])}
              onChange={(event) => setMargin(side, event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
                event.preventDefault();
                setMargin(side, String(Math.max(0, (Number.isFinite(page.margins[side]) ? page.margins[side] : 0) + (event.key === 'ArrowUp' ? 1 : -1))));
              }}
              className={`h-9 w-[72px] rounded-lg border border-nex-border px-2 text-center text-sm text-nex-ink outline-none focus:border-nex-accent aria-[invalid=true]:border-red-400 ${PLACE[side]}`}
            />
          ))}
          <div aria-hidden="true" className="relative col-start-2 row-start-2 self-center border border-slate-700 bg-white" style={{ width: page.width * scale, height: page.height * scale }}>
            <div className="absolute border border-indigo-300 bg-indigo-50" style={{ left: inner(page.margins.left), right: inner(page.margins.right), top: inner(page.margins.top), bottom: inner(page.margins.bottom) }} />
          </div>
        </div>
      </fieldset>

      <label className="mt-5 block border-t border-nex-border pt-4 text-sm font-semibold text-nex-ink">
        {t('pageSetup.staffSize')}
        <select className={`mt-2 font-normal ${FIELD}`} value={String(page.staffSize)} onChange={(event) => setPage((current) => ({ ...current, staffSize: Number(event.target.value) }))}>
          {[...new Set([...STAFF_SIZES, page.staffSize])].sort((left, right) => left - right).map((size) => <option key={size} value={String(size)}>{mm(size)}</option>)}
        </select>
      </label>
      <p role="status" className="mt-3 min-h-5 text-sm text-red-700">{problem ? t('pageSetup.problem') : ''}</p>
    </ModalPanel>
  );
}
