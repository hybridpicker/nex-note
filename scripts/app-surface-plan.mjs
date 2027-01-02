#!/usr/bin/env node

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';

const SHARED_RUNTIME_PREFIXES = [
  'app/',
  'components/',
  'hooks/',
  'lib/',
  'public/',
  'src/',
];

const SHARED_RUNTIME_FILES = new Set([
  'capacitor.config.ts',
  'next.config.ts',
  'package-lock.json',
  'package.json',
  'postcss.config.mjs',
  'tsconfig.json',
]);

const ELECTRON_PREFIXES = ['electron/'];
const IPAD_PREFIXES = ['ios/', 'native-shell/'];
const LIVE_PREFIXES = ['ios-live/'];
const MACOS_XCODE_PREFIXES = ['macos/', 'scripts/macos-'];

// Exit status of `--docs-only-exit-code` when every path is documentation. A distinct value, so a
// git hook never mistakes a plain success (or an older planner that ignores the flag) for it.
export const DOCS_ONLY_EXIT_CODE = 10;

function normalizedPath(value) {
  return value.replaceAll('\\', '/').replace(/^\.\//, '');
}

function matchesPrefix(filePath, prefixes) {
  return prefixes.some((prefix) => filePath.startsWith(prefix));
}

// A Markdown file inside an application directory may be shipped with an app, so it is not
// documentation-only even though it ends in .md.
function isDocumentationPath(filePath) {
  if (matchesPrefix(filePath, [
    ...SHARED_RUNTIME_PREFIXES,
    ...ELECTRON_PREFIXES,
    ...IPAD_PREFIXES,
    ...LIVE_PREFIXES,
    ...MACOS_XCODE_PREFIXES,
  ])) return false;
  return filePath === 'AGENTS.md'
    || filePath === 'CONTRIBUTING.md'
    || filePath === 'README.md'
    || filePath === 'CHANGELOG.md'
    || filePath.startsWith('docs/')
    || filePath.endsWith('.md');
}

export function classifyAppSurfaces(paths, options = {}) {
  const files = [...new Set(paths.map(normalizedPath).filter(Boolean))].sort();
  const docsOnly = files.length > 0 && files.every(isDocumentationPath);
  const shared = files.some((filePath) => (
    matchesPrefix(filePath, SHARED_RUNTIME_PREFIXES)
    || SHARED_RUNTIME_FILES.has(filePath)
  ));
  const electron = shared || files.some((filePath) => (
    matchesPrefix(filePath, ELECTRON_PREFIXES)
    || filePath.startsWith('scripts/electron')
    || filePath === 'scripts/refresh-local-electron-app.mjs'
    || filePath === 'scripts/build-latest-dmg.mjs'
    || filePath === 'scripts/latest-dmg-helpers.mjs'
    || filePath === 'scripts/prepare-electron-package.mjs'
    || filePath === 'scripts/verify-electron-package.mjs'
  ));
  const ipad = shared || files.some((filePath) => (
    matchesPrefix(filePath, IPAD_PREFIXES)
    || filePath.startsWith('scripts/ipad-')
    || filePath === 'scripts/configure-ipad-project.mjs'
    || filePath === 'scripts/prepare-ipad-web.mjs'
  ));
  // The scripts of the iPad are shared by both apps.
  const live = ipad && !files.every((filePath) => matchesPrefix(filePath, IPAD_PREFIXES) || isDocumentationPath(filePath))
    || files.some((filePath) => matchesPrefix(filePath, LIVE_PREFIXES));
  const macosXcode = shared || files.some((filePath) => matchesPrefix(filePath, MACOS_XCODE_PREFIXES));

  return {
    files,
    docsOnly,
    shared,
    web: shared || files.some((filePath) => filePath.startsWith('e2e/') || filePath.startsWith('test/')),
    electron,
    ipad,
    live,
    macosXcode,
    macosXcodeAvailable: Boolean(options.macosXcodeAvailable),
  };
}

export function buildAppSurfacePlan(classification) {
  if (classification.files.length === 0) {
    return ['No changed or untracked files were detected.'];
  }

  if (classification.docsOnly) {
    return [
      'Documentation-only change detected.',
      'Required: review rendered Markdown, links, and repository-state claims.',
      'Application rebuilds are not required unless the documentation changes executable workflow files.',
    ];
  }

  const lines = [];
  if (classification.web || classification.shared) {
    lines.push('Shared/web: run focused tests, then `npm test` and `npm run build` before handoff.');
  }
  if (classification.electron) {
    lines.push('Electron macOS: run `npm run electron:refresh` for visible/package/runtime changes.');
  }
  if (classification.ipad) {
    lines.push('Native iPad: run `npm run ipad:sync` and `npm run ipad:doctor`; smoke-test the paired device for user-visible/native changes.');
  }
  if (classification.live) {
    lines.push('Nex Note Live: run `npm run live:sync` and `npm run live:doctor`; for the stage view, the engraving, `lib/live` or `lib/score-sync.ts` also play a setlist on the paired iPad.');
  }
  if (classification.macosXcode) {
    lines.push(classification.macosXcodeAvailable
      ? 'Xcode macOS: run the macos sync/doctor/build/smoke workflow.'
      : 'Xcode macOS: planned but not implemented; keep `docs/macos-xcode-private-testing-prompt.md` compatible with this change.');
  }
  lines.push('Final hygiene: run `git diff --check` and report every affected surface not executed.');
  return lines;
}

function gitPaths(root, args) {
  try {
    const output = execFileSync('git', args, {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return output.split('\0').filter(Boolean);
  } catch {
    return [];
  }
}

export function changedWorktreePaths(root) {
  return [...new Set([
    ...gitPaths(root, ['diff', '--name-only', '-z', 'HEAD']),
    ...gitPaths(root, ['ls-files', '--others', '--exclude-standard', '-z']),
  ])].sort();
}

// What `git commit` is about to record (respects GIT_INDEX_FILE for `git commit <paths>`).
export function stagedPaths(root) {
  return [...new Set(gitPaths(root, ['diff', '--cached', '--name-only', '-z']))].sort();
}

// What a commit changed. `-m` lists a merge against each parent; `--root` covers a first commit.
export function commitPaths(root, ref) {
  return [...new Set(gitPaths(root, [
    'diff-tree', '-r', '-m', '--root', '--no-commit-id', '--name-only', '-z', ref,
  ]))].sort();
}

export function parsePlanArgs(argv) {
  const options = { source: 'worktree', ref: null, docsOnlyExitCode: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--staged') {
      options.source = 'staged';
    } else if (arg === '--commit') {
      const ref = argv[index + 1];
      if (!ref || ref.startsWith('--')) throw new Error('--commit needs a commit, e.g. --commit HEAD');
      options.source = 'commit';
      options.ref = ref;
      index += 1;
    } else if (arg === '--docs-only-exit-code') {
      options.docsOnlyExitCode = true;
    } else {
      throw new Error(`unknown option ${arg}`);
    }
  }
  return options;
}

function hasMacosXcodeWorkflow(root) {
  if (!existsSync(path.join(root, 'macos'))) return false;
  try {
    const packageJson = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
    return Boolean(packageJson.scripts?.['macos:doctor'] && packageJson.scripts?.['macos:sync']);
  } catch {
    return false;
  }
}

const SOURCE_LABELS = {
  worktree: 'Changed paths',
  staged: 'Staged paths',
  commit: 'Paths in commit',
};

function main() {
  let options;
  try {
    options = parsePlanArgs(process.argv.slice(2));
  } catch (error) {
    console.error(`apps:plan: ${error.message}`);
    process.exit(2);
  }

  const root = process.cwd();
  const paths = options.source === 'staged'
    ? stagedPaths(root)
    : options.source === 'commit'
      ? commitPaths(root, options.ref)
      : changedWorktreePaths(root);
  const classification = classifyAppSurfaces(paths, {
    macosXcodeAvailable: hasMacosXcodeWorkflow(root),
  });

  console.log('Nex Note application surface plan');
  console.log('');
  console.log(`${SOURCE_LABELS[options.source]}: ${classification.files.length}`);
  for (const line of buildAppSurfacePlan(classification)) {
    console.log(`- ${line}`);
  }

  if (options.docsOnlyExitCode && classification.docsOnly) process.exitCode = DOCS_ONLY_EXIT_CODE;
}

const entryPath = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href : '';
if (entryPath === import.meta.url) main();
