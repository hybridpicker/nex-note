// The server that agents talk to, in one file without node_modules: for the extension of Claude Desktop
// (build-claude-extension.mjs) and for the app itself (bundle-electron-vendor.mjs).

import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const source = path.resolve(import.meta.dirname, '..', 'integrations', 'claude-desktop');

export async function bundleAgentServer(outfile) {
  const { version } = JSON.parse(readFileSync(path.join(source, 'manifest.json'), 'utf8'));
  await build({
    entryPoints: [path.join(source, 'server.ts')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node18',
    outfile,
    define: { EXTENSION_VERSION: JSON.stringify(version) },
    // Some dependencies are CommonJS and call `require` for modules of Node.
    banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
    legalComments: 'eof',
    logLevel: 'warning',
  });
}
