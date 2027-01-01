import assert from 'node:assert/strict';
import test from 'node:test';

import { scoreXml, TREBLE } from './support/entry-fixtures.ts';

/*
 * F43 in docs/note-entry-mastery-ledger.md. The ABC export used to ask the MuseScore command line first, which writes no ABC
 * and could hang. Nex Note's own exporter answers now, whatever MuseScore does.
 */

test('F43: the ABC export answers without MuseScore', async () => {
  const previous = process.env.MUSESCORE_CLI;
  process.env.MUSESCORE_CLI = '/nonexistent/mscore';
  try {
    const { POST } = await import('../app/api/export-abc/route.ts');
    const xml = scoreXml({
      beats: 4, beatType: 4, measures: 1,
      parts: [{ ...TREBLE, content: { '1:1': '<note><pitch><step>C</step><octave>5</octave></pitch><duration>16</duration><voice>1</voice><type>whole</type></note>' } }],
    });
    const response = await POST({ json: async () => ({ xml, filename: 'tune.musicxml' }) } as never);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('Content-Disposition') ?? '', /tune\.abc/);
    assert.match(await response.text(), /^X:1\n[\s\S]*^c8 \|$/m);
  } finally {
    if (previous == null) delete process.env.MUSESCORE_CLI; else process.env.MUSESCORE_CLI = previous;
  }
});
