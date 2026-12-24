'use client';

import { useEffect, useRef, useState } from 'react';
import { useI18n } from '@/lib/i18n';
import { DEFAULT_PAGE_SETUP, isLandscape, PAPER_SIZES, pageSetupProblem, paperOf, STAFF_SIZES, type PageSetup } from '@/src/layout/page-setup';
import ModalPanel from './ModalPanel';

interface Props {
  setup: PageSetup | undefined;
  onClose: () => void;
  onApply: (setup: PageSetup) => void;
}

interface PanelProps {
  setup: PageSetup | undefined;
  onApply: (setup: PageSetup) => void;
  onPrint: () => void;
}

const FIELD = 'h-9 w-full rounded-lg border border-nex-border bg-white px-3 text-sm text-nex-ink outline-none focus:border-nex-accent';
const SIDES = ['top', 'left', 'right', 'bottom'] as const;
const PLACE = { top: 'col-start-2 row-start-1', left: 'col-start-1 row-start-2 self-center', right: 'col-start-3 row-start-2 self-center', bottom: 'col-start-2 row-start-3' } as const;

const typedMargins = (setup: PageSetup) => Object.fromEntries(SIDES.map((side) => [side, String(setup.margins[side])])) as Record<typeof SIDES[number], string>;
const samePage = (left: PageSetup, right: PageSetup) => left.width === right.width && left.height === right.height && left.staffSize === right.staffSize && SIDES.every((side) => left.margins[side] === right.margins[side]);

function usePageDraft(setup: PageSetup | undefined) {
  const [page, change] = useState<PageSetup>(() => structuredClone(setup ?? DEFAULT_PAGE_SETUP));
  // What is typed, until it is a number: "1" on the way to "15" must not be corrected.
  const [typed, setTyped] = useState(() => typedMargins(setup ?? DEFAULT_PAGE_SETUP));
  const changeMargin = (side: typeof SIDES[number], text: string) => {
    setTyped((current) => ({ ...current, [side]: text }));
    const value = text.trim() === '' ? Number.NaN : Number(text.replace(',', '.'));
    change((current) => ({ ...current, margins: { ...current.margins, [side]: value } }));
  };
  const load = (next: PageSetup) => { change(structuredClone(next)); setTyped(typedMargins(next)); };
  return { page, typed, change, changeMargin, load, problem: pageSetupProblem(page) };
}

function PageSetupFields({ draft }: { draft: ReturnType<typeof usePageDraft> }) {
  const { t, locale } = useI18n();
  const { page, typed, change, changeMargin, problem } = draft;
  const paper = paperOf(page);
  const mm = (value: number) => `${value.toLocaleString(locale, { maximumFractionDigits: 1 })} mm`;
  const scale = 88 / Math.max(page.width, page.height);
  const inner = (value: number) => (Number.isFinite(value) ? Math.max(0, value) * scale : 0);
  return (
    <>
      <label className="block text-sm font-semibold text-nex-ink">
        {t('pageSetup.paper')}
        <select
          className={`mt-2 font-normal ${FIELD}`}
          value={paper?.id ?? 'custom'}
          onChange={(event) => {
            const next = PAPER_SIZES.find((entry) => entry.id === event.target.value);
            if (next) change((current) => ({ ...current, ...(isLandscape(current) ? { width: next.height, height: next.width } : { width: next.width, height: next.height }) }));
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
          onChange={(event) => change((current) => (isLandscape(current) === (event.target.value === 'landscape') ? current : { ...current, width: current.height, height: current.width }))}
        >
          <option value="portrait">{t('pageSetup.portrait')}</option>
          <option value="landscape">{t('pageSetup.landscape')}</option>
        </select>
      </label>

      <fieldset className="mt-5 border-t border-nex-border pt-4">
        <legend className="sr-only">{t('pageSetup.margins')}</legend>
        <p aria-hidden="true" className="text-sm font-semibold text-nex-ink">{t('pageSetup.margins')} <span className="font-normal text-slate-600">(mm)</span></p>
        <div className="mx-auto mt-3 grid w-fit grid-cols-[64px_92px_64px] grid-rows-[auto_96px_auto] justify-items-center gap-2.5">
          {SIDES.map((side) => (
            <input
              key={side}
              type="text"
              inputMode="decimal"
              aria-label={t(`pageSetup.${side}`)}
              title={t(`pageSetup.${side}`)}
              value={typed[side]}
              aria-invalid={!Number.isFinite(page.margins[side])}
              onChange={(event) => changeMargin(side, event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
                event.preventDefault();
                changeMargin(side, String(Math.max(0, (Number.isFinite(page.margins[side]) ? page.margins[side] : 0) + (event.key === 'ArrowUp' ? 1 : -1))));
              }}
              className={`h-9 w-16 rounded-lg border border-nex-border px-2 text-center text-sm text-nex-ink outline-none focus:border-nex-accent aria-[invalid=true]:border-red-400 ${PLACE[side]}`}
            />
          ))}
          <div aria-hidden="true" className="relative col-start-2 row-start-2 self-center border border-slate-700 bg-white" style={{ width: page.width * scale, height: page.height * scale }}>
            <div className="absolute border border-indigo-300 bg-indigo-50" style={{ left: inner(page.margins.left), right: inner(page.margins.right), top: inner(page.margins.top), bottom: inner(page.margins.bottom) }} />
          </div>
        </div>
      </fieldset>

      <label className="mt-5 block border-t border-nex-border pt-4 text-sm font-semibold text-nex-ink">
        {t('pageSetup.staffSize')}
        <select className={`mt-2 font-normal ${FIELD}`} value={String(page.staffSize)} onChange={(event) => change((current) => ({ ...current, staffSize: Number(event.target.value) }))}>
          {[...new Set([...STAFF_SIZES, page.staffSize])].sort((left, right) => left - right).map((size) => <option key={size} value={String(size)}>{mm(size)}</option>)}
        </select>
      </label>
      <p role="status" className="mt-3 min-h-5 text-sm text-red-700">{problem ? t('pageSetup.problem') : ''}</p>
    </>
  );
}

/** Paper, orientation, margins and staff size of the open score. */
export default function PageSetupDialog({ setup, onClose, onApply }: Props) {
  const { t } = useI18n();
  const draft = usePageDraft(setup);
  const apply = () => { if (!draft.problem) onApply(draft.page); };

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
            onClick={() => draft.load(DEFAULT_PAGE_SETUP)}
          >
            {t('pageSetup.reset')}
          </button>
          <button type="button" className="h-10 rounded-lg border border-nex-border bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50" onClick={onClose}>{t('dialog.cancel')}</button>
          <button type="button" disabled={Boolean(draft.problem)} className="h-10 rounded-lg bg-nex-accent px-4 text-sm font-semibold text-white hover:brightness-110 disabled:opacity-40" onClick={apply}>{t('instruments.apply')}</button>
        </>
      )}
    >
      <PageSetupFields draft={draft} />
    </ModalPanel>
  );
}

/** The same fields beside the pages (board screen 04): a change is drawn at once and is one step to undo. */
export function PageLayoutPanel({ setup, onApply, onPrint }: PanelProps) {
  const { t } = useI18n();
  const draft = usePageDraft(setup);
  const { page, problem, load } = draft;
  const shown = setup ?? DEFAULT_PAGE_SETUP;
  const latest = useRef({ onApply, load });
  latest.current = { onApply, load };

  useEffect(() => {
    if (problem || samePage(page, shown)) return undefined;
    // A margin is typed digit by digit; the score follows when the typing rests.
    const timer = window.setTimeout(() => latest.current.onApply(page), 400);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, problem]);

  // Undo, or another part, brings another page.
  const shownKey = JSON.stringify([shown.width, shown.height, shown.staffSize, SIDES.map((side) => shown.margins[side])]);
  useEffect(() => {
    if (!samePage(page, shown)) latest.current.load(shown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shownKey]);

  return (
    <aside className="nex-workspace-panel flex w-[280px] shrink-0 flex-col overflow-y-auto border-l border-nex-border bg-white p-5" data-testid="page-layout-panel" aria-label={t('pageSetup.title')}>
      <h2 className="mb-4 border-b border-nex-border pb-4 text-lg font-semibold text-nex-ink">{t('pageSetup.title')}</h2>
      <PageSetupFields draft={draft} />
      <button type="button" className="mt-2 h-11 shrink-0 rounded-lg bg-nex-accent px-4 text-sm font-semibold text-white hover:brightness-110" onClick={onPrint}>{t('pageSetup.print')}</button>
      <button type="button" className="mt-2 h-10 shrink-0 rounded-lg text-sm font-medium text-slate-600 hover:text-nex-ink" onClick={() => load(DEFAULT_PAGE_SETUP)}>{t('pageSetup.reset')}</button>
    </aside>
  );
}
