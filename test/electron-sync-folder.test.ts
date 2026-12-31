import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

const { createSyncFolder } = createRequire(import.meta.url)('../electron/sync-folder.cjs');

test('the desktop app keeps scores in a folder of its own inside the chosen one, and remembers it', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'nex-note-sync-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const cloud = path.join(root, 'Cloud');
  const data = path.join(root, 'data');
  await mkdir(cloud); await mkdir(data);
  let answer: { canceled: boolean; filePaths: string[] } = { canceled: true, filePaths: [] };
  const create = () => createSyncFolder({ dialog: { showOpenDialog: async () => answer }, getWindow: () => ({}), userDataPath: data, text: (key: string) => key, homePath: root });

  let folder = create();
  assert.deepEqual(await folder.status(), { folder: null });
  assert.deepEqual(await folder.choose(), { ok: false });
  await assert.rejects(folder.list());
  answer = { canceled: false, filePaths: [cloud] };
  assert.deepEqual(await folder.choose(), { ok: true, folder: 'Cloud' });
  await folder.write('one.mac.json', '{"a":1}');
  assert.deepEqual(await readdir(cloud), ['Nex Note Sync']);

  folder = create();
  assert.deepEqual(await folder.status(), { folder: 'Cloud' });
  await writeFile(path.join(cloud, 'Nex Note Sync', '.two.ipad.json.icloud'), 'x');
  await writeFile(path.join(cloud, 'Nex Note Sync', 'other.txt'), 'x');
  const files = await folder.list();
  assert.deepEqual(files.map(({ name, pending }: { name: string; pending?: boolean }) => [name, pending ?? false]).sort(), [['one.mac.json', false], ['two.ipad.json', true]]);
  assert.equal(await folder.read('one.mac.json'), '{"a":1}');
  for (const name of ['../secret.x.json', '/etc/passwd', 'one', 'a/b.c.json']) {
    await assert.rejects(folder.read(name));
    await assert.rejects(folder.write(name, 'x'));
  }
  // A folder that is away is not made again under its name.
  await rm(cloud, { recursive: true });
  await assert.rejects(folder.list());
  await assert.rejects(folder.write('one.mac.json', 'x'));
  assert.deepEqual((await readdir(root)).sort(), ['data']);

  // Choosing the inner folder itself means the same place.
  await mkdir(path.join(cloud, 'Nex Note Sync'), { recursive: true });
  answer = { canceled: false, filePaths: [path.join(cloud, 'Nex Note Sync')] };
  await folder.choose();
  await folder.write('one.mac.json', 'y');
  assert.deepEqual(await readdir(path.join(cloud, 'Nex Note Sync')), ['one.mac.json']);
  await folder.forget();
  assert.deepEqual(await create().status(), { folder: null });
});
