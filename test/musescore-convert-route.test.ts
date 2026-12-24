import test from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import JSZip from 'jszip';
import { NextRequest } from 'next/server';

import { POST } from '../app/api/convert-pdf/route';

/*
 * FB2: MuseScore 4.7 often aborts while it shuts down ("mutex lock failed", SIGABRT), after it has
 * written the complete file. A stand-in for its command line tool ends in each of the ways.
 */
const MUSIC = '<?xml version="1.0"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Invented</part-name></score-part></part-list><part id="P1"><measure number="1"><note><rest/><duration>4</duration></note></measure></part></score-partwise>';

async function openWith(ending: string, music: string | null, source = '<museScore/>') {
  const dir = mkdtempSync(join(tmpdir(), 'nex-note-fake-mscore-'));
  const before = process.env.MUSESCORE_CLI;
  try {
    if (music !== null) {
      const zip = new JSZip();
      zip.file('META-INF/container.xml', '<container><rootfiles><rootfile full-path="score.xml"/></rootfiles></container>');
      zip.file('score.xml', music);
      writeFileSync(join(dir, 'music.mxl'), await zip.generateAsync({ type: 'nodebuffer' }));
    }
    const cli = join(dir, 'mscore');
    writeFileSync(cli, `#!/bin/sh
if [ "$1" = "--version" ]; then echo "MuseScore4 4.7.3"; exit 0; fi
[ -f "${dir}/music.mxl" ] && cp "${dir}/music.mxl" "$3"
echo "libc++abi: terminating due to uncaught exception: mutex lock failed" >&2
${ending}
`);
    chmodSync(cli, 0o755);
    process.env.MUSESCORE_CLI = cli;
    const form = new FormData();
    form.append('file', new File([source], 'invented.mscx'));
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

test('FB3: an automatic break of the MuseScore layout is not opened as a break of the user', async () => {
  const bar = (number: number, print: string) => `<measure number="${number}">${print}<note><rest/><duration>4</duration></note></measure>`;
  const music = MUSIC.replace(/<measure[\s\S]*<\/measure>/, [
    bar(1, ''), bar(2, '<print new-system="yes"/>'), bar(3, '<print new-page="yes" page-number="2"/>'),
  ].join(''));
  const own = '<LayoutBreak><subtype>line</subtype></LayoutBreak>';
  const source = `<museScore><Score><Staff id="1"><Measure><voice/></Measure><Measure>${own}<voice/></Measure><Measure><voice/></Measure></Staff></Score></museScore>`;
  const { body } = await openWith('exit 0', music, source);
  assert.deepEqual([...(body.xml ?? '').matchAll(/<measure number="(\d)">\s*<print new-(\w+)="yes"/g)].map((match) => `${match[1]} ${match[2]}`), ['3 system']);
});
