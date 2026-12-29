import { accessSync, constants } from 'fs';
import { platform } from 'os';
import { delimiter, join } from 'path';
import { spawn } from 'child_process';
import { cleanMuseScoreStderr } from './musescore-stderr';
import { MissingExternalToolError } from './external-tools';

const COMMON_MUSESCORE_BINARIES = platform() === 'win32' ? ['MuseScore4.exe'] : ['mscore', 'musescore', 'musescore4'];
const COMMON_MUSESCORE_PATHS = [
  '/usr/local/bin/mscore',
  '/usr/bin/mscore',
  '/usr/local/bin/musescore',
  '/usr/bin/musescore',
  '/usr/local/bin/musescore4',
  '/usr/bin/musescore4',
  '/snap/bin/musescore',
  '/Applications/MuseScore 4.app/Contents/MacOS/mscore',
];

/** The Windows installer puts MuseScore there and does not add it to the PATH. */
function windowsPaths(env: NodeJS.ProcessEnv) {
  return [env.ProgramFiles, env.ProgramW6432]
    .filter((folder): folder is string => Boolean(folder))
    .map((folder) => join(folder, 'MuseScore 4', 'bin', 'MuseScore4.exe'));
}

function isExecutable(path: string | undefined) {
  if (!path) return false;
  try {
    accessSync(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function pathCandidates(env: NodeJS.ProcessEnv) {
  return (env.PATH ?? '')
    .split(delimiter)
    .filter(Boolean)
    .flatMap((directory) => COMMON_MUSESCORE_BINARIES.map((binary) => join(directory, binary)));
}

export function resolveMuseScoreCli(env: NodeJS.ProcessEnv = process.env) {
  const configured = env.MUSESCORE_CLI?.trim();
  const candidates = [
    configured,
    ...pathCandidates(env),
    ...COMMON_MUSESCORE_PATHS,
    ...windowsPaths(env),
  ];

  const resolved = candidates.find(isExecutable);
  if (!resolved) {
    // Typed so routes can tell the user to install MuseScore 4 (developers can still point
    // MUSESCORE_CLI at a custom mscore/musescore executable).
    throw new MissingExternalToolError('musescore');
  }
  return resolved;
}

export function readMuseScoreCliVersion(path: string, env: NodeJS.ProcessEnv = process.env): Promise<string | undefined> {
  return new Promise((resolve) => {
    const proc = spawn(path, ['--version'], {
      timeout: 10000,
      env: museScoreSpawnEnv(env),
    });

    let output = '';
    proc.stdout.on('data', (data) => { output += data.toString(); });
    proc.stderr.on('data', (data) => { output += data.toString(); });
    proc.on('error', () => resolve(undefined));
    proc.on('close', () => {
      resolve(output.match(/\d+(?:\.\d+){1,3}/)?.[0]);
    });
  });
}

export function museScoreSpawnEnv(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  // Neither the folders nor the Qt platforms below exist on Windows.
  if (platform() === 'win32') return env;
  const user = env.USER || env.LOGNAME || 'jarvis';
  const qtPlatform = platform() === 'darwin'
    ? env.QT_QPA_PLATFORM || 'cocoa'
    : env.QT_QPA_PLATFORM || 'offscreen';
  return {
    ...env,
    PATH: [
      '/home/jarvis/bin',
      '/usr/local/bin',
      '/usr/bin',
      '/bin',
      env.PATH ?? '',
    ].filter(Boolean).join(delimiter),
    QT_LOGGING_RULES: [
      env.QT_LOGGING_RULES,
      'qt.qml.typeregistration=false',
    ].filter(Boolean).join(';'),
    APPIMAGE_EXTRACT_AND_RUN: env.APPIMAGE_EXTRACT_AND_RUN || '1',
    QT_QPA_PLATFORM: qtPlatform,
    XDG_RUNTIME_DIR: env.XDG_RUNTIME_DIR || `/tmp/musescore-runtime-${user}`,
  };
}

export type MuseScoreFailureReason = 'musescore-stopped' | 'musescore-timeout';

/** MuseScore ended without a usable file. The app words the reason for the user; the message is the log's. */
export class MuseScoreConversionError extends Error {
  constructor(message: string, readonly reason: MuseScoreFailureReason) {
    super(message);
    this.name = 'MuseScoreConversionError';
  }
}

/** Whether the text is a whole MusicXML score and not one cut off in the middle. */
export function isCompleteMusicXml(xml: string) {
  return /<\/score-(?:partwise|timewise)>\s*$/.test(xml);
}

export { cleanMuseScoreStderr };

export function formatMuseScoreConversionError(input: {
  code: number | null;
  signal?: NodeJS.Signals | null;
  stderr: string;
  timeoutMs?: number;
}) {
  const cleanedStderr = cleanMuseScoreStderr(input.stderr);
  const reason = input.code === null
    ? `timed out${input.timeoutMs ? ` after ${Math.round(input.timeoutMs / 1000)}s` : ''}${input.signal ? ` (${input.signal})` : ''}`
    : `exited with code ${input.code}`;
  const hint = /libOpenGL\.so\.0: cannot open shared object file/.test(cleanedStderr)
    ? ' Install libOpenGL.so.0 (for example the libopengl0 package) or point MUSESCORE_CLI at a working MuseScore install.'
    : '';
  if (!cleanedStderr && input.code === 40) {
    return 'MuseScore could not convert this file. The file may be unsupported, damaged, or need manual import review. Try MusicXML/MXL when available, or report it as a compatibility issue on GitHub.';
  }
  return `MuseScore conversion failed: ${reason}${cleanedStderr ? `: ${cleanedStderr}` : ''}${hint}`;
}
