import { readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

/** Longer than the app itself waits for its window, so that its own words arrive. */
const ANSWER_TIMEOUT_MS = 120_000;
const APP_NAMES = ['Nex Note', 'Nex Note Dev'];
const CONNECTION_FILE = 'agent-connection.json';

export const NOT_REACHABLE = 'Nex Note does not answer. Ask the user to open Nex Note and switch on '
  + '"AI agents may work in Nex Note" under Settings > AI assistant. Then try again.';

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
  /** A score that was never saved gets another key with each change: the old key goes on to the new one. */
  const nextKey = new Map<string, string>();
  function currentKey(key: string) {
    let now = key;
    for (let steps = 0; nextKey.has(now) && steps < 1000; steps += 1) now = nextKey.get(now)!;
    return now;
  }
  /** Which app has a score of its library. */
  const libraryHome = new Map<string, string>();
  /** The app that did something last: what needs no score goes there first. */
  let lastFile: string | null = null;
  const inOrder = () => (lastFile ? [lastFile, ...files.filter((file) => file !== lastFile)] : files);
  /** The score an app has open after a call. */
  function keepHome(file: string, result: Record<string, unknown>) {
    lastFile = file;
    if (typeof result.scoreKey === 'string') home.set(result.scoreKey, file);
    return result;
  }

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
    /** What each running app has in its library. */
    async library(args: Record<string, unknown> = {}) {
      const answers = await Promise.all(files.map(async (file) => {
        try {
          return { file, result: await call(file, 'list_library', undefined, args) };
        } catch (error) {
          return { file, result: null, error };
        }
      }));
      const reached = answers.filter((answer) => answer.result);
      if (reached.length === 0) throw answers.find((answer) => answer.error)?.error ?? new Error(NOT_REACHABLE);
      let total = 0;
      const scores = reached.flatMap(({ file, result }) => {
        total += Number(result!.total ?? 0);
        return (result!.scores as Array<{ libraryId: string }>).map((score) => {
          libraryHome.set(score.libraryId, file);
          return score;
        });
      });
      return { total, scores };
    },
    async openFromLibrary(libraryId: string) {
      if (!libraryHome.has(libraryId)) await this.library({ limit: 200 });
      const file = libraryHome.get(libraryId);
      if (!file) throw new Error('The library has no such score. Call list_library for the scores it has.');
      const result = await call(file, 'open_library_score', undefined, { libraryId });
      if (!result) throw new Error(NOT_REACHABLE);
      return keepHome(file, result);
    },
    /** In the app used last, or in the first one that is running. */
    async createScore(args: Record<string, unknown>) {
      for (const file of inOrder()) {
        const result = await call(file, 'create_score', undefined, args);
        if (result) return keepHome(file, result);
      }
      throw new Error(NOT_REACHABLE);
    },
    /** Recordings belong to the computer, so any running app can list them. */
    async recordings() {
      for (const file of inOrder()) {
        const result = await call(file, 'list_recordings', undefined, {});
        if (result) return result;
      }
      throw new Error(NOT_REACHABLE);
    },
    async writeDownRecording(args: Record<string, unknown>) {
      for (const file of inOrder()) {
        const result = await call(file, 'write_down_recording', undefined, args);
        if (result) return keepHome(file, result);
      }
      throw new Error(NOT_REACHABLE);
    },
    /** Without a key the score that is open, as long as there is only one. */
    async withScore(tool: string, scoreKey?: string, args: Record<string, unknown> = {}) {
      let key = scoreKey && home.has(scoreKey) && !nextKey.has(scoreKey) ? scoreKey : null;
      if (!key) {
        const scores = await openScores();
        key = scoreKey && home.has(scoreKey) ? scoreKey : scoreKey && home.has(currentKey(scoreKey)) ? currentKey(scoreKey) : null;
        if (!key && !scoreKey && scores.length === 1) key = scores[0]!.scoreKey;
        if (!key) {
          const open = scores.map((score) => `"${score.scoreKey}" (${score.name})`).join(', ');
          if (scoreKey) throw new Error(`No open window has this score. ${open ? `Open now: ${open}.` : 'No score is open: list_library and open_library_score, or create_score.'}`);
          throw new Error(open ? `Several scores are open. Say which with scoreKey: ${open}.` : 'No score is open. Open one with list_library and open_library_score, or start one with create_score.');
        }
      }
      const file = home.get(key)!;
      const result = await call(file, tool, key, args);
      if (!result) throw new Error(NOT_REACHABLE);
      // A copy is another score, not the same one under a new key.
      if (tool !== 'copy_score' && typeof result.scoreKey === 'string' && result.scoreKey !== key) { nextKey.set(key, result.scoreKey); nextKey.delete(result.scoreKey); }
      return keepHome(file, result);
    },
  };
}
