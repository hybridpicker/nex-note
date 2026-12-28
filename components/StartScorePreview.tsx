'use client';

import { useEffect, useRef, useState } from 'react';
import { readLibraryScoreXml, type LibraryScore } from '@/lib/score-library';
import { applyNotationFont } from '@/lib/notation-font';
import { useI18n } from '@/lib/i18n';
import { withBarNumbersOfFile } from '@/src/score-core/bar-numbers';
import { engravedXml } from '@/src/render-bridge/osmd/engraved-xml';
import { patchEngraver } from '@/src/render-bridge/osmd/engraver-patches';
import { applyEngravingRules } from '@/src/render-bridge/osmd/engraving-rules';
import { touchUpPage } from '@/src/render-bridge/osmd/page-touch-up';
import StartIcon from './StartIcon';

// Engraving is synchronous. Give input and paint a turn between visible thumbnails.
let queue = Promise.resolve();

/** Octave lines that begin in a bar the card does not show: the engraver puts them over the first system. */
function removeOctaveLinesFrom(music: Document, firstHidden: number) {
  let removed = false;
  for (const part of music.querySelectorAll('part')) {
    const gone = new Set<string>();
    for (const measure of Array.from(part.children).slice(firstHidden)) for (const line of Array.from(measure.querySelectorAll('octave-shift'))) {
      const name = `${line.closest('direction')?.querySelector('staff')?.textContent ?? 1}:${line.getAttribute('number') ?? 1}`;
      if (line.getAttribute('type') !== 'stop') gone.add(name);
      else if (!gone.delete(name)) continue;
      line.closest('direction')?.remove();
      removed = true;
    }
  }
  return removed;
}

async function draw(host: HTMLElement, score: Pick<LibraryScore, 'id' | 'xml'>, signal: AbortSignal) {
  const xml = await readLibraryScoreXml(score);
  if (!xml || signal.aborted) return false;
  const engraver = await import('opensheetmusicdisplay');
  const { OpenSheetMusicDisplay } = engraver;
  // The card shows the page as the editor draws it.
  patchEngraver(engraver);
  if (signal.aborted) return false;
  const music = new DOMParser().parseFromString(xml, 'application/xml');
  if (music.documentElement.localName !== 'score-partwise') return false;
  const heading = music.querySelector('work-title, movement-title')?.textContent?.trim();
  const composer = music.querySelector('creator[type="composer"]')?.textContent?.trim();
  const parts = [...new Set([...music.querySelectorAll('score-part > part-name')].map((name) => name.textContent?.trim()).filter(Boolean))].join(', ');
  // Limit layout work even when the original has hundreds of measures per part.
  for (const part of music.querySelectorAll('part')) {
    for (const measure of Array.from(part.children).slice(12)) measure.remove();
  }
  const container = host.ownerDocument.createElement('div');
  container.style.width = '920px';
  host.replaceChildren(container);
  const osmd = new OpenSheetMusicDisplay(container, {
    autoResize: false, backend: 'svg', drawPartNames: false, drawPartAbbreviations: false,
    drawTitle: false, drawComposer: false, drawLyricist: false, drawSubtitle: false,
    drawUpToSystemNumber: 2, drawUpToPageNumber: 1,
  });
  applyNotationFont(osmd);
  osmd.EngravingRules.PageTopMargin = 1;
  osmd.EngravingRules.PageLeftMargin = 3;
  osmd.EngravingRules.PageRightMargin = 2;
  applyEngravingRules(osmd);
  await osmd.load(engravedXml(withBarNumbersOfFile(new XMLSerializer().serializeToString(music))));
  if (signal.aborted) return false;
  osmd.render();
  const shown = osmd.GraphicSheet.MusicPages[0]?.MusicSystems.slice(0, 2).reduce((sum, system) => sum + (system.StaffLines[0]?.Measures.length ?? 0), 0) ?? 0;
  if (shown > 0 && removeOctaveLinesFrom(music, shown)) {
    await osmd.load(engravedXml(withBarNumbersOfFile(new XMLSerializer().serializeToString(music))));
    if (signal.aborted) return false;
    osmd.render();
  }
  touchUpPage(container);
  const svg = container.querySelector('svg');
  if (!svg || !svg.querySelector('path')) return false;
  // A tempo mark over high notes stands above the page the engraver measured.
  const top = Math.min(0, svg.getBBox().y - 4);
  svg.setAttribute('viewBox', `0 ${top} ${svg.width.baseVal.value} ${svg.height.baseVal.value - top}`);
  svg.removeAttribute('height');
  svg.removeAttribute('width');
  host.replaceChildren(svg);
  return { heading, composer, parts };
}

export default function StartScorePreview({ score, title, onParts }: { score: LibraryScore; title: string; onParts?: (parts: string) => void }) {
  const { t } = useI18n();
  const host = useRef<HTMLSpanElement>(null);
  const [preview, setPreview] = useState<Awaited<ReturnType<typeof draw>>>();
  const { id, xml, contentHash } = score;

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    let pending: AbortController | undefined;
    let ready = false;
    setPreview(undefined);
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) {
        pending?.abort();
        pending = undefined;
        return;
      }
      if (ready || pending) return;
      pending = new AbortController();
      const { signal } = pending;
      queue = queue.then(async () => {
        if (signal.aborted) return;
        await new Promise((resolve) => requestAnimationFrame(resolve));
        if (signal.aborted) return;
        const result = await draw(element, { id, xml }, signal).catch(() => false as const);
        if (signal.aborted) return;
        ready = true;
        observer.disconnect();
        if (!result) element.replaceChildren();
        setPreview(result);
        if (result) onParts?.(result.parts);
      });
    });
    observer.observe(element);
    return () => {
      pending?.abort();
      observer.disconnect();
      element.replaceChildren();
    };
  }, [id, xml, contentHash, onParts]);

  return (
    <span className="start-mat" aria-hidden="true">
      <span className="start-paper">
        <span className="start-paper-title">{(preview && preview.heading) || title}</span>
        {preview && preview.composer && <span className="start-composer">{preview.composer}</span>}
        <span ref={host} className="start-notation" />
        {preview === false && <span className="start-fallback"><StartIcon name="music" />{t('start.unavailable')}</span>}
      </span>
    </span>
  );
}
