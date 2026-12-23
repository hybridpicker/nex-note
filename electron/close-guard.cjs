// Asks the page before a window closes. The page writes what is not stored yet and asks the user only
// if that fails. Quitting is a close like any other: it goes on once the page agrees and stops if not.

const CHANNEL = 'nex-note:close-request';

function createCloseGuard({ app, dialog, ipcMain, seenTimeoutMs = 8000 }) {
  let quitting = false;
  let sequence = 0;
  let open = null;
  const ready = new WeakSet();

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
    const { window, timer } = open;
    clearTimeout(timer);
    open = null;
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
        message: 'Nex Note is still working',
        detail: 'Your last changes may not be stored yet.',
        buttons: ['Wait', 'Close Anyway'],
        defaultId: 0,
        cancelId: 0,
      });
      if (open !== request) return;
      if (response === 1) finish(true);
      else waitForPage();
    }, seenTimeoutMs);
  }

  return {
    attach(window) {
      const contents = window.webContents;
      window.on('close', (event) => {
        if (!ready.has(contents) || contents.isDestroyed() || contents.isCrashed()) return;
        event.preventDefault();
        if (open) return;
        sequence += 1;
        open = { id: sequence, window, contents, timer: null };
        waitForPage();
        contents.send(CHANNEL, sequence);
      });
      // A page that is loaded again has to register again before it can answer.
      contents.on('did-start-navigation', (details) => {
        if (details?.isMainFrame && !details.isSameDocument) ready.delete(contents);
      });
    },
  };
}

module.exports = { createCloseGuard };
