import assert from 'node:assert/strict';
import test from 'node:test';

import { hashScoreXml, type LibraryScore } from '../lib/score-library.ts';
import { currentScores, newSyncState, parseFile, revisionOf, syncScores, type SyncFolder, type SyncLibrary, type SyncState } from '../lib/score-sync.ts';

let clock = 1_000;

/** A shared folder; `delay` hides new files from the other devices for a while, as a cloud service does. */
class Cloud {
  readonly files = new Map<string, { text: string; stamp: string }>();
  private stamp = 0;
  for(device: Device): SyncFolder {
    return {
      list: async () => {
        if (device.offline) throw new Error('offline');
        return [...this.files].map(([name, { stamp }]) => ({ name, stamp }));
      },
      read: async (name) => this.files.get(name)?.text ?? null,
      write: async (name, text) => {
        if (device.failWrites) throw new Error('disk full');
        this.files.set(name, { text, stamp: String((this.stamp += 1)) });
      },
    };
  }
}

class Device {
  offline = false;
  failWrites = false;
  open: string | null = null;
  readonly scores = new Map<string, { entry: LibraryScore; xml: string }>();
  deleted: string[] = [];
  state: SyncState;
  constructor(readonly name: string, readonly cloud: Cloud) { this.state = newSyncState({ id: name.toLowerCase(), name }); }

  save(id: string, xml: string, change: Partial<LibraryScore> = {}) {
    const old = this.scores.get(id)?.entry;
    this.scores.set(id, { xml, entry: {
      name: 'Song.musicxml', format: 'musicxml', sizeBytes: xml.length, measures: 1, parts: 1, favorite: false, createdAt: clock, lastOpenedAt: clock,
      ...old, ...change, id, xml: '', contentHash: hashScoreXml(xml), updatedAt: (clock += 1),
    } });
  }
  mark(id: string, change: Partial<LibraryScore>) { const score = this.scores.get(id)!; score.entry = { ...score.entry, ...change }; }
  deleteForGood(id: string) { this.scores.delete(id); this.deleted.push(id); }
  music() { return [...this.scores].map(([, { entry, xml }]) => `${entry.name}${entry.trashedAt ? ' (trash)' : ''}${entry.favorite ? ' *' : ''}: ${xml}`).sort(); }

  sync() {
    const { scores } = this;
    const unchanged = (id: string, expected: string | null) => (expected === null ? !scores.has(id) : revisionOf(scores.get(id)?.entry) === expected);
    const library: SyncLibrary = {
      entries: () => [...scores.values()].map(({ entry }) => entry),
      deletedIds: () => this.deleted,
      readXml: async (id) => scores.get(id)?.xml ?? null,
      put: async (id, { entry, xml }, expected) => {
        if (!unchanged(id, expected)) return false;
        scores.set(id, { xml, entry: { ...entry, id, xml: '', sizeBytes: xml.length, measures: 1, parts: 1, lastOpenedAt: 0 } });
        return true;
      },
      remove: async (id, expected) => unchanged(id, expected) && scores.delete(id),
    };
    return syncScores({ folder: this.cloud.for(this), library, state: this.state, saveState: (state) => { this.state = structuredClone(state); }, mayReplace: (id) => id !== this.open });
  }
}

function pair() {
  const cloud = new Cloud();
  return { cloud, ipad: new Device('iPad', cloud), mac: new Device('Mac', cloud) };
}
/** What a reader that never writes makes of the folder. */
function readerMusic(cloud: Cloud) {
  const versions = [...cloud.files.values()].map(({ text }) => parseFile(text)!);
  const music = new Map(versions.flatMap(({ entry, xml }) => (entry ? [[entry.contentHash, xml]] : [])));
  return currentScores(versions).map(({ entry }) => `${entry.name}${entry.trashedAt ? ' (trash)' : ''}${entry.favorite ? ' *' : ''}: ${music.get(entry.contentHash)}`).sort();
}
async function settle(...devices: Device[]) {
  for (let round = 0; round < 6; round += 1) for (const device of devices) await device.sync();
}

test('a score written on one device is on the other, and changes go both ways', async () => {
  const { ipad, mac } = pair();
  ipad.save('one', 'C');
  assert.deepEqual((await ipad.sync()).sent, ['one']);
  assert.deepEqual((await mac.sync()).received, ['one']);
  mac.save('one', 'C D', { name: 'Waltz.musicxml' });
  await settle(mac, ipad);
  assert.deepEqual(ipad.music(), ['Waltz.musicxml: C D']);
  const quiet = await ipad.sync();
  assert.deepEqual([quiet.sent, quiet.received, quiet.waiting], [[], [], 0]);
});

test('a score changed on both devices is kept in both versions, the same on both', async () => {
  const { ipad, mac } = pair();
  ipad.save('one', 'C');
  await settle(ipad, mac);
  ipad.save('one', 'C from the iPad');
  mac.save('one', 'C from the Mac');
  await settle(ipad, mac);
  assert.deepEqual(ipad.music(), ['Song (iPad).musicxml: C from the iPad', 'Song.musicxml: C from the Mac']);
  assert.deepEqual(mac.music(), ipad.music());
});

test('two libraries that already hold scores become one, and nothing is doubled', async () => {
  const { ipad, mac } = pair();
  ipad.save('one', 'C'); ipad.save('two', 'D');
  mac.save('three', 'E'); mac.save('one', 'C');
  await settle(ipad, mac);
  assert.equal(mac.scores.size, 3);
  assert.deepEqual(mac.music(), ipad.music());
});

test('trash and favourites follow; a favourite here and new music there do not get in the way', async () => {
  const { ipad, mac } = pair();
  ipad.save('one', 'C'); ipad.save('two', 'D');
  await settle(ipad, mac);
  mac.mark('one', { trashedAt: 5 });
  mac.mark('two', { favorite: true });
  await settle(mac, ipad);
  assert.deepEqual(ipad.music(), ['Song.musicxml (trash): C', 'Song.musicxml *: D']);
  mac.mark('one', { trashedAt: undefined });
  await settle(mac, ipad);
  assert.equal(ipad.scores.get('one')!.entry.trashedAt, undefined);
});

test('only a score deleted for good goes away elsewhere, and not when somebody went on with it', async () => {
  const { cloud, ipad, mac } = pair();
  ipad.save('one', 'C'); ipad.save('two', 'D'); ipad.save('three', 'E');
  await settle(ipad, mac);
  mac.deleteForGood('one');
  mac.deleteForGood('two');
  ipad.save('two', 'D and more');
  // The library of the Mac loses a score, and somebody empties the folder: neither deletes anything.
  mac.scores.delete('three');
  await settle(mac, ipad);
  assert.deepEqual(ipad.music(), ['Song.musicxml: D and more', 'Song.musicxml: E']);
  cloud.files.clear();
  await settle(ipad, mac);
  assert.deepEqual(mac.music(), ipad.music());
  assert.equal(mac.scores.size, 2);
});

test('the open score is left alone until it may change', async () => {
  const { ipad, mac } = pair();
  ipad.save('one', 'C');
  await settle(ipad, mac);
  mac.open = 'one';
  ipad.save('one', 'C D');
  await ipad.sync();
  assert.equal((await mac.sync()).waiting, 1);
  assert.deepEqual(mac.music(), ['Song.musicxml: C']);
  mac.open = null;
  assert.deepEqual((await mac.sync()).received, ['one']);
});

test('a file that is half there, a full disk and a missing folder cost nothing', async () => {
  const { cloud, ipad, mac } = pair();
  ipad.save('one', 'C');
  ipad.failWrites = true;
  assert.equal((await ipad.sync()).waiting, 1);
  ipad.failWrites = false;
  await ipad.sync();
  const [[name, whole]] = [...cloud.files];
  cloud.files.set(name, { text: whole.text.slice(0, -20), stamp: 'half' });
  cloud.files.set('one.someone.json', { text: JSON.stringify({ ...JSON.parse(whole.text), xml: 'other music' }), stamp: 'x' });
  cloud.files.set('notes.txt', { text: 'hello', stamp: 'y' });
  assert.equal((await mac.sync()).waiting, 2);
  assert.equal(mac.scores.size, 0);
  cloud.files.set(name, { ...whole, stamp: 'whole' });
  await mac.sync();
  assert.deepEqual(mac.music(), ['Song.musicxml: C']);
  mac.offline = true;
  await assert.rejects(mac.sync());
  assert.equal(mac.scores.size, 1);
});

test('three devices, any order of changes, some of them offline: no change is ever lost, and all end up alike', async () => {
  for (let seed = 1; seed <= 300; seed += 1) {
    let random = seed * 7919;
    const next = (count: number) => { random = (random * 48271) % 2147483647; return random % count; };
    const cloud = new Cloud();
    const devices = ['iPad', 'Mac', 'Linux'].map((name) => new Device(name, cloud));
    let written = 0;
    for (let step = 0; step < 40; step += 1) {
      const device = devices[next(3)]!;
      const ids = [...device.scores.keys()];
      const action = next(10);
      if (action < 1 || !ids.length) device.save(`s${seed}-${step}`, `<${(written += 1)}>`);
      // Every change adds a mark to the music that is there, so a lost change is a lost mark.
      else if (action < 5) { const id = ids[next(ids.length)]!; device.save(id, `${device.scores.get(id)!.xml}<${(written += 1)}>`); }
      else if (action < 6) device.mark(ids[next(ids.length)]!, next(2) ? { favorite: Boolean(next(2)) } : { trashedAt: next(2) ? step + 1 : undefined });
      else if (action < 7) device.offline = !device.offline;
      else if (action < 8) device.failWrites = !device.failWrites;
      else await device.sync().catch(() => {});
    }
    for (const device of devices) { device.offline = false; device.failWrites = false; }
    // A reader finds what a new device would get, also while versions are apart.
    const copy = new Cloud();
    for (const [name, file] of cloud.files) copy.files.set(name, file);
    const fresh = new Device('Reader', copy);
    await settle(fresh);
    assert.deepEqual(readerMusic(cloud), fresh.music(), `seed ${seed}: reader, versions apart`);
    await settle(...devices);
    assert.deepEqual(readerMusic(cloud), devices[0]!.music(), `seed ${seed}: reader`);
    const all = devices[0]!.music().join('\n');
    for (let mark = 1; mark <= written; mark += 1) assert.ok(all.includes(`<${mark}>`), `seed ${seed}: change ${mark} is lost`);
    for (const device of devices) assert.deepEqual(device.music(), devices[0]!.music(), `seed ${seed}: ${device.name}`);
    for (const device of devices) { const quiet = await device.sync(); assert.deepEqual([quiet.sent, quiet.received, quiet.waiting], [[], [], 0], `seed ${seed}: not at rest`); }
  }
});
