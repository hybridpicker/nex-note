import test from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import JSZip from 'jszip';
import { Midi } from '@tonejs/midi';
import { NextRequest } from 'next/server';

import { POST } from '../app/api/convert-pdf/route';
import { dropAutomaticBreaks } from '../lib/musescore-breaks';

/*
 * FB2: MuseScore 4.7 often aborts while it shuts down ("mutex lock failed", SIGABRT), after it has
 * written the complete file. A stand-in for its command line tool ends in each of the ways.
 */
const MUSIC = '<?xml version="1.0"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Invented</part-name></score-part></part-list><part id="P1"><measure number="1"><note><rest/><duration>4</duration></note></measure></part></score-partwise>';

async function openWith(ending: string, music: string | null, source: string | Uint8Array<ArrayBuffer> = '<museScore/>', { name = 'invented.mscx', own = '' } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'nex-note-fake-mscore-'));
  const before = process.env.MUSESCORE_CLI;
  try {
    if (music !== null) {
      const zip = new JSZip();
      zip.file('META-INF/container.xml', '<container><rootfiles><rootfile full-path="score.xml"/></rootfiles></container>');
      zip.file('score.xml', music);
      writeFileSync(join(dir, 'music.mxl'), await zip.generateAsync({ type: 'nodebuffer' }));
    }
    if (own) writeFileSync(join(dir, 'own.mscx'), own);
    const cli = join(dir, 'mscore');
    writeFileSync(cli, `#!/bin/sh
if [ "$1" = "--version" ]; then echo "MuseScore4 4.7.3"; exit 0; fi
out="$3"
if [ "$1" = "-j" ]; then
  out=$(sed -E 's/.*"([^"]*[.]mxl)".*/\\1/' "$2")
  [ -f "${dir}/own.mscx" ] && cp "${dir}/own.mscx" "$(sed -E 's/.*"([^"]*[.]mscx)".*/\\1/' "$2")"
fi
[ -f "${dir}/music.mxl" ] && cp "${dir}/music.mxl" "$out"
echo "libc++abi: terminating due to uncaught exception: mutex lock failed" >&2
${ending}
`);
    chmodSync(cli, 0o755);
    process.env.MUSESCORE_CLI = cli;
    const form = new FormData();
    form.append('file', new File([source], name));
    const response = await POST(new NextRequest('http://localhost/api/convert-pdf', { method: 'POST', body: form }));
    return { status: response.status, body: await response.json() as { xml?: string; error?: string; reason?: string } };
  } finally {
    if (before === undefined) delete process.env.MUSESCORE_CLI; else process.env.MUSESCORE_CLI = before;
    rmSync(dir, { recursive: true, force: true });
  }
}

test('FB2: a complete file is used although MuseScore aborts while it shuts down', async () => {
  for (const ending of ['kill -ABRT $$', 'exit 134']) {
    const { status, body } = await openWith(ending, MUSIC);
    assert.equal(status, 200, `${ending}: ${body.error}`);
    assert.match(body.xml ?? '', /<part-name>Invented<\/part-name>/);
  }
});

test('FB2: a crash without a complete file is told as a crash, not as a timeout, and without its raw output', async () => {
  for (const music of [null, MUSIC.slice(0, 180)]) {
    const { status, body } = await openWith('kill -ABRT $$', music);
    assert.equal(status, 500);
    assert.equal(body.reason, 'musescore-stopped');
    assert.doesNotMatch(body.error ?? '', /timed out|mutex|libc/);
  }
});

const bar = (number: number, print: string) => `<measure number="${number}">${print}<note><rest/><duration>4</duration></note></measure>`;
const WITH_AUTOMATIC_BREAKS = MUSIC.replace(/<measure[\s\S]*<\/measure>/, [
  bar(1, ''), bar(2, '<print new-system="yes"/>'), bar(3, '<print new-page="yes" page-number="2"/>'),
].join(''));
const mscx = (breakAfter?: number) => `<museScore><Score><Staff id="1">${[1, 2, 3].map((number) => (
  `<Measure>${number === breakAfter ? '<LayoutBreak><subtype>line</subtype></LayoutBreak>' : ''}<voice/></Measure>`)).join('')}</Staff></Score></museScore>`;
const breaksIn = (xml = '') => [...xml.matchAll(/<measure number="(\d)">\s*<print new-(\w+)="yes"/g)].map((match) => `${match[1]} ${match[2]}`);

test('FB3: an automatic break of the MuseScore layout is not opened as a break of the user', async () => {
  const { body } = await openWith('exit 0', WITH_AUTOMATIC_BREAKS, mscx(2));
  assert.deepEqual(breaksIn(body.xml), ['3 system']);
});

test('FB3: MIDI and other formats keep only the breaks MuseScore read from the file', async () => {
  const midi = new Midi();
  midi.addTrack().addNote({ midi: 60, time: 0, duration: 1 });
  for (const [name, source] of [['invented.mid', new Uint8Array(midi.toArray())], ['invented.mei', '<mei/>']] as const) {
    for (const [own, expected] of [[mscx(), []], [mscx(1), ['2 system']]] as const) {
      const { status, body } = await openWith('exit 134', WITH_AUTOMATIC_BREAKS, source, { name, own });
      assert.equal(status, 200, body.error);
      assert.deepEqual(breaksIn(body.xml), expected, name);
    }
  }
});

test('FB3: the lines of a scanned page are no breaks', () => {
  const dropped = dropAutomaticBreaks(WITH_AUTOMATIC_BREAKS);
  assert.deepEqual(breaksIn(dropped), []);
  assert.equal((dropped.match(/<measure /g) ?? []).length, 3);
});
