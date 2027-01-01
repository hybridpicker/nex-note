import { NextRequest, NextResponse } from 'next/server';
import { spawn } from 'child_process';
import { writeFile, readFile, mkdtemp, rm } from 'fs/promises';
import { writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { readScoreWithAudiveris, type AudiverisResult } from '@/lib/audiveris';
import { extractXmlFromMxl } from '@/lib/mxl-utils';
import { classifyScoreImport, describeUnsupportedScoreImport } from '@/lib/score-import-formats';
import { describeOmrFailure, inspectPdfForImport } from '@/lib/pdf-import-preflight';
import { fitPdfForOmr, imagePagesToPdf } from '@/lib/omr-input';
import { TEXTS_SKIPPED_WARNING, describeSkippedPdfPages } from '@/lib/omr-partial-export';
import {
  buildScoreImageBatchBaseName,
  isPdfEmbeddableScoreImageFilename,
  isScoreImageFilename,
  sortScoreImagePages,
} from '@/lib/score-image-pages';
import { analyzeMidiBuffer } from '@/src/nex-note/midi/analyze-midi';
import { convertGuitarProBufferToTabbedMusicXml } from '@/lib/alphatab-guitar-pro-import';
import {
  MISSING_TOOL_HTTP_STATUS,
  MissingExternalToolError,
  isMissingExternalToolError,
  missingToolPayload,
  type ExternalToolId,
} from '@/lib/external-tools';
import {
  MuseScoreConversionError,
  formatMuseScoreConversionError,
  isCompleteMusicXml,
  museScoreSpawnEnv,
  readMuseScoreCliVersion,
  resolveMuseScoreCli,
} from '@/lib/musescore-cli';
import { dropAutomaticBreaks, keepOnlyMuseScoreBreaks, readMuseScoreFileBreaks, type MuseScoreBreaks } from '@/lib/musescore-breaks';
import {
  formatMsczVersionMismatchError,
  inspectMsczArchive,
  type MsczArchiveInfo,
  shouldRejectMsczForCliVersion,
} from '@/lib/mscz-utils';
import {
  GUITAR_PRO_IMPORT_FIDELITY_PROMPT,
  collectGuitarProTechniqueFallbackWarnings,
  ensureGuitarProTabStaves,
  musicXmlHasTabStaff,
  normalizeConvertedMusicXml,
  stripTabParts,
} from '@/lib/guitar-pro-import-contract';

const MAX_IMAGE_BATCH_PAGES = 64;

let museScoreVersionCache: Promise<string | undefined> | undefined;

function isUploadedFile(value: unknown): value is File {
  return Boolean(value)
    && typeof value === 'object'
    && typeof (value as File).name === 'string'
    && typeof (value as File).arrayBuffer === 'function';
}

function parseOptionalTextField(value: FormDataEntryValue | null) {
  return typeof value === 'string' ? value.trim() : '';
}

export async function POST(req: NextRequest) {
  const formData = await req.formData();
  const fileValue = formData.get('file');
  const file = isUploadedFile(fileValue) ? fileValue : null;
  const imagePageFiles = formData.getAll('files').filter(isUploadedFile);
  const batchName = parseOptionalTextField(formData.get('batchName'));
  const uploadFiles = imagePageFiles.length > 0 ? imagePageFiles : (file ? [file] : []);

  if (uploadFiles.length === 0) return NextResponse.json({ error: 'No file uploaded' }, { status: 400 });
  if (uploadFiles.length > 1) {
    return convertImagePageBatch(uploadFiles, batchName);
  }

  const [singleFile] = uploadFiles;
  if (!singleFile) return NextResponse.json({ error: 'No file uploaded' }, { status: 400 });
  const lower = singleFile.name.toLowerCase();
  const origExt = lower.split('.').pop() ?? 'tmp';
  const kind = classifyScoreImport(lower);
  // A .nxn project and an ABC tune are read in the app itself and never reach the converters.
  const fmt = kind === 'nxn' || kind === 'abc' ? 'unsupported' : kind;

  if (fmt === 'unsupported') {
    return NextResponse.json({ error: describeUnsupportedScoreImport(singleFile.name) }, { status: 415 });
  }
  const tmpDir = await mkdtemp(join(tmpdir(), 'nex-note-'));
  const inputExt = fmt === 'gp' || fmt === 'midi' || fmt === 'image' || fmt === 'musescore-cli' ? origExt : fmt;
  const inputPath = join(tmpDir, `input.${inputExt}`);
  const outputMxl = join(tmpDir, 'output.mxl');

  try {
    const buffer = Buffer.from(await singleFile.arrayBuffer());
    await writeFile(inputPath, buffer);

    if (fmt === 'mxl') {
      // Already MXL — extract XML directly
      const { xml: rawXml } = await extractXmlFromMxl(buffer);
      return NextResponse.json({ xml: stripTabParts(rawXml), filename: singleFile.name });
    }

    if (fmt === 'xml') {
      return NextResponse.json({ xml: stripTabParts(buffer.toString('utf-8')), filename: singleFile.name });
    }

    if (fmt === 'mscz') {
      // MuseScore file — convert to MXL via MuseScore CLI
      const archive = await inspectMsczArchive(buffer).catch(() => undefined);
      await assertMsczSupportedByServerMuseScore(archive);
      const breaks = await readMuseScoreFileBreaks(buffer, true).catch(() => null);
      const xml = await runMscoreToMxl(inputPath, outputMxl, { archive, breaks });
      return NextResponse.json({ xml, filename: singleFile.name.replace(/\.mscz$/i, '.mxl') });
    }

    if (fmt === 'musescore-cli') {
      // Formats MuseScore reads itself: uncompressed MuseScore, Capella, Power Tab, MEI, Overture …
      const breaks = origExt === 'mscx' ? await readMuseScoreFileBreaks(buffer, false) : undefined;
      const xml = await runMscoreToMxl(inputPath, outputMxl, { breaks });
      return NextResponse.json({ xml, filename: singleFile.name.replace(/\.[^.]+$/, '.mxl') });
    }

    if (fmt === 'gp') {
      // Guitar Pro import keeps MuseScore output when it contains TAB data.
      // Some .gp files lose every string/fret marker in MuseScore; in that case
      // alphaTab reads the source file directly and writes a TAB-preserving XML.
      let xml: string;
      let source: 'musescore' | 'alphatab-fallback' = 'musescore';
      try {
        xml = ensureGuitarProTabStaves(await runMscoreToMxl(inputPath, outputMxl, { preserveTabs: true }));
        if (!musicXmlHasTabStaff(xml)) {
          xml = await convertGuitarProBufferToTabbedMusicXml(buffer);
          source = 'alphatab-fallback';
        }
      } catch (err) {
        xml = await convertGuitarProBufferToTabbedMusicXml(buffer);
        source = 'alphatab-fallback';
        console.warn('MuseScore Guitar Pro conversion failed; used alphaTab fallback instead.', err);
      }
      return NextResponse.json({
        xml,
        filename: singleFile.name.replace(/\.[^.]+$/, '.mxl'),
        importContract: {
          prompt: GUITAR_PRO_IMPORT_FIDELITY_PROMPT,
          preservedTabs: musicXmlHasTabStaff(xml),
          source,
          warnings: collectGuitarProTechniqueFallbackWarnings(xml),
        },
      });
    }

    if (fmt === 'midi') {
      // MIDI has no native notation layout, so MuseScore does the quantization
      // and spelling pass before Nex Note imports the resulting MusicXML.
      const analysis = analyzeMidiBuffer(buffer);
      const xml = await runMscoreToMxl(inputPath, outputMxl);
      return NextResponse.json({
        xml,
        filename: singleFile.name.replace(/\.[^.]+$/, '.mxl'),
        midiAnalysis: analysis,
      });
    }

    if (fmt === 'pdf') {
      const { xml, pageCount, warnings } = await convertPdf(buffer, inputPath, tmpDir);
      return NextResponse.json({
        xml: dropAutomaticBreaks(xml),
        filename: singleFile.name.replace(/\.[^.]+$/i, '.mxl'),
        pageCount,
        ...(warnings.length > 0 ? { warnings } : {}),
      });
    }

    // A photo becomes a PDF page, upright and of a size Audiveris takes. It opens the other formats itself.
    let omrInput = inputPath;
    if (isPdfEmbeddableScoreImageFilename(singleFile.name)) {
      omrInput = join(tmpDir, 'photo.pdf');
      await writeFile(omrInput, await imagePagesToPdf([{ name: singleFile.name, bytes: buffer }]));
    }
    const result = await readScoreWithAudiveris(omrInput, tmpDir);
    const warnings = omrWarnings(result, 1);
    return NextResponse.json({
      xml: dropAutomaticBreaks(result.xml),
      filename: singleFile.name.replace(/\.[^.]+$/i, '.mxl'),
      ...(warnings.length > 0 ? { warnings } : {}),
    });
  } catch (err) {
    if (isMissingExternalToolError(err)) {
      // No file name or path: only which converter is absent.
      console.warn('Score import needs a missing converter', { format: fmt, tool: err.tool });
      return NextResponse.json(missingToolPayload(err), { status: MISSING_TOOL_HTTP_STATUS });
    }
    const message = fmt === 'image' ? describeOmrFailure(err) : err instanceof Error ? err.message : String(err);
    console.warn('Score import conversion failed', {
      format: fmt,
      size: singleFile.size,
    });
    const reason = err instanceof MuseScoreConversionError ? { reason: err.reason } : {};
    return NextResponse.json({ error: message, ...reason }, { status: 500 });
  } finally {
    await rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

async function convertImagePageBatch(files: File[], requestedBatchName: string) {
  if (files.length > MAX_IMAGE_BATCH_PAGES) {
    return NextResponse.json({
      error: `Multi-image score imports support up to ${MAX_IMAGE_BATCH_PAGES} pages at a time.`,
    }, { status: 413 });
  }

  const nonImage = files.find((file) => !isScoreImageFilename(file.name));
  if (nonImage) {
    return NextResponse.json({
      error: `Multi-file score import only supports image pages. ${nonImage.name} is not an image import.`,
    }, { status: 415 });
  }

  const unsupported = files.find((file) => !isPdfEmbeddableScoreImageFilename(file.name));
  if (unsupported) {
    return NextResponse.json({
      error: `Multi-image score import currently supports PNG and JPEG pages. Convert ${unsupported.name} to PNG/JPEG or import it by itself.`,
    }, { status: 415 });
  }

  const sortedFiles = sortScoreImagePages(files);
  const batchBaseName = sanitizeOutputBaseName(requestedBatchName) || buildScoreImageBatchBaseName(sortedFiles);
  const tmpDir = await mkdtemp(join(tmpdir(), 'nex-note-'));
  const inputPath = join(tmpDir, 'image-pages.pdf');

  try {
    const pages = await Promise.all(sortedFiles.map(async (file) => ({ name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) })));
    await writeFile(inputPath, await imagePagesToPdf(pages));
    const result = await readScoreWithAudiveris(inputPath, tmpDir);
    const warnings = omrWarnings(result, sortedFiles.length);
    return NextResponse.json({
      xml: dropAutomaticBreaks(result.xml),
      filename: `${batchBaseName}.mxl`,
      ...(warnings.length > 0 ? { warnings } : {}),
    });
  } catch (err) {
    if (isMissingExternalToolError(err)) {
      console.warn('Multi-image score import needs a missing converter', { pageCount: sortedFiles.length, tool: err.tool });
      return NextResponse.json(missingToolPayload(err), { status: MISSING_TOOL_HTTP_STATUS });
    }
    const message = describeOmrFailure(err);
    console.warn('Multi-image score import conversion failed', {
      pageCount: sortedFiles.length,
      size: sortedFiles.reduce((sum, file) => sum + file.size, 0),
    });
    return NextResponse.json({ error: message }, { status: 500 });
  } finally {
    await rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

function sanitizeOutputBaseName(name: string) {
  return name
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function getServerMuseScoreVersion() {
  if (!museScoreVersionCache) {
    museScoreVersionCache = readMuseScoreCliVersion(resolveMuseScoreCli());
  }
  return museScoreVersionCache;
}

async function assertMsczSupportedByServerMuseScore(archive: MsczArchiveInfo | undefined) {
  const cliVersion = await getServerMuseScoreVersion();
  if (cliVersion && shouldRejectMsczForCliVersion(archive, cliVersion)) {
    throw new Error(formatMsczVersionMismatchError({ archive: archive!, cliVersion }));
  }
}

function runMscoreToMxl(inputPath: string, outputMxl: string, options: { preserveTabs?: boolean; archive?: MsczArchiveInfo; breaks?: MuseScoreBreaks | null } = {}): Promise<string> {
  return new Promise((resolve, reject) => {
    const timeoutMs = 60000;
    // Other formats: MuseScore writes a score of its own beside the export, which tells the breaks it
    // read from the file from those of its own layout. It comes first, so a complete export has it.
    const ownScore = options.breaks === undefined ? join(dirname(outputMxl), 'own.mscx') : null;
    const jobFile = join(dirname(outputMxl), 'job.json');
    if (ownScore) writeFileSync(jobFile, JSON.stringify([{ in: inputPath, out: [ownScore, outputMxl] }]));
    const finish = async (xml: string) => {
      const breaks = ownScore
        ? await readFile(ownScore).then((file) => readMuseScoreFileBreaks(file, false)).catch(() => null)
        : options.breaks ?? null;
      return normalizeConvertedMusicXml(keepOnlyMuseScoreBreaks(xml, breaks), options);
    };
    const proc = spawn(resolveMuseScoreCli(), ownScore ? ['-j', jobFile] : [inputPath, '-o', outputMxl], {
      env: museScoreSpawnEnv(),
      cwd: dirname(outputMxl),
    });

    let stderr = '';
    let timedOut = false;
    // An own timer instead of spawn's `timeout`, so a timeout is told apart from a crash signal.
    const timer = setTimeout(() => {
      timedOut = true;
      proc.kill('SIGTERM');
    }, timeoutMs);
    proc.stderr.on('data', (d) => { stderr += d.toString(); });
    proc.on('error', (error) => {
      clearTimeout(timer);
      reject(asMissingToolError(error, 'musescore'));
    });

    proc.on('close', async (code, signal) => {
      clearTimeout(timer);
      if (code !== 0) {
        // MuseScore 4.7 often aborts while it shuts down, after it has written the whole file (FB2).
        const written = await readFile(outputMxl).then(extractXmlFromMxl).catch(() => null);
        if (written && isCompleteMusicXml(written.xml)) {
          console.warn('MuseScore ended abnormally after writing a complete score; using it', { code, signal, timedOut });
          resolve(finish(written.xml));
          return;
        }
        const cliVersion = await getServerMuseScoreVersion().catch(() => undefined);
        if (cliVersion && shouldRejectMsczForCliVersion(options.archive, cliVersion)) {
          reject(new Error(formatMsczVersionMismatchError({ archive: options.archive!, cliVersion })));
          return;
        }
        // 134 is an abort seen through a shell or an AppImage.
        if (timedOut) {
          reject(new MuseScoreConversionError(`MuseScore did not finish within ${timeoutMs / 1000} seconds.`, 'musescore-timeout'));
        } else if (signal || (code ?? 0) >= 128) {
          reject(new MuseScoreConversionError('MuseScore stopped before the score was converted.', 'musescore-stopped'));
        } else {
          reject(new Error(formatMuseScoreConversionError({ code, signal, stderr, timeoutMs })));
        }
        return;
      }
      try {
        const mxlBuffer = await readFile(outputMxl);
        const { xml } = await extractXmlFromMxl(mxlBuffer);
        resolve(finish(xml));
      } catch (err) {
        reject(new Error(`Could not read MuseScore output: ${err}`));
      }
    });
  });
}

/** What the user has to know about a score that was read, but not completely. */
function omrWarnings({ skippedSheets, textsSkipped }: AudiverisResult, pageCount: number) {
  const skipped = describeSkippedPdfPages(skippedSheets, pageCount);
  return [...(skipped ? [skipped] : []), ...(textsSkipped ? [TEXTS_SKIPPED_WARNING] : [])];
}

/**
 * Encrypted or empty files are refused with a reason up front. When a PDF of several pages cannot be
 * read as a whole, the first page alone is tried and the answer says so.
 */
async function convertPdf(buffer: Buffer, inputPath: string, outDir: string) {
  const preflight = await inspectPdfForImport(buffer);
  if (!preflight.ok) throw new Error(preflight.message);
  const { pageCount } = preflight;

  try {
    await writeFile(inputPath, await fitPdfForOmr(buffer));
    const result = await readScoreWithAudiveris(inputPath, outDir);
    return { xml: result.xml, pageCount, warnings: omrWarnings(result, pageCount) };
  } catch (error) {
    if (isMissingExternalToolError(error)) throw error;
    const reason = describeOmrFailure(error);
    if (pageCount === 1) throw new Error(reason);
    console.warn('Audiveris could not read every page; falling back to the first page.', { pageCount });
    const first = await readScoreWithAudiveris(inputPath, outDir, { firstPageOnly: true }).catch(() => {
      throw new Error(reason);
    });
    return {
      xml: first.xml,
      pageCount,
      warnings: [`Only page 1 of ${pageCount} was imported: ${reason}`, ...omrWarnings(first, pageCount)],
    };
  }
}

/** A spawn/readdir ENOENT means the converter is not installed; anything else stays as is. */
function asMissingToolError(error: unknown, tool: ExternalToolId) {
  const code = error && typeof error === 'object' ? (error as { code?: unknown }).code : undefined;
  if (code === 'ENOENT' || code === 'EACCES') return new MissingExternalToolError(tool);
  return error;
}
