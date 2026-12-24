import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import JSZip from 'jszip';

import { CHAT_EXAMPLES_WITHOUT_PROVIDER } from '../components/ChatPanel';
import { ARRANGER_PRESETS_WITHOUT_PROVIDER } from '../lib/arranger-presets';
import { askServer } from '../lib/ask-server';
import { deliverFile, printPage, type NativeFiles } from '../lib/deliver-file';
import { translate, type Locale } from '../lib/i18n';
import { extractXmlFromMxl, packMxl } from '../lib/mxl-utils';
import { answerChatInApp, NEEDS_PROVIDER } from '../src/nex-note/pipeline/answer-chat-in-app';

const simple = fs.readFileSync('e2e/fixtures/simple.musicxml', 'utf8');
const loud = simple.replace('<note>', '<direction><direction-type><dynamics><f/></dynamics></direction-type><staff>1</staff></direction><note>');

const page = () => new Response('<!DOCTYPE html><html></html>', { headers: { 'Content-Type': 'text/html' } });

test('the page of the bundled app is no answer of a server; an error of a server is one', async () => {
  assert.equal(await askServer('/api/x', undefined, async () => page()), null);
  const refused = await askServer('/api/x', undefined, async () => Response.json({ error: 'no' }, { status: 400 }));
  assert.equal(refused?.status, 400);
  const answered = await askServer('/api/x', undefined, async () => Response.json({ yes: true }));
  assert.deepEqual(await answered?.json(), { yes: true });
});

test('a file goes to the share sheet of the iPad whole, and closing the sheet is no delivery', async () => {
  const shared: Array<{ name: string; data: string }> = [];
  const printed: string[] = [];
  let completed = true;
  const native: NativeFiles = {
    share: async (file) => { shared.push(file); return { completed }; },
    print: async ({ name }) => { printed.push(name); return { completed }; },
  };
  // Longer than one piece of the encoder, with every byte value.
  const bytes = Uint8Array.from({ length: 70_000 }, (_, index) => index % 256);
  assert.equal(await deliverFile(new Blob([bytes]), 'song.mxl', native), true);
  assert.equal(shared[0]!.name, 'song.mxl');
  assert.deepEqual(new Uint8Array(Buffer.from(shared[0]!.data, 'base64')), bytes);
  completed = false;
  assert.equal(await deliverFile(new Blob(['x']), 'song.abc', native), false);
  await printPage('song', native);
  assert.deepEqual(printed, ['song']);
});

test('compressed MusicXML is written and read without a server, also with a .musicxml inside', async () => {
  assert.equal((await extractXmlFromMxl(await packMxl(simple))).xml, simple);
  assert.equal((await extractXmlFromMxl(await packMxl(simple, 'song.musicxml'))).xml, simple);
  const bare = new JSZip();
  bare.file('song.musicxml', simple);
  assert.equal((await extractXmlFromMxl(await bare.generateAsync({ type: 'arraybuffer' }))).xml, simple);
});

for (const locale of ['en', 'de', 'fr', 'es', 'zh'] satisfies Locale[]) {
  test(`every example the assistant offers without a provider changes the score (${locale})`, async () => {
    const orders = CHAT_EXAMPLES_WITHOUT_PROVIDER.map((key) => translate(locale, key));
    // The orders named in the refusal must work as well.
    const named = [...translate(locale, 'chat.errorNeedsProvider').matchAll(/[“„«]\s*([^“”„«»]+?)\s*[”“»]/gu)].map((match) => match[1]!);
    assert.equal(named.length, 3);
    for (const message of [...orders, ...named]) {
      const answer = await answerChatInApp({ message, xml: loud, provider: 'ollama', sessionContext: { appLocale: locale } });
      assert.equal(answer.ok, true, message);
      assert.ok('commands' in answer.data && answer.data.commands.length > 0, message);
    }
  });
}

test('the answer to a transposition is in the language of the order', async () => {
  const explain = async (message: string) => {
    const answer = await answerChatInApp({ message, xml: simple, provider: 'ollama', sessionContext: {} });
    return 'explanation' in answer.data ? answer.data.explanation : answer.data.code;
  };
  assert.match(await explain('Transponer a sol mayor'), /^Partitura transportada/);
  assert.match(await explain('Transposer en sol majeur'), /^Partition transposée/);
  assert.equal(await explain('把全曲移到降B大调'), '已将整首乐曲移到降B大调。');
  assert.equal(await explain('移调到 C 大调'), '乐谱已经是C大调。');
});

test('the quick buttons offered without a provider do what they say', async () => {
  assert.deepEqual(ARRANGER_PRESETS_WITHOUT_PROVIDER.map((preset) => preset.id), ['chord-symbols', 'range-check']);
  const [chords, range] = await Promise.all(ARRANGER_PRESETS_WITHOUT_PROVIDER.map((preset) => answerChatInApp({
    message: preset.prompt, xml: simple, provider: 'ollama', sessionContext: { appLocale: 'en' },
  })));
  assert.ok('commands' in chords!.data && chords!.data.commands.some((command) => command.type === 'addChords'));
  assert.ok('explanation' in range!.data && /range C4 to F4/.test(range!.data.explanation), JSON.stringify(range!.data).slice(0, 400));
});

test('what only a provider can do is named as that', async () => {
  const answer = await answerChatInApp({ message: 'Make the second half sound like a lazy summer evening', xml: simple, provider: 'ollama', sessionContext: { appLocale: 'en' } });
  assert.deepEqual(answer, { ok: false, data: { error: NEEDS_PROVIDER, code: NEEDS_PROVIDER } });
});
