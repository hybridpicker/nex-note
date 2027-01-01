'use client';

import StartKeysQuestion from '@/components/StartKeysQuestion';
import { useEffect, useId, useRef, useState } from 'react';
import { useAppDialog } from '@/components/AppDialog';
import LibrarySync from '@/components/LibrarySync';
import type { ScoreSync } from '@/hooks/useScoreSync';
import type { FileMenuItem } from '@/components/FileMenu';
import NexNoteBrand from '@/components/NexNoteBrand';
import StartIcon from '@/components/StartIcon';
import StartScorePreview from '@/components/StartScorePreview';
import { useI18n, type Locale } from '@/lib/i18n';
import { formatShortcutHint, shortcutLabel } from '@/lib/shortcut-hints';
import { createDefaultNewScoreDraft, NEW_SCORE_TEMPLATES, type NewScoreDraft } from '@/lib/new-score';
import { clearRecentFiles, getRecentFiles } from '@/lib/recent-files';
import {
  deleteLibraryScores, getLibraryScores, getTrashedScores, hydrateLibrary, setLibraryScoresTrashed,
  subscribeToLibrary, toggleLibraryFavorite, withoutFileEnding, type LibraryScore,
} from '@/lib/score-library';

type WelcomeScreenProps = {
  onCreateBlankScore: () => void;
  onChooseTemplate: () => void;
  onOpenFile: () => void;
  onFileSelected: (file: File) => Promise<void> | void;
  onFilesSelected?: (files: File[]) => Promise<void> | void;
  onOpenLibraryScore: (score: LibraryScore) => Promise<void> | void;
  importStatus?: string;
  onSettings: () => void;
  onCreateScore: (draft: NewScoreDraft) => void;
  fileMenuItems: FileMenuItem[];
  onCommands: (shortcutsOnly: boolean) => void;
  onReportBug?: () => void;
  /** Missing where there is no way to a shared folder, as in a browser. */
  sync?: ScoreSync | null;
};

const sections = ['recent', 'library', 'favorites', 'templates', 'trash'] as const;
type Section = typeof sections[number];

const featured = [
  ['solo-piano', 'start.piano'],
  ['guitar-tab', 'start.guitar'],
  ['string-quartet', 'start.quartet'],
  ['lead-sheet', 'start.lead'],
] as const;

function formatOpened(timestamp: number, locale: Locale) {
  const date = new Date(timestamp);
  const now = new Date();
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const week = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
  const relative = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  const day = date.toDateString() === now.toDateString() ? relative.format(0, 'day')
    : date.toDateString() === yesterday.toDateString() ? relative.format(-1, 'day')
    : date >= week ? date.toLocaleDateString(locale, { weekday: 'short' })
    : date.toLocaleDateString(locale, { day: 'numeric', month: 'short', year: date.getFullYear() === now.getFullYear() ? undefined : 'numeric' });
  return `${day.charAt(0).toLocaleUpperCase(locale)}${day.slice(1)}, ${date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}`;
}

function ScoreCard({ score, grid, open, remove }: {
  score: LibraryScore;
  grid: boolean;
  open: () => void;
  remove: () => void;
}) {
  const { t, locale } = useI18n();
  const menu = useId();
  const panel = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [parts, setParts] = useState('');
  const title = withoutFileEnding(score.name);
  const time = score.trashedAt ?? score.lastOpenedAt ?? score.updatedAt ?? score.createdAt;
  const restore = () => setLibraryScoresTrashed([score.id], false);
  function closeActions() {
    panel.current?.hidePopover();
    trigger.current?.focus();
  }

  return (
    <article className="start-card">
      <button className="start-open" title={score.name} onClick={score.trashedAt ? restore : open}
        aria-label={`${score.trashedAt ? t('trash.restore') : t('library.open')} · ${score.name}`}>
        {grid && <StartScorePreview title={title} score={score} onParts={setParts} />}
        <span className="start-caption">
          <strong>{title}</strong>
          <small>{parts}{parts && ' · '}{Number.isFinite(time) && <time dateTime={new Date(time).toISOString()}>{formatOpened(time, locale)}</time>}</small>
        </span>
      </button>
      {!score.trashedAt && (
        <button className="start-favorite" aria-pressed={score.favorite} aria-label={t('start.favorite', { name: title })} title={t('library.toggleFavorite')} onClick={() => toggleLibraryFavorite(score.id)}>
          <StartIcon name="favorites" />
        </button>
      )}
      <button ref={trigger} className="start-more" aria-label={t('start.actions', { name: title })} popoverTarget={menu}
        onClick={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          if (!panel.current) return;
          panel.current.style.right = `${window.innerWidth - rect.right}px`;
          panel.current.style.top = `${rect.bottom + 168 < window.innerHeight ? rect.bottom : Math.max(8, rect.top - 164)}px`;
        }}>
        <StartIcon name="more" />
      </button>
      <div id={menu} ref={panel} popover="auto" className="start-actions"
        onKeyDown={(event) => { if (event.key === 'Escape') closeActions(); }} onClick={closeActions}>
        {score.trashedAt ? (
          <button onClick={restore}>{t('trash.restore')}</button>
        ) : (
          <>
            <button onClick={open}>{t('library.open')}</button>
            <button aria-pressed={score.favorite} onClick={() => toggleLibraryFavorite(score.id)}>{t('library.toggleFavorite')}</button>
          </>
        )}
        <button className="start-danger" onClick={remove}>{score.trashedAt ? t('trash.delete') : t('trash.moveAll')}</button>
      </div>
    </article>
  );
}

export default function WelcomeScreen({
  onCreateBlankScore,
  onChooseTemplate,
  onOpenFile,
  onFileSelected,
  onFilesSelected,
  onOpenLibraryScore,
  importStatus,
  onSettings, onCreateScore, fileMenuItems, onCommands, onReportBug, sync,
}: WelcomeScreenProps) {
  const { t, locale } = useI18n();
  const { ask, dialog } = useAppDialog();
  const [scores, setScores] = useState<LibraryScore[]>([]);
  const [trash, setTrash] = useState<LibraryScore[]>([]);
  const [history, setHistory] = useState(getRecentFiles);
  const [section, setSection] = useState<Section>('recent');
  const [query, setQuery] = useState('');
  const [grid, setGrid] = useState(true);
  const [limit, setLimit] = useState(24);
  const [dragging, setDragging] = useState(false);
  const main = useRef<HTMLElement>(null);

  useEffect(() => {
    const refresh = () => {
      setScores(getLibraryScores());
      setTrash(getTrashedScores());
    };
    refresh();
    const unsubscribe = subscribeToLibrary(refresh);
    void hydrateLibrary().catch(() => {});
    return unsubscribe;
  }, []);

  const labels = {
    recent: t('start.opened'), library: t('start.all'), favorites: t('library.favorites'), templates: t('start.templates'), trash: t('trash.title'),
  };
  const filter = query.trim().toLocaleLowerCase(locale);
  const matches = (value: string) => value.toLocaleLowerCase(locale).includes(filter);
  const templates = featured.filter(([, label]) => matches(t(label)));
  const favorites = section === 'favorites';
  const items = section === 'trash' ? trash : scores;
  const filtered = !filter && !favorites ? items : items.filter((score) =>
    (!favorites || score.favorite) && (matches(score.name) || matches(score.format)));
  const overview = section === 'recent' && !filter;
  const visible = filtered.slice(0, overview ? 2 : limit);
  const search = section === 'templates' ? t('start.searchTemplates') : t('start.search');
  const missingFiles = history.filter((file) => !file.libraryScoreId &&
    !items.some((item) => item.name === file.importedName || item.name === file.name) &&
    !trash.some((item) => item.name === file.importedName || item.name === file.name));

  function navigate(next: Section) {
    setSection(next);
    setQuery('');
    setLimit(24);
    main.current?.scrollTo(0, 0);
  }

  async function remove(entries: LibraryScore[]) {
    const ids = entries.map((entry) => entry.id);
    const permanent = section === 'trash';
    if (permanent || entries.length > 1) {
      const answer = await ask({
        title: !permanent ? t('trash.moveAllTitle', { count: entries.length })
          : entries.length > 1 ? t('trash.emptyTitle', { count: entries.length })
          : t('trash.deleteTitle', { name: entries[0].name }),
        body: permanent ? t('trash.deleteBody') : t('trash.moveAllBody'),
        actions: [
          { id: 'cancel', label: t('dialog.cancel') },
          { id: 'remove', label: permanent ? t('trash.delete') : t('trash.moveAll'), kind: 'danger' },
        ],
      });
      if (!answer) return;
    }
    if (permanent) await deleteLibraryScores(ids);
    else await setLibraryScoresTrashed(ids, true);
  }

  const cards = (entries: LibraryScore[]) => (
    <div className="start-scores">
      {entries.map((score) => (
        <ScoreCard key={score.id} score={score} grid={grid}
          open={() => onOpenLibraryScore(score)} remove={() => remove([score])} />
      ))}
    </div>
  );

  return (
    <div className="nex-start" data-testid="welcome-screen" data-layout={grid ? 'grid' : 'list'}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        const files = Array.from(event.dataTransfer.files);
        if (!files.length) return;
        if (onFilesSelected) void onFilesSelected(files);
        else void onFileSelected(files[0]);
      }}>
      {dialog}
      {dragging && <div className="start-drop" role="status">{t('start.drop')}</div>}
      <header className="start-header" data-testid="app-header">
        <div className="start-brand"><NexNoteBrand compact /><NexNoteBrand /></div>
        <button className="start-command" onClick={() => onCommands(false)} title={formatShortcutHint(`${t('app.searchCommands')} (Cmd/Ctrl+K)`)}
          aria-label={t('app.searchCommands')}>
          <StartIcon name="search" /><span>{t('app.searchCommands')}</span><kbd>{shortcutLabel('Cmd+K')}</kbd>
        </button>
        {onReportBug && <button title={t('app.reportBug')} onClick={onReportBug}>{t('app.reportBug')}</button>}
        <button className="start-help" onClick={() => onCommands(true)}
          aria-label={t('command.shortcuts.title')} title={t('command.shortcuts.title')}>
          <StartIcon name="help" />
        </button>
        <button onClick={onSettings} aria-label={t('app.settings')} title={t('app.settings')} data-testid="header-overflow-trigger">
          <StartIcon name="settings" />
        </button>
      </header>

      <nav className="start-nav" aria-label={t('welcome.title')}>
        <button className="start-new" onClick={onCreateBlankScore} aria-label={t('welcome.newScore')}>
          <StartIcon name="new" /><span>{t('welcome.newScore')}</span>
        </button>
        <button className="start-open-file" onClick={onOpenFile} aria-label={t('welcome.openFile')}>
          <StartIcon name="file" /><span>{t('welcome.openFile')}…</span>
        </button>
        {/* New and Open are above; what else belongs to files without an open score. ABC text is a tool for a few, and pasting works here. */}
        {fileMenuItems.filter((item) => !['new', 'open', 'open-abc-text'].includes(item.id)).map((item) => (
          <button key={item.id} onClick={() => { void item.onRun(); }} aria-label={item.label}><StartIcon name="score" /><span>{item.label}</span></button>
        ))}
        <hr />
        <h2>{t('app.library')}</h2>
        {sections.map((key) => (
          <button key={key} aria-current={section === key ? 'page' : undefined} aria-label={labels[key]}
            title={labels[key]} onClick={() => navigate(key)}>
            <StartIcon name={key} /><span>{labels[key]}</span>
          </button>
        ))}
      </nav>

      <main className="start-main" ref={main} aria-busy={Boolean(importStatus)}>
        <div className="start-heading">
          <h1 aria-live="polite">{labels[section]}</h1>
          <label><StartIcon name="search" />
            <input type="search" aria-label={search} placeholder={search} value={query}
              onChange={(event) => { setQuery(event.target.value); setLimit(24); }} />
          </label>
          <div className="start-layout">
            {(['grid', 'list'] as const).map((layout) => (
              <button key={layout} aria-pressed={grid === (layout === 'grid')} aria-label={t(`start.${layout}`)}
                title={t(`start.${layout}`)} onClick={() => setGrid(layout === 'grid')}>
                <StartIcon name={layout} />
              </button>
            ))}
          </div>
        </div>
        {sync && (section === 'recent' || section === 'library') && <LibrarySync sync={sync} ask={ask} />}
        {section === 'recent' && !scores.length && <StartKeysQuestion />}
        {section === 'library' && scores.length > 0 && (
          <div className="start-filters">
            <span>{t('library.scores')} · {filtered.length}</span>
            {!filter && scores.length > 1 && <button onClick={() => remove(scores)}>{t('library.clearAll')}</button>}
          </div>
        )}
        {section === 'trash' && !filter && trash.length > 1 && (
          <button className="start-link start-danger" onClick={() => remove(trash)}>{t('trash.emptyAction')}</button>
        )}
        {section === 'templates' && <button className="start-link" onClick={onChooseTemplate}>{t('welcome.chooseTemplate')}…</button>}
        {section !== 'templates' && visible.length > 0 && cards(visible)}
        {(section === 'templates' ? !templates.length : !visible.length) && (
          <div className="start-empty" role="status">
            <StartIcon name={section} />
            {filter ? (
              <>
                <strong>{t('start.noMatches')}</strong>
                <button onClick={() => navigate(section)}>{t('start.reset')}</button>
              </>
            ) : section === 'trash' ? t('trash.empty') : favorites ? t('start.noFavorites') : (
              <>
                <strong>{t(section === 'recent' ? 'welcome.noFiles' : 'library.emptyTitle')}</strong>
                <span>{t(section === 'recent' ? 'welcome.noFilesHelp' : 'library.emptyDescription')}</span>
                <button onClick={onOpenFile}>{t('start.drop')}</button>
              </>
            )}
          </div>
        )}
        {(overview || section === 'templates') && templates.length > 0 && (
          <section className={overview ? 'start-featured' : ''}>
            {overview && <div className="start-row"><h2>{labels.templates}</h2><button className="start-link" onClick={() => navigate('templates')}>{t('start.showAll')}</button></div>}
            <div className="start-templates">
              {templates.map(([id, label]) => (
                <button key={id} onClick={() => {
                  const template = NEW_SCORE_TEMPLATES.find((item) => item.id === id)!;
                  onCreateScore({ ...createDefaultNewScoreDraft(), instrumentIds: [...template.instrumentIds] });
                }}>
                  <img src={`/templates/${id}.svg`} alt="" draggable={false} />
                  {t(label)}
                </button>
              ))}
            </div>
          </section>
        )}
        {overview && scores.length > 0 && (
          <button className="start-dropzone" onClick={onOpenFile}><StartIcon name="upload" /><span>{t('start.dropHere')}</span></button>
        )}
        {overview && filtered.length > 2 && <div className="start-older">{cards(filtered.slice(2, limit))}</div>}
        {section !== 'templates' && filtered.length > limit && (
          <button className="start-link" onClick={() => setLimit(limit + 24)}>{t('start.more')}</button>
        )}
        {overview && missingFiles.length > 0 && (
          <section className="start-older">
            <h2>{t('start.reselect')}</h2>
            {missingFiles.map((file) => <button key={file.name} className="start-link" onClick={onOpenFile}>{file.name}</button>)}
            <button className="start-link" onClick={() => { clearRecentFiles(); setHistory([]); }}>{t('start.clearRecent')}</button>
          </section>
        )}
      </main>
    </div>
  );
}
