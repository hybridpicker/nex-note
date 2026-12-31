'use client';

import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  deleteLibraryScores,
  getLibraryScores,
  getTrashedScores,
  hydrateLibrary,
  readLibraryScoreXml,
  setLibraryScoresTrashed,
  subscribeToLibrary,
  toggleLibraryFavorite,
  type LibraryScore,
  withoutFileEnding,
} from '@/lib/score-library';
import { useAppDialog } from '@/components/AppDialog';
import LibrarySync from '@/components/LibrarySync';
import type { ScoreSync } from '@/hooks/useScoreSync';
import { useI18n } from '@/lib/i18n';

interface Props {
  currentScoreId?: string | null;
  dense?: boolean;
  onOpenScore: (score: LibraryScore) => Promise<void> | void;
  /** Missing where there is no way to a shared folder, as in a browser. */
  sync?: ScoreSync | null;
}

function formatRelativeTime(timestamp: number, t: ReturnType<typeof useI18n>['t']) {
  const diff = Date.now() - timestamp;
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return t('time.justNow');
  if (minutes < 60) return t('time.minutesAgo', { count: minutes });
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return t('time.hoursAgo', { count: hours });
  return t('time.daysAgo', { count: Math.floor(hours / 24) });
}

function waitForUiPaint() {
  return new Promise<void>((resolve) => {
    if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
      resolve();
      return;
    }
    window.requestAnimationFrame(() => window.setTimeout(resolve, 0));
  });
}

const SCORE_LIBRARY_PREVIEW_DATA_ENDPOINT = '/api/library-score-preview';

export const SCORE_LIBRARY_PREVIEW_CONTAINER_STYLE = {
  height: '168px',
  overflow: 'hidden',
} satisfies CSSProperties;

export const SCORE_LIBRARY_PREVIEW_IFRAME_STYLE = {
  position: 'absolute',
  // The beginning of the score at half its size: the title, the clef and the first bars.
  left: 0,
  top: '-10px',
  width: '200%',
  height: '560px',
  transform: 'scale(0.5)',
  transformOrigin: 'top left',
  border: 0,
  pointerEvents: 'none',
} satisfies CSSProperties;

/** Previews draw a whole score in an iframe; larger ones cost more than the picture is worth. */
const SCORE_LIBRARY_PREVIEW_MAX_BYTES = 96 * 1024;

export function buildLibraryScorePreviewPayload(score: Pick<LibraryScore, 'name'>, xml: string | null) {
  if (!xml) return null;
  return {
    success: true,
    xml,
    filename: score.name,
  };
}

export function buildLibraryScorePreviewDataSource(previewId: string, entryId: string) {
  const params = new URLSearchParams({
    previewId,
    entry: entryId,
  });
  return `${SCORE_LIBRARY_PREVIEW_DATA_ENDPOINT}?${params.toString()}`;
}

export async function createLibraryScorePreviewDataSource(score: LibraryScore, signal?: AbortSignal) {
  if (score.sizeBytes >= SCORE_LIBRARY_PREVIEW_MAX_BYTES) return null;
  try {
    const payload = buildLibraryScorePreviewPayload(score, await readLibraryScoreXml(score));
    if (!payload) return null;
    const response = await fetch(SCORE_LIBRARY_PREVIEW_DATA_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        entryId: score.id,
        ...payload,
      }),
      signal,
    });
    if (!response.ok) return null;
    const data = await response.json() as { previewId?: unknown };
    return typeof data.previewId === 'string'
      ? buildLibraryScorePreviewDataSource(data.previewId, score.id)
      : null;
  } catch {
    return null;
  }
}

export function buildEmbeddedScorePreviewUrl(score: LibraryScore, scoreDataUrl: string) {
  const params = new URLSearchParams({
    embed: '1',
    chrome: '0',
    entry: score.id,
    scoreDataUrl,
    view: 'score',
  });
  return `/nex-note-app?${params.toString()}`;
}

export default function ScoreLibrary({ currentScoreId, dense = false, onOpenScore, sync }: Props) {
  const { t } = useI18n();
  const { ask, dialog } = useAppDialog();
  const [items, setItems] = useState<LibraryScore[]>([]);
  const [trashed, setTrashed] = useState<LibraryScore[]>([]);
  const [showTrash, setShowTrash] = useState(false);
  const [query, setQuery] = useState('');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [activeItemId, setActiveItemId] = useState<string | null>(currentScoreId ?? null);
  const [openingItemId, setOpeningItemId] = useState<string | null>(null);

  useEffect(() => {
    const refresh = () => {
      setItems(getLibraryScores());
      setTrashed(getTrashedScores());
    };
    refresh();
    const unsubscribe = subscribeToLibrary(refresh);
    void hydrateLibrary().then(refresh, () => {});
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (currentScoreId) setActiveItemId(currentScoreId);
  }, [currentScoreId]);

  const [previewUrls, setPreviewUrls] = useState<Record<string, string>>({});
  /** Music each preview was requested for; the list changes with every autosave, the previews need not. */
  const previewedMusicRef = useRef(new Map<string, string>());

  useEffect(() => {
    const previewed = previewedMusicRef.current;
    for (const item of items) {
      const music = `${item.contentHash ?? ''}:${item.sizeBytes}`;
      // The open score changes while it is edited; its preview is made when the library shows it again.
      if (previewed.get(item.id) === music || (item.id === currentScoreId && previewed.has(item.id))) continue;
      previewed.set(item.id, music);
      void createLibraryScorePreviewDataSource(item).then((dataSourceUrl) => {
        if (!dataSourceUrl) return;
        setPreviewUrls((current) => ({ ...current, [item.id]: buildEmbeddedScorePreviewUrl(item, dataSourceUrl) }));
      });
    }
  }, [currentScoreId, items]);

  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return items.filter((item) => {
      if (favoritesOnly && !item.favorite) return false;
      if (!normalized) return true;
      return item.name.toLowerCase().includes(normalized) || item.format.toLowerCase().includes(normalized);
    });
  }, [favoritesOnly, items, query]);

  const stats = useMemo(() => {
    const totalMeasures = items.reduce((sum, item) => sum + item.measures, 0);
    const totalParts = items.reduce((sum, item) => sum + item.parts, 0);
    return {
      count: items.length,
      favorites: items.filter((item) => item.favorite).length,
      totalMeasures,
      totalParts,
    };
  }, [items]);

  function handleFavorite(id: string) {
    void toggleLibraryFavorite(id);
  }

  function handleDelete(id: string) {
    void setLibraryScoresTrashed([id], true);
    if (activeItemId === id) {
      setActiveItemId(currentScoreId && currentScoreId !== id ? currentScoreId : null);
    }
  }

  async function handleMoveAll() {
    const answer = await ask({
      title: t('trash.moveAllTitle', { count: items.length }),
      body: t('trash.moveAllBody'),
      actions: [{ id: 'cancel', label: t('dialog.cancel') }, { id: 'move', label: t('trash.moveAll'), kind: 'primary' }],
    });
    if (answer) await setLibraryScoresTrashed(items.map((item) => item.id), true);
  }

  async function handleDeleteForGood(entries: LibraryScore[]) {
    const answer = await ask({
      title: entries.length === 1
        ? t('trash.deleteTitle', { name: entries[0].name })
        : t('trash.emptyTitle', { count: entries.length }),
      body: t('trash.deleteBody'),
      actions: [{ id: 'delete', label: t('trash.delete'), kind: 'danger' }, { id: 'cancel', label: t('dialog.cancel') }],
    });
    if (answer) await deleteLibraryScores(entries.map((entry) => entry.id));
  }

  async function handleOpenScore(item: LibraryScore) {
    if (openingItemId) return;
    setActiveItemId(item.id);
    setOpeningItemId(item.id);
    try {
      await waitForUiPaint();
      await onOpenScore(item);
    } finally {
      setOpeningItemId(null);
    }
  }

  if (showTrash) {
    return (
      <div className={`rounded-xl border border-nex-border bg-white ${dense ? 'p-4' : 'p-5'}`} data-testid="library-trash">
        {dialog}
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-lg font-semibold text-nex-ink">{t('trash.title')}</h3>
          <button type="button" onClick={() => setShowTrash(false)} className="text-xs font-medium text-nex-accent hover:underline">
            {t('trash.back')}
          </button>
        </div>
        {trashed.length === 0 && <p className="mt-4 text-sm text-slate-500">{t('trash.empty')}</p>}
        <ul className="mt-4 divide-y divide-nex-border">
          {trashed.map((item) => (
            <li key={item.id} className="py-3">
              <p className="truncate text-sm font-semibold text-nex-ink" title={item.name}>{withoutFileEnding(item.name)}</p>
              <p className="mt-0.5 text-xs text-slate-500">{formatRelativeTime(item.trashedAt ?? item.updatedAt, t)}</p>
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => { void setLibraryScoresTrashed([item.id], false); }}
                  className="rounded-lg bg-nex-accent px-3 py-2 text-xs font-semibold text-white"
                >
                  {t('trash.restore')}
                </button>
                <button
                  type="button"
                  onClick={() => { void handleDeleteForGood([item]); }}
                  className="rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50"
                >
                  {t('trash.delete')}
                </button>
              </div>
            </li>
          ))}
        </ul>
        {trashed.length > 1 && (
          <button type="button" onClick={() => { void handleDeleteForGood(trashed); }} className="mt-3 text-xs font-medium text-red-700 hover:underline">
            {t('trash.emptyAction')}
          </button>
        )}
      </div>
    );
  }

  const trashButton = trashed.length > 0 && (
    <button type="button" onClick={() => setShowTrash(true)} className="text-xs font-medium text-slate-600 transition-colors hover:text-nex-accent">
      {t('trash.show', { count: trashed.length })}
    </button>
  );

  if (items.length === 0) {
    return (
      <div className="rounded-3xl border border-dashed border-gray-200 bg-white/80 p-6 text-center">
        {dialog}
        <p className="text-sm font-medium text-gray-700">{t('library.emptyTitle')}</p>
        <p className="mt-2 text-xs leading-5 text-gray-500">
          {t('library.emptyDescription')}
        </p>
        {trashButton && <div className="mt-3">{trashButton}</div>}
        {sync && <div className="mt-3 flex justify-center"><LibrarySync sync={sync} ask={ask} /></div>}
      </div>
    );
  }

  return (
    <div className={`rounded-3xl border border-gray-200 bg-white ${dense ? 'p-4' : 'p-5'}`}>
      {dialog}
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-gray-400">{t('library.title')}</p>
          <h3 className="mt-1 text-lg font-semibold text-gray-900">{t('library.heading')}</h3>
        </div>
        <div className="flex flex-col items-end gap-2">
          {trashButton}
          <button
            type="button"
            onClick={() => { void handleMoveAll(); }}
            className="text-xs text-slate-500 transition-colors hover:text-slate-800"
          >
            {t('library.clearAll')}
          </button>
        </div>
      </div>

      {sync && <div className="mt-2"><LibrarySync sync={sync} ask={ask} /></div>}

      <div className={`grid gap-2 ${dense ? 'mt-4 grid-cols-2' : 'mt-5 grid-cols-4'}`}>
        <div className="rounded-2xl bg-stone-100 px-3 py-2">
          <p className="text-[11px] uppercase tracking-wide text-stone-500">{t('library.scores')}</p>
          <p className="mt-1 text-lg font-semibold text-stone-900">{stats.count}</p>
        </div>
        <div className="rounded-2xl bg-amber-50 px-3 py-2">
          <p className="text-[11px] uppercase tracking-wide text-amber-700">{t('library.favorites')}</p>
          <p className="mt-1 text-lg font-semibold text-amber-950">{stats.favorites}</p>
        </div>
        <div className="rounded-2xl bg-emerald-50 px-3 py-2">
          <p className="text-[11px] uppercase tracking-wide text-emerald-700">{t('library.measures')}</p>
          <p className="mt-1 text-lg font-semibold text-emerald-950">{stats.totalMeasures}</p>
        </div>
        <div className="rounded-2xl bg-sky-50 px-3 py-2">
          <p className="text-[11px] uppercase tracking-wide text-sky-700">{t('library.parts')}</p>
          <p className="mt-1 text-lg font-semibold text-sky-950">{stats.totalParts}</p>
        </div>
      </div>

      <div className="mt-4 flex items-center gap-2">
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t('library.filter')}
          className="flex-1 rounded-2xl border border-gray-200 px-3 py-2 text-sm outline-none transition-colors placeholder:text-slate-500 focus:border-gray-400"
        />
        <button
          onClick={() => setFavoritesOnly((value) => !value)}
          className={`rounded-2xl px-3 py-2 text-sm transition-colors ${
            favoritesOnly ? 'bg-nex-accent text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
          }`}
        >
          {t('library.favorites')}
        </button>
      </div>

      <div className="mt-4 space-y-2">
        {filtered.map((item) => {
          const isActive = item.id === activeItemId;
          const isCurrent = item.id === currentScoreId;
          const previewUrl = previewUrls[item.id] ?? '';
          return (
            <div
              key={item.id}
              role="button"
              tabIndex={0}
              aria-busy={openingItemId === item.id}
              onClick={() => {
                void handleOpenScore(item);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  void handleOpenScore(item);
                }
              }}
              className={`w-full cursor-pointer rounded-2xl border px-3 py-3 text-left transition-colors ${
                isActive
                  ? 'border-nex-accent bg-nex-accent text-white'
                  : isCurrent
                    ? 'border-nex-accent/30 bg-nex-accent/10'
                    : 'border-gray-200 hover:border-gray-300'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className={`truncate text-sm font-semibold ${isActive ? 'text-white' : 'text-gray-900'}`} title={item.name}>{withoutFileEnding(item.name)}</p>
                    {isActive && (
                      <span className="rounded-full bg-white/20 px-2 py-0.5 text-[11px] uppercase tracking-wide text-white">
                        {t('library.selected')}
                      </span>
                    )}
                    {isCurrent && (
                      <span className={`rounded-full px-2 py-0.5 text-[11px] uppercase tracking-wide ${
                        isActive ? 'bg-white/20 text-white' : 'bg-nex-accent text-white'
                      }`}>
                        {t('library.active')}
                      </span>
                    )}
                    {openingItemId === item.id && (
                      <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] uppercase tracking-wide ${
                        isActive ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                      }`}>
                        <span className={`h-2.5 w-2.5 animate-spin rounded-full border ${
                          isActive ? 'border-white/30 border-t-white' : 'border-slate-300 border-t-slate-700'
                        }`} />
                        {t('library.opening')}
                      </span>
                    )}
                  </div>
                  <p className={`mt-1 text-[11px] ${isActive ? 'text-white/70' : 'text-gray-400'}`}>{t('library.lastOpened')} {formatRelativeTime(item.lastOpenedAt, t)}</p>
                </div>
                <button
                  type="button"
                  onClick={(event) => {
                    event?.stopPropagation?.();
                    handleFavorite(item.id);
                    setActiveItemId(item.id);
                  }}
                  className={`shrink-0 text-sm transition-transform hover:scale-110 ${
                    item.favorite
                      ? isActive ? 'text-amber-200' : 'text-amber-500'
                      : isActive ? 'text-white/60' : 'text-gray-300'
                  }`}
                  title={t('library.toggleFavorite')}
                >
                  ★
                </button>
              </div>

              <div
                className={`relative mt-3 rounded-lg border shadow-inner ${
                  isActive
                    ? 'border-white/20 bg-white'
                    : 'border-slate-200 bg-nex-score-bg'
                }`}
                data-testid="library-score-preview-frame"
                style={SCORE_LIBRARY_PREVIEW_CONTAINER_STYLE}
              >
                {previewUrl && (
                  <iframe
                    title={t('library.previewOf', { name: item.name })}
                    src={previewUrl}
                    className="block bg-nex-score-bg"
                    data-testid="library-score-preview-iframe"
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    aria-hidden="true"
                    tabIndex={-1}
                    style={SCORE_LIBRARY_PREVIEW_IFRAME_STYLE}
                  />
                )}
              </div>

              <div className="mt-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={(event) => {
                    event?.stopPropagation?.();
                    void handleOpenScore(item);
                  }}
                  disabled={openingItemId !== null}
                  className={`rounded-xl px-3 py-2 text-xs font-medium transition-colors ${
                    isActive
                      ? 'bg-white text-nex-accent hover:bg-slate-100'
                      : 'bg-gray-900 text-white hover:bg-gray-700'
                  } disabled:cursor-wait disabled:opacity-70`}
                >
                  {openingItemId === item.id ? (
                    <span className="inline-flex items-center gap-2">
                      <span className={`h-3 w-3 animate-spin rounded-full border ${
                        isActive ? 'border-nex-accent/20 border-t-nex-accent' : 'border-white/30 border-t-white'
                      }`} />
                      {t('library.opening')}
                    </span>
                  ) : t('library.open')}
                </button>
                <button
                  type="button"
                  onClick={(event) => {
                    event?.stopPropagation?.();
                    handleDelete(item.id);
                  }}
                  className={`rounded-xl px-3 py-2 text-xs font-medium transition-colors ${
                    isActive
                      ? 'bg-white/15 text-white hover:bg-red-500/25'
                      : 'bg-gray-100 text-gray-600 hover:bg-red-50 hover:text-red-600'
                  }`}
                >
                  {t('library.remove')}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
