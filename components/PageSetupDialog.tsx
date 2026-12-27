'use client';

import { useEffect, useRef, useState } from 'react';
import { useI18n, type TranslationKey } from '@/lib/i18n';
import { PanelSection } from '@/components/PanelSection';
import type { ScoreCommand } from '@/lib/score-commands';
import type { ScoreDocumentModel } from '@/src/score-core/model/types';
import { DEFAULT_PAGE_SETUP, isLandscape, PAPER_SIZES, pageSetupProblem, paperOf, STAFF_SIZES, SYSTEM_DISTANCES, type PageSetup } from '@/src/layout/page-setup';
import ModalPanel from './ModalPanel';

interface Props {
  setup: PageSetup | undefined;
  onClose: () => void;
  onApply: (setup: PageSetup) => void;
}

interface PanelProps {
  setup: PageSetup | undefined;
  onApply: (setup: PageSetup) => void;
  document: ScoreDocumentModel;
  onApplyCommands: (commands: ScoreCommand[], label?: string) => void;
}

const FIELD = 'h-9 w-full rounded-lg border border-nex-border bg-white px-3 text-sm text-nex-ink outline-none focus:border-nex-accent';
const SIDES = ['top', 'left', 'right', 'bottom'] as const;
const PLACE = { top: 'col-start-2 row-start-1', left: 'col-start-1 row-start-2 self-center', right: 'col-start-3 row-start-2 self-center', bottom: 'col-start-2 row-start-3' } as const;

const typedMargins = (setup: PageSetup) => Object.fromEntries(SIDES.map((side) => [side, String(setup.margins[side])])) as Record<typeof SIDES[number], string>;
const samePage = (left: PageSetup, right: PageSetup) => left.width === right.width && left.height === right.height && left.staffSize === right.staffSize && left.barNumbers === right.barNumbers && left.systemDistance === right.systemDistance && SIDES.every((side) => left.margins[side] === right.margins[side]);

function usePageDraft(setup: PageSetup | undefined) {
  const [page, change] = useState<PageSetup>(() => structuredClone(setup ?? DEFAULT_PAGE_SETUP));
  /** One margin changes all four. */
  const [linked, setLinked] = useState(false);
  // What is typed, until it is a number: "1" on the way to "15" must not be corrected.
  const [typed, setTyped] = useState(() => typedMargins(setup ?? DEFAULT_PAGE_SETUP));
  const changeMargin = (side: typeof SIDES[number], text: string) => {
    const sides = linked ? SIDES : [side];
    setTyped((current) => ({ ...current, ...Object.fromEntries(sides.map((entry) => [entry, text])) }));
    const value = text.trim() === '' ? Number.NaN : Number(text.replace(',', '.'));
    change((current) => ({ ...current, margins: { ...current.margins, ...Object.fromEntries(sides.map((entry) => [entry, value])) } }));
  };
  const load = (next: PageSetup) => { change(structuredClone(next)); setTyped(typedMargins(next)); };
  return { page, typed, change, changeMargin, load, linked, setLinked, problem: pageSetupProblem(page) };
}

function PageSetupFields({ draft }: { draft: ReturnType<typeof usePageDraft> }) {
  const { t, locale } = useI18n();
  const { page, typed, change, changeMargin, problem, linked, setLinked } = draft;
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
      <fieldset className="mt-4">
        <legend className="text-sm font-semibold text-nex-ink">{t('pageSetup.orientation')}</legend>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {([[false, 'pageSetup.portrait', 'M6 3h12v18H6z'], [true, 'pageSetup.landscape', 'M3 6h18v12H3z']] as const).map(([wide, label, path]) => (
            <button key={label} type="button" aria-pressed={isLandscape(page) === wide}
              onClick={() => change((current) => (isLandscape(current) === wide ? current : { ...current, width: current.height, height: current.width }))}
              className={`flex h-10 items-center justify-center gap-2 rounded-lg text-sm font-medium ${isLandscape(page) === wide ? 'bg-nex-accent-muted text-nex-accent' : 'text-nex-ink hover:bg-nex-surface'}`}>
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinejoin="round" aria-hidden><path d={path} /></svg>{t(label)}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="mt-5 border-t border-nex-border pt-4">
        <legend className="sr-only">{t('pageSetup.margins')}</legend>
        <p className="flex items-center gap-1.5 text-sm font-semibold text-nex-ink">
          <span aria-hidden="true">{t('pageSetup.margins')} <span className="font-normal text-slate-600">(mm)</span></span>
          <button type="button" aria-pressed={linked} aria-label={t('pageSetup.link')} title={t('pageSetup.link')} onClick={() => setLinked((on) => !on)}
            className={`flex h-7 w-7 items-center justify-center rounded-md hover:bg-nex-surface ${linked ? 'bg-nex-accent-muted text-nex-accent' : 'text-slate-500'}`}>
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden><path d="M9 7H7a5 5 0 0 0 0 10h2M15 7h2a5 5 0 0 1 0 10h-2M8 12h8" /></svg>
          </button>
        </p>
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
      <label className="mt-4 block text-sm font-semibold text-nex-ink" title={t('pageSetup.systemDistanceHint')}>
        {t('pageSetup.systemDistance')}
        <select className={`mt-2 font-normal ${FIELD}`} value={page.systemDistance ?? 'auto'} onChange={(event) => {
          const choice = Number(event.target.value);
          change(({ systemDistance: _old, ...current }) => (Number.isFinite(choice) ? { ...current, systemDistance: choice } : current));
        }}>
          <option value="auto">{t('pageSetup.systemDistanceAuto')}</option>
          {[...new Set([...SYSTEM_DISTANCES, ...(page.systemDistance != null ? [page.systemDistance] : [])])].sort((left, right) => left - right).map((distance) => <option key={distance} value={distance}>{mm(distance)}</option>)}
        </select>
      </label>
      <label className="mt-4 block text-sm font-semibold text-nex-ink">
        {t('pageSetup.barNumbers')}
        <select className={`mt-2 font-normal ${FIELD}`} value={page.barNumbers ?? 'system'} onChange={(event) => {
          const choice = event.target.value;
          change(({ barNumbers: _old, ...current }) => (choice === 'bar' || choice === 'none' ? { ...current, barNumbers: choice } : current));
        }}>
          <option value="system">{t('pageSetup.barNumbersSystem')}</option>
          <option value="bar">{t('pageSetup.barNumbersBar')}</option>
          <option value="none">{t('pageSetup.barNumbersNone')}</option>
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

const SPACINGS = [['insp.presetCompact', 72], ['insp.presetBalanced', 96], ['insp.presetRoomy', 112], ['insp.presetChoir', 124]] as const satisfies ReadonlyArray<readonly [TranslationKey, number]>;

/** The same distance between the staves in every bar of every part. */
export function spacingCommands(document: ScoreDocumentModel, value: number): ScoreCommand[] {
  return document.score.parts.flatMap((part) => [...new Set(part.staves.flatMap((staff) => staff.measures.map((measure) => measure.measureNumber)))]
    .map((measureNumber): ScoreCommand => ({ type: 'setMeasureLayoutHint', measureNumber, partId: part.sourcePartId, hint: 'staffSpacing', value })));
}

const HEADER_FIELDS = [
  ['title', 'insp.title', (value: string): ScoreCommand => ({ type: 'setTitle', title: value })],
  ['subtitle', 'insp.subtitle', (value: string): ScoreCommand => ({ type: 'setSubtitle', subtitle: value })],
  ['composer', 'insp.composer', (value: string): ScoreCommand => ({ type: 'setComposer', composer: value })],
  ['arranger', 'insp.arranger', (value: string): ScoreCommand => ({ type: 'setArranger', arranger: value })],
  ['lyricist', 'insp.lyricist', (value: string): ScoreCommand => ({ type: 'setLyricist', lyricist: value })],
  ['copyright', 'newScore.field.copyright', (value: string): ScoreCommand => ({ type: 'setCopyright', copyright: value })],
] as const;

/** What stands above the music on the first page; a field is written when it is left. */
function HeaderFields({ document, onApplyCommands }: Pick<PanelProps, 'document' | 'onApplyCommands'>) {
  const { t } = useI18n();
  return (
    <div className="space-y-3">
      {HEADER_FIELDS.map(([field, label, command]) => {
        const written = document.metadata[field] ?? '';
        return (
          <label key={field} className="block text-sm font-medium text-nex-ink">
            {t(label)}
            <input key={written} className={`mt-1.5 font-normal ${FIELD}`} defaultValue={written}
              onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); }}
              onBlur={(event) => { const value = event.target.value.trim(); if (value !== written) onApplyCommands([command(value)], t(label)); }} />
          </label>
        );
      })}
    </div>
  );
}

/** The same fields beside the pages (board screen 04): a change is drawn at once and is one step to undo. */
export function PageLayoutPanel({ setup, onApply, document, onApplyCommands }: PanelProps) {
  const { t } = useI18n();
  const [open, setOpen] = useState<'spacing' | 'header' | null>(null);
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
  const shownKey = JSON.stringify([shown.width, shown.height, shown.staffSize, shown.barNumbers, shown.systemDistance, SIDES.map((side) => shown.margins[side])]);
  useEffect(() => {
    if (!samePage(page, shown)) latest.current.load(shown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shownKey]);

  return (
    <aside className="nex-workspace-panel flex w-[320px] shrink-0 flex-col overflow-y-auto border-l border-nex-border bg-white p-5" data-testid="page-layout-panel" aria-label={t('pageSetup.title')}>
      <h2 className="mb-4 border-b border-nex-border pb-4 text-lg font-semibold text-nex-ink">{t('pageSetup.title')}</h2>
      <PageSetupFields draft={draft} />
      <div className="shrink-0 border-t border-nex-border">
        <PanelSection id="page-spacing" title={t('pageSetup.spacing')} open={open === 'spacing'} onToggle={() => setOpen(open === 'spacing' ? null : 'spacing')}>
          <p className="mb-2 text-xs leading-5 text-slate-600">{t('pageSetup.spacingHint')}</p>
          <div className="grid grid-cols-2 gap-2">
            {SPACINGS.map(([label, value]) => (
              <button key={label} type="button" className="nex-panel-button" onClick={() => onApplyCommands(spacingCommands(document, value), t('pageSetup.spacing'))}>{t(label)}</button>
            ))}
          </div>
        </PanelSection>
        <PanelSection id="page-header" title={t('pageSetup.header')} open={open === 'header'} onToggle={() => setOpen(open === 'header' ? null : 'header')}>
          <HeaderFields document={document} onApplyCommands={onApplyCommands} />
        </PanelSection>
      </div>
      <button type="button" className="mt-2 h-10 shrink-0 rounded-lg text-sm font-medium text-slate-600 hover:text-nex-ink" onClick={() => load(DEFAULT_PAGE_SETUP)}>{t('pageSetup.reset')}</button>
    </aside>
  );
}
