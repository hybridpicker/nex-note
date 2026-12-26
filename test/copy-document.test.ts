import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { importMusicXmlToCore } from '../src/musicxml-adapter/import/import-musicxml';
import { copyDocument } from '../src/score-core/copy-document';

const files = ['test/fixtures', 'test/fixtures/page-corpus'].filter((folder) => fs.existsSync(folder))
  .flatMap((folder) => fs.readdirSync(folder).filter((name) => name.endsWith('.musicxml')).map((name) => `${folder}/${name}`));

/** Every object of a value, and whether one is met twice. */
function objectsOf(value: unknown, seen = new Set<object>()) {
  let shared = false;
  const walk = (entry: unknown) => {
    if (typeof entry !== 'object' || entry === null) return;
    if (seen.has(entry)) { shared = true; return; }
    seen.add(entry);
    (entry instanceof Set ? [...entry] : Object.values(entry)).forEach(walk);
  };
  walk(value);
  return { seen, shared };
}

test('a copied document equals the one of structuredClone and shares nothing with its original', () => {
  assert.ok(files.length > 3);
  for (const file of files) {
    const document = importMusicXmlToCore(fs.readFileSync(file, 'utf8'))!;
    const copy = copyDocument(document);
    assert.deepStrictEqual(copy, structuredClone(document), file);
    const { seen, shared } = objectsOf(document);
    // Were an object in two places, structuredClone would keep it one and this copy would make two.
    assert.equal(shared, false, `${file}: no object is in two places`);
    for (const object of objectsOf(copy).seen) assert.ok(!seen.has(object), file);
  }
});

test('what is not a plain object, a list or a set is copied by structuredClone', () => {
  const copy = copyDocument({ at: new Date(5), map: new Map([['a', [1]]]), none: undefined, ids: new Set(['x']) });
  assert.deepStrictEqual(copy, { at: new Date(5), map: new Map([['a', [1]]]), none: undefined, ids: new Set(['x']) });
  assert.ok('none' in copy);
});
