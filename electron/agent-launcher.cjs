'use strict';

// The program that agents start (Codex, Gemini CLI, Claude Code …): <userData>/nex-note-agent. It runs the server of
// integrations/claude-desktop, which comes with the app, in the app's own runtime, so nobody needs Node.js.
// Both files are copies beside the profile: an AppImage is mounted somewhere else at each start, and an app can move.
// They are written anew whenever the switch is on and hold no secret. They stay when the switch goes off, so that
// an agent hears what to do instead of finding nothing.

const fs = require('node:fs/promises');
const path = require('node:path');

const BUNDLED_SERVER = path.join(__dirname, 'vendor', 'nex-note-agent.mjs');
// On macOS the app's own program would show a second, nameless item in the Dock while an agent is connected; its helper has none.
const RUNTIME = process.env.APPIMAGE || (process.platform === 'darwin' && process.helperExecPath) || process.execPath;
const quoted = (text) => `'${text.replaceAll("'", "'\\''")}'`;

async function replaceFile(file, content, mode) {
  const temp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(temp, content, { mode });
  await fs.rename(temp, file);
}

/** The path of the launcher, or null where there is none: on Windows, and in a checkout without the bundled server. */
async function writeAgentLauncher({ userDataPath, connectionFile, executable = RUNTIME, bundledServer = BUNDLED_SERVER, platform = process.platform }) {
  if (platform === 'win32') return null;
  let server;
  try {
    server = await fs.readFile(bundledServer);
  } catch {
    return null;
  }
  const serverFile = path.join(userDataPath, 'nex-note-agent.mjs');
  const launcher = path.join(userDataPath, 'nex-note-agent');
  await replaceFile(serverFile, server, 0o600);
  await replaceFile(launcher, [
    '#!/bin/sh',
    '# Written by Nex Note. Lets AI agents work in the app while its switch is on.',
    `export NEX_NOTE_AGENT_FILE=${quoted(connectionFile)}`,
    `export NEX_NOTE_AGENT_LAUNCHER=${quoted(launcher)}`,
    `ELECTRON_RUN_AS_NODE=1 exec ${quoted(executable)} ${quoted(serverFile)} "$@"`,
    '',
  ].join('\n'), 0o700);
  return launcher;
}

module.exports = { writeAgentLauncher };
