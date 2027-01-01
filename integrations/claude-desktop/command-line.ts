import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';
import { askModel } from './ask-model';
import type { createNexNote } from './nex-note';
import { INSTRUCTIONS, TOOLS } from './tools';

const HELP = `Nex Note for AI agents. Nex Note must be running, with AI agents allowed under Settings > AI assistant.

  (no words)                     MCP server over stdin and stdout
  setup [client]                 how to connect codex, gemini, kimi, claude, opencode or another MCP client
  guide                          how to work with a score; read it first
  tools [name]                   the tools with their input, as JSON (OpenAI function format)
  call <tool> ['<json>' | -]     runs one tool and prints its answer; "-" reads the JSON from standard input
  ask --model <name> [--url <base URL>] "<wish>"
                                 lets a model of any OpenAI-compatible service work with the tools.
                                 Without --url: Ollama on this computer. The key comes from NEX_NOTE_MODEL_KEY.
                                 What the model reads of the score goes to that service.
                                 --look gives it pictures of the pages; --quiet prints only its last words.
`;

/** The tools as chat/completions wants them. */
export const functionTools = () => TOOLS.map(({ name, about }) => {
  const { $schema: _schema, ...parameters } = zodToJsonSchema(z.object(about.inputSchema ?? {}), { strictUnions: true }) as Record<string, unknown>;
  return { type: 'function' as const, function: { name, description: about.description, parameters } };
});

/** Checks the input as the MCP server does, so that every way in says the same. */
export async function callTool(nexNote: ReturnType<typeof createNexNote>, name: string, input: unknown) {
  const tool = TOOLS.find((entry) => entry.name === name);
  if (!tool) throw new Error(`There is no tool "${name}". There are: ${TOOLS.map((entry) => entry.name).join(', ')}.`);
  const read = z.object(tool.about.inputSchema ?? {}).safeParse(input ?? {});
  if (!read.success) throw new Error(`${name}: ${read.error.issues.map((issue) => `${issue.path.join('.') || 'input'}: ${issue.message}`).join('; ')}`);
  return tool.run(nexNote, read.data);
}

function setup(client: string | undefined) {
  const file = process.argv[1]!;
  const command = `nex-note -- node ${JSON.stringify(file)}`;
  const ways: Record<string, string> = {
    codex: `codex mcp add ${command}\n\nor in ~/.codex/config.toml (a drawn page or a PDF can take longer than the 60 seconds Codex waits):\n\n[mcp_servers.nex-note]\ncommand = "node"\nargs = [${JSON.stringify(file)}]\ntool_timeout_sec = 120`,
    gemini: `in ~/.gemini/settings.json:\n\n${JSON.stringify({ mcpServers: { 'nex-note': { command: 'node', args: [file] } } }, null, 2)}`,
    kimi: `kimi mcp add --transport stdio ${command}`,
    claude: `Claude Code:\nclaude mcp add ${command}\n\nClaude Desktop: open nex-note.mcpb with a double click.`,
    opencode: `opencode mcp add ${command}\n\nopencode works with DeepSeek, Kimi, Ollama and many other models.`,
    other: `Most clients with MCP take this:\n\n${JSON.stringify({ mcpServers: { 'nex-note': { command: 'node', args: [file] } } }, null, 2)}`,
  };
  if (client && ways[client]) return ways[client];
  return Object.entries(ways).map(([name, text]) => `== ${name}\n${text}`).join('\n\n');
}

export async function runCommandLine(words: string[], nexNote: ReturnType<typeof createNexNote>, print: (text: string) => void = (text) => console.log(text)): Promise<number> {
  const [what, ...rest] = words;
  try {
    if (what === 'setup') print(setup(rest[0]));
    else if (what === 'guide') print(INSTRUCTIONS);
    else if (what === 'tools') print(JSON.stringify(rest[0] ? functionTools().filter((tool) => tool.function.name === rest[0]) : functionTools(), null, 2));
    else if (what === 'call') {
      const text = rest[1] === '-' ? readFileSync(0, 'utf8') : rest[1] ?? '{}';
      let input: unknown;
      try { input = JSON.parse(text); } catch { throw new Error('The input is no JSON. Put it in single quotes, or send it with "-" over standard input.'); }
      const result = await callTool(nexNote, rest[0] ?? '', input);
      print(typeof result === 'string' ? result : JSON.stringify(result, null, 2));
    } else if (what === 'ask') {
      const value = (name: string) => { const at = rest.indexOf(name); return at < 0 ? undefined : rest.splice(at, 2)[1]; };
      const flag = (name: string) => { const at = rest.indexOf(name); if (at >= 0) rest.splice(at, 1); return at >= 0; };
      const model = value('--model');
      const url = value('--url') ?? 'http://localhost:11434/v1';
      const look = flag('--look');
      const quiet = flag('--quiet');
      if (!model || rest.length !== 1) throw new Error('Write: ask --model <name> [--url <base URL>] "<wish>"');
      print(await askModel({
        url, model, wish: rest[0]!, key: process.env.NEX_NOTE_MODEL_KEY, look,
        tools: functionTools(), instructions: INSTRUCTIONS, call: (name, input) => callTool(nexNote, name, input),
        onStep: quiet ? undefined : (step) => console.error(step),
      }));
    } else {
      print(HELP);
      return what === 'help' || what === '--help' ? 0 : 1;
    }
    return 0;
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return 1;
  }
}
