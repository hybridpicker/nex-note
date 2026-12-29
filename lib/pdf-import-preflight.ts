import { PDFDocument } from 'pdf-lib';
import { AudiverisError } from './audiveris';

export type PdfImportPreflight =
  | { ok: true; pageCount: number }
  | { ok: false; reason: 'encrypted' | 'unreadable' | 'empty'; message: string };

/**
 * Looks at a PDF before optical music recognition runs, so a file that cannot work is refused with
 * a reason instead of a converter's exit code.
 */
export async function inspectPdfForImport(bytes: Uint8Array): Promise<PdfImportPreflight> {
  let document: PDFDocument;
  try {
    document = await PDFDocument.load(bytes, { updateMetadata: false });
  } catch (error) {
    const text = error instanceof Error ? `${error.name} ${error.message}` : String(error);
    if (/encrypt/i.test(text)) {
      return {
        ok: false,
        reason: 'encrypted',
        message: 'This PDF is password-protected. Remove the protection (for example Preview: File > Export as PDF without a password) and open it again.',
      };
    }
    return { ok: false, reason: 'unreadable', message: 'This file is not a readable PDF. It may be damaged or incomplete.' };
  }

  const pageCount = document.getPageCount();
  if (pageCount === 0) return { ok: false, reason: 'empty', message: 'This PDF has no pages.' };
  return { ok: true, pageCount };
}

const NO_MUSIC_RECOGNIZED = 'No music was recognized in this file. It may contain only text, or the scan is too small or too blurred; '
  + 'a scan with at least 300 dpi and straight staves works best.';

/** Turns a failed run of Audiveris into a sentence that says what went wrong. Its console output holds paths and stays out. */
export function describeOmrFailure(error: unknown): string {
  if (error instanceof AudiverisError && error.timedOut) {
    return 'Recognizing the music took too long and was stopped. Try fewer pages at a time.';
  }
  const output = error instanceof Error ? error.message : String(error);
  if (/Too large image/i.test(output)) {
    return 'The picture is too large for Audiveris. Save it with fewer than 20 megapixels and open it again.';
  }
  if (/flagged as invalid/i.test(output)) return NO_MUSIC_RECOGNIZED;
  if (/OutOfMemoryError/i.test(output)) return 'Audiveris ran out of memory. Try fewer pages at a time.';
  return 'Audiveris could not read this file. Save it as PDF, PNG or JPEG and open it again.';
}
