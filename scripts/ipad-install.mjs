#!/usr/bin/env node

import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import {
  earliestDate,
  IPAD_LOCAL_SIGNING_PATH,
  isProcessRunning,
  parseLocalSigningTeam,
  parseProvisioningProfile,
  selectConnectedIpad,
} from './ipad-dev-helpers.mjs';
import { resolveIpadShell } from './ipad-shells.mjs';

const root = process.cwd();
const shell = resolveIpadShell();
const { bundleId } = shell;
const buildRoot = path.join(root, shell.project, 'App', 'build');
const appPath = path.join(buildRoot, 'Build', 'Products', 'Release-iphoneos', 'App.app');
const developerDir = [
  process.env.DEVELOPER_DIR,
  '/Applications/Xcode.app/Contents/Developer',
].filter(Boolean).find((candidate) => existsSync(path.join(candidate, 'usr', 'bin', 'xcodebuild')));
const toolEnv = { ...process.env, ...(developerDir ? { DEVELOPER_DIR: developerDir } : {}) };

function run(command, args, options = {}) {
  const outcome = spawnSync(command, args, {
    cwd: root,
    env: toolEnv,
    encoding: 'utf8',
    stdio: options.capture ? 'pipe' : 'inherit',
  });
  if (outcome.error) throw outcome.error;
  if (outcome.status !== 0) {
    throw new Error(`${command} ${args[0] ?? ''} failed with exit code ${outcome.status}.`);
  }
  return outcome.stdout;
}

function findConnectedIpad() {
  const tempDir = mkdtempSync(path.join(os.tmpdir(), 'nex-note-ipad-'));
  const jsonPath = path.join(tempDir, 'devices.json');
  try {
    run('xcrun', ['devicectl', 'list', 'devices', '--quiet', '--json-output', jsonPath], {
      capture: true,
    });
    return selectConnectedIpad(
      JSON.parse(readFileSync(jsonPath, 'utf8')),
      process.env.NEX_NOTE_IPAD_DEVICE,
    );
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
}

function readSigningCertificateExpiration() {
  const tempDir = mkdtempSync(path.join(os.tmpdir(), 'nex-note-ipad-'));
  const prefix = path.join(tempDir, 'cert');
  try {
    run('codesign', ['-d', `--extract-certificates=${prefix}`, appPath], { capture: true });
    const output = run(
      'openssl',
      ['x509', '-inform', 'DER', '-in', `${prefix}0`, '-noout', '-enddate'],
      { capture: true },
    );
    return new Date(output.trim().replace(/^notAfter=/, ''));
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
}

/** `devicectl` reports a launch even when iPadOS stops the app a moment later. */
function launchAndConfirm(device) {
  const tempDir = mkdtempSync(path.join(os.tmpdir(), 'nex-note-ipad-'));
  // What follows the bundle id would be handed to the app, so it comes last.
  const report = (name, command, ...rest) => {
    const jsonPath = path.join(tempDir, name);
    run('xcrun', ['devicectl', 'device', ...command, '--device', device.identifier, '--quiet', '--json-output', jsonPath, ...rest], { capture: true });
    return JSON.parse(readFileSync(jsonPath, 'utf8')).result;
  };
  try {
    const launched = report('launch.json', ['process', 'launch', '--terminate-existing'], bundleId);
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5000);
    if (!isProcessRunning(report('processes.json', ['info', 'processes']), launched?.process?.processIdentifier)) {
      throw new Error(
        `${shell.name} is installed, but it stopped right after its launch. The crash report is on the iPad: `
        + 'xcrun devicectl device info files --domain-type systemCrashLogs --device <iPad>.',
      );
    }
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
}

function main() {
  const skipSync = process.argv.includes('--skip-sync');
  const signingPath = path.join(root, IPAD_LOCAL_SIGNING_PATH);
  const team = existsSync(signingPath)
    ? parseLocalSigningTeam(readFileSync(signingPath, 'utf8'))
    : null;
  if (!team) {
    throw new Error(
      `${IPAD_LOCAL_SIGNING_PATH} must set DEVELOPMENT_TEAM to the paid Apple Developer team. `
      + 'See docs/ipad-private-testing.md.',
    );
  }

  const device = findConnectedIpad();
  console.log(`Installing ${shell.name} on ${device.name}.`);

  if (!skipSync) run(process.execPath, ['scripts/ipad-dev.mjs', '--sync-only', '--shell', shell.id]);

  run('xcodebuild', [
    '-project', `${shell.project}/App/App.xcodeproj`,
    '-scheme', 'App',
    '-configuration', 'Release',
    '-destination', `id=${device.udid}`,
    '-derivedDataPath', buildRoot,
    '-allowProvisioningUpdates',
    '-allowProvisioningDeviceRegistration',
    '-quiet',
    'build',
  ]);

  const profile = parseProvisioningProfile(run(
    'security',
    ['cms', '-D', '-i', path.join(appPath, 'embedded.mobileprovision')],
    { capture: true },
  ));
  if (profile.isShortLived) {
    throw new Error(
      `Refusing to install: the build used a ${profile.lifetimeDays}-day profile from a free `
      + `personal team. Check DEVELOPMENT_TEAM in ${IPAD_LOCAL_SIGNING_PATH}.`,
    );
  }

  run('xcrun', ['devicectl', 'device', 'install', 'app', '--device', device.identifier, appPath]);
  launchAndConfirm(device);

  console.log('');
  const validUntil = earliestDate(profile.expiration, readSigningCertificateExpiration());
  console.log(`${shell.name} is installed and valid until ${validUntil.toISOString().slice(0, 10)}.`);
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
