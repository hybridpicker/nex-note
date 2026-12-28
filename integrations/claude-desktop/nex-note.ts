import { readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const ANSWER_TIMEOUT_MS = 30_000;
const APP_NAMES = ['Nex Note', 'Nex Note Dev'];
const CONNECTION_FILE = 'agent-connection.json';

export const NOT_REACHABLE = 'Nex Note does not answer. Ask the user to open Nex Note, open a score in it, and switch on '
  + '"Claude may read and edit open scores" under Settings > AI assistant. Then try again.';

interface Connection { url: string; secret: string }
interface OpenScore { scoreKey: string; name: string; revision: number }

/** Where the desktop app leaves its address while the user allows an agent (`electron/agent-connection.cjs`). */
export function connectionFiles(env = process.env, platform = process.platform, home = os.homedir()) {
  if (env.NEX_NOTE_AGENT_FILE) return [env.NEX_NOTE_AGENT_FILE];
  const folder = platform === 'darwin' ? path.join(home, 'Library', 'Application Support')
    : platform === 'win32' ? env.APPDATA || path.join(home, 'AppData', 'Roaming')
      : env.XDG_CONFIG_HOME || path.join(home, '.config');
  return APP_NAMES.map((name) => path.join(folder, name, CONNECTION_FILE));
}

/** The secret goes to this computer and nowhere else, whatever the file says. */
async function readConnection(file: string): Promise<Connection | null> {
  try {
    const { url, secret } = JSON.parse(await readFile(file, 'utf8')) as Partial<Connection>;
    if (typeof url !== 'string' || typeof secret !== 'string' || !secret) return null;
    const address = new URL(url);
    return address.protocol === 'http:' && address.hostname === '127.0.0.1' ? { url: address.origin, secret } : null;
  } catch {
    return null;
  }
}

/** Talks to the running desktop app, or to both when the released and the development version are open. */
export function createNexNote(files = connectionFiles(), send: typeof fetch = fetch) {
  /** Which app has a score. The file is read for each call, since every start of the app writes another secret. */
  const home = new Map<string, string>();

  async function call(file: string, tool: string, scoreKey: string | undefined, args: Record<string, unknown>) {
    const connection = await readConnection(file);
    if (!connection) return null;
    let response: Response;
    try {
      response = await send(`${connection.url}/api/local-agent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${connection.secret}` },
        body: JSON.stringify({ tool, scoreKey, arguments: args }),
        redirect: 'error',
        signal: AbortSignal.timeout(ANSWER_TIMEOUT_MS),
      });
    } catch (error) {
      // An edit that got no answer may have been made all the same.
      if (error instanceof Error && error.name === 'TimeoutError') throw new Error('Nex Note took too long to answer. Read the score again before you repeat a change.');
      return null;
    }
    const answer = await response.json().catch(() => null) as { result?: Record<string, unknown>; error?: string; code?: string } | null;
    if (response.ok && answer?.result) return answer.result;
    // Another program at this address, or an app that was just closed.
    if (!answer?.code) return null;
    throw new Error(`${answer.error ?? 'Nex Note refused the call.'} (${answer.code})`);
  }

  async function openScores() {
    const answers = await Promise.all(files.map(async (file) => ({ file, result: await call(file, 'list_open_scores', undefined, {}) })));
    if (answers.every((answer) => !answer.result)) throw new Error(NOT_REACHABLE);
    home.clear();
    return answers.flatMap(({ file, result }) => ((result?.scores ?? []) as OpenScore[]).map((score) => {
      home.set(score.scoreKey, file);
      return score;
    }));
  }

  return {
    openScores,
    async describeCommands() {
      for (const file of files) {
        const result = await call(file, 'describe_score_commands', undefined, {});
        if (result) return result;
      }
      throw new Error(NOT_REACHABLE);
    },
    async withScore(tool: string, scoreKey: string, args: Record<string, unknown> = {}) {
      if (!home.has(scoreKey)) await openScores();
      const file = home.get(scoreKey);
      if (!file) throw new Error('No open window has this score. Call list_open_scores for the scores that are open now.');
      const result = await call(file, tool, scoreKey, args);
      if (!result) throw new Error(NOT_REACHABLE);
      // A score that was never saved gets another key with each change.
      if (typeof result.scoreKey === 'string') home.set(result.scoreKey, file);
      return result;
    },
  };
}
