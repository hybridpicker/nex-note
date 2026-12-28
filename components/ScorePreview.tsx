'use client';

import { publishEngraver } from '@/lib/engraver-handle';
import { useI18n } from '@/lib/i18n';
import { applyNotationFont } from '@/lib/notation-font';
import type { OpenSheetMusicDisplay } from 'opensheetmusicdisplay';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { resolveMusicXmlMetadataDrawOptions } from '@/lib/musicxml-metadata-display';
import { importMusicXmlToCore } from '@/src/musicxml-adapter/import/import-musicxml';
import { collectRenderedNotes } from '@/src/render-bridge/osmd/note-selection';
import { engravedXml } from '@/src/render-bridge/osmd/engraved-xml';
import { applyEngravingRules, applyPageSetup, applyStaffSpacing, keepBreaksOfXml, leaveRhythmToTheStaff } from '@/src/render-bridge/osmd/engraving-rules';
import { putPartNameBesideTitle } from '@/src/render-bridge/osmd/system-distance';
import { patchEngraver } from '@/src/render-bridge/osmd/engraver-patches';
import { DEFAULT_PAGE_SETUP, pageWidthInUnits } from '@/src/layout/page-setup';
import { touchUpPage } from '@/src/render-bridge/osmd/page-touch-up';
import { drawNestedTupletBrackets, hasNestedTuplets, nestedTupletRenderXml } from '@/src/render-bridge/osmd/nested-tuplets';
import { installOsmdGlyphBoundsCache } from '@/src/render-bridge/osmd/glyph-bounds-cache';

interface Props {
  xml: string;
  className?: string;
  /** `engraver` is the drawn OpenSheetMusicDisplay. */
  onRendered?: (xml: string, engraver: OpenSheetMusicDisplay) => void;
  onFailed?: (reason: string) => void;
  /** The page of a single part: its name stands at the head and not beside the staves. */
  ofPart?: string;
}

export default function ScorePreview({ xml, className = '', onRendered, onFailed, ofPart }: Props) {
  const { t } = useI18n();
  const textRef = useRef(t);
  textRef.current = t;
  const containerRef = useRef<HTMLDivElement>(null);
  const onRenderedRef = useRef(onRendered);
  onRenderedRef.current = onRendered;
  const onFailedRef = useRef(onFailed);
  onFailedRef.current = onFailed;
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(DEFAULT_PAGE_SETUP);

  useEffect(() => {
    if (!xml || !containerRef.current) return;

    let cancelled = false;
    let frame = 0;
    setLoading(true);
    setError('');

    async function render() {
      try {
        // Dynamic import to avoid SSR issues
        const engraver = await import('opensheetmusicdisplay');
        const { OpenSheetMusicDisplay: Engraver } = engraver;
        patchEngraver(engraver);
        if (cancelled || !containerRef.current) return;

        const container = containerRef.current;
        const core = importMusicXmlToCore(xml);
        const metadataDrawOptions = resolveMusicXmlMetadataDrawOptions(xml, core);
        container.innerHTML = '';
        // The engraver lays the page out in the width of its container.
        const setup = core.pageSetup ?? DEFAULT_PAGE_SETUP;
        setPage(setup);
        container.style.width = `${pageWidthInUnits(setup)}px`;
        const osmd = new Engraver(container, {
            autoResize: false,
            ...metadataDrawOptions,
            ...(ofPart ? { drawPartNames: false, drawPartAbbreviations: false, drawLyricist: true } : {}),
            drawingParameters: 'default',
        });
        applyNotationFont(osmd);
        applyPageSetup(osmd, setup);
        applyEngravingRules(osmd, setup, core);
        if (ofPart) putPartNameBesideTitle(osmd.EngravingRules);
        publishEngraver('print', osmd, container);
        const drawnXml = engravedXml(nestedTupletRenderXml(xml, core));
        await osmd.load(drawnXml);
        keepBreaksOfXml(osmd, drawnXml);
        leaveRhythmToTheStaff(osmd);
        applyStaffSpacing(osmd, core);
        if (cancelled) return;
        if (hasNestedTuplets(core)) {
          osmd.EngravingRules.TupletNumberUseShowNoneXMLValue = true;
          osmd.EngravingRules.TupletsBracketedUseXMLValue = true;
        }
        installOsmdGlyphBoundsCache(osmd);
        osmd.render();
        touchUpPage(container, setup);
        if (hasNestedTuplets(core)) drawNestedTupletBrackets(container, core, collectRenderedNotes(osmd, container, core));
        // One drawing is one sheet of paper. It keeps the coordinates of the engraver and takes the
        // width of the preview or of the printed page.
        container.querySelectorAll('svg').forEach((svg) => {
          if (!svg.hasAttribute('viewBox')) svg.setAttribute('viewBox', `0 0 ${svg.width.baseVal.value} ${svg.height.baseVal.value}`);
          svg.setAttribute('class', 'nex-print-page');
          svg.removeAttribute('width');
          svg.removeAttribute('height');
          svg.style.removeProperty('width');
          svg.style.removeProperty('height');
        });
        container.style.removeProperty('width');
        frame = window.requestAnimationFrame(() => {
          if (cancelled) return;
          setLoading(false);
          onRenderedRef.current?.(xml, osmd);
        });
      } catch (err) {
        if (!cancelled) {
          setError(textRef.current('score.previewError', { reason: String(err) }));
          onFailedRef.current?.(String(err));
          setLoading(false);
        }
      }
    }

    render();
    return () => { cancelled = true; cancelAnimationFrame(frame); };
  }, [ofPart, xml]);

  // Parts printed in one go can differ in paper: each names its page.
  const pageName = `nex-${(ofPart ?? 'score').replace(/[^\w-]/g, '_')}`;

  if (!xml) {
    return (
      <div className="flex items-center justify-center h-full text-gray-400 text-sm">
        {t('score.noFile')}
      </div>
    );
  }

  return (
    <div className={`relative h-full overflow-auto ${className}`}>
      {loading && (
        <div className="absolute inset-0 flex items-center justify-center bg-white/80 z-10">
          <span className="text-gray-500 text-sm animate-pulse">{t('status.renderingScore')}</span>
        </div>
      )}
      {error && (
        <div className="p-4 text-red-600 text-sm bg-red-50 rounded">{error}</div>
      )}
      {/* The paper of this score: `@page` takes no variables. */}
      <style>{`@media print { @page ${pageName} { size: ${page.width}mm ${page.height}mm; margin: 0; } }`}</style>
      <div ref={containerRef} className="w-full" style={{ '--nex-page-width': `${page.width}mm`, '--nex-page-height': `${page.height}mm`, page: pageName } as CSSProperties} />
    </div>
  );
}
