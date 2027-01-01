/** How each program learns of Nex Note. The command line prints it, and the settings of the app offer it to copy. */

export const AGENT_CLIENTS = ['codex', 'gemini', 'kimi', 'claude', 'claude-desktop', 'opencode', 'other', 'model'] as const;
export type AgentClient = (typeof AGENT_CLIENTS)[number];

/** Product names, the same in every language. The last two have none. */
export const CLIENT_NAMES: Partial<Record<AgentClient, string>> = {
  codex: 'Codex', gemini: 'Gemini CLI', kimi: 'Kimi CLI', claude: 'Claude Code', 'claude-desktop': 'Claude Desktop', opencode: 'opencode',
};

/** `start` is the program and its arguments: the launcher of the app alone, or `node` and the file. */
export function setupText(client: AgentClient, start: readonly string[]): { where?: string; text: string } {
  const [command = '', ...args] = start;
  const line = start.map((word) => (/^[\w./-]+$/.test(word) ? word : `'${word.replaceAll("'", "'\\''")}'`)).join(' ');
  const servers = JSON.stringify({ mcpServers: { 'nex-note': { command, ...(args.length ? { args } : {}) } } }, null, 2);
  switch (client) {
    // A drawn page or a PDF can take longer than the 60 seconds Codex waits.
    case 'codex': return { where: '~/.codex/config.toml', text: `[mcp_servers.nex-note]\ncommand = ${JSON.stringify(command)}\n${args.length ? `args = ${JSON.stringify(args)}\n` : ''}tool_timeout_sec = 120` };
    case 'gemini': return { where: '~/.gemini/settings.json', text: servers };
    case 'kimi': return { text: `kimi mcp add --transport stdio nex-note -- ${line}` };
    case 'claude': return { text: `claude mcp add nex-note -- ${line}` };
    case 'claude-desktop': return { where: 'claude_desktop_config.json', text: servers };
    case 'opencode': return { text: `opencode mcp add nex-note -- ${line}` };
    case 'other': return { where: 'mcp.json', text: servers };
    case 'model': return { text: `${line} ask --model <name> "Write a second voice for the violin in bars 1 to 8"` };
  }
}
