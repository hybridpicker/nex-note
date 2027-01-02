// Asks the page before a window closes. The page writes what is not stored yet and asks the user only
// if that fails. Quitting is a close like any other: it goes on once the page agrees and stops if not.
// An update asks first and restarts afterwards (`mayRestart`): its installer must not start before.

const CHANNEL = 'nex-note:close-request';
// How long the close that a restart leads to needs no second question.
const RESTART_PASS_MS = 30 * 1000;

function createCloseGuard({ app, dialog, ipcMain, text, seenTimeoutMs = 8000 }) {
  let quitting = false;
  let sequence = 0;
  let open = null;
  const ready = new WeakSet();
  const passes = new WeakSet();

  app.on('before-quit', () => { quitting = true; });

  ipcMain.on('nex-note:close-guard-ready', (event) => { ready.add(event.sender); });
  ipcMain.on('nex-note:close-seen', (event, id) => {
    if (open?.id === id && open.contents === event.sender) clearTimeout(open.timer);
  });
  ipcMain.on('nex-note:close-answer', (event, answer) => {
    if (!open || open.id !== answer?.id || open.contents !== event.sender) return;
    finish(answer.close === true);
  });

  function finish(close) {
    const { window, contents, timer, answer } = open;
    clearTimeout(timer);
    open = null;
    if (answer) {
      quitting = false;
      if (close) {
        passes.add(contents);
        setTimeout(() => passes.delete(contents), RESTART_PASS_MS).unref?.();
      }
      answer(close);
      return;
    }
    const resumeQuit = quitting;
    if (!close) {
      quitting = false;
      return;
    }
    if (!window.isDestroyed()) window.destroy();
    if (resumeQuit) app.quit();
  }

  function waitForPage() {
    const request = open;
    request.timer = setTimeout(async () => {
      if (request.window.isDestroyed()) return;
      const { response } = await dialog.showMessageBox(request.window, {
        type: 'warning',
        message: text('busy'),
        detail: text('busyDetail'),
        buttons: [text('wait'), text('closeAnyway')],
        defaultId: 0,
        cancelId: 0,
      });
      if (open !== request) return;
      if (response === 1) finish(true);
      else waitForPage();
    }, seenTimeoutMs);
  }

  const canAnswer = (contents) => ready.has(contents) && !contents.isDestroyed() && !contents.isCrashed();

  function ask(window, answer = null) {
    const contents = window.webContents;
    sequence += 1;
    open = { id: sequence, window, contents, timer: null, answer };
    waitForPage();
    contents.send(CHANNEL, sequence);
  }

  return {
    /** Asks the page as for a close, but leaves the window open: true when the app may restart now. */
    async mayRestart(window) {
      if (open) return false;
      if (!canAnswer(window.webContents)) return true;
      return new Promise((resolve) => { ask(window, resolve); });
    },
    attach(window) {
      const contents = window.webContents;
      window.on('close', (event) => {
        if (!canAnswer(contents) || passes.has(contents)) return;
        event.preventDefault();
        if (open) return;
        ask(window);
      });
      // A page that is loaded again has to register again before it can answer.
      contents.on('did-start-navigation', (details) => {
        if (details?.isMainFrame && !details.isSameDocument) ready.delete(contents);
      });
    },
  };
}

module.exports = { createCloseGuard };
