'use client';

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useI18n } from '@/lib/i18n';
import { instrumentName } from '@/lib/instrument-names';
import { byNameMatch, getInstrumentDefinition, INSTRUMENT_DEFINITIONS, instrumentSearchText } from '@/lib/new-score';
import { familyGroups, type ArrangedGroup } from '@/src/score-core/family-groups';
import type { ArrangedPart } from '@/src/score-core/part-arrangement';
import type { ScoreDocumentModel } from '@/src/score-core/model/types';
import type { ScoreCommand } from '@/src/shared/schemas/score-command';

interface Row extends ArrangedPart {
  key: string;
  name: string;
  family: string | null;
  staves: number;
  /** What the score calls it, to tell a new name from the old one. */
  givenName?: string;
}

interface Props {
  document: ScoreDocumentModel;
  onClose: () => void;
  /** Applies the command and returns why it was refused, or null. */
  onApply: (command: ScoreCommand) => string | null;
}

const BUTTON = 'h-9 rounded-lg border border-nex-border bg-white px-3 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-40 disabled:hover:bg-white';

const definitionByName = (name: string | undefined) => INSTRUMENT_DEFINITIONS.find((entry) => entry.name === name) ?? null;

function rowsOf(document: ScoreDocumentModel): Row[] {
  return document.score.parts.map((part) => {
    const instrument = definitionByName(part.instrumentName) ?? definitionByName(part.name);
    return { key: part.sourcePartId, partId: part.sourcePartId, name: part.name, givenName: part.name, family: instrument?.family ?? null, staves: part.staves.length };
  });
}

function groupsOf(document: ScoreDocumentModel): ArrangedGroup[] {
  const place = (id: string) => document.score.parts.findIndex((part) => part.sourcePartId === id);
  return (document.score.partGroups ?? []).map((group) => ({ from: place(group.startPartId), to: place(group.endPartId), symbol: group.symbol ?? 'line', barlines: group.barlines ?? false }));
}

/** A bracket and the rows it holds. */
interface Bond { keys: string[]; group: ArrangedGroup }

const bondsOf = (groups: ArrangedGroup[], rows: Row[]): Bond[] => groups.map((group) => ({ keys: rows.slice(group.from, group.to + 1).map((row) => row.key), group }));

/** A bracket stands around its rows while they stand together. Apart it is not shown, and comes back when they meet again. */
function shownGroup({ keys, group }: Bond, rows: Row[]): ArrangedGroup | null {
  const places = rows.flatMap((row, index) => (keys.includes(row.key) ? [index] : []));
  return places.length > 1 && places.at(-1)! - places[0]! === places.length - 1 ? { ...group, from: places[0]!, to: places.at(-1)! } : null;
}

/** A new row within a bracket joins it. */
function joinNewRows(bonds: Bond[], before: Row[], after: Row[]): Bond[] {
  return bonds.map((bond) => {
    const places = after.flatMap((row, index) => (bond.keys.includes(row.key) ? [index] : []));
    const joined = after.slice(places[0], (places.at(-1) ?? 0) + 1).filter((row) => !before.some((entry) => entry.key === row.key));
    return joined.length && shownGroup(bond, before) ? { ...bond, keys: [...bond.keys, ...joined.map((row) => row.key)] } : bond;
  });
}

/** The instruments of the open score: add, remove, reorder, replace, rename and bracket them. */
export default function InstrumentsDialog({ document: score, onClose, onApply }: Props) {
  const { locale, t, say } = useI18n();
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const [rows, setRows] = useState(() => rowsOf(score));
  const [bonds, setBonds] = useState<Bond[]>(() => bondsOf(groupsOf(score), rows));
  const groups = useMemo(() => bonds.flatMap((bond) => shownGroup(bond, rows) ?? []), [bonds, rows]);
  const [from, setFrom] = useState(0);
  const [to, setTo] = useState(0);
  const [query, setQuery] = useState('');
  const [replacing, setReplacing] = useState(false);
  const [error, setError] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  const nextKey = useRef(1);
  const [first, last] = [Math.min(from, to), Math.min(Math.max(from, to), rows.length - 1)];
  const removed = score.score.parts.filter((part) => !rows.some((row) => row.partId === part.sourcePartId));

  const found = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return INSTRUMENT_DEFINITIONS.filter((entry) => words.every((word) => `${instrumentSearchText(entry, say(entry.name))} ${entry.family} ${say(entry.family)}`.toLowerCase().includes(word))).sort(byNameMatch(words.join(' ')));
  }, [query, say]);

  const change = useCallback((next: Row[], select: number, until = select) => {
    setBonds((current) => joinNewRows(current, rows, next));
    setRows(next);
    setFrom(select);
    setTo(until);
    setError('');
  }, [rows]);

  const choose = (instrumentId: string) => {
    const instrument = getInstrumentDefinition(instrumentId)!;
    const named = instrumentName(instrumentId, locale) ?? instrument.name;
    const shown = { instrumentId, name: named, family: instrument.family, staves: instrument.staves };
    if (replacing && rows[first]) {
      change(rows.map((row, index) => (index === first ? { ...row, ...shown, givenName: undefined } : row)), first);
      setReplacing(false);
      setQuery('');
      // Back on the row: the next key may move it.
      focusRow();
      return;
    }
    // Behind the chosen one; behind the bracket too, when that is the bracket of another family.
    const family = rows[last]?.family;
    const around = groups.filter((group) => group.from <= last && last < group.to && family !== instrument.family && rows.slice(group.from, group.to + 1).every((row) => row.family === family));
    const at = rows.length ? Math.max(last, ...around.map((group) => group.to)) + 1 : 0;
    const same = rows.filter((row) => row.name === named || row.name.startsWith(`${named} `)).length;
    const name = same > 0 ? `${named} ${same + 1}` : named;
    change([...rows.slice(0, at), { key: `new-${nextKey.current++}`, ...shown, name }, ...rows.slice(at)], at);
  };
  const move = (by: -1 | 1) => {
    if (first + by < 0 || last + by >= rows.length) return;
    const block = rows.slice(first, last + 1);
    const rest = [...rows.slice(0, first), ...rows.slice(last + 1)];
    change([...rest.slice(0, first + by), ...block, ...rest.slice(first + by)], first + by, last + by);
  };
  const remove = () => {
    if (last - first + 1 >= rows.length) return;
    change([...rows.slice(0, first), ...rows.slice(last + 1)], Math.max(0, Math.min(first, rows.length - (last - first) - 2)));
  };
  const bindGroups = (next: ArrangedGroup[]) => setBonds(bondsOf(next, rows));
  const bracket = (symbol: ArrangedGroup['symbol'] | null) => {
    // The same sign around more players takes the place of the smaller ones.
    const others = groups.filter((group) => (group.from !== first || group.to !== last) && !(group.symbol === symbol && group.from >= first && group.to <= last));
    bindGroups(symbol && last > first ? [...others, { from: first, to: last, symbol, barlines: true }].sort((a, b) => a.from - b.from || b.to - a.to) : groups.filter((group) => group.to < first || group.from > last));
  };
  const focusRow = () => panelRef.current?.querySelector<HTMLElement>('[role="option"][tabindex="0"]')?.focus();
  const startReplacing = () => {
    if (first !== last) return;
    setReplacing(true);
    setQuery('');
    searchRef.current?.focus();
  };
  const apply = () => {
    const reason = onApply({
      type: 'arrangeParts',
      parts: rows.map(({ partId, instrumentId, name, givenName }) => ({ ...(partId ? { partId } : {}), ...(instrumentId ? { instrumentId } : {}), ...(name.trim() && name !== givenName ? { name: name.trim() } : {}) })),
      groups,
      language: locale,
    });
    if (reason) setError(reason);
    else onClose();
  };

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    panelRef.current?.querySelector<HTMLElement>('[role="option"][aria-selected="true"]')?.focus();
    return () => before?.focus?.();
  }, []);

  // The score listens on the window; nothing typed here may reach it.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        if (replacing) setReplacing(false); else onClose();
      } else if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        apply();
      } else if (event.key === 'Enter' && document.activeElement === searchRef.current) {
        event.preventDefault();
        if (query.trim() && found[0]) { choose(found[0].id); setQuery(''); }
      } else if ((event.key === 'ArrowUp' || event.key === 'ArrowDown') && document.activeElement === searchRef.current) {
        // From the field back to the rows, one up or down from the last one.
        event.preventDefault();
        const next = Math.max(0, Math.min(rows.length - 1, to + (event.key === 'ArrowUp' ? -1 : 1)));
        setFrom(next);
        setTo(next);
        focusRow();
      } else if (event.key === 'Tab') {
        const stops = [...(panelRef.current?.querySelectorAll<HTMLElement>('input, button:not(:disabled), [role="option"][tabindex="0"]') ?? [])];
        const index = stops.indexOf(document.activeElement as HTMLElement);
        event.preventDefault();
        stops[(index + (event.shiftKey ? -1 : 1) + stops.length) % stops.length]?.focus();
      } else if ((document.activeElement as HTMLElement | null)?.getAttribute('role') === 'option') {
        const step = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
        if (step && event.altKey) { event.preventDefault(); move(step); }
        else if (step) {
          event.preventDefault();
          const next = Math.max(0, Math.min(rows.length - 1, to + step));
          setTo(next);
          if (!event.shiftKey) setFrom(next);
        } else if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); remove(); }
        else if (event.key === 'Enter') { event.preventDefault(); startReplacing(); }
        // A letter is the beginning of an instrument to add: it arrives in the search field.
        else if (event.key.length === 1 && event.key !== ' ' && !event.metaKey && !event.ctrlKey && !event.altKey) searchRef.current?.focus();
      }
      event.stopImmediatePropagation();
    };
    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true });
  });
  useEffect(() => {
    const row = panelRef.current?.querySelector<HTMLElement>(`[data-row="${to}"]`);
    if (row && document.activeElement?.getAttribute('role') === 'option') row.focus();
    row?.scrollIntoView?.({ block: 'nearest' });
  }, [to, rows]);

  // As on the page: the longest bracket stands at the staves, the ones within it outside.
  const within = groups.map((group, index) => groups.slice(0, index).filter((other) => other.from <= group.from && other.to >= group.to).length);
  const depth = within.map((level) => Math.max(...within) - level);

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/30 px-4 py-6">
      <div ref={panelRef} role="dialog" aria-modal="true" aria-labelledby={titleId} data-testid="instruments-dialog" className="flex max-h-full w-full max-w-4xl flex-col rounded-xl border border-nex-border bg-white shadow-[0_24px_80px_-24px_rgba(15,23,42,0.45)]">
        <div className="border-b border-nex-border px-6 py-4">
          <h2 id={titleId} className="text-lg font-semibold text-nex-ink">{t('instruments.title')}</h2>
          <p className="mt-1 text-sm text-slate-600">{t('instruments.description')}</p>
        </div>
        <div className="grid min-h-0 flex-1 gap-0 overflow-y-auto sm:grid-cols-2 sm:overflow-hidden">
          <section className="flex min-h-0 flex-col border-b border-nex-border p-5 sm:border-b-0 sm:border-r" aria-label={t('instruments.inScore')}>
            <h3 className="text-sm font-semibold text-nex-ink">{t('instruments.inScore')}</h3>
            <div role="listbox" aria-multiselectable="true" aria-label={t('instruments.inScore')} className="relative mt-3 min-h-[160px] flex-1 overflow-y-auto rounded-lg border border-nex-border">
              {rows.map((row, index) => {
                const selected = index >= first && index <= last;
                return (
                  <div
                    key={row.key}
                    role="option"
                    aria-selected={selected}
                    aria-label={row.name}
                    data-row={index}
                    tabIndex={index === to ? 0 : -1}
                    onClick={(event) => { setTo(index); if (!event.shiftKey) setFrom(index); }}
                    className={`relative flex h-10 cursor-default items-center gap-2 pl-9 pr-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-nex-accent ${selected ? 'bg-indigo-50 text-nex-ink' : 'text-slate-700 hover:bg-slate-50'}`}
                  >
                    {groups.map((group, position) => (index >= group.from && index <= group.to ? (
                      <span
                        key={`${group.from}-${group.to}-${group.symbol}`}
                        aria-hidden="true"
                        className={`absolute w-1.5 border-slate-700 ${index === group.from ? 'top-1.5 border-t-2' : 'top-0'} ${index === group.to ? 'bottom-1.5 border-b-2' : 'bottom-0'} ${group.symbol === 'bracket' ? 'border-l-[3px]' : 'border-l'} ${group.symbol === 'brace' ? 'rounded-l-md' : ''}`}
                        style={{ left: 8 + depth[position]! * 9 }}
                      />
                    ) : null))}
                    <span className="min-w-0 flex-1 truncate font-medium">{row.name}</span>
                    {!row.partId && <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-700">{t('instruments.new')}</span>}
                    {row.partId && row.instrumentId && <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800">{t('instruments.replaced')}</span>}
                    <span className="text-xs text-slate-500">{t(row.staves === 1 ? 'instruments.oneStaff' : 'instruments.staves', { count: String(row.staves) })}</span>
                  </div>
                );
              })}
            </div>
            <label className="mt-3 block text-xs font-medium text-slate-600">
              {t('instruments.name')}
              <input
                value={first === last ? rows[first]?.name ?? '' : ''}
                disabled={first !== last}
                onChange={(event) => { const name = event.target.value; setRows((current) => current.map((row, index) => (index === first ? { ...row, name } : row))); }}
                className="mt-1 h-9 w-full rounded-lg border border-nex-border px-3 text-sm text-nex-ink outline-none focus:border-nex-accent disabled:bg-slate-50"
              />
            </label>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className={BUTTON} disabled={first === 0} onClick={() => move(-1)}>{t('instruments.up')}</button>
              <button type="button" className={BUTTON} disabled={last >= rows.length - 1} onClick={() => move(1)}>{t('instruments.down')}</button>
              <button type="button" className={BUTTON} aria-pressed={replacing} disabled={first !== last} onClick={() => { if (replacing) setReplacing(false); else startReplacing(); }}>{t('instruments.replace')}</button>
              <button type="button" className={`${BUTTON} text-red-700`} disabled={last - first + 1 >= rows.length} onClick={remove}>{t('instruments.remove')}</button>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-nex-border pt-3">
              <span className="w-full text-xs font-medium text-slate-600">{t('instruments.brackets')}</span>
              <button type="button" className={BUTTON} disabled={first === last} onClick={() => bracket('bracket')}>{t('instruments.bracket')}</button>
              <button type="button" className={BUTTON} disabled={first === last} onClick={() => bracket('brace')}>{t('instruments.brace')}</button>
              <button type="button" className={BUTTON} onClick={() => bracket(null)}>{t('instruments.noBracket')}</button>
              <button type="button" className={BUTTON} onClick={() => bindGroups(familyGroups(rows.map((row) => row.family)))}>{t('instruments.byFamily')}</button>
            </div>
          </section>
          <section className="flex min-h-0 flex-col p-5" aria-label={t('instruments.add')}>
            <h3 className="text-sm font-semibold text-nex-ink">{replacing ? t('instruments.replaceWith', { name: rows[first]?.name ?? '' }) : t('instruments.add')}</h3>
            <input
              ref={searchRef}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t('instruments.search')}
              aria-label={t('instruments.search')}
              className="mt-3 h-9 w-full rounded-lg border border-nex-border px-3 text-sm text-nex-ink outline-none focus:border-nex-accent"
            />
            <div className="mt-3 max-h-[46vh] min-h-[160px] flex-1 overflow-y-auto rounded-lg border border-nex-border">
              {found.map((instrument, index) => (
                <div key={instrument.id}>
                  {instrument.family !== found[index - 1]?.family && <p className="sticky top-0 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-600">{say(instrument.family)}</p>}
                  <button type="button" onClick={() => choose(instrument.id)} className="flex h-9 w-full items-center px-3 text-left text-sm text-slate-700 outline-none hover:bg-indigo-50 focus-visible:bg-indigo-50">
                    {say(instrument.name)}
                  </button>
                </div>
              ))}
              {found.length === 0 && <p className="p-3 text-sm text-slate-600">{t('instruments.nothing')}</p>}
            </div>
          </section>
        </div>
        <div className="flex flex-wrap items-center gap-3 border-t border-nex-border px-6 py-4">
          <p role="status" className={`min-w-0 flex-1 text-sm ${error ? 'text-red-700' : 'text-slate-600'}`}>
            {error || (removed.length > 0 ? t('instruments.removes', { names: removed.map((part) => part.name).join(', ') }) : '')}
          </p>
          <button type="button" className="h-10 rounded-lg border border-nex-border bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50" onClick={onClose}>{t('dialog.cancel')}</button>
          <button type="button" className="h-10 rounded-lg bg-nex-accent px-4 text-sm font-semibold text-white hover:brightness-110" onClick={apply}>{t('instruments.apply')}</button>
        </div>
      </div>
    </div>
  );
}
