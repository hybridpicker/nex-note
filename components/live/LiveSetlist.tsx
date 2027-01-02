'use client';

import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { useI18n } from '@/lib/i18n';
import { searchScores, type LiveScore } from '@/lib/live/library';
import { moveEntry, type Setlist, type SetlistEntry } from '@/lib/live/setlists';
import { createRandomId } from '@/lib/random-id';

interface Props {
  setlist: Setlist;
  scores: LiveScore[];
  /** How many of the entries are drawn already. */
  ready: number;
  parts: Record<string, Array<{ id: string; name: string }>>;
  sizeOf(entry: SetlistEntry): number;
  onChange(setlist: Setlist): void;
  onCopy(): void;
  onDelete(): void;
  onPlay(index: number): void;
  onBack(): void;
}

export default function LiveSetlist({ setlist, scores, ready, parts, sizeOf, onChange, onCopy, onDelete, onPlay, onBack }: Props) {
  const { t, locale } = useI18n();
  const [adding, setAdding] = useState(!setlist.entries.length);
  const [query, setQuery] = useState('');
  const [sure, setSure] = useState(false);
  const [dragged, setDragged] = useState<string | null>(null);
  const list = useRef<HTMLOListElement>(null);
  const { entries } = setlist;
  const titleOf = (entry: SetlistEntry) => scores.find(({ id }) => id === entry.scoreId)?.title ?? '?';
  const change = (key: string, part: Partial<SetlistEntry>) => onChange({ ...setlist, entries: entries.map((entry) => (entry.key === key ? { ...entry, ...part } : entry)) });

  const drag = (event: PointerEvent, key: string) => {
    if (dragged !== key) return;
    const from = entries.findIndex((entry) => entry.key === key);
    const rows = [...(list.current?.children ?? [])].map((row) => row.getBoundingClientRect());
    // The row goes to where the finger is past the middle of another one.
    const to = rows.findIndex((row, index) => (index < from ? event.clientY < row.top + row.height / 2 : index > from && event.clientY > row.top + row.height / 2 && !(rows[index + 1] && event.clientY > rows[index + 1].top + rows[index + 1].height / 2)));
    if (to >= 0) onChange({ ...setlist, entries: moveEntry(entries, from, to) });
  };
  const moveByKey = (event: KeyboardEvent, index: number) => {
    const by = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
    if (!by) return;
    event.preventDefault();
    onChange({ ...setlist, entries: moveEntry(entries, index, index + by) });
  };

  return (
    <section className="live-setlist">
      <div className="live-row">
        <button type="button" onClick={onBack}>{t('live.back')}</button>
        <input className="live-name" aria-label={t('live.setlistName')} value={setlist.name} onChange={(event) => onChange({ ...setlist, name: event.target.value })} />
        <button type="button" className="live-primary" disabled={!entries.length} onClick={() => onPlay(0)}>{t('live.play')}</button>
      </div>
      {entries.length > 0 && <p role="status" data-testid="live-ready">{t('live.ready', { done: ready, all: entries.length })}</p>}
      {!entries.length && <p>{t('live.emptySetlist')}</p>}
      <ol ref={list}>
        {entries.map((entry, index) => {
          const name = titleOf(entry);
          const choices = parts[entry.scoreId] ?? [];
          return (
            <li key={entry.key} data-testid="live-entry" className={dragged === entry.key ? 'is-dragged' : ''}>
              <button type="button" className="live-handle" aria-label={t('live.move', { name })} onKeyDown={(event) => moveByKey(event, index)}
                onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); setDragged(entry.key); }}
                onPointerMove={(event) => drag(event, entry.key)} onPointerUp={() => setDragged(null)} onPointerCancel={() => setDragged(null)}>≡</button>
              <button type="button" className="live-entry-title" onClick={() => onPlay(index)}>{index + 1}. {name}</button>
              {choices.length > 1 && (
                <select aria-label={`${t('live.part')}: ${name}`} value={entry.part ?? ''} onChange={(event) => change(entry.key, { part: event.target.value || undefined })}>
                  <option value="">{t('live.allParts')}</option>
                  {choices.map((part) => <option key={part.id} value={part.id}>{part.name}</option>)}
                </select>
              )}
              <select aria-label={`${t('live.size')}: ${name}`} value={sizeOf(entry)} onChange={(event) => change(entry.key, { zoom: Number(event.target.value) })}>
                {Array.from({ length: 26 }, (_, step) => 50 + step * 10).map((size) => <option key={size} value={size}>{size} %</option>)}
              </select>
              <input aria-label={`${t('live.note')}: ${name}`} placeholder={t('live.note')} value={entry.note ?? ''} maxLength={80} onChange={(event) => change(entry.key, { note: event.target.value || undefined })} />
              <button type="button" aria-label={t('live.removeEntry', { name })} onClick={() => onChange({ ...setlist, entries: entries.filter(({ key }) => key !== entry.key) })}>✕</button>
            </li>
          );
        })}
      </ol>
      <div className="live-row">
        <button type="button" aria-expanded={adding} onClick={() => setAdding(!adding)}>{t('live.addScores')}</button>
        <button type="button" onClick={onCopy}>{t('live.copy')}</button>
        <button type="button" className="live-danger" onClick={() => { if (sure) onDelete(); else setSure(true); }} onBlur={() => setSure(false)}>{sure ? t('live.deleteSure') : t('live.delete')}</button>
      </div>
      {adding && <div className="live-add">
        <input type="search" aria-label={t('live.search')} placeholder={t('live.search')} value={query} onChange={(event) => setQuery(event.target.value)} />
        <ul>{searchScores(scores, query, 'title', locale).map((score) => (
          <li key={score.id}><button type="button" aria-label={t('live.addScore', { name: score.title })} onClick={() => onChange({ ...setlist, entries: [...entries, { key: createRandomId(), scoreId: score.id }] })}>
            <span>＋ {score.title}</span><small>{score.composer}</small></button></li>
        ))}</ul>
      </div>}
    </section>
  );
}
