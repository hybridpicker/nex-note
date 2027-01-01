import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { runCommandLine } from './command-line';
import { createNexNote } from './nex-note';
import { INSTRUCTIONS, TOOLS } from './tools';

/** Set by `scripts/build-claude-extension.mjs`. */
declare const EXTENSION_VERSION: string;

const nexNote = createNexNote();

/** Without words behind it this file is an MCP server, which is how Claude, Codex, Gemini CLI, Kimi CLI and others start it. */
async function serveMcp() {
  const server = new McpServer({ name: 'nex-note', title: 'Nex Note', version: EXTENSION_VERSION }, { instructions: INSTRUCTIONS });
  for (const { name, about, run } of TOOLS) {
    server.registerTool(name, { ...about, inputSchema: about.inputSchema ?? {} }, async (input: Record<string, unknown>) => {
      try {
        const result = await run(nexNote, input);
        const { image, ...rest } = (result && typeof result === 'object' ? result : {}) as { image?: { data: string; mimeType: string } };
        if (image) return { content: [{ type: 'image' as const, ...image }, { type: 'text' as const, text: JSON.stringify(rest) }] };
        return { content: [{ type: 'text' as const, text: typeof result === 'string' ? result : JSON.stringify(result) }] };
      } catch (error) {
        return { isError: true, content: [{ type: 'text' as const, text: error instanceof Error ? error.message : 'The call failed.' }] };
      }
    });
  }
  await server.connect(new StdioServerTransport());
}

const words = process.argv.slice(2);
if (words.length === 0) await serveMcp();
else process.exitCode = await runCommandLine(words, nexNote);
