import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { act, create } from 'react-test-renderer';
import UpdateNotice from '../components/UpdateNotice.tsx';
import type { UpdateState } from '../lib/update-notice.ts';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const AVAILABLE: UpdateState = { status: 'available', version: '0.2.0', currentVersion: '0.1.9', percent: 0, mode: 'in-app', run: 1, attention: 0 };

/** The window of the desktop app, or of a browser when there is no `first` state. */
async function open(t: { after: (done: () => void) => void }, first?: UpdateState | null, storage = new Map<string, string>()) {
  const actions: string[] = [];
  let send: (state: UpdateState) => void = () => {};
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      setInterval: () => 0,
      clearInterval: () => {},
      localStorage: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => { storage.set(key, value); } },
      ...(first === undefined ? {} : {
        nexNoteReleaseUpdate: {
          get: async () => first,
          act: async (action: string) => { actions.push(action); return { ok: false }; },
          onState: (callback: typeof send) => { send = callback; return () => {}; },
        },
      }),
    },
  });
  let renderer!: ReturnType<typeof create>;
  await act(async () => { renderer = create(React.createElement(UpdateNotice)); });
  const json = () => (renderer as unknown as { toJSON: () => unknown }).toJSON();
  t.after(() => act(() => renderer.unmount()));
  const buttons = () => renderer.root.findAllByType('button');
  return {
    actions, storage,
    text: () => JSON.stringify(json()),
    empty: () => json() === null,
    buttons: () => buttons().map((button) => button.props.children),
    click: (label: string) => act(async () => { await buttons().find((button) => button.props.children === label)!.props.onClick(); }),
    send: (state: UpdateState) => act(async () => { send(state); }),
    links: () => renderer.root.findAllByType('a').map((link) => link.props.href),
  };
}

test('browser, iPad and an up-to-date app show no notice', async (t) => {
  assert.equal((await open(t)).empty(), true);
  assert.equal((await open(t, null)).empty(), true);
  assert.equal((await open(t, { ...AVAILABLE, status: 'none', version: null })).empty(), true);
});

test('the notice leads from the new version through the download to the restart', async (t) => {
  const view = await open(t, AVAILABLE);
  assert.match(view.text(), /Nex Note 0\.2\.0 is available \(you have 0\.1\.9\)/);
  assert.deepEqual(view.links(), ['https://github.com/hybridpicker/nex-note/releases/tag/v0.2.0']);
  assert.deepEqual(view.buttons(), ['Later', 'Update']);
  await view.click('Update');
  await view.send({ ...AVAILABLE, status: 'downloading', percent: 40 });
  assert.deepEqual(view.buttons(), []);
  assert.match(view.text(), /"progress".*"value":40/);
  await view.send({ ...AVAILABLE, status: 'error' });
  await view.click('Try again');
  await view.send({ ...AVAILABLE, status: 'ready', percent: 100 });
  assert.deepEqual(view.buttons(), ['Later', 'Restart and update']);
  await view.click('Restart and update');
  assert.deepEqual(view.actions, ['download', 'download', 'restart']);
});

test('"Later" stays in force for a reopened window, but not after a new start', async (t) => {
  const view = await open(t, AVAILABLE);
  await view.click('Later');
  assert.equal(view.empty(), true);
  assert.equal((await open(t, AVAILABLE, view.storage)).empty(), true);
  assert.equal((await open(t, { ...AVAILABLE, run: 2 }, view.storage)).empty(), false);
});

test('a package manager installation gets a hint and no update button', async (t) => {
  const view = await open(t, { ...AVAILABLE, mode: 'package-manager' });
  assert.match(view.text(), /the way you installed it/);
  assert.deepEqual(view.buttons(), ['Later']);
});
