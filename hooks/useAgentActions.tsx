'use client';

import type { OpenSheetMusicDisplay } from 'opensheetmusicdisplay';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import ScorePreview from '@/components/ScorePreview';
import type { AmpBenchTake } from '@/lib/ampbench-takes';
import { askServer } from '@/lib/ask-server';
import { getLibraryScore, getLibraryScores, hydrateLibrary, type LibraryScore } from '@/lib/score-library';
import type { Locale } from '@/lib/i18n';
import { buildExtractedPartFilename, extractPartMusicXml } from '@/lib/part-extraction';
import { packMxl } from '@/lib/mxl-utils';
import { buildNewScoreFilename, type NewScoreDraft } from '@/lib/new-score';
import { ActionRefused, choiceArg, numberArg, textArg, type LiveAction, type WindowActionName } from '@/src/nex-note/agent/live-action';
import { readNewScoreDraft } from '@/src/nex-note/agent/new-score-draft';
import { withBarNumbersOfFile } from '@/src/score-core/bar-numbers';
import { partViewOf } from '@/src/score-core/part-view';
import type { ScoreDocumentModel } from '@/src/score-core/model/types';
import { buildSemanticSelectionEntries, type SemanticSelectionEntry } from '@/src/score-core/query/note-editor';
import type { TakeNotation } from '@/src/take/notate-melody';
import { scoreFingerprint } from '@/src/score-core/score-fingerprint';

type StoredFile = { ok: boolean; name?: string; reason?: string };
declare global {
  interface Window {
    /** Only in the desktop app: `electron/agent-files.cjs`. */
    nexNoteAgentFiles?: { write: (name: string, data: Uint8Array) => Promise<StoredFile>; pdf: (name: string) => Promise<StoredFile> };
  }
}

const VIEW_MODES = ['page', 'continuous-vertical', 'continuous-horizontal'] as const;
export type AgentViewMode = (typeof VIEW_MODES)[number];
const EXPORT_FORMATS = ['pdf', 'musicxml', 'mxl', 'midi', 'wav', 'abc', 'parts'] as const;
const PLAYBACK = ['play', 'pause', 'stop'] as const;
const AREAS = ['full', 'top', 'bottom'] as const;

/** Claude reads a picture up to this many pixels on its longer side; a larger one is scaled down on the way. */
const PICTURE_EDGE = 1568;
/** Claude Desktop takes answers up to 1 MB. */
const MOST_PICTURE_CHARACTERS = 900_000;
const MOST_LIBRARY_ENTRIES = 200;

/** What the app lends to an agent. A new object with each render, so an action always sees the state of now. */
export interface AgentApp {
  xml: string;
  /** The score as it is now, also before the page shows it. */
  currentXml: () => string;
  coreDocument: ScoreDocumentModel | null;
  scoreKey?: string;
  scoreId: string | null;
  filename: string;
  /** The score as the server has it. */
  sessionXml: string | null;
  openedCount: number;
  canUndo: boolean;
  locale: Locale;
  playbackState: string;
  playbackError?: string | null;
  loopBars: number[] | null;
  printView: boolean;
  viewedPartId: string;
  flush: () => Promise<boolean>;
  openScore: (score: LibraryScore) => Promise<boolean>;
  createScore: (draft: NewScoreDraft) => Promise<boolean>;
  loadCopy: (xml: string, name: string) => void;
  /** Library and the file the user chose for this score. */
  saveWithFile: () => Promise<boolean>;
  undo: () => void;
  playFrom: (measureNumber: number | null) => Promise<void>;
  pause: () => void;
  stop: () => void;
  setTempo: (bpm: number) => void;
  setLoopBars: (bars: number[] | null) => void;
  setLoop: (on: boolean) => void;
  renderAudio: (xml: string) => Promise<Blob>;
  renderMidi: (xml: string, document: ScoreDocumentModel | null) => Promise<ArrayBuffer | Uint8Array>;
  selectNotes: (entries: SemanticSelectionEntry[]) => void;
  choosePart: (sourcePartId: string) => void;
  leavePrintView: () => void;
  setViewMode: (mode: AgentViewMode) => void;
  setZoom: (percent: number) => void;
  /** False while the page does not show the bar yet. */
  scrollToMeasure: (measureNumber: number) => boolean;
  tellExported: (name: string) => void;
}

interface PagesJob {
  id: number;
  views: Array<{ xml: string; partId?: string }>;
  drawn: (index: number, engraver: OpenSheetMusicDisplay) => void;
  failed: (reason: string) => void;
}

const pause = (ms: number) => new Promise<void>((resolve) => { window.setTimeout(resolve, ms); });
const baseName = (filename: string) => filename.replace(/\.[^.]+$/, '') || 'score';

async function until(condition: () => boolean, ms: number) {
  const end = Date.now() + ms;
  while (!condition()) {
    if (Date.now() > end) return false;
    await pause(40);
  }
  return true;
}

/** The first and last bar of each drawn page, as commands count them. */
function barsOfPages(engraver: OpenSheetMusicDisplay) {
  return engraver.GraphicSheet.MusicPages.map((page) => {
    const bars = page.MusicSystems.flatMap((system) => system.GraphicalMeasures)
      .flatMap((staves) => staves.find(Boolean)?.parentSourceMeasure.measureListIndex ?? []);
    return { firstMeasureNumber: Math.min(...bars) + 1, lastMeasureNumber: Math.max(...bars) + 1 };
  });
}

async function pictureOf(svg: SVGSVGElement, area: (typeof AREAS)[number]) {
  const { width, height } = svg.viewBox.baseVal;
  const shown = area === 'full' ? height : height / 2;
  const scale = PICTURE_EDGE / Math.max(width, shown);
  const copy = svg.cloneNode(true) as SVGSVGElement;
  copy.setAttribute('width', String(width * scale));
  copy.setAttribute('height', String(height * scale));
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copy)], { type: 'image/svg+xml' }));
  try {
    const image = new Image();
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = () => reject(new Error('The page could not be turned into a picture.'));
      image.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(shown * scale);
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, area === 'bottom' ? -(height - shown) * scale : 0, width * scale, height * scale);
    // Notes are lines on white: PNG is sharp and small. JPEG only for a page too full for it.
    for (const [mimeType, quality] of [['image/png', undefined], ['image/jpeg', 0.85], ['image/jpeg', 0.5]] as const) {
      const data = canvas.toDataURL(mimeType, quality).split(',')[1]!;
      if (data.length <= MOST_PICTURE_CHARACTERS) return { data, mimeType };
    }
    throw new ActionRefused('The picture of this page is too large. Ask for area "top" or "bottom".');
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Does what an agent asks for, in the window and with the functions of the app. `pages` belongs into the page. */
export function useAgentActions(app: AgentApp): {
  onAction: (action: LiveAction) => Promise<Record<string, unknown>>;
  /** Remembers an edit of the agent, so that it can take back its own and nothing else. */
  noteAgentEdit: (before: string, after: string) => void;
  pages: ReactNode;
} {
  const appRef = useRef(app);
  // After the commit: a render that React drops must not lend its functions.
  useEffect(() => { appRef.current = app; });
  const editsRef = useRef<Array<{ before: string; after: string }>>([]);
  const [job, setJob] = useState<PagesJob | null>(null);
  const jobIdRef = useRef(0);
  const pagesRef = useRef<HTMLDivElement>(null);

  const noteAgentEdit = useCallback((before: string, after: string) => {
    editsRef.current = [...editsRef.current, { before: scoreFingerprint(before), after: scoreFingerprint(after) }].slice(-50);
  }, []);

  /** Draws pages as they are printed, out of sight, and takes them away after `use`. */
  const withPages = useCallback(async <Result,>(
    views: PagesJob['views'],
    use: (sheets: SVGSVGElement[], engravers: OpenSheetMusicDisplay[]) => Promise<Result>,
  ) => {
    let timer = 0;
    try {
      const engravers = await new Promise<OpenSheetMusicDisplay[]>((resolve, reject) => {
        const drawn = new Map<number, OpenSheetMusicDisplay>();
        timer = window.setTimeout(() => reject(new ActionRefused('Drawing the pages took too long.')), 90_000);
        jobIdRef.current += 1;
        setJob({
          id: jobIdRef.current,
          views,
          drawn: (index, engraver) => {
            drawn.set(index, engraver);
            if (drawn.size === views.length) resolve(views.map((_, at) => drawn.get(at)!));
          },
          failed: (reason) => reject(new ActionRefused(`The pages could not be drawn: ${reason}`)),
        });
      });
      return await use([...pagesRef.current!.querySelectorAll<SVGSVGElement>('svg.nex-print-page')], engravers);
    } finally {
      window.clearTimeout(timer);
      setJob(null);
    }
  }, []);

  const onAction = useCallback(async ({ action, args, scoreKey }: LiveAction): Promise<Record<string, unknown>> => {
    const now = () => appRef.current;
    if (scoreKey && now().scoreKey !== scoreKey) throw new ActionRefused('The window shows another score by now. Call list_open_scores.');

    /** Waits until page and server have the score as it is, and names it for the next call. */
    const settled = async (ready: () => boolean = () => true) => {
      const done = await until(() => ready() && now().xml !== '' && now().xml === now().currentXml() && now().sessionXml === now().xml, 20_000);
      if (!done) throw new ActionRefused('The score is not ready yet. Call list_open_scores in a moment.');
      return { scoreKey: now().scoreKey, name: now().filename };
    };
    const documentNow = async () => {
      await until(() => now().xml === now().currentXml() && Boolean(now().coreDocument), 20_000);
      const document = now().coreDocument;
      if (!document) throw new ActionRefused('This score cannot be read part by part.');
      return document;
    };
    const partOf = (document: ScoreDocumentModel) => {
      const id = textArg(args, 'partId');
      if (!id) return null;
      const part = document.score.parts.find((entry) => entry.id === id || entry.sourcePartId === id);
      if (!part) throw new ActionRefused(`The score has no part "${id}". Its parts: ${document.score.parts.map((entry) => `${entry.id} (${entry.name || entry.sourcePartId})`).join(', ')}.`);
      return part;
    };
    /** The score, or one part as its player reads it, ready for the engraver. */
    const viewOf = (document: ScoreDocumentModel, sourcePartId?: string) => {
      if (!sourcePartId) return { xml: now().xml };
      const view = partViewOf(document, now().xml, sourcePartId, { collectRests: true, forPlayer: true });
      if (!view) throw new ActionRefused('This part cannot be shown on its own.');
      return { xml: view.xml, partId: sourcePartId };
    };
    const barsIn = (document: ScoreDocumentModel) => Math.max(...document.score.parts.flatMap((part) => part.staves.map((staff) => staff.measures.length)), 1);
    const keepOpenScore = async () => {
      if (now().xml && !(await now().flush())) {
        throw new ActionRefused('The open score could not be saved to the library, so it stays open. Ask the user to save it to a file first.');
      }
    };

    const actions: Record<WindowActionName, () => Promise<Record<string, unknown>>> = {
      async list_library() {
        await hydrateLibrary().catch(() => {});
        const query = textArg(args, 'query').toLocaleLowerCase();
        const found = getLibraryScores().filter((score) => score.name.toLocaleLowerCase().includes(query));
        const shown = found.slice(0, numberArg(args, 'limit', 1, MOST_LIBRARY_ENTRIES) ?? 50);
        return {
          total: found.length,
          scores: shown.map((score) => ({
            libraryId: score.id,
            name: score.name,
            measures: score.measures,
            parts: score.parts,
            ...(score.favorite ? { favorite: true } : {}),
            changed: new Date(score.updatedAt).toISOString().slice(0, 10),
            ...(score.id === now().scoreId && now().xml ? { open: true } : {}),
          })),
        };
      },

      async open_library_score() {
        await hydrateLibrary().catch(() => {});
        const id = textArg(args, 'libraryId');
        const score = getLibraryScore(id);
        if (!score || score.trashedAt) throw new ActionRefused('The library has no such score. list_library names them.');
        if (now().scoreId === id && now().xml) return { ...await settled(), alreadyOpen: true };
        await keepOpenScore();
        if (!(await now().openScore(score))) throw new ActionRefused('Nex Note could not open this score. The window says why.');
        return settled(() => now().scoreId === id);
      },

      async create_score() {
        const draft = readNewScoreDraft(args);
        await keepOpenScore();
        const before = now().openedCount;
        if (!(await now().createScore(draft))) throw new ActionRefused('Nex Note could not create the score.');
        return settled(() => now().openedCount !== before);
      },

      async list_recordings() {
        const response = await askServer('/api/takes').catch(() => null);
        const takes = response?.ok ? ((await response.json()) as { takes: AmpBenchTake[] | null }).takes : null;
        if (!takes) throw new ActionRefused('There are no AmpBench recordings on this computer. The user can open a WAV file with "Write down a recording" in the File menu.');
        return { recordings: takes.slice(0, 50).map(({ id, ...take }) => ({ recordingId: id, ...take })) };
      },

      async write_down_recording() {
        const id = textArg(args, 'recordingId');
        const title = textArg(args, 'title', 120) || 'Recording';
        const response = await askServer('/api/takes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, title, ...(typeof args.tablature === 'boolean' ? { tablature: args.tablature } : {}) }) }).catch(() => null);
        const answer = await response?.json().catch(() => null) as { notation?: TakeNotation; error?: string } | null | undefined;
        if (!answer?.notation) throw new ActionRefused(answer?.error ?? 'The recording could not be read.');
        const { xml, ...about } = answer.notation;
        await keepOpenScore();
        const before = now().openedCount;
        now().loadCopy(xml, buildNewScoreFilename(title));
        return { ...await settled(() => now().openedCount !== before), heard: about };
      },

      async copy_score() {
        const name = textArg(args, 'name', 120);
        if (!name) throw new ActionRefused('name is required.');
        await documentNow();
        await keepOpenScore();
        const before = now().openedCount;
        now().loadCopy(now().currentXml(), buildNewScoreFilename(name));
        return { ...await settled(() => now().openedCount !== before), originalStaysInLibrary: true };
      },

      async save_score() {
        const file = now().scoreId ? getLibraryScore(now().scoreId!)?.file : undefined;
        if (args.overwriteFile !== true) {
          if (!(await now().flush())) throw new ActionRefused('The library could not store the score.');
          return { savedInLibrary: true, ...(file ? { chosenFile: file.name, chosenFileWritten: false } : {}) };
        }
        if (!file) throw new ActionRefused('The user has not chosen a file for this score, so there is none to overwrite. It is in the library. The user picks a file with Save As; export_file writes a new one to Downloads.');
        if (!(await now().saveWithFile())) throw new ActionRefused(`${file.name} could not be written. The window says why.`);
        return { savedInLibrary: true, chosenFile: file.name, chosenFileWritten: true };
      },

      async export_file() {
        const files = window.nexNoteAgentFiles;
        if (!files) throw new ActionRefused('Only the desktop app can export for you.');
        const format = choiceArg(args, 'format', EXPORT_FORMATS);
        if (!format) throw new ActionRefused(`format is required: ${EXPORT_FORMATS.join(', ')}.`);
        const everyPart = args.allParts === true;
        if (everyPart && format !== 'pdf') throw new ActionRefused('allParts goes with format "pdf". Format "parts" gives a ZIP with one MusicXML file for each part.');
        const document = await documentNow();
        const part = partOf(document);
        if (part && ['wav', 'abc', 'midi', 'parts'].includes(format)) throw new ActionRefused(`Format "${format}" takes the whole score, without partId.`);
        const score = now().xml;
        const partName = part ? part.name || part.sourcePartId : '';
        const name = baseName(part ? buildExtractedPartFilename(now().filename || 'score.musicxml', partName) : now().filename);

        const store = async (fileName: string, content: Blob | ArrayBuffer | Uint8Array | string) => files.write(fileName, new Uint8Array(await new Blob([content as BlobPart]).arrayBuffer()));
        const musicXml = () => withBarNumbersOfFile(part ? extractPartMusicXml(score, part.sourcePartId) : score);
        const writers: Record<(typeof EXPORT_FORMATS)[number], () => Promise<StoredFile>> = {
          pdf: () => withPages(
            everyPart ? document.score.parts.map((entry) => viewOf(document, entry.sourcePartId)) : [viewOf(document, part?.sourcePartId)],
            () => files.pdf(`${name}${everyPart ? ' - parts' : ''}.pdf`),
          ),
          musicxml: () => store(`${name}.musicxml`, musicXml()),
          mxl: async () => store(`${name}.mxl`, await packMxl(musicXml()) as BlobPart as Blob),
          midi: async () => store(`${name}.mid`, await now().renderMidi(score, document)),
          wav: async () => store(`${name}.wav`, await now().renderAudio(score)),
          abc: async () => store(`${name}.abc`, (await import('@/lib/abc-export')).musicXmlToAbc(score, now().filename)),
          parts: async () => store(`${name}-parts.zip`, (await (await import('@/lib/parts-archive')).buildPartsArchive(score, now().filename)).bytes),
        };
        const stored = await writers[format]();
        if (!stored.ok || !stored.name) throw new ActionRefused(`The file could not be written to the Downloads folder (${stored.reason ?? 'failed'}).`);
        now().tellExported(stored.name);
        return { file: stored.name, folder: 'Downloads' };
      },

      async control_playback() {
        const wanted = choiceArg(args, 'action', PLAYBACK);
        if (!wanted) throw new ActionRefused(`action is required: ${PLAYBACK.join(', ')}.`);
        if (wanted !== 'play') {
          if (wanted === 'pause') now().pause(); else now().stop();
          return { playback: wanted === 'pause' ? 'paused' : 'stopped' };
        }
        const document = await documentNow();
        const last = barsIn(document);
        const start = numberArg(args, 'startMeasureNumber', 1, last);
        const end = numberArg(args, 'endMeasureNumber', start ?? 1, last);
        const tempo = numberArg(args, 'tempo', 20, 400);
        if (tempo !== undefined) now().setTempo(tempo);
        const bars = end === undefined ? null : Array.from({ length: end - (start ?? 1) + 1 }, (_, index) => (start ?? 1) + index);
        const hadBars = now().loopBars !== null;
        now().setLoopBars(bars);
        await until(() => now().loopBars === bars, 2_000);
        if (bars) now().setLoop(true); else if (hadBars) now().setLoop(false);
        await now().playFrom(start ?? (bars ? 1 : null));
        if (!(await until(() => now().playbackState === 'playing', 10_000))) {
          throw new ActionRefused(`Nex Note does not play${now().playbackError ? `: ${now().playbackError}` : '. The user can press Play in the window.'}`);
        }
        return { playback: 'playing', ...(bars ? { repeats: true } : {}) };
      },

      async show_in_score() {
        const document = await documentNow();
        const last = barsIn(document);
        const start = numberArg(args, 'startMeasureNumber', 1, last);
        const end = numberArg(args, 'endMeasureNumber', start ?? 1, last) ?? start;
        const viewMode = choiceArg(args, 'viewMode', VIEW_MODES);
        const zoom = numberArg(args, 'zoomPercent', 25, 500);
        const part = partOf(document);
        const onlyThePart = args.onlyThisPart;
        if (onlyThePart === true && !part) throw new ActionRefused('onlyThisPart needs partId.');

        if (now().printView) now().leavePrintView();
        const page = onlyThePart === true ? part!.sourcePartId : onlyThePart === false ? '' : now().viewedPartId;
        const newDrawing = viewMode !== undefined || zoom !== undefined || page !== now().viewedPartId;
        if (page !== now().viewedPartId) now().choosePart(page);
        if (viewMode) now().setViewMode(viewMode);
        if (zoom !== undefined) now().setZoom(zoom);
        // The bars are looked up on the page, so the new drawing has to be there first.
        if (newDrawing) await pause(900);
        if (start === undefined) return { shown: true };
        const notes = buildSemanticSelectionEntries(document).filter((entry) => (
          entry.measureNumber >= start && entry.measureNumber <= end! && (!part || entry.corePartId === part.id)
        ));
        if (notes.length > 0) now().selectNotes(notes);
        const visible = await until(() => now().scrollToMeasure(start), 6_000);
        return { shown: visible, selectedEvents: notes.length };
      },

      async see_page() {
        const document = await documentNow();
        const area = choiceArg(args, 'area', AREAS) ?? 'full';
        const bar = numberArg(args, 'measureNumber', 1, barsIn(document));
        const wanted = numberArg(args, 'page', 1, 10_000);
        return withPages([viewOf(document, partOf(document)?.sourcePartId)], async (sheets, [engraver]) => {
          const pages = barsOfPages(engraver!);
          // A bar in the middle of collected rests has no place of its own: the page that begins before it has it.
          const page = wanted ?? (bar === undefined ? 1 : Math.max(1, pages.filter((entry) => entry.firstMeasureNumber <= bar).length));
          const sheet = sheets[page - 1];
          if (!sheet) throw new ActionRefused(`There are ${sheets.length} pages.`);
          return { page, pages: sheets.length, area, ...pages[page - 1], image: await pictureOf(sheet, area) };
        });
      },

      async undo_last_change() {
        const edits = editsRef.current;
        const state = scoreFingerprint(now().currentXml());
        const last = edits.at(-1);
        if (!last || last.after !== state || !now().canUndo) {
          throw new ActionRefused(last?.before === state
            ? 'Your last change is taken back already.'
            : 'The score is not as you left it: the user has changed it since, or you have changed nothing. Only the user can undo now.');
        }
        now().undo();
        editsRef.current = edits.slice(0, -1);
        return { undone: true, ...await settled() };
      },
    };
    return actions[action]();
  }, [withPages]);

  const pages = job ? (
    <div key={job.id} ref={pagesRef} data-agent-pages="" aria-hidden="true" style={{ position: 'fixed', top: 0, left: -20_000, width: 980 }}>
      {job.views.map((view, index) => (
        <ScorePreview
          key={view.partId ?? index}
          xml={view.xml}
          ofPart={view.partId}
          className="nex-print-preview"
          onRendered={(_xml, engraver) => job.drawn(index, engraver)}
          onFailed={job.failed}
        />
      ))}
    </div>
  ) : null;

  return { onAction, noteAgentEdit, pages };
}
