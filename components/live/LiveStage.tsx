'use client';

import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import StageView from '@/components/StageView';
import { useI18n } from '@/lib/i18n';
import type { Drawing } from '@/lib/live/draw';

export interface StageItem {
  key: string;
  scoreId: string;
  /** The version that is played. It does not change while the stage is open. */
  hash: string;
  title: string;
  part?: string;
  zoom: number;
  note?: string;
}

interface Props {
  items: StageItem[];
  index: number;
  setlist: boolean;
  keysRef: RefObject<((event: KeyboardEvent) => void) | null>;
  settings: { halfTurns: boolean; dark: boolean; locked: boolean };
  drawing(item: StageItem): Promise<Drawing>;
  parts(item: StageItem): Promise<Array<{ id: string; name: string }>>;
  onSettings(change: Partial<Props['settings']>): void;
  onItem(change: { part?: string; zoom?: number }): void;
  onIndex(index: number): void;
  onLeave(): void;
}

/** The pages of a PDF or the drawing of a score, with a mark at every place a turn may begin. */
const Sheet = memo(function Sheet({ drawing }: { drawing: Drawing }) {
  const images = useMemo(() => drawing.pages?.map((page) => ({ ...page, url: URL.createObjectURL(page.image) })), [drawing]);
  useEffect(() => () => images?.forEach(({ url }) => URL.revokeObjectURL(url)), [images]);
  return (
    <div data-stage-sheet className="live-sheet" style={{ width: drawing.width, height: drawing.height }}>
      {drawing.svg && <div dangerouslySetInnerHTML={{ __html: drawing.svg }} />}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {images?.map(({ url, left, top, width, height }) => <img key={url} src={url} alt="" style={{ left, top, width, height }} />)}
      {drawing.ends.map((end) => <i key={end} data-layout-system-guide="" style={{ top: end }} />)}
    </div>
  );
});

export default function LiveStage({ items, index, setlist, keysRef, settings, drawing, parts, onSettings, onItem, onIndex, onLeave }: Props) {
  const { t } = useI18n();
  const item = items[index];
  const [shown, setShown] = useState<{ key: string; drawing: Drawing | null } | null>(null);
  const [choices, setChoices] = useState<Array<{ id: string; name: string }>>([]);
  const [size, setSize] = useState(0);
  // At a turn back the score before is opened at its end.
  const [fromEnd, setFromEnd] = useState(false);
  const wanted = `${item.key}|${item.hash}|${item.part ?? ''}|${item.zoom}|${size}`;

  useEffect(() => {
    const onResize = () => setSize((count) => count + 1);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    let current = true;
    void drawing(item).catch(() => null).then((next) => { if (current) setShown({ key: wanted, drawing: next }); });
    void parts(item).catch(() => []).then((list) => { if (current) setChoices(list); });
    // The neighbours wait in memory, so that a turn to them costs nothing.
    const ahead = window.setTimeout(() => {
      for (const near of [items[index + 1], items[index - 1]]) if (near) void drawing(near).catch(() => null);
    }, 300);
    return () => { current = false; window.clearTimeout(ahead); };
    // `wanted` names all that the drawing depends on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted]);

  const ready = shown?.key === wanted;
  // A new size keeps the old drawing in sight until the new one is there; another score does not.
  const sheet = ready || shown?.key.startsWith(`${item.key}|`) ? shown : null;
  const viewRef = useRef<HTMLDivElement | null>(null);
  /** How far into the score the view stands. A new size breaks the lines anew, but the player is where he was. */
  const placeRef = useRef({ key: '', part: 0 });
  useLayoutEffect(() => {
    const view = viewRef.current;
    if (!ready || !view || !shown?.drawing) return;
    const { ends, height } = shown.drawing;
    const wish = placeRef.current.part * height;
    const top = placeRef.current.key === item.key ? [0, ...ends.slice(0, -1)].filter((start) => start <= wish + 4).pop() ?? 0 : fromEnd ? view.scrollHeight : 0;
    view.scrollTo({ top, behavior: 'instant' });
    placeRef.current = { key: item.key, part: view.scrollTop / height };
  // Only another drawing moves the view.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, shown]);
  const keepPlace = () => {
    if (ready && shown?.drawing && viewRef.current) placeRef.current = { key: item.key, part: viewRef.current.scrollTop / shown.drawing.height };
  };

  const following = items[index + 1];
  const go = (to: number, end: boolean) => { if (items[to]) { setFromEnd(end); onIndex(to); } };
  const toggle = (name: 'halfTurns' | 'dark' | 'locked', label: string, sign: string) => (
    <button type="button" className="live-stage-button" aria-pressed={settings[name]} aria-label={label} title={label} onClick={() => onSettings({ [name]: !settings[name] })}>{sign}</button>
  );
  const broken = ready && !shown?.drawing;

  return (
    <StageView
      keysRef={keysRef} still sheetKey={shown?.key} halfTurns={settings.halfTurns} dark={settings.dark} locked={settings.locked}
      onZoom={(direction) => onItem({ zoom: Math.min(300, Math.max(50, item.zoom + (direction === 'zoom-in' ? 10 : -10))) })}
      onLeave={onLeave}
      onPastEnd={() => go(index + 1, false)}
      onPastStart={() => go(index - 1, true)}
      lastLine={following ? t('live.next', { name: [following.title, following.note].filter(Boolean).join(' · ') }) : setlist ? t('live.end') : undefined}
      controls={<>
        {choices.length > 1 && (
          <select className="live-stage-select" aria-label={t('live.part')} value={item.part ?? ''} onChange={(event) => onItem({ part: event.target.value || undefined })}>
            <option value="">{t('live.allParts')}</option>
            {choices.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select>
        )}
        {toggle('halfTurns', t('live.halfTurns'), '½')}
        {toggle('dark', t('live.dark'), '◐')}
        <button type="button" className="live-stage-button" aria-label={`${t('live.lock')}. ${t('live.lockWhy')}`} title={t('live.lockWhy')} onClick={() => onSettings({ locked: true })}>{t('live.lock')}</button>
      </>}
      texts={{ label: t('stage.label'), play: t('stage.play'), pause: t('stage.pause'), bigger: t('command.zoomIn.title'), smaller: t('command.zoomOut.title'), leave: t('stage.leave') }}
    >
      <div ref={viewRef} data-testid="score-viewport" className="live-viewport" onScroll={keepPlace} data-score={item.title} data-ready={ready || undefined}>
        {sheet?.drawing ? <Sheet drawing={sheet.drawing} /> : (
          <p className="live-stage-message" role="status">{broken ? t('live.cannotDraw', { name: item.title }) : t('live.drawing')}{broken && <i data-layout-system-guide="" />}</p>
        )}
        {item.note && <p className="live-stage-note" data-testid="stage-note">{item.note}</p>}
      </div>
    </StageView>
  );
}
