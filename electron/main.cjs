const { app, BrowserWindow, Menu, dialog, ipcMain, powerMonitor, safeStorage, shell, utilityProcess } = require('electron');
const { spawn } = require('node:child_process');
const fs = require('node:fs/promises');
const http = require('node:http');
const net = require('node:net');
const path = require('node:path');
const {
  buildChildProcessEnv,
  decideLocalBuildFreshness,
  acceleratorMatchesInput,
  createSingleFlight,
  isAllowedRendererPermission,
  parseAccelerator,
  pathExists,
  resolveExecutable,
} = require('./launch-helpers.cjs');
const { describeBuildState, getLocalBuildState } = require('./build-state.cjs');
const {
  DEVELOPER_CHANNEL,
  RELEASE_CHANNEL,
  appNameForChannel,
  migrateDeveloperUserData,
  readBuildInfoSync,
  resolveChannel,
} = require('./channel.cjs');
const { CHANNELS: UPDATE_CHANNELS, createReleaseUpdateController, registerReleaseUpdateIpc } = require('./release-updates.cjs');
const { registerSecureKeyIpc } = require('./secure-keys.cjs');
const { writeAgentLauncher } = require('./agent-launcher.cjs');
const { createAgentConnection, createAgentWindowOpener, registerAgentConnectionIpc } = require('./agent-connection.cjs');
const { createAgentFiles, registerAgentFilesIpc } = require('./agent-files.cjs');
const { createAskClaude, registerAskClaudeIpc } = require('./ask-claude.cjs');
const { appPort, waitForFreePort } = require('./app-origin.cjs');
const { createCloseGuard } = require('./close-guard.cjs');
const { createScoreFiles } = require('./score-files.cjs');
const { createSyncFolder, registerSyncFolderIpc } = require('./sync-folder.cjs');
const { createAppTexts } = require('./app-texts.cjs');
const { createLibraryRescue } = require('./library-rescue.cjs');
const {
  DEVELOPER_SYNC_INTERVAL_MS,
  developerRefreshCommand,
  DEVELOPER_START_FETCH_TIMEOUT_MS,
  relaunchArguments,
  syncDeveloperCheckout,
} = require('./developer-sync.cjs');

// A Release is the Public Beta "Nex Note"; everything else is the Developer App "Nex Note Dev".
// The name decides the user-data folder, so both apps can be installed side by side.
const STARTUP_BUILD_INFO = readBuildInfoSync(app.getAppPath());
const APP_CHANNEL = resolveChannel({ isPackaged: app.isPackaged, buildInfo: STARTUP_BUILD_INFO });
const APP_NAME = appNameForChannel(APP_CHANNEL);
const IS_RELEASE = APP_CHANNEL === RELEASE_CHANNEL;

if (APP_CHANNEL === DEVELOPER_CHANNEL && app.isPackaged) {
  try {
    const migration = migrateDeveloperUserData({ appDataPath: app.getPath('appData'), channel: APP_CHANNEL });
    if (migration.migrated) console.log('[electron] Copied the previous Nex Note user data into Nex Note Dev.');
  } catch (error) {
    console.error('[electron] Could not copy the previous user data:', error?.message || error);
  }
}

const IS_LINUX = process.platform === 'linux';
// Omarchy/Hyprland is a tiling Wayland compositor: the window manager owns the
// frame, so use native Wayland and skip Chromium's client-side title bar and
// native menu bar unless NEX_NOTE_LINUX_FRAME=1 asks for them.
const LINUX_USE_FRAME = IS_LINUX && process.env.NEX_NOTE_LINUX_FRAME === '1';

app.setName(APP_NAME);
app.commandLine.appendSwitch('force-renderer-accessibility');
if (IS_LINUX) {
  app.commandLine.appendSwitch('ozone-platform-hint', 'auto');
  app.commandLine.appendSwitch('enable-features', 'WaylandWindowDecorations,UseOzonePlatform');
  app.commandLine.appendSwitch('enable-wayland-ime');
  app.setDesktopName(IS_RELEASE ? 'nex-note.desktop' : 'nex-note-dev.desktop');
}

// Windows groups the window with its Start menu entry by this id (the installer writes the same one).
if (process.platform === 'win32' && app.isPackaged) {
  app.setAppUserModelId(IS_RELEASE ? 'app.nex-note.desktop' : 'app.nex-note.desktop.dev');
}

let releaseUpdates = null;

let mainWindow = null;
let nextProcess = null;
let rendererReady = false;
let applicationMenu = null;
let localRefreshStarted = false;
let packagedServerUrl = null;
let packagedServerRestartTimer = null;
let quitting = false;
const pendingOpenFilePaths = [];
// While Claude works, the window is often covered by the one of Claude. Chromium stops drawing covered windows, and a
// page or a PDF would never be ready.
let agentAllowed = false;
const drawWhileCovered = () => {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.setBackgroundThrottling(!agentAllowed);
};
const agentConnection = createAgentConnection({
  userDataPath: app.getPath('userData'),
  writeLauncher: (connectionFile) => writeAgentLauncher({ userDataPath: app.getPath('userData'), connectionFile }),
  onChange: (on) => {
    agentAllowed = on;
    drawWhileCovered();
    createApplicationMenu();
  },
});
const appTexts = createAppTexts({ userDataPath: app.getPath('userData') });
const menuState = {
  hasScore: false,
  hasCoreDocument: false,
  canUndo: false,
  canRedo: false,
  hasSelection: false,
  activeViewMode: 'continuous-vertical',
  printView: false,
};

const SUPPORTED_OPEN_EXTENSIONS = new Set([
  '.nxn',
  '.pdf',
  '.png',
  '.jpg',
  '.jpeg',
  '.tif',
  '.tiff',
  '.webp',
  '.bmp',
  '.heic',
  '.heif',
  '.mxl',
  '.xml',
  '.musicxml',
  '.abc',
  '.mscz',
  '.mscx',
  '.mid',
  '.midi',
  '.kar',
  '.gp',
  '.gp3',
  '.gp4',
  '.gp5',
  '.gp6',
  '.gpx',
  '.gtp',
  '.ptb',
  '.cap',
  '.capx',
  '.mei',
  '.ove',
  '.scw',
  '.bww',
]);

const MIME_BY_EXTENSION = new Map([
  ['.nxn', 'application/vnd.nex-note.project+json'],
  ['.pdf', 'application/pdf'],
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.tif', 'image/tiff'],
  ['.tiff', 'image/tiff'],
  ['.webp', 'image/webp'],
  ['.bmp', 'image/bmp'],
  ['.heic', 'image/heic'],
  ['.heif', 'image/heif'],
  ['.mxl', 'application/vnd.recordare.musicxml'],
  ['.xml', 'application/xml'],
  ['.musicxml', 'application/vnd.recordare.musicxml+xml'],
  ['.mscz', 'application/vnd.musescore'],
  ['.mid', 'audio/midi'],
  ['.midi', 'audio/midi'],
  ['.kar', 'audio/midi'],
  ['.mscx', 'application/xml'],
  ['.mei', 'application/xml'],
  ['.gp', 'application/octet-stream'],
  ['.gp4', 'application/octet-stream'],
  ['.gp5', 'application/octet-stream'],
  ['.gp6', 'application/octet-stream'],
  ['.gpx', 'application/octet-stream'],
]);

const TEMPLATE_EXTENSIONS = new Set(['.musicxml', '.nxn']);
const TEMPLATE_SAMPLE_EXTENSIONS = new Set(['.wav', '.aif', '.aiff', '.mp3', '.m4a', '.ogg', '.flac']);

function isSupportedOpenPath(filePath) {
  return SUPPORTED_OPEN_EXTENSIONS.has(path.extname(filePath).toLowerCase());
}

function isSupportedImageOpenPath(filePath) {
  return ['.png', '.jpg', '.jpeg', '.tif', '.tiff', '.webp', '.bmp', '.heic', '.heif']
    .includes(path.extname(filePath).toLowerCase());
}

function getUserTemplateDirectories() {
  const appData = app.getPath('appData');
  return [
    path.join(appData, 'Nex Note', 'Templates'),
    path.join(appData, 'nex-note', 'Templates'),
  ];
}

function isSafeTemplatePathSegment(value) {
  return typeof value === 'string'
    && value.length > 0
    && value !== '.'
    && value !== '..'
    && path.basename(value) === value;
}

async function readUserTemplateSample(payload) {
  const sourceLabel = payload?.sourceLabel;
  const directory = payload?.directory;
  const filename = payload?.filename;
  if (!isSafeTemplatePathSegment(sourceLabel)
    || !isSafeTemplatePathSegment(directory)
    || !isSafeTemplatePathSegment(filename)
    || !TEMPLATE_SAMPLE_EXTENSIONS.has(path.extname(filename).toLowerCase())) {
    throw new TypeError('Invalid local template sample path.');
  }

  const templateDirectory = getUserTemplateDirectories().find((candidate) => (
    path.basename(path.dirname(candidate)) === sourceLabel
  ));
  if (!templateDirectory) throw new Error('Local template source is unavailable.');

  const realTemplateDirectory = await fs.realpath(templateDirectory);
  const samplePath = await fs.realpath(path.join(realTemplateDirectory, directory, filename));
  if (!samplePath.startsWith(`${realTemplateDirectory}${path.sep}`)) {
    throw new Error('Local template sample resolved outside the template directory.');
  }
  const data = await fs.readFile(samplePath);
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
}

async function readUserTemplateFolder(directoryPath) {
  let entries = [];
  try {
    entries = await fs.readdir(directoryPath, { withFileTypes: true });
  } catch (error) {
    if (error?.code === 'ENOENT') {
      return {
        sourceLabel: path.basename(path.dirname(directoryPath)),
        files: [],
      };
    }
    throw error;
  }

  const sourceLabel = path.basename(path.dirname(directoryPath));
  const files = [];
  let indexText;

  for (const entry of entries) {
    if (!entry.isFile()) continue;
    if (entry.name === 'template-index.json') {
      indexText = await fs.readFile(path.join(directoryPath, entry.name), 'utf8');
      continue;
    }
    if (!TEMPLATE_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) continue;
    const content = await fs.readFile(path.join(directoryPath, entry.name), 'utf8');
    files.push({
      filename: entry.name,
      sourceLabel,
      content,
    });
  }

  return {
    sourceLabel,
    files,
    indexText,
  };
}

function queueOpenFile(filePath) {
  if (!filePath || !isSupportedOpenPath(filePath)) return;
  const resolved = path.resolve(filePath);
  if (!pendingOpenFilePaths.includes(resolved)) {
    pendingOpenFilePaths.push(resolved);
  }
  if (rendererReady) {
    void flushPendingOpenFiles();
  }
}

function queueCommandLineFiles(argv) {
  for (const arg of argv) {
    if (!arg || arg.startsWith('-')) continue;
    queueOpenFile(arg);
  }
}

// Reading can take long (a file that iCloud still has to load): the window says at once that the
// file is on its way, and says so too when it cannot be read.
function sendOpenFileNotice(state, name) {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('nex-note:open-file-notice', { state, name });
}

async function readFileWithNotice(filePath) {
  const name = path.basename(filePath);
  sendOpenFileNotice('reading', name);
  try {
    return await fs.readFile(filePath);
  } catch (error) {
    sendOpenFileNotice('unreadable', name);
    throw error;
  }
}

async function sendOpenFileToRenderer(filePath) {
  if (!mainWindow || mainWindow.isDestroyed()) {
    queueOpenFile(filePath);
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  const data = await readFileWithNotice(filePath);
  const payload = {
    name: path.basename(filePath),
    type: MIME_BY_EXTENSION.get(ext) || 'application/octet-stream',
    base64: data.toString('base64'),
  };
  mainWindow.webContents.send('nex-note:open-file', payload);
}

async function sendOpenFileBatchToRenderer(filePaths) {
  if (!mainWindow || mainWindow.isDestroyed()) {
    for (const filePath of filePaths) {
      queueOpenFile(filePath);
    }
    return;
  }

  const files = await Promise.all(filePaths.map(async (filePath) => {
    const ext = path.extname(filePath).toLowerCase();
    const data = await readFileWithNotice(filePath);
    return {
      name: path.basename(filePath),
      type: MIME_BY_EXTENSION.get(ext) || 'application/octet-stream',
      base64: data.toString('base64'),
    };
  }));

  const parentDirectories = [...new Set(filePaths.map((filePath) => path.dirname(filePath)))];
  const batchName = parentDirectories.length === 1
    ? path.basename(parentDirectories[0])
    : `${path.basename(filePaths[0], path.extname(filePaths[0]))}-${filePaths.length}-pages`;

  mainWindow.webContents.send('nex-note:open-file', {
    name: batchName,
    files,
  });
}

async function flushPendingOpenFiles() {
  if (!rendererReady || !mainWindow || mainWindow.isDestroyed()) return;
  while (pendingOpenFilePaths.length > 0) {
    const filePath = pendingOpenFilePaths.shift();
    try {
      await sendOpenFileToRenderer(filePath);
    } catch (error) {
      console.error(`Could not open ${filePath} in Nex Note:`, error);
    }
  }
}

function sendMenuCommand(commandId) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.send('nex-note:menu-command', commandId);
}

function performNativeEditCommand(command) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (command === 'undo' || command === 'redo') {
    mainWindow.webContents[command]();
    return;
  }
  if (command === 'cut') {
    mainWindow.webContents.cut();
    return;
  }
  if (command === 'copy') {
    mainWindow.webContents.copy();
    return;
  }
  if (command === 'paste') {
    mainWindow.webContents.paste();
  }
}

function hasLiveMainWindow() {
  return Boolean(mainWindow && !mainWindow.isDestroyed());
}

// On macOS the app keeps running after its last window closes. Opening a file, activating the
// app, a second launch or File > Open must then bring a window back instead of doing nothing.
const createMainWindowOnce = createSingleFlight(() => createWindow());

async function ensureMainWindow() {
  if (hasLiveMainWindow()) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
    return;
  }
  await createMainWindowOnce();
}

const openWindowForAgent = createAgentWindowOpener({
  isAllowed: () => agentConnection.isOn(),
  hasWindow: () => quitting || hasLiveMainWindow(),
  openWindow: ensureMainWindow,
});

async function openFilesWithNativeDialog() {
  await ensureMainWindow();
  if (!hasLiveMainWindow()) return;

  const result = await dialog.showOpenDialog(mainWindow, {
    title: appTexts.text('openTitle'),
    properties: ['openFile', 'multiSelections'],
    filters: [
      { name: appTexts.text('musicFiles'), extensions: [...SUPPORTED_OPEN_EXTENSIONS].map((ext) => ext.slice(1)) },
      { name: appTexts.text('projectFiles'), extensions: ['nxn'] },
      { name: 'MusicXML', extensions: ['mxl', 'xml', 'musicxml'] },
      { name: appTexts.text('imageFiles'), extensions: ['pdf', 'png', 'jpg', 'jpeg', 'tif', 'tiff', 'webp', 'bmp', 'heic', 'heif'] },
      { name: appTexts.text('importFiles'), extensions: ['abc', 'mscz', 'mscx', 'mid', 'midi', 'kar', 'gp', 'gp3', 'gp4', 'gp5', 'gp6', 'gpx', 'gtp', 'ptb', 'cap', 'capx', 'mei', 'ove', 'scw', 'bww'] },
      { name: appTexts.text('allFiles'), extensions: ['*'] },
    ],
  });

  if (result.canceled) return;
  const supportedPaths = result.filePaths.filter(isSupportedOpenPath);
  if (supportedPaths.length > 1 && supportedPaths.every(isSupportedImageOpenPath)) {
    await sendOpenFileBatchToRenderer(supportedPaths).catch((error) => {
      console.error('Could not open the chosen images in Nex Note:', error?.code || 'unknown');
    });
    return;
  }

  for (const filePath of supportedPaths) {
    queueOpenFile(filePath);
  }
  await flushPendingOpenFiles();
}

// Linux hides the native menu bar, which disables menu accelerators. Commands matching this pattern also
// get a key handler in the main process; editing keys (undo/copy/paste/delete) stay with the page.
const LINUX_SHORTCUT_COMMANDS = /^(file:(new|open|save|saveAs|exportPdf)|view:(zoomIn|zoomOut|resetZoom)|help:(commandCenter|askClaude)|edit:find)$/;
let linuxShortcuts = [];

function menuCommand(commandId, options = {}) {
  if (IS_LINUX && options.accelerator && LINUX_SHORTCUT_COMMANDS.test(commandId)) {
    const parsed = parseAccelerator(options.accelerator);
    if (parsed) linuxShortcuts.push({ parsed, commandId, enabled: options.enabled !== false });
  }
  return {
    ...options,
    click: () => {
      sendMenuCommand(commandId);
    },
  };
}

function scoreMenuCommand(commandId, options = {}) {
  return menuCommand(commandId, {
    enabled: menuState.hasScore,
    ...options,
  });
}

function coreScoreMenuCommand(commandId, options = {}) {
  return menuCommand(commandId, {
    enabled: menuState.hasCoreDocument,
    ...options,
  });
}

function buildApplicationMenuTemplate() {
  linuxShortcuts = [];
  const isMac = process.platform === 'darwin';
  const isDev = isElectronDevRuntime();
  const redoAccelerator = isMac ? 'Shift+CommandOrControl+Z' : 'CommandOrControl+Y';
  const activeViewMode = menuState.activeViewMode || 'continuous-vertical';

  const say = appTexts.text;
  const fileMenu = {
    label: say('file'),
    submenu: [
      menuCommand('file:new', { label: say('new'), accelerator: 'CommandOrControl+N' }),
      menuCommand('file:open', { label: say('open'), accelerator: 'CommandOrControl+O' }),
      { type: 'separator' },
      scoreMenuCommand('file:save', { label: say('save'), accelerator: 'CommandOrControl+S' }),
      scoreMenuCommand('file:saveAs', { label: say('saveAs'), accelerator: 'Shift+CommandOrControl+S' }),
      coreScoreMenuCommand('file:saveProject', { label: say('saveProject') }),
      menuCommand('file:projectFolder', { label: say('projectFolder') }),
      { type: 'separator' },
      scoreMenuCommand('file:exportMxl', { label: say('exportMxl') }),
      scoreMenuCommand('file:exportAbc', { label: say('exportAbc') }),
      scoreMenuCommand('file:exportParts', { label: say('exportParts') }),
      scoreMenuCommand('file:printAllParts', { label: say('printAllParts') }),
      scoreMenuCommand('file:pageSetup', { label: say('pageSetup') }),
      scoreMenuCommand('file:exportPdf', { label: say('exportPdf'), accelerator: 'Shift+CommandOrControl+E' }),
      scoreMenuCommand('file:exportPracticePack', { label: say('exportPracticePack') }),
      { type: 'separator' },
      scoreMenuCommand('file:closeScore', { label: say('closeScore') }),
      { role: 'close', label: say('closeWindow') },
      ...(isMac ? [] : [{ type: 'separator' }, {
        role: 'quit',
        label: say('quit'),
        accelerator: 'CommandOrControl+Q',
      }]),
    ],
  };

  const editMenu = {
    label: say('edit'),
    submenu: [
      // Native text history can exist even when score history is empty.
      // The renderer routes these commands using the current focus.
      menuCommand('edit:undo', { label: say('undo'), accelerator: 'CommandOrControl+Z', enabled: true }),
      menuCommand('edit:redo', { label: say('redo'), accelerator: redoAccelerator, enabled: true }),
      { type: 'separator' },
      menuCommand('edit:cut', { label: say('cut'), accelerator: 'CommandOrControl+X', enabled: menuState.hasSelection }),
      menuCommand('edit:copy', { label: say('copy'), accelerator: 'CommandOrControl+C', enabled: menuState.hasSelection }),
      menuCommand('edit:paste', { label: say('paste'), accelerator: 'CommandOrControl+V', enabled: true }),
      menuCommand('edit:duplicateSelection', { label: say('duplicate'), accelerator: 'CommandOrControl+D', enabled: menuState.hasSelection }),
      menuCommand('edit:deleteSelectedNote', { label: say('deleteNote'), accelerator: 'Delete', enabled: menuState.hasSelection }),
      { type: 'separator' },
      { role: 'selectAll', label: say('selectAll'), accelerator: 'CommandOrControl+A' },
      scoreMenuCommand('edit:instruments', { label: say('instruments') }),
      scoreMenuCommand('edit:find', { label: say('find'), accelerator: 'CommandOrControl+F' }),
    ],
  };

  const viewMenu = {
    label: say('view'),
    submenu: [
      scoreMenuCommand('view:toggleNavigator', { label: say('navigator') }),
      scoreMenuCommand('view:toggleInspector', { label: say('inspector') }),
      scoreMenuCommand('view:toggleAssistant', { label: say('assistant') }),
      { type: 'separator' },
      scoreMenuCommand('view:zoomIn', { label: say('zoomIn'), accelerator: 'CommandOrControl+Plus' }),
      scoreMenuCommand('view:zoomOut', { label: say('zoomOut'), accelerator: 'CommandOrControl+-' }),
      scoreMenuCommand('view:resetZoom', { label: say('resetZoom'), accelerator: 'CommandOrControl+0' }),
      { type: 'separator' },
      scoreMenuCommand('view:page', { label: say('page'), type: 'checkbox', checked: activeViewMode === 'page' }),
      scoreMenuCommand('view:continuousVertical', { label: say('continuousVertical'), type: 'checkbox', checked: activeViewMode === 'continuous-vertical' }),
      scoreMenuCommand('view:continuousHorizontal', { label: say('continuousHorizontal'), type: 'checkbox', checked: activeViewMode === 'continuous-horizontal' }),
      scoreMenuCommand('view:stage', { label: say('stageView') }),
      scoreMenuCommand('view:togglePrintView', { label: say(menuState.printView ? 'editView' : 'printView') }),
      {
        label: say('notationFont'),
        submenu: [
          { label: say('bravura'), value: 'bravura' },
          { label: say('petaluma'), value: 'petaluma' },
          { label: 'Gonville', value: 'gonville' },
        ].map(({ label, value }) => ({ label, click: () => { void setNotationFont(value); } })),
      },
      ...(isDev
        ? [
            { type: 'separator' },
            { role: 'reload', label: say('reload') },
            { role: 'forceReload', label: say('forceReload') },
            { role: 'toggleDevTools', label: say('devTools') },
          ]
        : []),
      { type: 'separator' },
      { role: 'togglefullscreen', label: say('fullScreen') },
    ],
  };

  const windowMenu = {
    label: say('window'),
    submenu: [
      { role: 'minimize', label: say('minimize') },
      { role: 'zoom', label: say('zoom') },
      { role: 'close', label: say('close') },
      ...(isMac ? [{ type: 'separator' }, { role: 'front', label: say('front') }] : []),
    ],
  };

  const updateLabels = releaseUpdates?.menuLabels();
  const updateMenuItems = releaseUpdates && releaseUpdates.support !== 'unsupported'
    ? [
        { label: updateLabels.check, click: () => { void releaseUpdates.checkNow(); } },
        {
          label: updateLabels.automatic,
          type: 'checkbox',
          checked: releaseUpdates.automaticChecks,
          click: (item) => { void releaseUpdates.setAutomaticChecks(item.checked); },
        },
      ]
    : [];

  const helpMenu = {
    label: say('help'),
    submenu: [
      menuCommand('help:commandCenter', { label: say('searchCommands'), accelerator: 'CommandOrControl+K' }),
      ...(agentAllowed ? [menuCommand('help:askClaude', { label: say('askClaude'), accelerator: 'CommandOrControl+Alt+C' })] : []),
      ...(isMac ? [] : [{ type: 'separator' }, ...updateMenuItems, { role: 'about', label: say('about', { app: APP_NAME }) }]),
    ],
  };

  return [
    ...(isMac
      ? [{
          label: APP_NAME,
          submenu: [
            { role: 'about', label: say('about', { app: APP_NAME }) },
            ...updateMenuItems,
            { type: 'separator' },
            { role: 'services', label: say('services') },
            { type: 'separator' },
            { role: 'hide', label: say('hide', { app: APP_NAME }) },
            { role: 'hideOthers', label: say('hideOthers') },
            { role: 'unhide', label: say('showAll') },
            { type: 'separator' },
            {
              role: 'quit',
              label: say('quitApp', { app: APP_NAME }),
              accelerator: 'CommandOrControl+Q',
            },
          ],
        }]
      : []),
    fileMenu,
    editMenu,
    viewMenu,
    windowMenu,
    helpMenu,
  ];
}

function isElectronDevRuntime() {
  if (process.env.NEX_NOTE_ELECTRON_DEV === '1') return true;
  // `NEX_NOTE_ELECTRON_STANDALONE=1` runs the checkout as the packaged app does, for tests.
  return !app.isPackaged && process.env.NEX_NOTE_ELECTRON_STANDALONE !== '1';
}

function getRootDir() {
  return isElectronDevRuntime() ? path.resolve(__dirname, '..') : app.getAppPath();
}

async function isNexNoteRepo(directory) {
  if (!await pathExists(path.join(directory, '.git'))) return false;
  try {
    const packageJson = JSON.parse(await fs.readFile(path.join(directory, 'package.json'), 'utf8'));
    return packageJson?.name === 'nex-note';
  } catch {
    return false;
  }
}

async function findRepoRootForPackagedApp() {
  if (isElectronDevRuntime() || IS_RELEASE) return null;

  // Linux installs copy the app out of the checkout; the Developer App build records where it came from.
  const recordedRepo = typeof STARTUP_BUILD_INFO?.sourceRepo === 'string' ? STARTUP_BUILD_INFO.sourceRepo : null;
  if (recordedRepo && await isNexNoteRepo(recordedRepo)) return recordedRepo;

  let current = app.getAppPath();
  for (let depth = 0; depth < 10; depth += 1) {
    const packageJsonPath = path.join(current, 'package.json');
    if (await pathExists(path.join(current, '.git')) && await pathExists(packageJsonPath)) {
      try {
        const packageJson = JSON.parse(await fs.readFile(packageJsonPath, 'utf8'));
        if (packageJson?.name === 'nex-note') return current;
      } catch {
        return null;
      }
    }

    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }

  return null;
}

async function readBuildInfo() {
  const buildInfoPath = path.join(app.getAppPath(), '.next', 'standalone', 'nex-note-build.json');
  try {
    return JSON.parse(await fs.readFile(buildInfoPath, 'utf8'));
  } catch {
    return null;
  }
}

function createLocalRefreshWindow(buildInfo, localBuildState) {
  const icon = getAssetPath(process.platform === 'darwin' ? 'Icon-nexnote.icns' : 'app-icon.png');
  mainWindow = new BrowserWindow({
    width: 580,
    height: 320,
    resizable: false,
    maximizable: false,
    title: `${APP_NAME} — Refreshing`,
    icon,
    backgroundColor: '#f8fafc',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  const packagedState = buildInfo?.gitCommit
    ? `${String(buildInfo.gitBranch || 'unknown')}@${String(buildInfo.gitCommit).slice(0, 8)}`
    : 'legacy build';
  const localState = describeBuildState(localBuildState);
  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
    <title>Nex Note — Refreshing</title>
    <style>
      body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, sans-serif; background: #f8fafc; color: #0f172a; }
      main { min-height: 100vh; display: grid; place-content: center; gap: 14px; padding: 36px; box-sizing: border-box; text-align: center; }
      h1 { margin: 0; font-size: 24px; }
      p { margin: 0; color: #475569; line-height: 1.5; }
      code { font-family: ui-monospace, SFMono-Regular, monospace; font-size: 12px; }
      .bar { width: 380px; height: 6px; overflow: hidden; border-radius: 999px; background: #dbeafe; }
      .bar::after { content: ''; display: block; width: 45%; height: 100%; border-radius: inherit; background: #2563eb; animation: move 1.2s ease-in-out infinite alternate; }
      @keyframes move { from { transform: translateX(-15%); } to { transform: translateX(135%); } }
    </style>
  </head>
  <body><main>
    <h1>Refreshing the local devel app…</h1>
    <p>Tests and a production build are running before Nex Note restarts.</p>
    <div class="bar" aria-label="Refresh in progress"></div>
    <p><code>${packagedState} → ${localState}</code></p>
  </main></body>
</html>`;
  void mainWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
}

async function ensurePackagedBuildMatchesLocalDevel() {
  if (localRefreshStarted || !app.isPackaged || isElectronDevRuntime() || IS_RELEASE) return false;

  try {
    const repoRoot = await findRepoRootForPackagedApp();
    if (!repoRoot) return false;

    const sync = await syncDeveloperCheckout(repoRoot, undefined, { fetchTimeoutMs: DEVELOPER_START_FETCH_TIMEOUT_MS });
    if (sync.changed) console.log(`[electron] Fast-forwarded devel by ${sync.commits} commit(s) from origin.`);
    else if (sync.reason !== 'up-to-date') console.log(`[electron] devel sync skipped: ${sync.reason}.`);

    const [buildInfo, localBuildState] = await Promise.all([
      readBuildInfo(),
      Promise.resolve().then(() => getLocalBuildState(repoRoot)),
    ]);
    if (localBuildState.gitBranch !== 'devel') {
      console.log(`[electron] Local app auto-refresh is disabled on ${localBuildState.gitBranch || 'detached HEAD'}.`);
      return false;
    }

    const freshness = decideLocalBuildFreshness({
      buildFingerprint: typeof buildInfo?.sourceFingerprint === 'string'
        ? buildInfo.sourceFingerprint
        : null,
      localFingerprint: localBuildState.sourceFingerprint,
    });
    if (freshness.action === 'run') return false;

    const updaterEnv = buildChildProcessEnv({ NEX_NOTE_STARTUP_LOCAL_REFRESH: '1' });
    const refresh = developerRefreshCommand(process.platform);
    const refreshExecutable = await resolveExecutable(refresh.command, updaterEnv);
    if (!refreshExecutable) {
      dialog.showErrorBox(
        `${APP_NAME} could not refresh`,
        `${refresh.command} was not found. Run npm run app from the nex-note repository.`,
      );
      return false;
    }

    const logDirectory = path.join(repoRoot, '.nex');
    const logPath = path.join(logDirectory, 'electron-local-refresh.log');
    await fs.mkdir(logDirectory, { recursive: true });
    const logHandle = await fs.open(logPath, 'a');
    localRefreshStarted = true;
    createLocalRefreshWindow(buildInfo, localBuildState);
    const updater = spawn(refreshExecutable, refresh.args, {
      cwd: repoRoot,
      stdio: ['ignore', logHandle.fd, logHandle.fd],
      env: updaterEnv,
    });
    let updaterFinished = false;
    updater.once('error', async (error) => {
      if (updaterFinished) return;
      updaterFinished = true;
      await logHandle.close();
      localRefreshStarted = false;
      console.error('[electron] Could not start the local devel refresh:', error);
      dialog.showErrorBox('Nex Note could not refresh', `${String(error?.message || error)}\n\nLog: ${logPath}`);
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.close();
      createApplicationMenu();
      queueCommandLineFiles(process.argv.slice(1));
      await createWindow();
    });
    updater.once('exit', async (code) => {
      if (updaterFinished) return;
      updaterFinished = true;
      await logHandle.close();
      if (code === 0) {
        app.relaunch({ args: relaunchArguments(process.argv, pendingOpenFilePaths) });
        app.exit(0);
        return;
      }

      localRefreshStarted = false;
      dialog.showErrorBox(
        'Local devel refresh failed',
        `Nex Note will open the last packaged build. Fix the reported test or build error, then run npm run app.\n\nLog: ${logPath}`,
      );
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.close();
      createApplicationMenu();
      queueCommandLineFiles(process.argv.slice(1));
      await createWindow();
    });
    return true;
  } catch (error) {
    console.error('[electron] Could not compare the packaged app with local devel:', error);
    return false;
  }
}

// While the Developer App runs, pick up new devel commits every hour and offer the rebuild; the
// next start then rebuilds through ensurePackagedBuildMatchesLocalDevel().
function startDeveloperSyncTimer() {
  if (IS_RELEASE || !app.isPackaged || isElectronDevRuntime()) return;
  const timer = setInterval(async () => {
    if (localRefreshStarted) return;
    const repoRoot = await findRepoRootForPackagedApp();
    if (!repoRoot) return;
    const sync = await syncDeveloperCheckout(repoRoot);
    if (!sync.changed) return;
    const options = {
      type: 'info',
      message: `devel moved ahead by ${sync.commits} commit(s)`,
      detail: `${APP_NAME} fast-forwarded the local checkout. Restart to rebuild the Developer App now?`,
      buttons: ['Restart and rebuild', 'Later'],
      defaultId: 0,
      cancelId: 1,
    };
    const { response } = mainWindow && !mainWindow.isDestroyed()
      ? await dialog.showMessageBox(mainWindow, options)
      : await dialog.showMessageBox(options);
    if (response === 0) {
      app.relaunch();
      app.quit();
    }
  }, DEVELOPER_SYNC_INTERVAL_MS);
  timer.unref?.();
}

function getAssetPath(...segments) {
  return path.join(getRootDir(), 'assets', ...segments);
}

function findOpenPort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      server.close(() => {
        if (address && typeof address === 'object') {
          resolve(address.port);
        } else {
          reject(new Error('Could not allocate a local port.'));
        }
      });
    });
  });
}

function waitForServer(url, timeoutMs = 60000) {
  const startedAt = Date.now();

  return new Promise((resolve, reject) => {
    const check = () => {
      const request = http.get(url, (response) => {
        response.resume();
        resolve();
      });

      request.on('error', () => {
        if (Date.now() - startedAt > timeoutMs) {
          reject(new Error(`Timed out waiting for ${url}`));
          return;
        }

        setTimeout(check, 500);
      });

      request.setTimeout(2000, () => {
        request.destroy();
      });
    };

    check();
  });
}

function isProcessAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;

  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function readActiveDevServer(rootDir) {
  const lockPath = path.join(rootDir, '.next', 'dev', 'lock');

  try {
    const raw = await fs.readFile(lockPath, 'utf8');
    const data = JSON.parse(raw);
    if (!isProcessAlive(data.pid)) return null;

    return typeof data.appUrl === 'string'
      ? data.appUrl
      : `http://${data.hostname ?? '127.0.0.1'}:${data.port ?? 3000}`;
  } catch {
    return null;
  }
}

function forwardPackagedServerOutput(stream, level) {
  stream?.setEncoding('utf8');
  stream?.on('data', (chunk) => {
    const message = String(chunk).trim();
    if (message) console[level](`[electron:next] ${message}`);
  });
}

async function launchPackagedServer(port) {
  const appPath = app.getAppPath();
  const standaloneDir = path.join(appPath, '.next', 'standalone');
  const serverPath = path.join(standaloneDir, 'server.js');
  const url = `http://127.0.0.1:${port}`;

  await agentConnection.serverStarts(url);
  console.log(`[electron] Starting packaged Next server from ${standaloneDir}`);
  // Running process.execPath in Node mode starts another copy of the app
  // executable, which macOS can expose as a generic "exec" Dock item.
  // A utility process provides the same Node.js runtime without creating a
  // second visible application.
  const child = utilityProcess.fork(serverPath, [], {
    cwd: standaloneDir,
    env: {
      ...process.env,
      HOSTNAME: '127.0.0.1',
      PORT: String(port),
      NODE_ENV: 'production',
      // Website-only behaviour (the GitHub Release check) stays off in the desktop app.
      NEX_NOTE_DESKTOP_SERVER: '1',
      NEX_NOTE_AGENT_FILE: agentConnection.filePath,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    serviceName: 'Nex Note Server',
  });
  nextProcess = child;
  packagedServerUrl = url;
  forwardPackagedServerOutput(child.stdout, 'log');
  forwardPackagedServerOutput(child.stderr, 'error');

  child.on('message', (message) => {
    void openWindowForAgent(message).catch((error) => console.error('[electron] Could not open a window for the agent:', error));
  });

  child.once('exit', (code, signal) => {
    if (nextProcess === child) nextProcess = null;
    if (quitting || isElectronDevRuntime()) return;
    console.error(`[electron] Packaged Next server exited (${signal ?? code ?? 'unknown'}); restarting.`);
    if (packagedServerRestartTimer) clearTimeout(packagedServerRestartTimer);
    packagedServerRestartTimer = setTimeout(() => {
      packagedServerRestartTimer = null;
      void launchPackagedServer(port).catch((error) => {
        console.error('[electron] Could not restart packaged Next server:', error);
      });
    }, 250);
  });

  child.once('error', (type, location, report) => {
    console.error('[electron] Packaged Next server process failed:', type, location, report);
  });

  await waitForServer(url);
  return url;
}

async function startPackagedServer() {
  if (nextProcess && isProcessAlive(nextProcess.pid) && packagedServerUrl) {
    return packagedServerUrl;
  }
  const port = appPort(APP_CHANNEL);
  while (!(await waitForFreePort(port))) {
    // Never another port: the app would open with an empty library.
    const { response } = await dialog.showMessageBox({
      type: 'warning',
      message: appTexts.text('portTaken', { app: APP_NAME }),
      detail: appTexts.text('portTakenDetail', { app: APP_NAME, port }),
      buttons: [appTexts.text('tryAgain'), appTexts.text('quit')],
      defaultId: 0,
      cancelId: 1,
    });
    if (response === 1) {
      app.quit();
      throw new Error(`Port ${port} is in use.`);
    }
  }
  return launchPackagedServer(port);
}

async function startDevServer() {
  if (process.env.NEX_NOTE_ELECTRON_DEV_URL) {
    return process.env.NEX_NOTE_ELECTRON_DEV_URL;
  }

  const rootDir = getRootDir();
  const activeServerUrl = await readActiveDevServer(rootDir);
  if (activeServerUrl) {
    console.log(`[electron] Reusing active Next dev server at ${activeServerUrl}`);
    return activeServerUrl;
  }

  const port = await findOpenPort();
  const url = `http://localhost:${port}`;
  const nextCommand = path.join(rootDir, 'node_modules', '.bin', process.platform === 'win32' ? 'next.cmd' : 'next');

  console.log(`[electron] Starting Next dev server from ${rootDir} at ${url}`);
  nextProcess = spawn(nextCommand, ['dev', '--webpack', '--hostname', 'localhost', '--port', String(port)], {
    cwd: rootDir,
    env: buildChildProcessEnv(),
    stdio: 'inherit',
  });

  await waitForServer(url);
  return url;
}

function resolveRendererUrl(serverUrl) {
  const url = new URL(serverUrl);
  const isRootPath = url.pathname === '' || url.pathname === '/';

  if (isRootPath) {
    url.pathname = '/nex-note-app';
  }

  // No language in the address: it would win over the one the user chose, at every start.
  return url.toString();
}

async function setNotationFont(value) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (!['bravura', 'petaluma', 'gonville'].includes(value)) return;
  await mainWindow.webContents.executeJavaScript(
    `localStorage.setItem('nex-note.notationFont', ${JSON.stringify(value)})`,
  );
  await dialog.showMessageBox(mainWindow, {
    type: 'info',
    message: appTexts.text('fontSaved'),
    detail: appTexts.text('fontSavedDetail'),
  });
}

function createApplicationMenu() {
  applicationMenu = Menu.buildFromTemplate(buildApplicationMenuTemplate());
  Menu.setApplicationMenu(applicationMenu);
}

function updateApplicationMenuState(nextState) {
  Object.assign(menuState, {
    hasScore: Boolean(nextState?.hasScore),
    hasCoreDocument: Boolean(nextState?.hasCoreDocument),
    canUndo: Boolean(nextState?.canUndo),
    canRedo: Boolean(nextState?.canRedo),
    hasSelection: Boolean(nextState?.hasSelection),
    activeViewMode: typeof nextState?.activeViewMode === 'string' ? nextState.activeViewMode : menuState.activeViewMode,
    printView: Boolean(nextState?.printView),
  });
  appTexts.setLanguage(nextState?.locale);
  createApplicationMenu();
}

async function createWindow() {
  const serverUrl = isElectronDevRuntime() ? await startDevServer() : await startPackagedServer();
  const url = resolveRendererUrl(serverUrl);
  const icon = getAssetPath(process.platform === 'darwin' ? 'Icon-nexnote.icns' : 'app-icon.png');
  rendererReady = false;

  const browserWindow = new BrowserWindow({
    width: 1440,
    height: 980,
    // Tiled windows get arbitrary sizes; keep the minimum small on Linux.
    minWidth: IS_LINUX ? 640 : 1120,
    minHeight: IS_LINUX ? 480 : 760,
    title: APP_NAME,
    icon,
    backgroundColor: '#0f172a',
    show: false,
    ...(IS_LINUX ? { frame: LINUX_USE_FRAME, autoHideMenuBar: true } : {}),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, 'preload.cjs'),
      sandbox: true,
    },
  });
  mainWindow = browserWindow;
  drawWhileCovered();
  closeGuard.attach(browserWindow);
  browserWindow.on('closed', () => {
    // Only forget the window that closed; a newer window may already have replaced it.
    if (mainWindow !== browserWindow) return;
    mainWindow = null;
    rendererReady = false;
  });

  const rendererSession = browserWindow.webContents.session;
  rendererSession.setPermissionCheckHandler((_webContents, permission, requestingOrigin, details) => (
    isAllowedRendererPermission(permission, details?.requestingUrl || requestingOrigin, url, details)
  ));
  rendererSession.setPermissionRequestHandler((webContents, permission, callback, details) => {
    callback(isAllowedRendererPermission(permission, details?.requestingUrl || webContents.getURL(), url, details));
  });

  if (IS_LINUX) browserWindow.setMenuBarVisibility(false);

  if (IS_LINUX) {
    const quitShortcut = parseAccelerator('CommandOrControl+Q');
    browserWindow.webContents.on('before-input-event', (event, input) => {
      if (input.type !== 'keyDown') return;
      if (acceleratorMatchesInput(quitShortcut, input)) {
        event.preventDefault();
        app.quit();
        return;
      }
      const shortcut = linuxShortcuts.find((entry) => acceleratorMatchesInput(entry.parsed, input));
      if (!shortcut) return;
      event.preventDefault();
      if (shortcut.enabled) sendMenuCommand(shortcut.commandId);
    });
  }

  browserWindow.on('page-title-updated', (event) => {
    event.preventDefault();
    browserWindow.setTitle(APP_NAME);
  });

  browserWindow.once('ready-to-show', () => {
    browserWindow.setTitle(APP_NAME);
    browserWindow.show();
  });

  browserWindow.webContents.setWindowOpenHandler(({ url: targetUrl }) => {
    shell.openExternal(targetUrl);
    return { action: 'deny' };
  });

  await browserWindow.loadURL(url);
  // Files are flushed once the renderer reports that its open-file listener exists
  // (`nex-note:open-file-ready`); sending right after loadURL can beat React's hydration.
}

ipcMain.on('nex-note:open-file-ready', (event) => {
  if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents) return;
  rendererReady = true;
  void flushPendingOpenFiles();
});

// Saved AI provider keys live in the OS keychain (safeStorage), never in localStorage.
registerSecureKeyIpc(ipcMain, { app, safeStorage });

// Whether an agent such as Claude Desktop may work in the app, and the files it exports.
registerAgentConnectionIpc(ipcMain, agentConnection);
registerAgentFilesIpc(ipcMain, createAgentFiles({
  downloadsPath: () => app.getPath('downloads'),
  isAllowed: () => agentConnection.isOn(),
  printPdf: () => (mainWindow && !mainWindow.isDestroyed() ? printPagesToPdf(mainWindow) : null),
}));

registerAskClaudeIpc(ipcMain, createAskClaude({
  isAllowed: () => agentConnection.isOn(),
  hasClaude: () => Boolean(app.getApplicationNameForProtocol('claude://')),
  openExternal: (url) => shell.openExternal(url),
}));

const closeGuard = createCloseGuard({ app, dialog, ipcMain, text: appTexts.text });

const scoreFiles = createScoreFiles({
  dialog,
  getWindow: () => (hasLiveMainWindow() ? mainWindow : null),
  userDataPath: app.getPath('userData'),
  documentsPath: app.getPath('documents'),
  text: appTexts.text,
});
ipcMain.handle('nex-note:choose-score-file', (_event, payload) => scoreFiles.choose(payload));
ipcMain.handle('nex-note:write-score-file', (_event, payload) => scoreFiles.write(payload));

registerReleaseUpdateIpc(ipcMain, () => releaseUpdates);

registerSyncFolderIpc(ipcMain, createSyncFolder({
  dialog,
  getWindow: () => (hasLiveMainWindow() ? mainWindow : null),
  userDataPath: app.getPath('userData'),
  text: appTexts.text,
}));

// Scores that versions with a random port left behind (electron/library-rescue.cjs).
const libraryRescue = createLibraryRescue({
  userDataPath: app.getPath('userData'),
  currentPort: appPort(APP_CHANNEL),
});
ipcMain.handle('nex-note:former-libraries', () => (isElectronDevRuntime() ? [] : libraryRescue.collect()));
ipcMain.handle('nex-note:former-libraries-stored', () => libraryRescue.markDone());

ipcMain.handle('nex-note:open-file-dialog', async () => {
  await openFilesWithNativeDialog();
});

/** Vector output: the score is SVG, fonts are embedded by Chromium; page size comes from the print CSS. */
function printPagesToPdf(browserWindow) {
  return browserWindow.webContents.printToPDF({ preferCSSPageSize: true, printBackground: true, generateTaggedPDF: true });
}

ipcMain.handle('nex-note:export-pdf', async (_event, payload) => {
  if (!mainWindow || mainWindow.isDestroyed()) return { ok: false, reason: 'no-window' };
  const rawName = typeof payload?.suggestedName === 'string' ? payload.suggestedName : 'score';
  const safeName = path.basename(rawName).replace(/\.[^.]*$/, '').replace(/[^\p{L}\p{N} _.-]+/gu, '_').slice(0, 120) || 'score';
  const result = await dialog.showSaveDialog(mainWindow, {
    title: appTexts.text('exportPdfTitle'),
    defaultPath: path.join(app.getPath('documents'), `${safeName}.pdf`),
    filters: [{ name: 'PDF', extensions: ['pdf'] }],
  });
  if (result.canceled || !result.filePath) return { ok: false, reason: 'canceled' };
  try {
    await fs.writeFile(result.filePath, await printPagesToPdf(mainWindow));
    return { ok: true };
  } catch (error) {
    console.error('PDF export failed:', error);
    return { ok: false, reason: 'failed' };
  }
});

ipcMain.handle('nex-note:native-edit-command', (_event, command) => {
  if (!['cut', 'copy', 'paste', 'undo', 'redo'].includes(command)) return;
  performNativeEditCommand(command);
});

ipcMain.handle('nex-note:list-user-templates', async () => {
  return Promise.all(getUserTemplateDirectories().map(readUserTemplateFolder));
});

ipcMain.handle('nex-note:read-user-template-sample', async (_event, payload) => {
  return readUserTemplateSample(payload);
});

ipcMain.on('nex-note:update-menu-state', (_event, state) => {
  updateApplicationMenuState(state);
});

const singleInstanceLock = app.requestSingleInstanceLock();

if (!singleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, commandLine) => {
    queueCommandLineFiles(commandLine);
    void ensureMainWindow().then(flushPendingOpenFiles);
  });

  app.on('open-file', (event, filePath) => {
    event.preventDefault();
    queueOpenFile(filePath);
    // Before launch finishes, the first window picks the file up from the queue.
    if (app.isReady()) void ensureMainWindow();
  });

  app.whenReady().then(async () => {
    app.setName(APP_NAME);
    if (typeof app.setAccessibilitySupportEnabled === 'function') {
      app.setAccessibilitySupportEnabled(true);
    }
    app.setAboutPanelOptions({
      applicationName: APP_NAME,
      applicationVersion: app.getVersion(),
    });
    if (process.platform === 'darwin' && app.dock) {
      app.dock.setIcon(getAssetPath('app-icon.png'));
    }
    if (await ensurePackagedBuildMatchesLocalDevel()) return;
    if (IS_RELEASE && app.isPackaged) {
      releaseUpdates = createReleaseUpdateController({
        app,
        dialog,
        getWindow: () => mainWindow,
        getLanguage: () => appTexts.language(),
        loadUpdater: () => require('./vendor/electron-updater.cjs'),
        showWindow: () => ensureMainWindow(),
        confirmRestart: async () => !hasLiveMainWindow() || closeGuard.mayRestart(mainWindow),
      });
      releaseUpdates.onStateChanged((state) => {
        if (hasLiveMainWindow()) mainWindow.webContents.send(UPDATE_CHANNELS.state, state);
      });
      powerMonitor.on('resume', () => releaseUpdates.checkIfStale());
      app.on('browser-window-focus', () => releaseUpdates.checkIfStale());
      releaseUpdates.onPreferencesChanged(() => createApplicationMenu());
    }
    createApplicationMenu();
    queueCommandLineFiles(process.argv.slice(1));
    await ensureMainWindow();
    if (releaseUpdates) {
      void releaseUpdates.start().catch((error) => {
        console.error('[electron] Update Check could not start:', error?.message || error);
      });
    } else {
      startDeveloperSyncTimer();
    }

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        void ensureMainWindow();
      }
    });
  });
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

// Not on `before-quit`: the page may still keep the app open, and then it needs its server.
app.on('will-quit', () => {
  quitting = true;
  if (packagedServerRestartTimer) {
    clearTimeout(packagedServerRestartTimer);
    packagedServerRestartTimer = null;
  }
  if (nextProcess) {
    nextProcess.kill();
  }
});
