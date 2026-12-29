import { PDFDocument, degrees } from 'pdf-lib';

/**
 * Puts photos and PDFs into the shape Audiveris can read. It draws a PDF page at 300 dpi and refuses
 * a page of more than 20 million pixels, and it does not look at the direction a phone notes in a photo.
 */

const OMR_DPI = 300;
const MAX_OMR_PIXELS = 20_000_000;
/** One picture pixel becomes one pixel of the drawn page. */
const POINTS_PER_PIXEL = 72 / OMR_DPI;

/** Factor (at most 1) that brings a page, measured in points, below the limit of Audiveris. */
export function omrPageScale(width: number, height: number): number {
  const pixels = (width / POINTS_PER_PIXEL) * (height / POINTS_PER_PIXEL);
  // A little room, since Audiveris rounds the page up to whole pixels.
  return Math.min(1, Math.sqrt((MAX_OMR_PIXELS * 0.99) / pixels));
}

/** Clockwise turn that shows a JPEG upright, from its EXIF orientation. Mirrored pictures stay as they are. */
export function jpegRotation(bytes: Uint8Array): 0 | 90 | 180 | 270 {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  try {
    if (view.getUint16(0) !== 0xffd8) return 0;
    let offset = 2;
    while (view.getUint8(offset) === 0xff) {
      const marker = view.getUint8(offset + 1);
      if (marker === 0xda) return 0;
      const isExif = marker === 0xe1 && view.getUint32(offset + 4) === 0x45786966;
      if (!isExif) {
        offset += 2 + view.getUint16(offset + 2);
        continue;
      }
      const tiff = offset + 10;
      const little = view.getUint16(tiff) === 0x4949;
      const directory = tiff + view.getUint32(tiff + 4, little);
      const entries = view.getUint16(directory, little);
      for (let index = 0; index < entries; index += 1) {
        const entry = directory + 2 + index * 12;
        if (view.getUint16(entry, little) !== 0x0112) continue;
        const orientation = view.getUint16(entry + 8, little);
        return orientation === 3 ? 180 : orientation === 6 ? 90 : orientation === 8 ? 270 : 0;
      }
      return 0;
    }
  } catch {
    // A cut-off header: the picture is used as it is.
  }
  return 0;
}

/** One PDF page for each PNG or JPEG, upright and small enough. */
export async function imagePagesToPdf(pages: readonly { name: string; bytes: Uint8Array }[]): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  for (const { name, bytes } of pages) {
    const isPng = /\.png$/i.test(name);
    const image = isPng ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes);
    const fullWidth = image.width * POINTS_PER_PIXEL;
    const fullHeight = image.height * POINTS_PER_PIXEL;
    const scale = omrPageScale(fullWidth, fullHeight);
    const [width, height] = [fullWidth * scale, fullHeight * scale];
    const page = pdf.addPage([width, height]);
    page.drawImage(image, { x: 0, y: 0, width, height });
    if (!isPng) page.setRotation(degrees(jpegRotation(bytes)));
  }
  return pdf.save();
}

/** Shrinks pages that are too large, such as a photo saved with one point per pixel. Others stay untouched. */
export async function fitPdfForOmr(bytes: Uint8Array): Promise<Uint8Array> {
  const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
  let changed = false;
  for (const page of pdf.getPages()) {
    const { width, height } = page.getSize();
    const scale = omrPageScale(width, height);
    if (scale === 1) continue;
    page.scale(scale, scale);
    changed = true;
  }
  return changed ? pdf.save() : bytes;
}
