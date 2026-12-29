import { spawn } from 'child_process';
import { accessSync, constants, existsSync, readdirSync } from 'fs';
import { mkdir, readFile, readdir } from 'fs/promises';
import { homedir } from 'os';
import { basename, delimiter, extname, join } from 'path';
import { MissingExternalToolError } from './external-tools';
import { extractXmlFromMxl } from './mxl-utils';
import { parseInvalidAudiverisSheets } from './omr-partial-export';

/**
 * Reads the notes of a PDF or picture with Audiveris, which the user installs. It is started through
 * its own launcher: that brings its Java and its Tesseract library, so nothing else is needed.
 */

const FLATPAK_ID = 'org.audiveris.audiveris';
const TIMEOUT_MS = 300_000;
/** Where a separately installed Tesseract keeps its languages (Homebrew, Arch, Debian and Ubuntu). */
const SYSTEM_TESSDATA = [
  '/opt/homebrew/share/tessdata',
  '/usr/local/share/tessdata',
  '/usr/share/tessdata',
  '/usr/share/tesseract-ocr/5/tessdata',
  '/usr/share/tesseract-ocr/4.00/tessdata',
];

export interface AudiverisCommand {
  command: string;
  /** Arguments before those of Audiveris; the folder is where input and output lie. */
  leadingArgs: (folder: string) => string[];
}

export interface AudiverisResult {
  xml: string;
  /** Sheets (from 1) without staves, which Audiveris left out. */
  skippedSheets: number[];
  /** Audiveris had no language files, so titles, lyrics and other words are missing. */
  textsSkipped: boolean;
}

function isExecutable(path: string) {
  try {
    accessSync(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/** Finds Audiveris on macOS, Linux and Windows. `AUDIVERIS_CLI` names a launcher elsewhere and then counts alone. */
export function resolveAudiveris(env: NodeJS.ProcessEnv = process.env): AudiverisCommand {
  const direct = (command: string): AudiverisCommand => ({ command, leadingArgs: () => [] });
  const configured = env.AUDIVERIS_CLI?.trim();
  if (configured) {
    if (isExecutable(configured)) return direct(configured);
    throw new MissingExternalToolError('audiveris');
  }

  const home = env.HOME || homedir();
  const onPath = (env.PATH ?? '').split(delimiter).filter(Boolean);
  const launcher = [
    ...onPath.flatMap((folder) => ['Audiveris', 'audiveris', 'Audiveris.exe'].map((name) => join(folder, name))),
    '/Applications/Audiveris.app/Contents/MacOS/Audiveris',
    join(home, 'Applications/Audiveris.app/Contents/MacOS/Audiveris'),
    '/opt/audiveris/bin/Audiveris',
    ...[env.ProgramFiles, env.ProgramW6432].flatMap((folder) => (folder ? [join(folder, 'Audiveris', 'Audiveris.exe')] : [])),
  ].find(isExecutable);
  if (launcher) return direct(launcher);

  const flatpak = [...onPath, '/usr/bin'].map((folder) => join(folder, 'flatpak')).find(isExecutable);
  const flatpakApp = ['/var/lib/flatpak', join(home, '.local/share/flatpak')]
    .some((root) => existsSync(join(root, 'app', FLATPAK_ID)));
  if (flatpak && flatpakApp) {
    // The sandbox sees neither the temporary folder nor anything else of ours unless it is named.
    return { command: flatpak, leadingArgs: (folder) => ['run', `--filesystem=${folder}`, FLATPAK_ID] };
  }
  throw new MissingExternalToolError('audiveris');
}

function hasLanguages(folder: string) {
  try {
    return readdirSync(folder).some((name) => name.endsWith('.traineddata'));
  } catch {
    return false;
  }
}

/** Languages that were installed in Audiveris win; else those of a separate Tesseract are used. */
export function audiverisEnv(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  if (env.TESSDATA_PREFIX) return env;
  const home = env.HOME || homedir();
  const own = [
    join(home, 'Library/Application Support/AudiverisLtd/audiveris/tessdata'),
    join(env.XDG_CONFIG_HOME || join(home, '.config'), 'AudiverisLtd/audiveris/tessdata'),
    ...(env.APPDATA ? [join(env.APPDATA, 'AudiverisLtd/audiveris/config/tessdata')] : []),
  ];
  if (own.some(hasLanguages)) return env;
  const system = SYSTEM_TESSDATA.find(hasLanguages);
  return system ? { ...env, TESSDATA_PREFIX: system } : env;
}

/** Audiveris ended without a score. The message is its whole console output. */
export class AudiverisError extends Error {
  constructor(message: string, readonly timedOut = false) {
    super(message);
    this.name = 'AudiverisError';
  }
}

function run(folder: string, args: string[], env: NodeJS.ProcessEnv): Promise<string> {
  const { command, leadingArgs } = resolveAudiveris(env);
  return new Promise((resolve, reject) => {
    const proc = spawn(command, [...leadingArgs(folder), '-batch', ...args], { cwd: folder, env: audiverisEnv(env) });
    let output = '';
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      proc.kill('SIGTERM');
    }, TIMEOUT_MS);
    proc.stdout.on('data', (data) => { output += data.toString(); });
    proc.stderr.on('data', (data) => { output += data.toString(); });
    proc.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    proc.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(output);
      else reject(new AudiverisError(output, timedOut));
    });
  });
}

/**
 * Reads every page, or only the first. Audiveris rejects the whole book when one page has no staves
 * (a title page); the pages it did read are kept in its book file, so those are exported.
 */
export async function readScoreWithAudiveris(
  inputPath: string,
  folder: string,
  options: { firstPageOnly?: boolean; env?: NodeJS.ProcessEnv } = {},
): Promise<AudiverisResult> {
  const env = options.env ?? process.env;
  // An own folder for each run, so no book or score of an earlier one is taken for the result.
  const outDir = join(folder, options.firstPageOnly ? 'first-page' : 'all-pages');
  await mkdir(outDir, { recursive: true });
  const sheets = options.firstPageOnly ? ['-sheets', '1'] : [];

  let output: string;
  try {
    output = await run(folder, ['-transcribe', '-export', ...sheets, '-output', outDir, '--', inputPath], env);
  } catch (error) {
    if (!(error instanceof AudiverisError) || error.timedOut) throw error;
    output = error.message;
    if (parseInvalidAudiverisSheets(output).length === 0) throw error;
    const book = join(outDir, `${basename(inputPath, extname(inputPath))}.omr`);
    try {
      await run(folder, ['-export', '-output', outDir, '--', book], env);
    } catch {
      throw error;
    }
  }

  const exported = (await readdir(outDir)).filter((name) => name.toLowerCase().endsWith('.mxl')).sort();
  if (exported.length === 0) throw new AudiverisError(output);
  const { xml } = await extractXmlFromMxl(await readFile(join(outDir, exported[0])));
  return {
    xml,
    skippedSheets: parseInvalidAudiverisSheets(output),
    textsSkipped: /No installed OCR languages/i.test(output),
  };
}
