import test from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import JSZip from 'jszip';
import { NextRequest } from 'next/server';
import { PDFDocument } from 'pdf-lib';

import { POST } from '../app/api/convert-pdf/route';
import { AudiverisError, audiverisEnv, resolveAudiveris } from '../lib/audiveris';
import { isMissingExternalToolError } from '../lib/external-tools';
import { fitPdfForOmr, imagePagesToPdf, jpegRotation, omrPageScale } from '../lib/omr-input';
import { describeOmrFailure } from '../lib/pdf-import-preflight';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const SCORE = '<?xml version="1.0"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Flute</part-name></score-part></part-list><part id="P1"><measure number="1"/></part></score-partwise>';

function folder(t: { after: (fn: () => void) => void }) {
  const path = mkdtempSync(join(tmpdir(), 'nex-note-audiveris-test-'));
  t.after(() => rmSync(path, { recursive: true, force: true }));
  return path;
}

function executable(path: string, script = '#!/bin/sh\nexit 0\n') {
  mkdirSync(join(path, '..'), { recursive: true });
  writeFileSync(path, script);
  chmodSync(path, 0o755);
  return path;
}

/** Stands in for Audiveris: notes its arguments and writes a score, or fails as `body` says. */
async function fakeAudiveris(dir: string, body = '') {
  const zip = new JSZip();
  zip.file('META-INF/container.xml', '<container><rootfiles><rootfile full-path="score.xml"/></rootfiles></container>');
  zip.file('score.xml', SCORE);
  writeFileSync(join(dir, 'score.mxl'), await zip.generateAsync({ type: 'nodebuffer' }));
  return executable(join(dir, 'fake-audiveris'), `#!/bin/sh
echo "$*" >> '${dir}/calls.txt'
args="$*"
while [ $# -gt 1 ]; do
  if [ "$1" = "-output" ]; then out="$2"; fi
  shift
done
${body}
cp '${dir}/score.mxl' "$out/result.mxl"
`);
}

async function importFiles(cli: string, files: File[]) {
  const before = process.env.AUDIVERIS_CLI;
  const warn = console.warn;
  process.env.AUDIVERIS_CLI = cli;
  console.warn = () => {};
  try {
    const form = new FormData();
    if (files.length === 1) form.append('file', files[0]);
    else files.forEach((file) => form.append('files', file));
    const response = await POST(new NextRequest('http://localhost/api/convert-pdf', { method: 'POST', body: form }));
    return { status: response.status, body: await response.json() };
  } finally {
    console.warn = warn;
    if (before === undefined) delete process.env.AUDIVERIS_CLI;
    else process.env.AUDIVERIS_CLI = before;
  }
}

async function pdfFile(pages: number) {
  const pdf = await PDFDocument.create();
  for (let page = 0; page < pages; page += 1) pdf.addPage([595, 842]);
  return new File([new Uint8Array(await pdf.save())], 'song.pdf');
}

test('one photo, several photos and a one-page PDF need nothing but Audiveris', async (t) => {
  const dir = folder(t);
  const cli = await fakeAudiveris(dir);
  const photo = (name: string) => new File([PNG], name, { type: 'image/png' });
  for (const files of [[photo('a.png')], [photo('a.png'), photo('b.png')], [await pdfFile(1)]]) {
    const { status, body } = await importFiles(cli, files);
    assert.equal(status, 200, body.error);
    assert.match(body.xml, /<score-partwise/);
    assert.equal(body.warnings, undefined);
  }
  const calls = readFileSync(join(dir, 'calls.txt'), 'utf8').trim().split('\n');
  assert.equal(calls.length, 3);
  for (const call of calls) assert.match(call, /^-batch -transcribe -export -output \S+ -- \S+\.pdf$/);
});

test('when a PDF cannot be read as a whole, its first page is imported with a notice', async (t) => {
  const cli = await fakeAudiveris(folder(t), 'case "$args" in *"-sheets 1"*) ;; *) echo "java.lang.OutOfMemoryError"; exit 1;; esac');
  const { status, body } = await importFiles(cli, [await pdfFile(3)]);
  assert.equal(status, 200, body.error);
  assert.match(body.warnings[0], /Only page 1 of 3 was imported: Audiveris ran out of memory/);
});

test('pages without staves are left out and named, and missing languages are mentioned', async (t) => {
  const dir = folder(t);
  const cli = await fakeAudiveris(dir, `case "$args" in
*-transcribe*) echo "*** No installed OCR languages ***"; echo "Sheet input#1 flagged as invalid."; exit 1;;
esac`);
  const { status, body } = await importFiles(cli, [await pdfFile(2)]);
  assert.equal(status, 200, body.error);
  assert.match(body.warnings[0], /Page 1 of 2 has no staves/);
  assert.match(body.warnings[1], /no language installed/);
  // The second run exports the stored book instead of reading every page again.
  const calls = readFileSync(join(dir, 'calls.txt'), 'utf8').trim().split('\n');
  assert.equal(calls.length, 2);
  assert.match(calls[1], /^-batch -export -output \S+ -- \S+\/input\.omr$/);
});

test('a failed import never shows the console output of Audiveris', async (t) => {
  const cli = await fakeAudiveris(folder(t), 'echo "Exception on /private/secret-name.pdf"; exit 1');
  const { status, body } = await importFiles(cli, [new File([PNG], 'my-scan.png')]);
  assert.equal(status, 500);
  assert.match(body.error, /Audiveris could not read this file/);
  assert.doesNotMatch(JSON.stringify(body), /secret-name|my-scan/);
});

test('Audiveris is found on the PATH, in Applications of the user and as a Flatpak', (t) => {
  const dir = folder(t);
  assert.throws(() => resolveAudiveris({ NODE_ENV: 'test', AUDIVERIS_CLI: join(dir, 'missing') }), isMissingExternalToolError);

  const onPath = executable(join(dir, 'bin', 'audiveris'));
  assert.equal(resolveAudiveris({ NODE_ENV: 'test', HOME: dir, PATH: join(dir, 'bin') }).command.toLowerCase(), onPath.toLowerCase());

  // The next two places count only where Audiveris is not installed for the whole computer.
  let installed = true;
  try {
    resolveAudiveris({ NODE_ENV: 'test', HOME: join(dir, 'nobody'), PATH: '' });
  } catch {
    installed = false;
  }
  if (installed) return;
  const onWindows = executable(join(dir, 'Program Files', 'Audiveris', 'Audiveris.exe'));
  assert.equal(resolveAudiveris({ NODE_ENV: 'test', HOME: dir, PATH: '', ProgramFiles: join(dir, 'Program Files') }).command, onWindows);

  const flatpak = executable(join(dir, 'flatpak-bin', 'flatpak'));
  mkdirSync(join(dir, '.local/share/flatpak/app/org.audiveris.audiveris'), { recursive: true });
  const viaFlatpak = resolveAudiveris({ NODE_ENV: 'test', HOME: dir, PATH: join(dir, 'flatpak-bin') });
  assert.equal(viaFlatpak.command, flatpak);
  assert.deepEqual(viaFlatpak.leadingArgs('/tmp/x'), ['run', '--filesystem=/tmp/x', 'org.audiveris.audiveris']);

  const inApplications = executable(join(dir, 'Applications/Audiveris.app/Contents/MacOS/Audiveris'));
  assert.equal(resolveAudiveris({ NODE_ENV: 'test', HOME: dir, PATH: '' }).command, inApplications);
});

test('languages installed in Audiveris are left alone', (t) => {
  const dir = folder(t);
  const own = join(dir, 'config/AudiverisLtd/audiveris/tessdata');
  mkdirSync(own, { recursive: true });
  writeFileSync(join(own, 'eng.traineddata'), '');
  const env = { NODE_ENV: 'test' as const, HOME: dir, XDG_CONFIG_HOME: join(dir, 'config') };
  assert.equal(audiverisEnv(env).TESSDATA_PREFIX, undefined);

  const roaming = join(dir, 'Roaming/AudiverisLtd/audiveris/config/tessdata');
  mkdirSync(roaming, { recursive: true });
  writeFileSync(join(roaming, 'eng.traineddata'), '');
  assert.equal(audiverisEnv({ NODE_ENV: 'test', HOME: join(dir, 'nobody'), APPDATA: join(dir, 'Roaming') }).TESSDATA_PREFIX, undefined);
  assert.equal(audiverisEnv({ ...env, TESSDATA_PREFIX: '/mine' }).TESSDATA_PREFIX, '/mine');
});

function jpegWithOrientation(orientation: number, little: boolean) {
  const exif = Buffer.alloc(36);
  exif.writeUInt16BE(0xffe1, 0);
  exif.writeUInt16BE(34, 2);
  exif.write('Exif\0\0', 4, 'latin1');
  const u16 = (value: number, at: number) => (little ? exif.writeUInt16LE(value, at) : exif.writeUInt16BE(value, at));
  const u32 = (value: number, at: number) => (little ? exif.writeUInt32LE(value, at) : exif.writeUInt32BE(value, at));
  exif.write(little ? 'II' : 'MM', 10, 'latin1');
  u16(42, 12);
  u32(8, 14);
  u16(1, 18);
  u16(0x0112, 20);
  u16(3, 22);
  u32(1, 24);
  u16(orientation, 28);
  const app0 = Buffer.from([0xff, 0xe0, 0x00, 0x04, 0x00, 0x00]);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), app0, exif, Buffer.from([0xff, 0xda])]);
}

test('a phone photo is turned upright by its EXIF orientation', () => {
  for (const little of [true, false]) {
    assert.deepEqual([1, 3, 6, 8].map((value) => jpegRotation(jpegWithOrientation(value, little))), [0, 180, 90, 270]);
  }
  assert.equal(jpegRotation(PNG), 0);
  assert.equal(jpegRotation(Buffer.from([0xff, 0xd8, 0xff])), 0);
});

test('pages above the 20 megapixels of Audiveris are made smaller, others keep their size', async () => {
  const pixels = (width: number, height: number) => (width / 72 * 300) * (height / 72 * 300);
  assert.equal(omrPageScale(595, 842), 1);

  const photo = await PDFDocument.load(await imagePagesToPdf([{ name: 'a.png', bytes: PNG }]));
  assert.deepEqual(photo.getPage(0).getSize(), { width: 0.24, height: 0.24 });

  const small = await PDFDocument.create();
  small.addPage([595, 842]);
  const smallBytes = await small.save();
  assert.equal(await fitPdfForOmr(smallBytes), smallBytes);

  const large = await PDFDocument.create();
  large.addPage([3024, 4032]);
  const { width, height } = (await PDFDocument.load(await fitPdfForOmr(await large.save()))).getPage(0).getSize();
  assert.ok(pixels(width, height) < 20_000_000);
  assert.ok(Math.abs(width / height - 0.75) < 0.001);
});

test('converter failures become sentences about what went wrong', () => {
  assert.match(describeOmrFailure(new AudiverisError('', true)), /took too long/);
  assert.match(describeOmrFailure(new AudiverisError('Too large image: 24,025,000 pixels\nSheet a flagged as invalid.')), /fewer than 20 megapixels/);
  assert.match(describeOmrFailure(new AudiverisError('Sheet input flagged as invalid.')), /No music was recognized/);
  assert.match(describeOmrFailure(new AudiverisError('*** No installed OCR languages ***\nboom')), /could not read this file/);
});
