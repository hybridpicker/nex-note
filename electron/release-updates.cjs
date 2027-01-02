// Update Check for Releases (GLOSSARY.md): only in the Release channel, only after the user agreed,
// and nothing is downloaded or installed without a click. The Developer App never runs this; it
// rebuilds itself from `devel` instead (see main.cjs).
//
// A newer version is a state, not a dialog: the window shows it until the user acts
// (components/UpdateNotice.tsx). Only a check that the user asked for answers with a dialog, when
// there is nothing new or it failed.
//
// IPC (renderer side in electron/preload.cjs as window.nexNoteReleaseUpdate):
//   nex-note:release-update:get            -> state
//   nex-note:release-update:act  action    -> { ok }   action: download | restart | check
//   nex-note:release-update:state          <- state, after every change
//
// Sources: GitHub Releases of hybridpicker/nex-note (latest-mac.yml / latest-linux.yml written by
// electron-builder). Nothing but the standard HTTP request (IP address, user agent) reaches GitHub;
// there is no telemetry.

const fs = require('node:fs/promises');
const path = require('node:path');
const { normalizeLanguage } = require('./app-texts.cjs');
const { isLocalAppSender } = require('./secure-keys.cjs');

const PREFERENCES_FILE = 'update-preferences.json';
const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;
const FIRST_CHECK_DELAY_MS = 15 * 1000;
// Timers sleep with a laptop: when it wakes or the window gets the focus, an older check is repeated.
const STALE_CHECK_MS = 60 * 60 * 1000;
// After waking, the network often comes back later than the window.
const RETRY_FAILED_CHECK_MS = 5 * 60 * 1000;
const CHECK_TIMEOUT_MS = 60 * 1000;
// What a package manager's installation asks: the same public file that the AppImage reads.
const PACKAGE_FEED_URL = 'https://github.com/hybridpicker/nex-note/releases/latest/download/latest-linux.yml';
const CHANNELS = Object.freeze({
  get: 'nex-note:release-update:get',
  act: 'nex-note:release-update:act',
  state: 'nex-note:release-update:state',
});
const ACTIONS = Object.freeze(['download', 'restart', 'check']);

const STRINGS = {
  en: {
    menuCheck: 'Check for Updates…', menuAutomatic: 'Check for Updates Automatically',
    consentTitle: 'Check for updates automatically?',
    consentDetail:
      'Nex Note can look for new versions on GitHub when it starts and while it runs. Only the usual request data (IP address, app version) reaches GitHub. No usage data is sent. You can change this later in the Nex Note menu.',
    consentYes: 'Check automatically',
    consentNo: 'Not now',
    upToDateTitle: 'Nex Note is up to date',
    upToDateDetail: (current) => `Version ${current} is the newest Release.`,
    errorTitle: 'Update check failed',
    errorDetail: 'Nex Note could not reach the update server. Try again later.',
    ok: 'OK',
  },
  de: {
    menuCheck: 'Nach Updates suchen…', menuAutomatic: 'Automatisch nach Updates suchen',
    consentTitle: 'Automatisch nach Updates suchen?',
    consentDetail:
      'Nex Note kann beim Start und im laufenden Betrieb auf GitHub nach neuen Versionen suchen. Dabei erreichen GitHub nur die üblichen Anfragedaten (IP-Adresse, App-Version). Es werden keine Nutzungsdaten gesendet. Du kannst das später im Nex-Note-Menü ändern.',
    consentYes: 'Automatisch suchen',
    consentNo: 'Jetzt nicht',
    upToDateTitle: 'Nex Note ist aktuell',
    upToDateDetail: (current) => `Version ${current} ist das neueste Release.`,
    errorTitle: 'Update-Prüfung fehlgeschlagen',
    errorDetail: 'Nex Note konnte den Update-Server nicht erreichen. Versuche es später noch einmal.',
    ok: 'OK',
  },
  fr: {
    menuCheck: 'Rechercher les mises à jour…', menuAutomatic: 'Rechercher automatiquement les mises à jour',
    consentTitle: 'Rechercher automatiquement les mises à jour ?',
    consentDetail:
      'Nex Note peut rechercher de nouvelles versions sur GitHub au démarrage et pendant son utilisation. GitHub ne reçoit que les données habituelles d’une requête (adresse IP, version de l’app). Aucune donnée d’utilisation n’est envoyée. Vous pourrez modifier ce choix dans le menu Nex Note.',
    consentYes: 'Rechercher automatiquement',
    consentNo: 'Pas maintenant',
    upToDateTitle: 'Nex Note est à jour',
    upToDateDetail: (current) => `La version ${current} est la plus récente.`,
    errorTitle: 'La recherche de mises à jour a échoué',
    errorDetail: 'Nex Note n’a pas pu joindre le serveur de mises à jour. Réessayez plus tard.',
    ok: 'OK',
  },
  es: {
    menuCheck: 'Buscar actualizaciones…', menuAutomatic: 'Buscar actualizaciones automáticamente',
    consentTitle: '¿Buscar actualizaciones automáticamente?',
    consentDetail:
      'Nex Note puede buscar versiones nuevas en GitHub al iniciarse y mientras está abierto. GitHub solo recibe los datos habituales de una petición (dirección IP, versión de la app). No se envían datos de uso. Puedes cambiarlo más tarde en el menú de Nex Note.',
    consentYes: 'Buscar automáticamente',
    consentNo: 'Ahora no',
    upToDateTitle: 'Nex Note está actualizado',
    upToDateDetail: (current) => `La versión ${current} es la más reciente.`,
    errorTitle: 'No se pudieron buscar actualizaciones',
    errorDetail: 'Nex Note no pudo conectar con el servidor de actualizaciones. Inténtalo más tarde.',
    ok: 'OK',
  },
  zh: {
    menuCheck: '检查更新…', menuAutomatic: '自动检查更新',
    consentTitle: '自动检查更新？',
    consentDetail:
      'Nex Note 可以在启动时和运行期间到 GitHub 查找新版本。GitHub 只会收到通常的请求数据（IP 地址、应用版本），不会发送任何使用数据。您以后可以在 Nex Note 菜单中更改。',
    consentYes: '自动检查',
    consentNo: '暂不',
    upToDateTitle: 'Nex Note 已是最新版本',
    upToDateDetail: (current) => `版本 ${current} 是最新的正式版本。`,
    errorTitle: '检查更新失败',
    errorDetail: 'Nex Note 无法连接更新服务器。请稍后再试。',
    ok: '好',
  },
};

function stringsForLocale(locale) {
  return STRINGS[normalizeLanguage(locale) ?? 'en'];
}

// Where in-app updates are possible at all. macOS Releases update through Squirrel (signed app);
// on Linux only the AppImage can replace itself. The Omarchy Package (AUR) is updated by pacman.
// The Windows test version has no update feed yet, so its menu offers no check.
function resolveUpdateSupport({ platform, env }) {
  if (platform === 'darwin') return 'in-app';
  if (platform === 'linux') return env.APPIMAGE ? 'in-app' : 'package-manager';
  return 'unsupported';
}

function normalizePreferences(raw) {
  const automatic = raw && typeof raw.automaticChecks === 'boolean' ? raw.automaticChecks : null;
  return { automaticChecks: automatic };
}

async function readPreferences(userDataPath, fileSystem = fs) {
  try {
    return normalizePreferences(JSON.parse(await fileSystem.readFile(path.join(userDataPath, PREFERENCES_FILE), 'utf8')));
  } catch {
    return normalizePreferences(null);
  }
}

async function writePreferences(userDataPath, preferences, fileSystem = fs) {
  await fileSystem.mkdir(userDataPath, { recursive: true });
  await fileSystem.writeFile(
    path.join(userDataPath, PREFERENCES_FILE),
    `${JSON.stringify(normalizePreferences(preferences), null, 2)}\n`,
  );
}

const VERSION_PATTERN = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/;

function comparePrerelease(a, b) {
  if (a === b) return 0;
  if (a === undefined) return 1;
  if (b === undefined) return -1;
  const left = a.split('.');
  const right = b.split('.');
  for (let i = 0; i < Math.max(left.length, right.length); i += 1) {
    if (left[i] === right[i]) continue;
    if (left[i] === undefined) return -1;
    if (right[i] === undefined) return 1;
    const numeric = [left[i], right[i]].map((part) => /^\d+$/.test(part));
    if (numeric[0] && numeric[1]) return Math.sign(Number(left[i]) - Number(right[i]));
    if (numeric[0] !== numeric[1]) return numeric[0] ? -1 : 1;
    return left[i] < right[i] ? -1 : 1;
  }
  return 0;
}

/** Semver order. Anything that is not a version is never newer. */
function isNewerVersion(candidate, current) {
  const a = VERSION_PATTERN.exec(String(candidate));
  const b = VERSION_PATTERN.exec(String(current));
  if (!a || !b) return false;
  for (const part of [1, 2, 3]) {
    if (a[part] !== b[part]) return Number(a[part]) > Number(b[part]);
  }
  return comparePrerelease(a[4], b[4]) > 0;
}

function versionInFeed(text) {
  const version = /^version:\s*['"]?([^\s'"]+)/m.exec(String(text))?.[1];
  if (!version || !VERSION_PATTERN.test(version)) throw new Error('The release feed names no version');
  return version;
}

async function fetchPackageFeed() {
  const response = await fetch(PACKAGE_FEED_URL, { signal: AbortSignal.timeout(CHECK_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`The release feed answered ${response.status}`);
  return response.text();
}

function withTimeout(promise, milliseconds) {
  let timer;
  const timeout = new Promise((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error('The Update Check took too long')), milliseconds);
    timer.unref?.();
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * `showWindow` opens a window when the user asks for a check and all are closed. `confirmRestart` asks
 * the page about unsaved work and answers whether the app may restart now.
 */
function createReleaseUpdateController({
  app, dialog, getWindow, loadUpdater,
  fetchFeed = fetchPackageFeed,
  showWindow = async () => {},
  confirmRestart = async () => true,
  getLanguage = () => app.getLocale(),
  platform = process.platform,
  env = process.env,
}) {
  const strings = () => stringsForLocale(getLanguage());
  const support = resolveUpdateSupport({ platform, env });
  let updater = null;
  let preferences = normalizePreferences(null);
  let firstCheck = null;
  let interval = null;
  let checking = false;
  let manualCheck = false;
  let restarting = false;
  let lastCheck = null;
  let onPreferencesChanged = () => {};
  let onStateChanged = () => {};
  let state = {
    status: 'none',
    version: null,
    currentVersion: app.getVersion(),
    percent: 0,
    mode: support === 'package-manager' ? 'package-manager' : 'in-app',
    // The notice forgets "Later" when the app has started again or the user asks for a check.
    run: Date.now(),
    attention: 0,
  };

  function setState(change) {
    state = { ...state, ...change };
    onStateChanged({ ...state });
  }

  function showMessage(options) {
    const window = getWindow();
    return window && !window.isDestroyed()
      ? dialog.showMessageBox(window, options)
      : dialog.showMessageBox(options);
  }

  function ensureUpdater() {
    if (updater) return updater;
    const { autoUpdater } = loadUpdater();
    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = false;
    autoUpdater.allowPrerelease = false;
    autoUpdater.logger = null;
    autoUpdater.on('download-progress', (progress) => {
      const percent = Math.max(0, Math.min(100, Math.floor(Number(progress?.percent) || 0)));
      if (state.status === 'downloading' && percent !== state.percent) setState({ percent });
    });
    // Checks and downloads report through their promises. This is for what fails after the download,
    // such as the handover to Squirrel or the installation itself.
    autoUpdater.on('error', () => {
      restarting = false;
      if (state.status === 'ready') setState({ status: 'error' });
    });
    updater = autoUpdater;
    return updater;
  }

  async function findNewest() {
    if (support === 'package-manager') return versionInFeed(await fetchFeed());
    const result = await ensureUpdater().checkForUpdates();
    if (!result) throw new Error('The updater is not active');
    return result.isUpdateAvailable === false ? null : result.updateInfo.version;
  }

  const underWay = () => state.status === 'downloading' || state.status === 'ready';

  /** The user asked: the notice appears again, in a window of its own if all are closed. */
  async function reveal() {
    setState({ attention: state.attention + 1 });
    await showWindow();
  }

  async function check({ manual }) {
    if (support === 'unsupported') return;
    if (underWay()) {
      if (manual) await reveal();
      return;
    }
    // A check that is running already answers a user who asks meanwhile.
    if (manual) manualCheck = true;
    if (checking) return;
    checking = true;
    let version = null;
    let failed = false;
    try {
      version = await withTimeout(findNewest(), CHECK_TIMEOUT_MS);
    } catch {
      failed = true;
    }
    checking = false;
    lastCheck = { at: Date.now(), failed };
    const asked = manualCheck;
    manualCheck = false;

    const text = strings();
    if (underWay()) {
      if (asked) await reveal();
    } else if (failed) {
      if (asked) await showMessage({ type: 'warning', message: text.errorTitle, detail: text.errorDetail, buttons: [text.ok] });
    } else if (isNewerVersion(version, app.getVersion())) {
      // A failed download stays visible with its retry until the user acts or a newer version is there.
      if (asked || state.status !== 'error' || version !== state.version) setState({ status: 'available', version, percent: 0 });
      if (asked) await reveal();
    } else {
      if (state.status !== 'none') setState({ status: 'none', version: null });
      if (asked) await showMessage({ type: 'info', message: text.upToDateTitle, detail: text.upToDateDetail(app.getVersion()), buttons: [text.ok] });
    }
  }

  async function download() {
    if (support !== 'in-app' || !['available', 'error'].includes(state.status)) return false;
    setState({ status: 'downloading', percent: 0 });
    try {
      const ready = ensureUpdater();
      // Has to be set before the download: that is when the updater prepares the installation on quit.
      ready.autoInstallOnAppQuit = true;
      await ready.downloadUpdate();
      setState({ status: 'ready', percent: 100 });
      return true;
    } catch {
      setState({ status: 'error' });
      return false;
    }
  }

  async function restart() {
    if (state.status !== 'ready' || restarting) return false;
    restarting = true;
    try {
      if (!(await confirmRestart())) {
        restarting = false;
        return false;
      }
      if (state.status !== 'ready') return false;
      // Stays `restarting`: a second quitAndInstall while the first waits would install twice.
      updater.quitAndInstall();
      return state.status === 'ready';
    } catch {
      restarting = false;
      setState({ status: 'error' });
      return false;
    }
  }

  const automatic = () => preferences.automaticChecks === true && support !== 'unsupported';

  function checkAutomatically() {
    if (automatic()) void check({ manual: false });
  }

  function schedule() {
    clearTimeout(firstCheck);
    clearInterval(interval);
    firstCheck = null;
    interval = null;
    if (!automatic()) return;
    firstCheck = setTimeout(checkAutomatically, FIRST_CHECK_DELAY_MS);
    firstCheck.unref?.();
    interval = setInterval(checkAutomatically, CHECK_INTERVAL_MS);
    interval.unref?.();
  }

  async function askForConsent() {
    const text = strings();
    const { response } = await showMessage({
      type: 'question',
      message: text.consentTitle,
      detail: text.consentDetail,
      buttons: [text.consentYes, text.consentNo],
      defaultId: 0,
      cancelId: 1,
    });
    await setAutomaticChecks(response === 0);
  }

  async function setAutomaticChecks(enabled) {
    preferences = { automaticChecks: Boolean(enabled) };
    await writePreferences(app.getPath('userData'), preferences);
    schedule();
    onPreferencesChanged(preferences);
  }

  return {
    support,
    get automaticChecks() {
      return preferences.automaticChecks === true;
    },
    get state() {
      return { ...state };
    },
    onPreferencesChanged(listener) {
      onPreferencesChanged = listener;
    },
    onStateChanged(listener) {
      onStateChanged = listener;
    },
    async start() {
      if (support === 'unsupported') return;
      preferences = await readPreferences(app.getPath('userData'));
      onPreferencesChanged(preferences);
      if (preferences.automaticChecks === null) await askForConsent();
      else schedule();
    },
    checkNow: () => check({ manual: true }),
    /** After the computer woke up or the window got the focus. */
    checkIfStale() {
      if (!lastCheck) return;
      const age = Date.now() - lastCheck.at;
      if (age >= (lastCheck.failed ? RETRY_FAILED_CHECK_MS : STALE_CHECK_MS)) checkAutomatically();
    },
    download,
    restart,
    setAutomaticChecks,
    menuLabels() {
      const text = strings();
      return { check: text.menuCheck, automatic: text.menuAutomatic };
    },
  };
}

/** `getController` answers null in the Developer App: then there is nothing to show and nothing to do. */
function registerReleaseUpdateIpc(ipcMain, getController, isTrustedSender = isLocalAppSender) {
  ipcMain.handle(CHANNELS.get, (event) => (isTrustedSender(event) ? getController()?.state ?? null : null));
  ipcMain.handle(CHANNELS.act, async (event, action) => {
    const controller = getController();
    if (!isTrustedSender(event) || !controller || !ACTIONS.includes(action)) return { ok: false };
    if (action === 'restart') return { ok: await controller.restart() };
    // Both go on for a while and report through the state.
    void (action === 'download' ? controller.download() : controller.checkNow());
    return { ok: true };
  });
}

module.exports = {
  CHANNELS,
  CHECK_INTERVAL_MS,
  PREFERENCES_FILE,
  createReleaseUpdateController,
  isNewerVersion,
  normalizePreferences,
  readPreferences,
  registerReleaseUpdateIpc,
  resolveUpdateSupport,
  stringsForLocale,
  writePreferences,
};
