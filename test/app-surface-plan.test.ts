import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path, { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  DOCS_ONLY_EXIT_CODE,
  buildAppSurfacePlan,
  classifyAppSurfaces,
  commitPaths,
  parsePlanArgs,
  stagedPaths,
} from '../scripts/app-surface-plan.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('shared UI changes affect every current and planned app surface', () => {
  const result = classifyAppSurfaces(['components/ScoreEditor.tsx']);

  assert.equal(result.shared, true);
  assert.equal(result.web, true);
  assert.equal(result.electron, true);
  assert.equal(result.ipad, true);
  assert.equal(result.macosXcode, true);
  assert.match(buildAppSurfacePlan(result).join('\n'), /planned but not implemented/);
});

test('iOS-only changes do not force unrelated Electron packaging', () => {
  const result = classifyAppSurfaces(['ios/App/App/Info.plist']);

  assert.equal(result.shared, false);
  assert.equal(result.ipad, true);
  assert.equal(result.electron, false);
  assert.equal(result.macosXcode, false);
});

test('Nex Note Live follows the shared core and the shared iPad scripts, not the shell of the editor', () => {
  assert.equal(classifyAppSurfaces(['lib/score-sync.ts']).live, true);
  assert.equal(classifyAppSurfaces(['scripts/ipad-install.mjs']).live, true);
  assert.equal(classifyAppSurfaces(['ios/App/App/Info.plist', 'docs/README.md']).live, false);
  const own = classifyAppSurfaces(['ios-live/App/App/NexNoteLivePlugin.swift']);
  assert.deepEqual([own.live, own.ipad, own.electron, own.docsOnly], [true, false, false, false]);
  assert.match(buildAppSurfacePlan(own).join('\n'), /live:sync/);
});

test('documentation-only changes do not require application rebuilds', () => {
  const result = classifyAppSurfaces([
    'README.md',
    'docs/multi-app-development-flow.md',
  ]);
  const plan = buildAppSurfacePlan(result).join('\n');

  assert.equal(result.docsOnly, true);
  assert.match(plan, /Documentation-only/);
  assert.doesNotMatch(plan, /npm run build/);
});

test('the latest-DMG builder counts as Electron packaging', () => {
  const result = classifyAppSurfaces(['scripts/build-latest-dmg.mjs']);

  assert.equal(result.electron, true);
  assert.equal(result.shared, false);
  assert.equal(result.ipad, false);
});

test('active Xcode macOS workflow replaces the planned-state reminder', () => {
  const result = classifyAppSurfaces(['lib/ai-providers.ts'], {
    macosXcodeAvailable: true,
  });
  const plan = buildAppSurfacePlan(result).join('\n');

  assert.match(plan, /run the macos sync\/doctor\/build\/smoke workflow/);
  assert.doesNotMatch(plan, /planned but not implemented/);
});


test('Markdown inside an application directory is not documentation-only', () => {
  for (const filePath of ['public/docs/user-manual.md', 'ios/App/CapApp-SPM/README.md', 'electron/NOTES.md']) {
    assert.equal(classifyAppSurfaces([filePath]).docsOnly, false, filePath);
  }
  assert.equal(classifyAppSurfaces(['linux/README.md', 'docs/a.md', 'GLOSSARY.md']).docsOnly, true);
});

test('plan options select staged or committed paths and reject unknown flags', () => {
  assert.deepEqual(parsePlanArgs([]), { source: 'worktree', ref: null, docsOnlyExitCode: false });
  assert.deepEqual(parsePlanArgs(['--staged', '--docs-only-exit-code']), {
    source: 'staged', ref: null, docsOnlyExitCode: true,
  });
  assert.deepEqual(parsePlanArgs(['--commit', 'HEAD']), { source: 'commit', ref: 'HEAD', docsOnlyExitCode: false });
  assert.throws(() => parsePlanArgs(['--commit']), /needs a commit/);
  assert.throws(() => parsePlanArgs(['--docs-only']), /unknown option/);
});

// A throwaway repository with only synthetic files: the planner and both hooks run against it.
function scratchRepo() {
  const dir = mkdtempSync(join(tmpdir(), 'nex-plan-'));
  const git = (...args: string[]) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' });
  git('init', '-q');
  git('config', 'user.email', 'test@example.invalid');
  git('config', 'user.name', 'Test');
  git('config', 'core.hooksPath', '/dev/null');
  mkdirSync(join(dir, 'scripts', 'git-hooks'), { recursive: true });
  for (const file of ['app-surface-plan.mjs', 'free-port.mjs', 'git-hooks/pre-commit', 'git-hooks/post-commit']) {
    copyFileSync(join(repoRoot, 'scripts', file), join(dir, 'scripts', file));
  }
  writeFileSync(join(dir, 'README.md'), '# scratch\n');
  git('add', '.');
  git('commit', '-q', '-m', 'init');
  return { dir, git };
}

function runPlan(dir: string, ...args: string[]) {
  return spawnSync(process.execPath, ['scripts/app-surface-plan.mjs', ...args], { cwd: dir, encoding: 'utf8' });
}

function runHook(dir: string, hook: string, env: Record<string, string> = {}) {
  // A fake npm records what the hook would run instead of running Playwright or a DMG build.
  const bin = join(dir, 'fake-bin');
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(bin, 'npm'), '#!/bin/sh\necho "npm $* port=${NEX_E2E_PORT:-unset}" >> "$NPM_LOG"\n');
  chmodSync(join(bin, 'npm'), 0o755);
  const log = join(dir, 'npm.log');
  writeFileSync(log, '');
  const result = spawnSync('sh', [join(dir, 'scripts', 'git-hooks', hook)], {
    cwd: dir,
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: `${bin}:${path.dirname(process.execPath)}:${process.env.PATH}`,
      NPM_LOG: log,
      NEX_E2E_PORT: '',
      NEX_E2E_REUSE: '',
      NEX_NOTE_SKIP_PRE_COMMIT_NOTATION_TOOLS: '',
      NEX_NOTE_SKIP_POST_COMMIT_BUILD: '',
      ...env,
    },
  });
  return { ...result, npm: readFileSync(log, 'utf8') };
}

test('the staged and commit modes exit with the docs-only status only for documentation', () => {
  const { dir, git } = scratchRepo();

  writeFileSync(join(dir, 'docs.md'), 'notes\n');
  writeFileSync(join(dir, 'untracked.ts'), 'export {};\n');
  git('add', 'docs.md');
  assert.deepEqual(stagedPaths(dir), ['docs.md']);
  const staged = runPlan(dir, '--staged', '--docs-only-exit-code');
  assert.equal(staged.status, DOCS_ONLY_EXIT_CODE);
  assert.match(staged.stdout, /Staged paths: 1/);
  assert.equal(runPlan(dir, '--staged').status, 0);

  git('commit', '-q', '-m', 'docs');
  assert.deepEqual(commitPaths(dir, 'HEAD'), ['docs.md']);
  assert.equal(runPlan(dir, '--commit', 'HEAD', '--docs-only-exit-code').status, DOCS_ONLY_EXIT_CODE);

  mkdirSync(join(dir, 'lib'));
  writeFileSync(join(dir, 'lib', 'a.ts'), 'export {};\n');
  git('add', 'lib/a.ts', 'docs.md');
  assert.equal(runPlan(dir, '--staged', '--docs-only-exit-code').status, 0);
  git('commit', '-q', '-m', 'code');
  assert.equal(runPlan(dir, '--commit', 'HEAD', '--docs-only-exit-code').status, 0);
  assert.equal(runPlan(dir, '--commit', 'no-such-ref', '--docs-only-exit-code').status, 0);
  assert.equal(runPlan(dir, '--bogus').status, 2);
});

test('the pre-commit hook skips the e2e suite for documentation and runs it on a free port for code', () => {
  const { dir, git } = scratchRepo();

  writeFileSync(join(dir, 'docs.md'), 'notes\n');
  git('add', 'docs.md');
  const docs = runHook(dir, 'pre-commit');
  assert.equal(docs.status, 0, docs.stderr);
  assert.match(docs.stdout, /only documentation is staged/);
  assert.equal(docs.npm, '');

  mkdirSync(join(dir, 'src'));
  writeFileSync(join(dir, 'src', 'a.ts'), 'export {};\n');
  git('add', 'src/a.ts');
  const code = runHook(dir, 'pre-commit');
  assert.equal(code.status, 0, code.stderr);
  const match = /^npm run test:e2e:notation-tools port=(\d+)$/m.exec(code.npm);
  assert.ok(match, code.npm);
  assert.ok(Number(match[1]) > 0);

  assert.match(runHook(dir, 'pre-commit', { NEX_E2E_PORT: '4321' }).npm, /port=4321/);
  assert.match(runHook(dir, 'pre-commit', { NEX_E2E_REUSE: '1' }).npm, /port=unset/);
});

test('the post-commit hook builds no DMG for a documentation-only commit', { skip: process.platform !== 'darwin' }, () => {
  const { dir, git } = scratchRepo();

  writeFileSync(join(dir, 'docs.md'), 'notes\n');
  git('add', 'docs.md');
  git('commit', '-q', '-m', 'docs');
  const docs = runHook(dir, 'post-commit');
  assert.equal(docs.status, 0, docs.stderr);
  assert.match(docs.stdout, /documentation only/);
  assert.equal(docs.npm, '');

  writeFileSync(join(dir, 'package.json'), '{}\n');
  git('add', 'package.json');
  git('commit', '-q', '-m', 'code');
  const code = runHook(dir, 'post-commit');
  assert.equal(code.status, 0, code.stderr);
  assert.match(code.npm, /^npm run --silent dmg:latest -- --background/m);
});
