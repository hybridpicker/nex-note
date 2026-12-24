import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  acquireLock,
  forgetCommittingCheckout,
  releaseLock,
  waitForLock,
} from '../scripts/build-isolation.mjs';

function temporaryDirectory(t: test.TestContext) {
  const directory = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'nex-note-build-')));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  return directory;
}

function repository(t: test.TestContext) {
  const directory = temporaryDirectory(t);
  // The suite itself may run inside a commit hook.
  const env: NodeJS.ProcessEnv = { ...process.env };
  forgetCommittingCheckout(env);
  const main = path.join(directory, 'main');
  const git = (args: string[], cwd = main, environment = env) =>
    execFileSync('git', args, { cwd, env: environment, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trimEnd();
  git(['init', '-q', main], directory);
  git(['-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-q', '--allow-empty', '-m', 'first']);
  return { directory, main, git, env };
}

test('a build started by a commit in the main checkout can check the commit out', (t) => {
  const { directory, main, git, env } = repository(t);
  const hookEnv: NodeJS.ProcessEnv = { ...env, GIT_INDEX_FILE: '.git/index' };
  forgetCommittingCheckout(hookEnv);
  git(['worktree', 'add', '--detach', path.join(directory, 'build'), 'HEAD'], main, hookEnv);
  assert.ok(existsSync(path.join(directory, 'build', '.git')));
});

test('a build started by a commit in a linked checkout keeps what is staged there', (t) => {
  const { directory, main, git, env } = repository(t);
  const linked = path.join(directory, 'linked');
  git(['worktree', 'add', '-q', '-b', 'work', linked]);
  writeFileSync(path.join(linked, 'staged.txt'), 'staged\n');
  git(['add', 'staged.txt'], linked);
  const index = path.join(git(['rev-parse', '--absolute-git-dir'], linked), 'index');
  const hookEnv: NodeJS.ProcessEnv = { ...env, GIT_INDEX_FILE: index };
  forgetCommittingCheckout(hookEnv);
  git(['worktree', 'add', '--detach', path.join(directory, 'build'), 'HEAD'], linked, hookEnv);
  assert.equal(git(['status', '--short'], linked), 'A  staged.txt');
  assert.equal(git(['status', '--short'], main), '');
});

test('variables that do not belong to a checkout stay', () => {
  const env: NodeJS.ProcessEnv = { NODE_ENV: 'test', PATH: '/bin', GIT_INDEX_FILE: 'x', GIT_DIR: 'y' };
  forgetCommittingCheckout(env);
  assert.deepEqual(env, { NODE_ENV: 'test', PATH: '/bin' });
});

test('a build waits for the build of another checkout and then takes its turn', async (t) => {
  const lock = path.join(temporaryDirectory(t), 'build.lock');
  const other = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
  t.after(() => other.kill());
  writeFileSync(lock, `${other.pid}\n`);
  assert.equal(acquireLock(lock), false);

  let waits = 0;
  const turn = waitForLock(lock, { pollMs: 10, onWait: () => { waits += 1; } });
  await new Promise((resolve) => setTimeout(resolve, 60));
  assert.equal(readFileSync(lock, 'utf8').trim(), String(other.pid));

  rmSync(lock);
  await turn;
  assert.equal(waits, 1);
  assert.equal(readFileSync(lock, 'utf8').trim(), String(process.pid));
  releaseLock(lock);
  assert.equal(existsSync(lock), false);
});

test('the lock of a build that is gone does not block, and only the owner releases a lock', async (t) => {
  const lock = path.join(temporaryDirectory(t), 'build.lock');
  const gone = spawn(process.execPath, ['-e', ''], { stdio: 'ignore' });
  await new Promise((resolve) => gone.on('exit', resolve));
  writeFileSync(lock, `${gone.pid}\n`);
  releaseLock(lock);
  assert.equal(existsSync(lock), true);
  assert.equal(acquireLock(lock), true);
  releaseLock(lock);
});
