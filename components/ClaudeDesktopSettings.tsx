'use client';

import { useEffect, useState } from 'react';
import { useI18n } from '@/lib/i18n';
import { AGENT_CLIENTS, CLIENT_NAMES, setupText, type AgentClient } from '@/integrations/claude-desktop/setup';
import { shortcutLabel } from '@/lib/shortcut-hints';
import { ASK_CLAUDE_SHORTCUT } from '@/src/nex-note/agent/ask-claude';

interface AgentAccess { ok: boolean; on: boolean; launcher?: string }

declare global {
  interface Window {
    /** Only in the desktop app: `electron/agent-connection.cjs`. */
    nexNoteAgentAccess?: { get: () => Promise<AgentAccess>; set: (on: boolean) => Promise<AgentAccess>; ask: (text: string) => Promise<{ ok: boolean }> };
  }
}

/** What a program needs to start the agent server of this app, ready to copy. */
function ConnectAgent({ launcher }: { launcher: string }) {
  const { t } = useI18n();
  const [client, setClient] = useState<AgentClient>('codex');
  const [copied, setCopied] = useState(false);
  const { where, text } = setupText(client, [launcher]);
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setCopied(true); } catch { setCopied(false); }
  };
  return (
    <div className="mt-4" data-testid="connect-agent">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="text-sm text-nex-ink" htmlFor="setting-agent-client">{t('settings.agents.connect')}</label>
        <select id="setting-agent-client" className="min-h-9 rounded border border-nex-border bg-white px-2 text-sm text-nex-ink" value={client} onChange={(event) => { setClient(event.target.value as AgentClient); setCopied(false); }}>
          {AGENT_CLIENTS.map((name) => <option key={name} value={name}>{CLIENT_NAMES[name] ?? t(name === 'model' ? 'settings.agents.model' : 'settings.agents.other')}</option>)}
        </select>
      </div>
      <p className="mt-2 text-xs text-slate-600">{where ? t('settings.agents.inFile', { file: where }) : t('settings.agents.inTerminal')}</p>
      <pre className="mt-1 max-h-48 select-text overflow-auto whitespace-pre-wrap break-all rounded border border-nex-border p-2 text-xs text-nex-ink" data-testid="connect-agent-text">{text}</pre>
      <button type="button" className="mt-2 min-h-9 rounded border border-nex-border px-3 text-sm text-nex-ink" onClick={() => void copy()}>{t(copied ? 'settings.agents.copied' : 'settings.agents.copy')}</button>
    </div>
  );
}

/** Whether AI agents (Claude Desktop, Codex, Gemini CLI, a local model …) may read and edit the open scores. Shown only where the app can offer it. */
export default function ClaudeDesktopSettings({ onChange }: { onChange: () => void }) {
  const { t } = useI18n();
  const [access, setAccess] = useState<AgentAccess | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void window.nexNoteAgentAccess?.get().then((now) => { if (!cancelled) setAccess(now); });
    return () => { cancelled = true; };
  }, []);

  if (!access?.ok) return null;

  const toggle = async () => {
    const wanted = !access.on;
    const now = await window.nexNoteAgentAccess!.set(wanted);
    setFailed(now.on !== wanted);
    setAccess({ ...now, ok: true });
    onChange();
  };

  return (
    <section className="mb-7" data-testid="claude-desktop-settings">
      <h3 className="mb-2 border-b border-nex-border pb-3 text-base font-semibold text-nex-ink">{t('settings.agents')}</h3>
      {/* Not a SettingsRow: that one keeps so much room for its control that this label pushes the switch into a second line. */}
      <div className="flex min-h-12 items-center justify-between gap-6 py-1.5">
        <label className="text-sm text-nex-ink" htmlFor="setting-claude-desktop">{t('settings.claudeDesktop')}</label>
        <input id="setting-claude-desktop" type="checkbox" role="switch" className="nex-switch shrink-0" aria-describedby="setting-claude-desktop-note" checked={access.on} onChange={() => void toggle()} />
      </div>
      <p id="setting-claude-desktop-note" className="max-w-prose text-xs text-slate-600">{t('settings.claudeDesktop.note')}</p>
      {access.on && <p className="mt-2 max-w-prose text-xs text-slate-600">{t('settings.claudeDesktop.ask', { key: shortcutLabel(ASK_CLAUDE_SHORTCUT) })}</p>}
      {access.on && access.launcher && <ConnectAgent launcher={access.launcher} />}
      {failed && <p role="alert" className="mt-2 text-sm text-nex-ink">{t('settings.claudeDesktop.failed')}</p>}
    </section>
  );
}
