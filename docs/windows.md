# Windows test version

An unsigned build of "Nex Note" for 64-bit Windows, to find out what does not work there yet. It is
not part of a Release and nothing publishes it by itself.

## Build

Start the workflow "Windows test build" (`.github/workflows/windows-test-build.yml`), or push the
commit to the branch `windows-test`. It builds with `electron-builder.windows.cjs`, installs the
result on that Windows computer, and `scripts/windows-smoke.mjs` then uses it: start, open a score,
PDF, MIDI file through MuseScore, PDF through Audiveris, second start with a file. The installer, a
ZIP, the checksums and pictures of the window are attached to the run.

## What differs from macOS and Linux

- Not signed: Windows warns at the first start ("More info", then "Run anyway").
- Installed for the signed-in user only, without an administrator password.
- No update check. A tester installs the next version over the old one; the library stays.
- Only `.nxn` files open with Nex Note by double-click. The installer would make the app the default
  for every type it lists, also for PDFs and pictures.
- MuseScore 4 and Audiveris are found in `C:\Program Files`, where their installers put them.

## Only a person with a Windows computer can check

Sound through real speakers, a MIDI keyboard, printing on paper, a screen with 125 % or 150 % scaling,
and what the virus scanner says about an unsigned installer.
