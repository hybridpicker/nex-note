// What a background build needs to stay out of the way of the commit that started it and of
// builds in other checkouts (scripts/build-latest-dmg.mjs).

import { execFileSync } from 'node:child_process';
import { linkSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

// Git hands its hooks variables such as GIT_INDEX_FILE that point at the committing checkout.
// A build that inherits them runs every later git command, also the one in its own worktree,
// against that index: it fails in the main checkout and drops staged work in a linked one.
export function forgetCommittingCheckout(env) {
  const names = execFileSync('git', ['rev-parse', '--local-env-vars'], { encoding: 'utf8' });
  for (const name of names.split('\n').filter(Boolean)) delete env[name];
}

function processIsAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error?.code === 'EPERM';
  }
}

function lockOwner(lockPath) {
  try {
    return Number(readFileSync(lockPath, 'utf8').trim());
  } catch {
    return 0;
  }
}

// Returns false while another living process holds the lock. The lock appears with its owner
// already written in it, so nobody can mistake a lock that is just being taken for a stale one.
export function acquireLock(lockPath) {
  mkdirSync(path.dirname(lockPath), { recursive: true });
  const claim = `${lockPath}.${process.pid}`;
  writeFileSync(claim, `${process.pid}\n`);
  try {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        linkSync(claim, lockPath);
        return true;
      } catch (error) {
        if (error?.code !== 'EEXIST') throw error;
        const owner = lockOwner(lockPath);
        if (Number.isInteger(owner) && owner > 0 && processIsAlive(owner)) return false;
        rmSync(lockPath, { force: true });
      }
    }
    return false;
  } finally {
    rmSync(claim, { force: true });
  }
}

export async function waitForLock(lockPath, { onWait = () => {}, pollMs = 5000 } = {}) {
  let waiting = false;
  while (!acquireLock(lockPath)) {
    if (!waiting) onWait();
    waiting = true;
    await new Promise((resolve) => setTimeout(resolve, pollMs));
  }
}

export function releaseLock(lockPath) {
  if (lockOwner(lockPath) === process.pid) rmSync(lockPath, { force: true });
}
