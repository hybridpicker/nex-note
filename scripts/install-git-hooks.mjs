import { execFileSync } from 'node:child_process';
import { chmod, copyFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(scriptDir, '..');
const sourceDir = path.join(scriptDir, 'git-hooks');
// Asks git, so the hooks also land in the shared hooks directory from a linked worktree (where
// `.git` is a file) and follow core.hooksPath when it is set.
const targetDir = path.resolve(rootDir, execFileSync('git', ['rev-parse', '--git-path', 'hooks'], {
  cwd: rootDir,
  encoding: 'utf8',
}).trim());

const hooks = ['pre-commit', 'post-commit'];

await mkdir(targetDir, { recursive: true });

for (const hook of hooks) {
  const source = path.join(sourceDir, hook);
  const target = path.join(targetDir, hook);
  await copyFile(source, target);
  await chmod(target, 0o755);
  console.log(`Installed ${target}`);
}
