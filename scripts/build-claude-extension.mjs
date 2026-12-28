#!/usr/bin/env node

// Builds the extension for Claude Desktop: dist/claude-desktop/nex-note.mcpb. The server is bundled
// into one file, so the package needs no node_modules. See docs/development.md.

import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const root = path.resolve(import.meta.dirname, '..');
const source = path.join(root, 'integrations', 'claude-desktop');
const outDir = path.join(root, 'dist', 'claude-desktop');
const bundleDir = path.join(outDir, 'bundle');
const packageFile = path.join(outDir, 'nex-note.mcpb');
const manifest = JSON.parse(readFileSync(path.join(source, 'manifest.json'), 'utf8'));

rmSync(bundleDir, { recursive: true, force: true });
mkdirSync(bundleDir, { recursive: true });

await build({
  entryPoints: [path.join(source, 'server.ts')],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node18',
  outfile: path.join(bundleDir, manifest.server.entry_point),
  define: { EXTENSION_VERSION: JSON.stringify(manifest.version) },
  // Some dependencies are CommonJS and call `require` for modules of Node.
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
  legalComments: 'eof',
  logLevel: 'warning',
});
copyFileSync(path.join(source, 'manifest.json'), path.join(bundleDir, 'manifest.json'));
copyFileSync(path.join(root, 'LICENSE'), path.join(bundleDir, 'LICENSE'));
await sharp(path.join(root, 'assets', 'app-icon.png')).resize(512, 512).png().toFile(path.join(bundleDir, 'icon.png'));

const mcpb = path.join(root, 'node_modules', '@anthropic-ai', 'mcpb', 'dist', 'cli', 'cli.js');
execFileSync(process.execPath, [mcpb, 'validate', path.join(bundleDir, 'manifest.json')], { stdio: 'inherit' });
execFileSync(process.execPath, [mcpb, 'pack', bundleDir, packageFile], { stdio: 'inherit' });
console.log(`Built ${path.relative(root, packageFile)}.`);
