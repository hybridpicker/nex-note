'use strict';

// From the score to a new chat in Claude Desktop, with the first words written. The user reads them, goes on and
// sends them; nothing is sent from here. The link is documented: https://support.claude.com/en/articles/14729294
//
// IPC (via ipcMain.handle, renderer side in electron/preload.cjs as window.nexNoteAgentAccess.ask):
//   nex-note:agent-access:ask  { text }  -> { ok }

const { isLocalAppSender } = require('./secure-keys.cjs');

const ASK_CHANNEL = 'nex-note:agent-access:ask';
const MAX_TEXT = 300;

/** Only while AI agents may work in the app: without the switch it could not answer a question about the score. */
function createAskClaude({ isAllowed, hasClaude, openExternal }) {
  return async (text) => {
    if (typeof text !== 'string' || text.length > MAX_TEXT || !(await isAllowed()) || !hasClaude()) return { ok: false };
    try {
      await openExternal(`claude://claude.ai/new?q=${encodeURIComponent(text)}`);
      return { ok: true };
    } catch {
      return { ok: false };
    }
  };
}

function registerAskClaudeIpc(ipcMain, askClaude, isTrustedSender = isLocalAppSender) {
  ipcMain.handle(ASK_CHANNEL, (event, payload) => (isTrustedSender(event) ? askClaude(payload?.text) : { ok: false }));
}

module.exports = { ASK_CHANNEL, createAskClaude, registerAskClaudeIpc };
