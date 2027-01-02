import assert from 'node:assert/strict';
import test from 'node:test';

import { arrange, describeMusic, fetchFiles, partsOf, searchScores, SYNC_FOLDER, takeVersions, type FileRecord, type LiveFile, type LiveScore, type LiveSource, type LiveStore, type Music } from '../lib/live/library.ts';
import { copySetlist, heldScores, moveEntry } from '../lib/live/setlists.ts';
import { packMxl } from '../lib/mxl-utils.ts';
import { hashScoreXml } from '../lib/score-library.ts';

const score = (music: string, head = '') => `<?xml version="1.0"?><score-partwise>${head}<part-list><score-part id="P1"><part-name>Flute &amp; Oboe</part-name></score-part></part-list><part id="P1">${music}</part></score-partwise>`;
const bytes = (text: string) => new TextEncoder().encode(text);
const syncFile = (id: string, device: string, count: number, xml: string, entry = {}) => JSON.stringify({
  format: 'nex-note-sync', version: 1, id, seen: { [device]: count }, device: { id: device, name: device },
  entry: { name: `${id}.musicxml`, format: 'musicxml', favorite: false, createdAt: 1, updatedAt: count, contentHash: hashScoreXml(xml), ...entry }, xml,
});

class Folder implements LiveSource {
  files = new Map<string, { file: LiveFile; data: Uint8Array }>();
  offline = false;
  reads = 0;
  put(name: string, content: string | Uint8Array, folder = 'Nex Note') {
    const data = typeof content === 'string' ? bytes(content) : content;
    const id = `${folder}/${name}`;
    this.files.set(id, { data, file: { id, name, folder, stamp: `${data.length}-${hashScoreXml(String(data))}`, modifiedAt: 5 } });
  }
  async list() { if (this.offline) throw new Error('offline'); return [...this.files.values()].map(({ file }) => file); }
  async read(id: string) { this.reads += 1; return this.files.get(id)!.data; }
}

class Memory implements LiveStore {
  records = new Map<string, FileRecord>();
  musicByHash = new Map<string, Music>();
  list: LiveScore[] = [];
  async files() { return [...this.records.values()]; }
  async putFile(record: FileRecord, music?: Music) { this.records.set(record.id, record); if (music) this.musicByHash.set(record.music!.hash, music); }
  async removeFiles(ids: string[]) { ids.forEach((id) => this.records.delete(id)); }
  async music(hash: string) { return this.musicByHash.get(hash) ?? null; }
  async scores() { return this.list; }
  async saveScores(scores: LiveScore[]) { this.list = scores; }
}

function setup() {
  const folder = new Folder();
  const store = new Memory();
  const held = new Set<string>();
  const inSetlist = new Set<string>();
  const broken = new Set<string>();
  const check = async () => {
    const result = await fetchFiles({ source: folder, store });
    const scores = arrange(store.list, await store.files(), inSetlist);
    const taken = await takeVersions({ scores, held: () => held, draw: async (hash) => { if (broken.has(hash)) throw new Error('cannot draw'); } });
    store.list = taken.scores;
    return { ...result, taken: taken.taken };
  };
  return { folder, store, held, inSetlist, broken, check };
}

test('library and files become one list, and the same music is there once, from the library', async () => {
  const { folder, store, check } = setup();
  folder.put('waltz.mac.json', syncFile('waltz', 'mac', 1, score('A')), SYNC_FOLDER);
  folder.put('Exported.musicxml', score('A'));
  folder.put('Other.mxl', await packMxl(score('B')));
  folder.put('Plan.pdf', '%PDF-1.7 something %%EOF');
  folder.put('notes.txt', 'no score');
  await check();
  assert.deepEqual(store.list.map(({ title, source, kind }) => `${title} ${source} ${kind}`).sort(), ['Other file xml', 'Plan file pdf', 'waltz library xml']);
  const reads = folder.reads;
  await check();
  assert.equal(folder.reads, reads, 'what did not change is not loaded again');
});

test('a half loaded or broken file leaves the last good version in place, and is tried again', async () => {
  const { folder, store, check } = setup();
  folder.put('waltz.mac.json', syncFile('waltz', 'mac', 1, score('A')), SYNC_FOLDER);
  folder.put('Song.musicxml', score('B'));
  folder.put('Scan.pdf', '%PDF-1.7 scan %%EOF');
  await check();
  const before = structuredClone(store.list);
  folder.put('waltz.mac.json', syncFile('waltz', 'mac', 2, score('A2')).slice(0, -40), SYNC_FOLDER);
  folder.put('Song.musicxml', score('B2').slice(0, -30));
  folder.put('Scan.pdf', '%PDF-1.7 sc');
  assert.equal((await check()).waiting.length, 3);
  assert.deepEqual(store.list, before);
  folder.put('waltz.mac.json', syncFile('waltz', 'mac', 2, score('A2')), SYNC_FOLDER);
  assert.deepEqual((await check()).taken, ['waltz']);
  assert.equal(store.list[0].hash, hashScoreXml(score('A2')));
});

test('a version that cannot be drawn never replaces one that can', async () => {
  const { folder, store, broken, check } = setup();
  folder.put('Song.musicxml', score('B'));
  await check();
  broken.add(hashScoreXml(score('B2')));
  folder.put('Song.musicxml', score('B2'));
  assert.deepEqual((await check()).taken, []);
  assert.equal(store.list[0].hash, hashScoreXml(score('B')));
  assert.equal(store.list[0].next, undefined);
  await check();
  assert.equal(store.list[0].next, undefined, 'it is not tried at every check');
  folder.put('Song.musicxml', score('B3'));
  await check();
  assert.equal(store.list[0].hash, hashScoreXml(score('B3')));
});

test('a held score keeps its version until it is let go', async () => {
  const { folder, store, held, check } = setup();
  folder.put('waltz.mac.json', syncFile('waltz', 'mac', 1, score('A')), SYNC_FOLDER);
  await check();
  held.add('waltz');
  folder.put('waltz.mac.json', syncFile('waltz', 'mac', 2, score('A2')), SYNC_FOLDER);
  await check();
  assert.equal(store.list[0].hash, hashScoreXml(score('A')));
  assert.equal(store.list[0].next?.hash, hashScoreXml(score('A2')));
  held.clear();
  assert.deepEqual((await check()).taken, ['waltz']);
});

test('a score opened while its new version is drawn is not changed', async () => {
  const held = new Set<string>();
  const info = { kind: 'xml' as const, composer: '', heading: '', title: 'T', changedAt: 1 };
  const { scores, taken } = await takeVersions({
    scores: [{ id: 'a', source: 'library', ...info, hash: 'old', next: { ...info, hash: 'new' } }], held: () => held, draw: async () => { held.add('a'); },
  });
  assert.deepEqual([scores[0].hash, scores[0].next?.hash, taken], ['old', 'new', []]);
});

test('offline and an empty folder take nothing away; a deleted score stays while a setlist needs it', async () => {
  const { folder, store, inSetlist, check } = setup();
  folder.put('waltz.mac.json', syncFile('waltz', 'mac', 1, score('A')), SYNC_FOLDER);
  folder.put('Song.musicxml', score('B'));
  await check();
  folder.offline = true;
  await assert.rejects(check());
  assert.equal(store.list.length, 2);
  folder.offline = false;
  const files = new Map(folder.files);
  folder.files.clear();
  await check();
  assert.equal(store.list.length, 2);
  folder.files = files;
  inSetlist.add('waltz');
  folder.files.delete('Nex Note/Song.musicxml');
  folder.put('waltz.mac.json', syncFile('waltz', 'mac', 2, score('A'), { trashedAt: 9 }), SYNC_FOLDER);
  await check();
  assert.deepEqual(store.list.map(({ id, removed }) => [id, removed]), [['waltz', true]]);
  inSetlist.clear();
  await check();
  assert.deepEqual(store.list, []);
});

test('loading stops when somebody begins to play, and goes on later', async () => {
  const { folder, store } = setup();
  for (let index = 0; index < 20; index += 1) folder.put(`Song ${index}.musicxml`, score(`N${index}`));
  let free = true;
  const stopped = await fetchFiles({ source: folder, store, mayGoOn: () => free, onProgress: () => { free = false; } });
  assert.equal(stopped.finished, false);
  assert.ok(store.records.size < 20);
  assert.equal((await fetchFiles({ source: folder, store })).finished, true);
  assert.equal(store.records.size, 20);
});

test('head, parts and search', () => {
  const xml = score('', '<work><work-title>Étude &#38; Air</work-title></work><identification><creator type="composer">Ann &lt;B&gt;</creator></identification>');
  assert.deepEqual(describeMusic(xml), { composer: 'Ann <B>', heading: 'Étude & Air' });
  assert.deepEqual(partsOf(xml), [{ id: 'P1', name: 'Flute & Oboe' }]);
  const entry = (title: string, composer: string, changedAt: number): LiveScore => ({ id: title, source: 'file', kind: 'xml', hash: title, heading: '', title, composer, changedAt });
  const all = [entry('Song 10', 'Ann', 1), entry('Song 2', 'Béla', 3), entry('Air', 'Ann', 2)];
  const titles = (query: string, order: 'newest' | 'title') => searchScores(all, query, order, 'en').map(({ title }) => title);
  assert.deepEqual(titles('', 'newest'), ['Song 2', 'Air', 'Song 10']);
  assert.deepEqual(titles('', 'title'), ['Air', 'Song 2', 'Song 10']);
  assert.deepEqual(titles('bela song', 'title'), ['Song 2']);
});

test('setlists: order, copies and what they hold', () => {
  const entries = ['a', 'b', 'a'].map((scoreId, index) => ({ key: String(index), scoreId }));
  assert.deepEqual(moveEntry(entries, 2, 0).map(({ key }) => key), ['2', '0', '1']);
  assert.equal(moveEntry(entries, 0, 9), entries);
  let id = 10;
  const copy = copySetlist({ id: 's', name: 'Gig', entries }, 'Gig 2', () => String(id += 1));
  assert.equal(new Set([...copy.entries, ...entries].map(({ key }) => key)).size, 6);
  assert.deepEqual([...heldScores([{ id: 's', name: 'Gig', entries }], { setlistId: 's', index: 0 }, 'c')], ['a', 'b', 'c']);
  assert.deepEqual([...heldScores([copy], null, null)], []);
});
