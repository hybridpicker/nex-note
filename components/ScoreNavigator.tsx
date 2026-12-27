'use client';

import { useEffect, useRef, useState } from 'react';
import { useI18n } from '@/lib/i18n';
import { PanelHeader } from '@/components/PanelSection';

export interface NavigatorEntry {
  id: string;
  /** The page, or null in a continuous view, where an entry is a stretch of systems. */
  page: number | null;
  fromBar: number | null;
  toBar: number | null;
  /** The part of the drawing the entry shows, in pixels of `source`. */
  crop: { x: number; y: number; width: number; height: number };
  source: SVGSVGElement;
}

interface Props {
  entries: NavigatorEntry[];
  /** Changes with every drawing; the pictures follow it. */
  drawing: number;
  activeId: string | null;
  rehearsals: ReadonlyArray<{ label: string; measureNumber: number }>;
  onOpen: (entry: NavigatorEntry) => void;
  onOpenMeasure: (measureNumber: number) => void;
  /** The number a musician gives a bar. */
  nameOf: (measureNumber: number) => number;
  onClose: () => void;
}

const THUMB_WIDTH = 154;
// The colours of a selection or of a note being played do not belong into the picture of a page.
const TINT = /(?:stroke|fill): rgb\((?:26, 86, 219|29, 78, 216)\);?/g;

/** The drawing on screen as a picture. One picture serves all entries that show a part of it. */
function pictureOf(svg: SVGSVGElement) {
  const { width, height } = svg.getBoundingClientRect();
  let text = new XMLSerializer().serializeToString(svg).replace(TINT, '');
  if (!svg.hasAttribute('viewBox')) text = text.replace('<svg', `<svg viewBox="0 0 ${width} ${height}"`);
  return { url: URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' })), width, height };
}

type Picture = ReturnType<typeof pictureOf>;

function Thumbnail({ entry, picture }: { entry: NavigatorEntry; picture: Picture | undefined }) {
  const scale = THUMB_WIDTH / Math.max(entry.crop.width, 1);
  return (
    <span className="relative block overflow-hidden bg-white" style={{ width: THUMB_WIDTH, height: Math.max(40, entry.crop.height * scale) }}>
      {picture && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={picture.url} alt="" draggable={false} className="absolute max-w-none" style={{ width: picture.width * scale, height: picture.height * scale, left: -entry.crop.x * scale, top: -entry.crop.y * scale }} />
      )}
    </span>
  );
}

/** The pages of the score beside it, or in a continuous view its stretches of bars. */
export default function ScoreNavigator({ entries, drawing, activeId, rehearsals, onOpen, onOpenMeasure, nameOf, onClose }: Props) {
  const { t } = useI18n();
  const [pictures, setPictures] = useState<ReadonlyMap<SVGSVGElement, Picture>>(new Map());
  const [near, setNear] = useState<ReadonlySet<string>>(new Set());
  const listRef = useRef<HTMLOListElement>(null);
  const shownRef = useRef(pictures);
  const ids = entries.map((entry) => entry.id).join('|');

  // Only entries in or near the window get a picture: a long score has many pages.
  useEffect(() => {
    const list = listRef.current;
    if (!list || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver((changes) => setNear((current) => {
      const next = new Set(current);
      changes.forEach((change) => {
        const id = (change.target as HTMLElement).dataset.entry!;
        if (change.isIntersecting) next.add(id); else next.delete(id);
      });
      return next;
    }), { root: list, rootMargin: '300px 0px' });
    list.querySelectorAll('[data-entry]').forEach((item) => observer.observe(item));
    return () => observer.disconnect();
  }, [ids]);

  useEffect(() => {
    // Typing notes redraws the score many times; the pictures wait until it rests.
    const timer = window.setTimeout(() => {
      const next = new Map<SVGSVGElement, Picture>();
      entries.forEach((entry) => {
        if (near.has(entry.id) && !next.has(entry.source) && entry.source.isConnected) next.set(entry.source, pictureOf(entry.source));
      });
      const old = shownRef.current;
      shownRef.current = next;
      setPictures(next);
      window.setTimeout(() => old.forEach((picture) => URL.revokeObjectURL(picture.url)), 1000);
    }, shownRef.current.size ? 500 : 0);
    return () => window.clearTimeout(timer);
    // `entries` is new on every render; `drawing` and `ids` say when it changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawing, ids, near]);

  useEffect(() => () => shownRef.current.forEach((picture) => URL.revokeObjectURL(picture.url)), []);

  useEffect(() => {
    listRef.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [activeId]);

  return (
    <nav className="nex-navigator" aria-label={t('statusBar.navigator')} data-testid="score-navigator">
      <PanelHeader title={t('statusBar.navigator')} closeLabel={t('panel.close')} onClose={onClose} />
      {rehearsals.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-nex-border py-3" role="group" aria-label={t('navigator.rehearsals')}>
          {rehearsals.map((mark) => (
            <button key={`${mark.measureNumber}:${mark.label}`} type="button" title={t('navigator.toMark', { mark: mark.label, bar: nameOf(mark.measureNumber) })} onClick={() => onOpenMeasure(mark.measureNumber)}
              className="min-w-7 rounded border border-nex-border px-1.5 py-0.5 text-xs font-semibold text-nex-ink hover:border-nex-accent hover:text-nex-accent">
              {mark.label}
            </button>
          ))}
        </div>
      )}
      <ol ref={listRef} className="min-h-0 flex-1 space-y-4 overflow-y-auto py-4">
        {entries.map((entry) => {
          const active = entry.id === activeId;
          const bars = entry.fromBar == null ? '' : entry.fromBar === entry.toBar ? t('insp.inBar', { from: nameOf(entry.fromBar) }) : t('insp.inBars', { from: nameOf(entry.fromBar), to: nameOf(entry.toBar ?? entry.fromBar) });
          return (
            <li key={entry.id} data-entry={entry.id} className="flex justify-center">
              <button type="button" onClick={() => onOpen(entry)} aria-current={active} title={bars}
                aria-label={[entry.page ? t('navigator.page', { page: entry.page }) : '', bars].filter(Boolean).join(', ')} className="group text-center text-sm font-medium text-nex-ink">
                <span {...(active ? { 'data-testid': 'navigator-box' } : {})} className={`block overflow-hidden rounded-md border ${active ? 'border-nex-accent ring-1 ring-nex-accent' : 'border-nex-border group-hover:border-slate-400'}`}>
                  <Thumbnail entry={entry} picture={pictures.get(entry.source)} />
                </span>
                <span className="mt-1.5 block tabular-nums">{entry.page ?? bars}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
