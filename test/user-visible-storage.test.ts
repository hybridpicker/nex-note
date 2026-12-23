import test from 'node:test';
import assert from 'node:assert/strict';

import {
  addFormerLibrary,
  deleteLibraryScores,
  getLibraryScores,
  getTrashedScores,
  hydrateLibrary,
  readLibraryScoreXml,
  resolveLibraryScoreId,
  saveLibraryScore,
  setLibraryScoreFile,
  setLibraryScoresTrashed,
  setScoreStoreForTests,
  toggleLibraryFavorite,
  touchLibraryScore,
  type LibraryScore,
} from '../lib/score-library.ts';
import type { ScoreStore } from '../lib/score-store.ts';
import { buildChatScoreKey, readChatTaskState, writeChatTaskState } from '../lib/chat-task-state.ts';
import { BUILT_IN_PRESETS, deleteUserPreset, getUserPresets, saveUserPreset } from '../lib/edit-presets.ts';
import { addRecentFile, clearRecentFiles, getRecentFiles } from '../lib/recent-files.ts';
import { createNxnFile } from '../lib/nxn-file.ts';
import { hasNxnProjectDirectoryPermission } from '../lib/nxn-project-directory.ts';
import { importMusicXmlToCore } from '../src/musicxml-adapter/import/import-musicxml.ts';

const SAMPLE_XML = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <part-list>
    <score-part id="P1"><part-name>Piano</part-name></score-part>
  </part-list>
  <part id="P1">
    <measure number="1">
      <attributes><divisions>1</divisions></attributes>
      <note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type><staff>1</staff></note>
    </measure>
  </part>
</score-partwise>`;

class MemoryStorage {
  private data = new Map<string, string>();

  getItem(key: string) {
    return this.data.has(key) ? this.data.get(key)! : null;
  }

  setItem(key: string, value: string) {
    this.data.set(key, value);
  }

  removeItem(key: string) {
    this.data.delete(key);
  }

  clear() {
    this.data.clear();
  }
}

const storage = new MemoryStorage();

test.beforeEach(() => {
  storage.clear();
  setScoreStoreForTests(undefined);
  Object.assign(globalThis, {
    window: {},
    localStorage: storage,
  });
});

test('the trash keeps the music until it is deleted for good', async () => {
  const { store, music, entries } = memoryStore();
  setScoreStoreForTests(store);
  const one = await saveLibraryScore({ name: 'one.musicxml', xml: SAMPLE_XML });
  const two = await saveLibraryScore({ name: 'two.musicxml', xml: SAMPLE_XML });
  await setLibraryScoresTrashed([one.id, two.id], true);
  assert.deepEqual(getLibraryScores(), []);
  assert.equal(getTrashedScores().length, 2);
  assert.ok(entries.get(one.id)!.trashedAt, 'a rebuilt list knows about the trash');
  await setLibraryScoresTrashed([one.id], false);
  assert.deepEqual(getLibraryScores().map((entry) => entry.id), [one.id]);
  assert.equal(await readLibraryScoreXml(one), SAMPLE_XML);
  // Editing a score that was thrown away while it was open brings it back.
  await saveLibraryScore({ id: two.id, name: 'two.musicxml', xml: `${SAMPLE_XML}<!-- edited -->` });
  assert.equal(getTrashedScores().length, 0);
  await setLibraryScoresTrashed([two.id], true);
  await deleteLibraryScores([two.id]);
  assert.equal(music.has(two.id), false);
  assert.equal(getTrashedScores().length, 0);
});

test('the file chosen with Save As stays with the score', async () => {
  setScoreStoreForTests(memoryStore().store);
  const saved = await saveLibraryScore({ name: 'one.musicxml', xml: SAMPLE_XML });
  const file = { id: 'file-1', name: 'one.mxl', format: 'mxl' };
  await setLibraryScoreFile(saved.id, file);
  await saveLibraryScore({ id: saved.id, name: 'one.musicxml', xml: `${SAMPLE_XML} ` });
  assert.deepEqual(getLibraryScores()[0].file, file);
});

test('scores of a former library are added without touching what is here', async () => {
  setScoreStoreForTests(memoryStore().store);
  const mine = await saveLibraryScore({ name: 'song.musicxml', xml: SAMPLE_XML });
  const other = SAMPLE_XML.replace('<step>C</step>', '<step>D</step>');
  const former = [
    { ...mine, id: 'same-music', xml: SAMPLE_XML },
    { ...mine, id: mine.id, xml: other },
    { ...mine, id: 'empty', name: 'lost.musicxml', xml: '' },
  ];
  assert.equal(await addFormerLibrary(former), 1);
  assert.equal(await addFormerLibrary(former), 0, 'a second run adds nothing');
  assert.equal(getLibraryScores().length, 2);
  assert.equal(await readLibraryScoreXml(mine), SAMPLE_XML);
  const added = getLibraryScores().find((entry) => entry.id !== mine.id)!;
  assert.equal(await readLibraryScoreXml(added), other);
});

test('recent files stay deduplicated and capped at eight items', () => {
  for (let index = 0; index < 10; index++) {
    addRecentFile(`score-${index}.musicxml`, index);
  }
  addRecentFile('score-4.musicxml', 999, {
    libraryScoreId: 'saved-score-4',
    importedName: 'score-4.mxl',
  });

  const files = getRecentFiles();
  assert.equal(files.length, 8);
  assert.equal(files[0].name, 'score-4.musicxml');
  assert.equal(files[0].size, 999);
  assert.equal(files[0].libraryScoreId, 'saved-score-4');
  assert.equal(files[0].importedName, 'score-4.mxl');

  clearRecentFiles();
  assert.deepEqual(getRecentFiles(), []);
});

test('library save, reopen touch, favorite toggle, delete, and clear behave like the visible library workflow', async () => {
  const originalNow = Date.now;
  let now = 1000;
  Date.now = () => now;

  try {
    const first = await saveLibraryScore({ name: 'first.musicxml', xml: SAMPLE_XML });
    now = 2000;
    const second = await saveLibraryScore({ name: 'second.musicxml', xml: SAMPLE_XML.replace('C', 'D') });

    let items = getLibraryScores();
    assert.equal(items.length, 2);
    assert.equal(items[0].id, second.id);
    assert.equal(items[0].measures, 1);
    assert.equal(items[0].parts, 1);
    assert.equal(items[0].format, 'musicxml');

    now = 3000;
    await touchLibraryScore(first.id);
    items = getLibraryScores();
    assert.equal(items[0].id, first.id);

    await toggleLibraryFavorite(first.id);
    items = getLibraryScores();
    assert.equal(items.find((item) => item.id === first.id)?.favorite, true);

    await deleteLibraryScores([second.id]);
    items = getLibraryScores();
    assert.deepEqual(items.map((item) => item.id), [first.id]);

    await deleteLibraryScores([first.id]);
    assert.deepEqual(getLibraryScores(), []);
  } finally {
    Date.now = originalNow;
  }
});

/** In-memory score store that can refuse writes, as a full browser storage does. */
function memoryStore() {
  const entries = new Map<string, LibraryScore>();
  const music = new Map<string, string>();
  const control = { full: false };
  const store: ScoreStore<LibraryScore> = {
    async write(records) {
      if (control.full) throw Object.assign(new Error('full'), { name: 'QuotaExceededError' });
      for (const { entry, xml } of records) { entries.set(entry.id, entry); music.set(entry.id, xml); }
    },
    async writeEntries(next) { for (const entry of next) entries.set(entry.id, entry); },
    async readXml(id) { return music.get(id) ?? null; },
    async readEntries() { return [...entries.values()]; },
    async remove(ids) { for (const id of ids) { entries.delete(id); music.delete(id); } },
  };
  return { store, control, entries, music };
}

const quotaError = () => Object.assign(new Error('full'), { name: 'QuotaExceededError' });

test('the store keeps the complete music, the list in localStorage holds none', async () => {
  const { store, music } = memoryStore();
  setScoreStoreForTests(store);
  const big = SAMPLE_XML + ' '.repeat(2_000_000);
  const saved = await saveLibraryScore({ name: 'big.musicxml', xml: big });
  assert.equal(music.get(saved.id), big);
  assert.equal(getLibraryScores()[0].xml, '');
  assert.ok(storage.getItem('nex-note:score-library')!.length < 1_000);
  assert.equal(await readLibraryScoreXml(getLibraryScores()[0]), big);
});

test('the library keeps more than thirty scores', async () => {
  const { store } = memoryStore();
  setScoreStoreForTests(store);
  for (let index = 0; index < 40; index += 1) {
    await saveLibraryScore({ name: `s${index}.musicxml`, xml: `${SAMPLE_XML}<!--${index}-->` });
  }
  assert.equal(getLibraryScores().length, 40);
});

test('a write the store refuses rejects and leaves the stored music alone', async () => {
  const { store, control, music } = memoryStore();
  setScoreStoreForTests(store);
  const saved = await saveLibraryScore({ name: 'a.musicxml', xml: SAMPLE_XML });
  control.full = true;
  await assert.rejects(saveLibraryScore({ id: saved.id, name: 'a.musicxml', xml: `${SAMPLE_XML}<!--2-->` }));
  assert.equal(music.get(saved.id), SAMPLE_XML);
  assert.equal(getLibraryScores().length, 1);
});

test('without a store a full localStorage rejects instead of emptying the other scores', async () => {
  const first = await saveLibraryScore({ name: 'a.musicxml', xml: SAMPLE_XML });
  const setItem = storage.setItem;
  storage.setItem = () => { throw quotaError(); };
  try {
    await assert.rejects(saveLibraryScore({ name: 'b.musicxml', xml: `${SAMPLE_XML}<!--b-->` }));
  } finally {
    storage.setItem = setItem;
  }
  assert.deepEqual(getLibraryScores().map((item) => [item.id, item.xml]), [[first.id, SAMPLE_XML]]);
});

test('a full localStorage does not hide a score the store has, not even after a restart', async () => {
  const { store } = memoryStore();
  setScoreStoreForTests(store);
  const setItem = storage.setItem;
  storage.setItem = () => { throw quotaError(); };
  const saved = await saveLibraryScore({ name: 'a.musicxml', xml: SAMPLE_XML });
  assert.deepEqual(getLibraryScores().map((item) => item.id), [saved.id]);
  storage.setItem = setItem;
  setScoreStoreForTests(store); // a new start: nothing in memory
  assert.deepEqual(getLibraryScores(), []);
  await hydrateLibrary();
  assert.deepEqual(getLibraryScores().map((item) => item.id), [saved.id]);
});

test('entries of older versions move into the store with their music; a failed move keeps them', async () => {
  const project = createNxnFile({ document: importMusicXmlToCore(SAMPLE_XML), sourceMusicXml: SAMPLE_XML });
  const old = (id: string, extra: object) => ({
    id, name: `${id}.musicxml`, format: 'musicxml', sizeBytes: 1, measures: 1, parts: 1,
    favorite: false, createdAt: 1, updatedAt: 1, lastOpenedAt: 1, ...extra,
  });
  storage.setItem('nex-note:score-library', JSON.stringify([
    old('plain', { xml: SAMPLE_XML }), old('project', { nativeProject: project }), old('lost', { xml: '' }),
  ]));
  const { store, control, music } = memoryStore();
  setScoreStoreForTests(store);
  control.full = true;
  await assert.rejects(hydrateLibrary());
  assert.equal(getLibraryScores().find((item) => item.id === 'plain')?.xml, SAMPLE_XML);
  control.full = false;
  await hydrateLibrary();
  assert.equal(music.get('plain'), SAMPLE_XML);
  assert.equal(music.get('project'), SAMPLE_XML);
  assert.equal(getLibraryScores().find((item) => item.id === 'project')?.nativeName, 'project.nxn');
  assert.deepEqual(getLibraryScores().map((item) => item.xml), ['', '', '']);
  assert.equal(await readLibraryScoreXml(getLibraryScores().find((item) => item.id === 'lost')!), null);
});

test('opening another score under a taken name does not take over the edited one', async () => {
  const { store, music } = memoryStore();
  setScoreStoreForTests(store);
  const original = SAMPLE_XML;
  const id = resolveLibraryScoreId({ name: 'song.musicxml', xml: original });
  await saveLibraryScore({ id, name: 'song.musicxml', xml: original });
  assert.equal(resolveLibraryScoreId({ name: 'song.musicxml', xml: original }), id);
  const edited = original.replace('<step>C</step>', '<step>D</step>');
  await saveLibraryScore({ id, name: 'song.musicxml', xml: edited });
  const again = resolveLibraryScoreId({ name: 'song.musicxml', xml: original });
  assert.notEqual(again, id);
  await saveLibraryScore({ id: again, name: 'song.musicxml', xml: original });
  assert.equal(music.get(id), edited);
});

test('project directory permission probe does not request a prompt', async () => {
  let requested = false;
  const handle = {
    async queryPermission(descriptor?: { mode?: string }) {
      assert.equal(descriptor?.mode, 'readwrite');
      return 'prompt';
    },
    async requestPermission() {
      requested = true;
      return 'granted';
    },
  } as unknown as FileSystemDirectoryHandle;

  assert.equal(await hasNxnProjectDirectoryPermission(handle), false);
  assert.equal(requested, false);
});

test('preset storage saves and removes user presets while keeping built-ins available', () => {
  assert.ok(BUILT_IN_PRESETS.some((preset) => preset.name === 'Clean score'));
  assert.ok(BUILT_IN_PRESETS.some((preset) => preset.name === 'Practice version'));
  assert.ok(BUILT_IN_PRESETS.some((preset) => preset.name === 'Key: Bb major'));

  const saved = saveUserPreset('Transpose two up', [{ type: 'transposeRangeChromatic', semitones: 2 }]);
  assert.equal(getUserPresets().length, 1);
  assert.equal(getUserPresets()[0].id, saved.id);

  deleteUserPreset(saved.id);
  assert.deepEqual(getUserPresets(), []);
});

test('chat task state persists per score key for musician workflows', () => {
  const scoreKey = buildChatScoreKey('study.musicxml', SAMPLE_XML, null);
  writeChatTaskState(scoreKey, {
    scoreKey,
    preferredInstrument: 'clarinet-bb',
    practiceProfile: 'roomy',
    lastWorkflow: 'practice-assist',
  });

  assert.deepEqual(readChatTaskState(scoreKey), {
    scoreKey,
    preferredInstrument: 'clarinet-bb',
    practiceProfile: 'roomy',
    lastWorkflow: 'practice-assist',
  });
});
