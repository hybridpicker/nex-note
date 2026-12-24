import { Capacitor, registerPlugin } from '@capacitor/core';

/** The plugin of the iPad shell (`ios/App/App/NativeFilesPlugin.swift`). */
export interface NativeFiles {
  share(file: { name: string; data: string }): Promise<{ completed: boolean }>;
  /** Width and height of the paper in points. */
  print(page: { name: string; width?: number; height?: number }): Promise<{ completed: boolean }>;
}

let plugin: NativeFiles | null = null;

function nativeFiles(): NativeFiles | null {
  if (!Capacitor.isNativePlatform() || !Capacitor.isPluginAvailable('NexNoteFiles')) return null;
  plugin ??= registerPlugin<NativeFiles>('NexNoteFiles');
  return plugin;
}

function toBase64(bytes: Uint8Array) {
  let text = '';
  // In pieces: a call takes only so many arguments.
  for (let start = 0; start < bytes.length; start += 0x8000) {
    text += String.fromCharCode(...bytes.subarray(start, start + 0x8000));
  }
  return btoa(text);
}

/**
 * Hands a file to the user: the share sheet on the iPad, whose web view knows no downloads, a
 * download everywhere else. False when the user closed the share sheet without a choice.
 */
export async function deliverFile(content: Blob, name: string, native = nativeFiles()): Promise<boolean> {
  if (native) {
    const { completed } = await native.share({ name, data: toBase64(new Uint8Array(await content.arrayBuffer())) });
    return completed;
  }
  const url = URL.createObjectURL(content);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return true;
}

/** The paper of the score on the page, in points: the print dialog of the iPad does not read `@page`. */
function printedPaper() {
  const sheet = globalThis.document?.querySelector('.nex-print-page');
  if (!sheet) return {};
  const style = getComputedStyle(sheet);
  const points = (side: 'width' | 'height') => Number.parseFloat(style.getPropertyValue(`--nex-page-${side}`)) * 72 / 25.4 || undefined;
  return { width: points('width'), height: points('height') };
}

/** Opens the print dialog for the page as it stands; `name` is the name of a PDF written from it. */
export async function printPage(name: string, native = nativeFiles()): Promise<void> {
  if (native) await native.print({ name, ...printedPaper() });
  else window.print();
}
