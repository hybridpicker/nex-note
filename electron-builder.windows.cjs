// electron-builder configuration for the Windows test version of "Nex Note": unsigned, x64, without
// an update feed. Built on Windows by .github/workflows/windows-test-build.yml; see docs/windows.md.

const release = require('./electron-builder.release.cjs');

/** @type {import('electron-builder').Configuration} */
module.exports = {
  ...release,
  directories: { output: 'dist/windows' },
  files: [...release.files, '!.next/standalone/node_modules/@img/sharp-win32-*/**'],
  // The installer makes Nex Note the default app of every type listed here, so only its own is.
  // Scores of other apps open from the app's file dialog or by dropping them on the window.
  fileAssociations: release.fileAssociations.filter(({ ext }) => ext === 'nxn'),
  win: {
    icon: 'assets/app-icon.png',
    executableName: 'Nex Note',
    target: [
      { target: 'nsis', arch: ['x64'] },
      { target: 'zip', arch: ['x64'] },
    ],
    artifactName: 'Nex-Note-windows-x64-test.${ext}',
  },
  nsis: {
    // For the signed-in user only, so no administrator password is needed.
    oneClick: true,
    perMachine: false,
    deleteAppDataOnUninstall: false,
    artifactName: 'Nex-Note-windows-x64-test-setup.${ext}',
  },
  publish: null,
};
