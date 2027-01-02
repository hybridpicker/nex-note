# Development Guide

This guide collects the setup, configuration, app-shell, and validation details for working on nex-note. The [README](../README.md) gives the short overview.

## Configuration

Copy `.env.local.example` to `.env.local` and fill only the providers you use.

| Variable | Purpose |
| --- | --- |
| `OLLAMA_API_KEY` | Optional Ollama Cloud key; leave empty for local Ollama at `http://localhost:11434`. |
| `OPENAI_API_KEY` | OpenAI API key, consumed only by the server-side provider adapter. |
| `OPENAI_MODEL` | Optional server-side OpenAI model override; defaults to `gpt-6.2-sol`. |
| `ANTHROPIC_API_KEY` | Claude provider key. |
| `CLAUDE_MODEL` | Optional Claude model override, used when the app sends no model; defaults to `claude-opus-5-6`. |
| `GEMINI_API_KEY` | Gemini provider key. |
| `AUDIVERIS_CLI` | Custom path of the Audiveris launcher (PDF and photo import). |
| `MUSESCORE_CLI` | Custom MuseScore CLI path. |
| `NEXT_PUBLIC_NEX_NOTE_EMBED_DATA_ENDPOINT` | Optional same-origin embed data endpoint. Supports `{entry}` or `{entryId}` placeholders. |
| `NEX_NOTE_ENABLE_LOCAL_AGENT` | Set to `true` to enable the localhost-only semantic agent interface. |
| `NEX_NOTE_AGENT_SECRET` | Long per-session bearer secret required by the local agent interface. |

Restart the dev server after editing `.env.local`; Next.js reads env vars at startup.

The app opening screen includes an AI readiness panel. It checks local Ollama model discovery, shows whether Claude or Gemini keys are saved in local AI settings, and keeps local helper workflows visible even when no provider is connected.

OpenAI uses the official JavaScript/TypeScript SDK and Responses API. The model is configurable in AI settings, including custom model IDs; `OPENAI_MODEL` is an optional server-side override. The current instruction, compact score/selection context, and recent assistant context are sent to the provider. Output is still untrusted: nex-note repairs and validates it as `ScoreCommand` data and preserves its normal preview, confirmation, validator, semantic-execution, and undo workflow. OpenAI has no raw MusicXML mutation route.

## Local Codex/Agent Interface

`/api/local-agent` is an authenticated localhost HTTP tool service. The server for agents (below) puts MCP in front of it. There are two ways to enable it: the switch in the settings of the packaged desktop app, or, for a development server, `NEX_NOTE_ENABLE_LOCAL_AGENT=true` and a long random `NEX_NOTE_AGENT_SECRET`.

Calls use `Authorization: Bearer <secret>` and JSON containing `tool`, the live `scoreKey`, and tool `arguments`. Tools are `list_open_scores`, `get_score_summary`, `get_selection`, `get_measures`, `describe_score_commands`, `validate_score`, `plan_score_commands`, `preview_score_commands`, `apply_score_preview`, `discard_score_preview`, and `export_score`.

The interface is disabled unless explicitly enabled, accepts only localhost hostnames, uses five-minute one-use preview IDs, rejects stale revisions, and permits exports only to `.nex/agent-exports` with safe basenames. It exposes no shell, URL fetch, arbitrary read/write, XML patch, or unrestricted path tool. Workflow: inspect score → inspect selection → plan → preview → user confirms → apply → validate → export.

`list_open_scores` and `describe_score_commands` need no `scoreKey`. The first names the scores in open windows. An applied preview goes to the window that has the score open. The window applies it as one undo step, shows a message and answers; only then does the agent hear `applied: true, live: true`. The key of a score that was never saved changes with its music, so use the `scoreKey` of the answer for the next call.

- `live: false`: no window had the score open, and only the copy on the server changed.
- `stale_preview`: the score changed after the preview, also when an undo brought the same revision number back.
- `window_no_answer`: the edit was sent and may have been applied. Read the score before trying again.

Besides the edits there are actions that the open window carries out: `list_library`, `open_library_score`, `create_score`, `list_recordings`, `write_down_recording`, `copy_score`, `save_score`, `export_file`, `control_playback`, `show_in_score`, `see_page` and `undo_last_change` (`src/nex-note/agent/live-action.ts`). They run one after the other in `hooks/useAgentActions.tsx`, with the functions of the app. The first five need no `scoreKey`. Rules to keep: only scores of the library are opened; the open score is saved before another takes its place; a file is overwritten only with `overwriteFile`, which the agent may set only at the user's request; exports are new files in the Downloads folder (`electron/agent-files.cjs`), and the window never sees a path; `undo_last_change` works only while the score is as the agent left it. When one of these five comes and the desktop app has no window (on macOS it runs on without one), the server asks the main process for a window and waits up to 30 seconds until its page listens (`createAgentWindowOpener` in `electron/agent-connection.cjs`). Their errors are `no_window`, `score_not_open`, `window_refused` (the reason is meant for the agent) and `window_no_answer`.

**Ask Claude…** (`Cmd/Ctrl+Alt+C`, Help menu and Command Center, only while the switch is on) goes the other way: it opens the documented link `claude://claude.ai/new?q=…` of Claude Desktop with the selected bars as the first words (`electron/ask-claude.cjs`, `src/nex-note/agent/ask-claude.ts`). The user sends the text; it holds no title and no music.

`see_page` and the PDF draw their pages out of sight (`data-agent-pages`), so the view of the user stays as it is. While the switch is on, the desktop app keeps drawing its window also when another one covers it.

The window listens on `/api/local-agent/live` (server-sent events) only when the switch of the desktop app or the answer of `/api/score-session` says that the agent is on. That route takes only same-origin requests of a browser on this computer. The browser test needs the agent: `NEX_NOTE_ENABLE_LOCAL_AGENT=true NEX_NOTE_AGENT_SECRET=<random> npx playwright test e2e/live-agent.spec.ts --project regression`; without these variables it is skipped.

### How an agent edits

- `get_measures` answers in words ("quarter C5 staccato, half F#4+A4"), and `writeMusic` takes the same words for whole bars (`src/nex-note/agent/write-music.ts`). It exists only for agents and becomes `pasteContent` before the executor sees it. Keep the two in step: what one tells, the other must accept. `test/agent-interface.test.ts` writes every bar of the fixtures back and expects no change.
- `check-commands.ts` is strict where an agent enters and nowhere else: unknown commands and fields, parts, bars, voices, places and words are refused, each with its number and what to do. One wrong command stops the whole preview. Numbers and lists sent as text are accepted.
- The fields come from the `ScoreCommand` type. After a change of that type run `node scripts/agent-command-fields.mjs`; a test fails while `command-fields.json` is old.
- The preview answers with `changedMeasures`, `otherChanges` (title, parts, layout), `newProblems`, `commandsWithoutEffect`, and the music of the changed bars.

### One server for every agent

`integrations/claude-desktop/tools.ts` has the tools and the instructions, without a word about who uses them. `server.ts` offers them in three ways: as an MCP server (no words behind the file), one by one (`call`, with the schemas from `tools`), and in a loop with a model over chat/completions (`ask`, `ask-model.ts`). `node dist/claude-desktop/bundle/server.mjs help` lists them. The key of a service is read from `NEX_NOTE_MODEL_KEY` only, never from the command line, and goes only to the address of `--url`, which must be https unless it is this computer.

The desktop app brings this server along: `electron:prep` bundles it into `electron/vendor/nex-note-agent.mjs`, and while the switch is on `electron/agent-launcher.cjs` writes a copy and the launcher `nex-note-agent` into the user-data folder. The launcher runs it in the app's own runtime (on macOS the helper app, which has no Dock item). The settings show the text that connects each program (`integrations/claude-desktop/setup.ts`, also printed by `setup`). Not on Windows yet.

### Extension for Claude Desktop

`integrations/claude-desktop` is a local MCP server (stdio) that passes its tools on to `/api/local-agent`. Claude plans the edits in the user's own Claude account; no provider key is involved, and the extension offers neither `plan_score_commands` nor `export_score`, which writes beside the server and is of no use in the packaged app.

```bash
npm run claude:extension   # dist/claude-desktop/nex-note.mcpb
```

Install the package with a double click or in Claude Desktop under Settings > Extensions. Raise `version` in `manifest.json` for each package that goes to users. The commands and their examples come from the running app (`lib/score-command-reference.ts`, shared with the assistant's prompt), so the extension needs no update for a new command.

The switch **AI agents may work in Nex Note** (Settings > AI assistant, packaged desktop app only) writes `agent-connection.json` with mode 0600 into the user-data folder: the address of the app's server and a random secret that changes at every start (`electron/agent-connection.cjs`). Switching off deletes the file. The server gets its path as `NEX_NOTE_AGENT_FILE` and reads it for each request; the extension looks for it in the folders of Nex Note and Nex Note Dev, or where its own `NEX_NOTE_AGENT_FILE` points, and sends the secret only to `127.0.0.1`.

The test of the whole way starts the desktop app and the packed extension: `npm run build && npm run claude:extension`, then `npx playwright test e2e/claude-desktop-electron.spec.ts --project regression`. It is skipped while either is missing.

Not there yet: the package as part of a Release.

## Iframe Embedding

nex-note can boot directly inside a host iframe and fetch score data from the same browser origin:

```html
<iframe src="/nex-note-app/?embed=1&entry=score-123"></iframe>
```

The embed data endpoint must return JSON:

```json
{ "success": true, "xml": "<score-partwise ...", "filename": "score.musicxml" }
```

By default, nex-note requests `/api/nex-note/score-data?entry=<entry>`. Hosts can override this per iframe:

```html
<iframe src="/nex-note-app/?embed=1&entry=score-123&scoreDataUrl=/api/scores/{entry}/nex-note-data"></iframe>
```

For score-only embeds, add `chrome=0`:

```html
<iframe src="/nex-note-app/?embed=1&chrome=0&entry=score-123&scoreDataUrl=/api/scores/{entry}/nex-note-data"></iframe>
```

`chrome=0` hides the full nex-note app chrome and renders only the score. During embed startup, nex-note shows a minimal loading bar instead of the normal app index or welcome UI.

Supported endpoint query parameters are `scoreDataUrl`, `scoreDataEndpoint`, `dataUrl`, `dataEndpoint`, and `endpoint`. The legacy `jarvisEmbed=1&entry=<entry>` URL remains supported and uses `/api/guitar-mentor/knowledge/<entry>/nex-note-data/`.

Embed startup loads MusicXML into the editor first. Playback and `/api/midi` generation are not required for initial rendering.

## macOS Desktop App

Development shell:

```bash
npm run electron:dev
```

Build, verify, and open the local macOS app from the current `devel` worktree:

```bash
npm run app
```

This is the normal packaged-app test workflow. It runs the test suite, creates a production Next.js build, refreshes only the Developer App bundle at `dist/macos/mac-arm64/Nex Note Dev.app`, verifies that the embedded source fingerprint matches the current local worktree, and opens that exact bundle. Committed, staged, unstaged, and untracked local source changes are included. If the source changes while the tests or build are running, the refresh fails instead of stamping a mixed build as current.

Opening the repo-local `.app` from Finder performs the same fingerprint check before the product window opens. A stale or legacy bundle shows a refresh window, runs the guarded local workflow, and restarts into the verified build. The refresh log is stored at `.nex/electron-local-refresh.log`.

The packaged app starts its embedded Next.js server as an Electron utility process. On macOS this server remains part of Nex Note and must not appear as a second generic `exec` application or Dock item. The development command `npm run electron:dev` remains attached to its launching terminal so that development logs stay visible.

For a refresh without opening the app:

```bash
npm run electron:refresh
```

`npm run electron:latest` remains available when you explicitly want to fetch and fast-forward to the latest pushed `origin/devel` before running the local refresh. It requires a clean worktree. Use `npm run electron:build` only for release-oriented DMG and ZIP artifacts.

### Always-current DMG

```bash
npm run dmg:latest
```

builds a DMG from the latest **commit** (`HEAD`), not from the working tree. The commit is checked out into a temporary detached git worktree under `~/Library/Caches/nex-note/dmg-build`, built there and removed again. Uncommitted work in progress is not included, and a running dev server, test run or second coding session in the repository is not disturbed. `node_modules` is cloned copy-on-write from the repository when `package-lock.json` is unchanged; otherwise the build runs `npm ci`. No `.env*` file is copied, so provider keys never enter the image. `public/soundfonts` is copied when present.

Output in `dist/dmg/`:

| File | Content |
| --- | --- |
| `Nex Note-latest.dmg` | always the newest build |
| `Nex Note-<version>-<branch>-<commit>-<arch>.dmg` | one image per built commit; the newest three are kept (`--keep <n>`) |
| `latest.json` | version, branch, commit, build time and SHA-256 of the newest image, plus the kept history |
| `build.log` | output of background builds |

The command does nothing when the newest image already contains the commit (`--force` rebuilds). `--ref <commit|branch>` builds something other than `HEAD`. `--background` detaches the build and writes to `build.log`. Only one build runs at a time; a build that finishes re-reads the ref and builds again when new commits arrived in the meantime. Linked worktrees have their own `dist/dmg/` but share the build directory, so their builds wait for each other (`~/Library/Caches/nex-note/dmg-build.lock`). The build forgets the variables git hands to its hooks (`GIT_INDEX_FILE` and the like); otherwise it would work on the index of the committing checkout.

The tracked `post-commit` hook (`npm run hooks:install`) starts `npm run dmg:latest -- --background` after every commit on macOS that changes more than documentation (`npm run apps:plan -- --commit HEAD`), so `dist/dmg/Nex Note-latest.dmg` follows the branch without blocking the commit. Set `NEX_NOTE_SKIP_POST_COMMIT_BUILD=1` to skip it. This Developer DMG is unsigned like every local build (on another Mac, open it with right-click → Open the first time) and is never offered on the website; public downloads are Releases (`docs/release.md`).

### Packaged Launch Guardrails

The Electron startup path is intentionally split between the thin entrypoint at `electron/main.cjs` and testable launch helpers in `electron/launch-helpers.cjs`.

Those helpers own:

- Finder-safe child process `PATH` construction for `git`, `npm`, and the Next dev server.
- executable resolution before spawning updater commands.
- local source fingerprint comparison before packaged startup.

`electron/main.cjs` owns the packaged server lifecycle. It uses `utilityProcess.fork`, forwards server output into the Electron log, restarts the server after an unexpected exit, and terminates it when the app quits. Do not replace this with a second `process.execPath` launch in Node mode: macOS may register that executable as a separate generic `exec` application.

Local `devel` is the authority for the Developer App ("Nex Note Dev"). At startup and hourly it fetches `origin/devel` and fast-forwards only a clean `devel` checkout (never a dirty, diverged or other branch), then the fingerprint check below rebuilds it. The fingerprint includes `HEAD`, tracked changes, untracked files, and local environment files without storing environment-file contents in the bundle. If automated refresh fails, Nex Note reports the log path and opens the last packaged build so a test or compiler failure does not make the app unusable.

Do not move these rules back into untested inline startup code. Update `test/electron-launch-helpers.test.ts` when changing packaged launch, server lifecycle, updater, or macOS PATH behavior.

Current desktop status: useful for local testing and founder alpha builds, not yet a polished signed/notarized distribution. The current package configuration builds macOS `dmg` and `zip` artifacts with `identity: null`, so the output is unsigned/ad-hoc unless a signing identity and notarization workflow are added.

## Linux Desktop App (Omarchy / Hyprland)

The Electron app also runs as a native Linux app, tuned for tiling Wayland desktops such as Omarchy.

```bash
./linux/install.sh              # build and install to ~/.local/opt/nex-note (no root)
./linux/install.sh --no-build   # reinstall the existing dist/linux build
./linux/install.sh --uninstall  # remove app, launcher, icons and MIME entries
./linux/update.sh               # git pull, rebuild, reinstall
nex-note-dev score.mxl          # open a file in the running instance
```

- **Window:** native Wayland (`--ozone-platform-hint=auto`), frameless and tiled; Wayland `app_id`/window class is `nex-note-dev` for the Developer App (`nex-note` for the Public Beta) for Hyprland rules (`hyprctl clients`). Set `NEX_NOTE_LINUX_FRAME=1` for a window frame. The minimum window size is 640x480 so tiles fit; in narrow windows the header stays on one line and moves provider, language and keyboard-preset controls into an overflow menu.
- **Menus and shortcuts:** the native menu bar is hidden, so the in-app File/Edit/View menus stay visible and the main process handles the file, zoom, find and command-center shortcuts itself (editing keys stay with the page). Shortcut labels show Ctrl/Alt.
- **Files:** the installer registers MIME types for `.nxn`, `.mscz`, `.mxl` and Guitar Pro; files opened from the file manager or the command line are delivered once the renderer is ready.
- **Playback samples:** `npm run soundfonts:fetch` (run by the installer) downloads the FluidR3_GM instruments (described as MIT by the fetch script; the upstream licence is to be confirmed, see `NOTICE`; about 53 MB) into `public/soundfonts`; playback uses them first, then the remote host, then oscillator tones.
- **Electric guitar:** its recordings are in the repository (`public/instruments/electric-guitar`, CC0). `scripts/build-guitar-samples.py` builds them anew from the source; its header says how.
- **Export:** File > Export PDF… (Ctrl+Shift+E) writes a vector A4 PDF (tagged, fonts embedded) through Chromium `printToPDF`; File > Export All Parts (ZIP) writes one single-part MusicXML per part.
- **Notation font:** Bravura (SMuFL) is the default; View > Notation Font offers Petaluma and Gonville, applied at next start.
- **Mixer and MIDI:** the toolbar "Mixer" sets volume, mute and solo per part; the MIDI port list is re-read every 3 seconds and on window focus because Chromium does not reliably report ALSA/PipeWire hotplug.
- **AppImage (untested):** `npm run electron:build:linux:appimage`.

Roadmap, verification status and open gaps: [Linux professional-editor roadmap](./linux-pro-roadmap.md). AI provider keys stay per machine (`.env.local.example`).

## Multi-app Development

Shared Nex Note work must keep the web core, Electron macOS app, native iPad
app, and the planned Xcode macOS app aligned. Start programming tasks with:

```bash
npm run apps:plan
```

The command examines the current worktree and reports the affected app surfaces
and required validation. Shared runtime changes normally require the full test
suite and production build, an Electron refresh when desktop behavior is
affected, iPad synchronization/doctor checks, and a physical-device smoke test
when the paired iPad is available.

See [Multi-app Development Flow](./multi-app-development-flow.md) for the
change matrix, validation levels, AI-secret rules, and handoff checklist.

## Private iPad App

Nex Note includes a native Capacitor iPad shell for private physical-device
testing. It is not a PWA. A normal iPad sync bundles the shared editor into the
native app, so score editing, touch deletion, file import, and playback launch
without the Mac or a LAN connection. Server-backed AI and conversion tools stay
on the Mac and are available in the optional live-development mode.

After installing full Xcode:

```bash
npm install
npm run ipad:doctor
npm run ipad:sync
npm run ipad:open
```

Select the connected iPad, choose the personal signing team, and press Run. The
installed standalone build does not need a terminal to remain open. Use
`npm run ipad:dev` instead when Fast Refresh and Mac-hosted routes are required;
that explicit mode starts the LAN server and opens Xcode. Selected notes and
rests expose a persistent touch-sized **Delete note** action, and playback
activates the native iOS audio session plus a client-side MIDI fallback.

See [Private iPad Testing](./ipad-private-testing.md) for the one-time Xcode,
signing, Developer Mode, local-network, and troubleshooting steps.

Founder build available on request. The request path is intentionally manual until signing, notarization, and compatibility reporting are ready for broader distribution.

Founder build path:

```bash
git switch devel
npm install
npm run app
```

`npm run app` produces the verified `.app` bundle under `dist/macos`. Use `npm run electron:latest` first only when the founder build must be based on the latest pushed remote commit. Use `npm run electron:build` when you also need the macOS archive and disk-image release artifacts.

## Branch And Version Workflow

- `devel` is the active development branch for local app work, Electron/macOS packaging, and alpha hardening.
- `main` is the live website and Browser Preview for `https://nex-note.com`, and every Release is cut from it.
- The website deployment follows `main` automatically after each push.
- The Public Beta starts at `0.1.0`. `devel` carries the next version with a `-dev` suffix (`0.1.0-dev`).
- `npm run ship` merges `devel` into `main`, drops the suffix, tags and publishes the Release, then moves `devel` to the next `-dev` patch (see `docs/release.md`).
- Keep version bumps in `package.json` and `package-lock.json` together.

Website-only deployment without a new Release (the download buttons keep pointing at the latest Release; before the first Release the website shows "Public Beta – coming soon" instead):

```bash
git switch devel
# work, test, commit
git push origin devel

git switch main
git merge --ff-only devel
git push origin main
git switch devel
```

Pushing `main` updates the website and Browser Preview after the next deployment run. Desktop downloads change only with `npm run ship`. How to check the build locally and the live site afterwards: `docs/website.md`, "Deploying and checking".

## Note Input Sources

Instrument Record (`MIC REC`, `hooks/useMicrophonePitchInput.ts`) has two input profiles. Both end in the same notation step.

- **Microphone** (default, unchanged behavior): `getUserMedia` with auto gain on, an `AnalyserNode` (fftSize 8192) polled every 46 ms on `requestAnimationFrame`, `detectPitchFromTimeDomain` (YIN over the newest 4096 samples; it used to read the oldest half, about 90 ms stale) and `MicrophoneNoteGate`. Range E2 to E6.
- **Guitar amp · USB** (`src/score-input/instrument-input-profile.ts`): for an amp such as the Spark MINI or REACTOR 50 that appears as a USB audio input. Auto gain, echo cancellation and noise suppression off; guitar notation; range B1 to E6; the input is chosen automatically when exactly one real input (not Chromium's `default`/`communications` aliases) has "Spark" in its label, otherwise by hand, and the choice is remembered in `localStorage` with the profile. Samples reach the tracker gap-free through an AudioWorklet loaded from a Blob URL (`lib/audio-sample-tap.ts`, 512-sample blocks, ScriptProcessor fallback), so detection does not depend on `requestAnimationFrame`. The same code serves Electron and the iPad WKWebView; no native code is involved. The Electron permission handler already allows audio-only media requests and needed no change.
- **`GuitarNoteTracker`** (`src/score-input/guitar-note-tracker.ts`, pure, tested with synthetic signals in `test/guitar-note-tracker.test.ts`): takes the ideas of AmpBench's tuner tracker without its tuning parts (no smoothing, no 1.5 s hold, no phase measurement). Every 5 ms it measures the 20 ms RMS; the gate opens above −60 dBFS and closes below −66 dBFS. An attack is a rise of at least 2× over the level 25 to 80 ms earlier; only an attack writes a note, so hum that is present from the start or a slowly rising level writes nothing. After an attack 20 ms are left out. The period comes from the McLeod NSDF (autocorrelation by FFT) over two periods of 55 Hz: 1750 samples at 48 kHz and 1608 at 44.1 kHz (36 ms), against a B1 period of 778 and 714 samples. An estimate only counts once the window has searched the octave below it. Three estimates within 30 cents lock a note and write it; while it sounds, estimates an octave, twelfth or fifth away are taken for overtones until the next attack, and four agreeing estimates of another pitch are a legato note (hammer-on, pull-off, slide).
- **Strummed chords** (`src/score-input/guitar-chord-analyzer.ts`, pure, tested in `test/guitar-chord-analyzer.test.ts`): the recognition mode `Strummed chord` (`strum`, amp profile only) calls `GuitarNoteTracker.setChordDetection(true)`. An attack then starts a block instead of writing the period estimate: the block begins 80 ms after the first attack (`strumSettleMs`; the later strings of a strum raise the level too little to be seen as attacks, and a string that starts inside the block smears its partials), further attacks within 120 ms belong to the same strum, and after 180 ms (`chordWindowMs`) the block is Hann-windowed, zero-padded and read as a spectrum. Peaks are read from the lowest upwards. A peak on no overtone of a lower accepted peak is a string. A peak on an overtone (octave, twelfth, …) is a string only when it stands above what the lower strings alone would show there: with one or two unmistakable strings that is measured from the lower string's neighbouring overtones at the candidate's second and third partial; in a fuller chord, where those neighbours are shared, the candidate's first three partials are compared with overtones falling as 1/m in amplitude (median of three, threshold 1.5 in power). At most six notes are kept, and they leave the tracker as note-ons with the same time, which `simultaneousNoteOns` groups into one write. Fewer than two notes in the block leave the answer to the period estimate, so single notes are written as before, only about 260 ms after the attack instead of about 70 ms. A block cut short by the next attack or by the end of the sound is read when at least 120 ms long.
- **Limits of chord detection:** two strings on one frequency add or cancel depending on their phase, so a doubling at the octave or twelfth is a judgement, not a measurement. Over thirteen chord shapes, four strum speeds, two sample rates and a slight detuning, the synthetic tests require the bass note, only pitch classes of the chord, every string that is no doubling and at most two missing doublings; they do not require exact doublings. The synthetic strings follow the same 1/m overtone fall the full-chord rule assumes, which a real string follows only roughly, so more overtone notes are to be expected on a real guitar. Low strings less than a minor third apart are not resolved in a 180 ms block. Not verified: any real guitar or amp, distorted presets (combination tones), and the microphone profile, which does not offer the mode.
- **Source-neutral events** (`src/score-input/sounding-note.ts`): detected notes leave the audio layer as `SoundingNoteEvent`s, a sounding MIDI number and a time, with no trace of the device or profile. `notationMidisForInstrument` turns sounding into written pitch as a separate step, so guitar notation is not tied to the amp profile; the microphone profile offers it too.
- **Verification status:** the tracker is covered by synthetic signals only (second harmonic stronger than the fundamental, the same note twice without silence, a legato change, a distorted signal, B1 at 44.1 and 48 kHz, 50 and 60 Hz hum, a noise burst). In headless Chromium the Blob-URL worklet delivered every sample and a plucked oscillator tone was written about 70 ms after its attack. Not verified: the real amp, the automatic Spark choice (the amp's USB device name has not been seen), Electron and the iPad with a USB amp, and detection while the window is hidden.
- **Known limit of the attack rule:** on synthetic plucks an equal-force re-pick 180 to 250 ms later rises 1.8× to 2.3×, right at the threshold, and under heavy synthetic distortion only about 1.1×. Same-note repeats on compressed or distorted presets are therefore the first thing to check with a real take before tuning `attackRatio`.

### Recordings

`src/take/` turns a finished recording of a melody into a score; unlike Instrument Record it knows the whole take and the metronome. It is pure code: `wav.ts` reads the file, `attacks.ts` finds the attacks (ported from AmpBench, MIT, same author), `hear-melody.ts` names the pitches, `notate-melody.ts` places them on the beats and writes ABC, which `lib/abc-import.ts` turns into MusicXML.

- **Pitch**: an attack is judged by what it adds to the sound (`newPitches`), so a string that rings on is not taken for the new note. An attack that adds hardly anything is a finger lifting off and writes nothing.
- **AmpBench**: `lib/ampbench-takes.ts` reads `~/Music/AmpBench/Recordings/Library.json` and never writes there. Only takes with a metronome grid are listed. `/api/takes` answers localhost only and gives no file names, notes or tags. `NEX_NOTE_AMPBENCH_DIR` points tests to another folder.
- **Tablature**: `fingering.ts` chooses string and fret for a hand that spans four frets and moves little, and adds the staff to the finished MusicXML (staff 2, voice 5). A camera tool beside AmpBench may leave `~/Music/Nex Note/Hands/<recording id>.json` with `{ "version": 1, "hand": [[seconds of the file, fret of the index finger], ...] }`; then the seen hand outweighs the guess and tablature is on by default. No such tool is part of this repository. `NEX_NOTE_HANDS_DIR` points tests to another folder.
- **WAV by hand**: `components/RecordingDialog.tsx` reads the file in the page, so it needs no server and no AmpBench.
- **Measured** on invented melodies (`test/support/played-melody.ts`): about 99 % of the notes right in place and pitch when played cleanly, about 95 % when strings ring over, and there the lengths are less reliable. Chords and playing without a metronome are not supported.

### Handwriting

Pencil or mouse strokes become score commands in `src/score-input/handwriting/`; `components/HandwritingLayer.tsx` collects the ink.

- **The writing window** (`components/HandwritingPad.tsx`, `pad.ts`) is the normal way in. It reads the whole ink of a bar again after every stroke, and keeps corrections by their place. A bar without notes is read against an empty bar (`readPadBar`); a bar with music goes through `planHandwriting` like the page (`readPrintedBar`), but every sign keeps its place in the window (`at` in `pencil-edit.ts`), and the plan's own commands are inserted. A dot that the reader used for nothing is taken out of the ink and given to the sign on its left. Nothing reaches the score before **Insert** (`padCommands`). Writing on the page reads each gesture once, erases the ink and engraves the bar again, so unfinished signs and the moving layout cost much accuracy there; it stays for corrections.
- **`thick-slash.ts`** turns fat slashes (to and fro, zigzag, two lines) into one line before reading. On simulated hands they were read in 0 % of the cases without it and in 96 % or more with it (2027-01-02). It also straightens slashes with stems (about 20 % read before, 70 to 91 % after, by the way the slash is drawn) and reports their flags (`SlashFlags`), because the recogniser knows slashes only under beams.
- **`recognizer.ts`** reads strokes. Two small networks name single signs (`signs-model.json`) and chord letters (`letters-model.json`); geometry finds heads, stems, beams and the order in the bar. Everything is measured in staff spaces, so the size of the writing beside the staff matters: on the recorded test bars, twice the size left no bar read in full. This is why handwriting raises the zoom to a staff space of 18.5 px (`HANDWRITING_STAFF_SPACE_PX`).
- **`pencil-edit.ts`** changes a bar that has music in it: strike, move, replace, dot, beam. Rests at the end of a bar are room to write in; the next value follows the one written last (`HandwritingEnd`), not the rest it happens to stand on.
- **`read-handwriting.ts`** turns the bar into commands. An unchanged rhythm gives single edits, a changed one a `pasteContent` over the changed notes, which splits at barlines and ties.
- **`gesture.ts`** sorts strokes into bars and says how long to wait for the next one. `addInkPoint` drops points that Safari on the iPad reports twice (`getCoalescedEvents`); without it a stroke jumps back and forth and is misread.
- **Reading chord symbols** (`readChords`) follows a tree of valid spellings (`SPELLINGS`), so strokes, letters and text are chosen together. `chordTextFromInk` turns pencil spellings such as `Cj7`, `C-△7` or `Cmi9` into text the score understands.
- **Doubt:** what cannot be read is left out and reported (`nothing-read`, `partly-read`), and more music than a bar holds is refused. A limit on the confidence alone was measured and rejected: about five needless messages for each wrong note it avoids.
- **Quality:** on simulated writing sessions with seeds that were not used for tuning, about 97 % of generated and 95 % of real signs end up as meant, and about 2 % are wrong without a message (2026-12-31). Bars of writers the code was never tuned on are read in full in about two of three cases, chord symbols in 93 %. Weakest: eighth against sixteenth flags, pitch half a space off, stem and beam drawn in one stroke.
- **Models:** only weights trained on generated signs and on the CC BY 4.0 datasets named in `NOTICE` may be committed. The training scripts are not part of this repository.
- **Tests:** `test/handwriting.test.ts` (with a few strokes written on an iPad), `test/handwriting-pad.test.ts`, `e2e/handwriting.spec.ts` and `e2e/handwriting-pad.spec.ts`. The browser tests send synthetic pen events; the feel of the Pencil needs `docs/ipad-direct-entry-qa.md`.

Not supported yet: tablature, percussion staves and the rhythm of tuplets.

Not chosen now: AmpBench publishing its detected notes as a virtual MIDI source, which the existing MIDI input would pick up unchanged. It would work on macOS only (a CoreMIDI virtual source has no counterpart for the iPad app or the Linux app), it needs two apps running at the same time, and AmpBench's tracker serves a tuner: it smooths, holds a value for 1.5 s and measures phase for tenths of a cent, which costs latency and hides the repeated attacks note entry needs. Nothing here stands in its way: such notes would arrive as ordinary MIDI note-ons, and because an amp sends sounding pitch, the MIDI path would only need the same `notationMidisForInstrument` step to write guitar notation.

## Testing

Determine the affected application surfaces before selecting checks:

```bash
npm run apps:plan
```

Run the core checks before merging release-sensitive work:

```bash
npm test
npm run smoke:musescore-roundtrip
npm run test:coverage:check
npm run build
```

Use Playwright for browser coverage:

```bash
npm run test:e2e:smoke
npm run test:e2e:regression
```

For desktop artifacts, also run:

```bash
npm run electron:build
```

`npm test` includes `node --check` for `electron/main.cjs` and `electron/launch-helpers.cjs`, plus regression coverage for packaged launch freshness decisions, the invisible utility-process server, and Finder-style macOS `PATH` handling. For macOS app launch changes, also verify a normal `open dist/macos/mac-arm64/Nex\ Note\ Dev.app` starts one visible Nex Note Dev application, does not register a separate `exec` application, and starts a packaged Next server on `127.0.0.1`.

Current validation snapshot:

- `npm test`: 991 tests passed on 2026-07-23.
- `npm run test:coverage:check`: passed on 2026-07-23 with 85.59% lines, 78.13% branches, and 86.74% functions.
- `npm run build`: passed with Next 16.2.11 on 2026-07-23.
- `npm run test:e2e:smoke`: 30 tests passed on 2026-07-23.
- Bounded `npm run smoke:musescore-roundtrip -- --timeout-ms=15000 --retries=0`: completed with `passed-with-local-musescore-limit` on 2026-07-23; MuseScore 4.7.3 intermittently aborted on source and generated variants, so crash-only results remain inconclusive rather than nex-note export failures.
- `npm audit --omit=dev`: passed with 0 vulnerabilities on 2026-07-23.

## Release Readiness

Before publishing a tagged release or distributing desktop artifacts, verify:

- Unit/integration tests pass.
- Coverage gate passes.
- Production build passes.
- macOS Electron build passes if shipping desktop artifacts.
- Manual smoke covers import, note input, playback, AI preview/apply, `.mxl` export, and a MuseScore round-trip.
- Local-only debug/developer routes are removed, gated, or clearly documented.

Signing, notarization and public binary packaging are handled by the Release pipeline (`docs/release.md`). Remaining before a final (non-beta) release: final icon validation and stronger hardening around local debug endpoints.

## Synchronized libraries

The decision is `docs/adr/0005-scores-synchronized-through-a-shared-folder.md`.

- `lib/score-sync.ts` decides what is sent, received and kept twice. It knows only a folder and a library, so `test/score-sync.test.ts` runs three devices through random orders of changes.
- `lib/sync-folder.ts` reaches the folder: `electron/sync-folder.cjs` in the desktop apps, `ios/App/App/NativeSyncPlugin.swift` on the iPad. The page never learns the path, and only names of the form `<score>.<device>.json` are read or written.
- `hooks/useScoreSync.ts` runs it: at the start, two seconds after a change of the library, every ten seconds while the window is visible, and when the app comes to the front or leaves it. The open score is replaced only while nobody writes, plays or has ink that is not read yet.
- `e2e/score-sync.spec.ts` runs two windows with one folder between them. Choosing a real iCloud folder is checked by hand.

## AI keys

Terms follow `GLOSSARY.md`; the relay decision is `docs/adr/0003-session-keys-relayed-by-server.md`.

- **Where keys live.** No surface writes an AI provider key to localStorage, sessionStorage or IndexedDB. A key the user chooses "Use for this session" for is a Session Key: it lives only in React state and is gone after a reload. The desktop app can additionally "Save" a key: `electron/secure-keys.cjs` encrypts it with Electron `safeStorage` (macOS Keychain, libsecret/kwallet on Linux) and writes only the encrypted bytes to `<userData>/ai-provider-keys.json` (mode 0600). Without OS encryption it refuses to save and the UI offers the session only. The preload exposes `window.nexNoteSecureKeys` (`isAvailable`, `list`, `get`, `set`, `delete`, one provider per call); the handlers answer only the app's own local page.
- **Migration.** On start, `migrateStoredAiKeys` (`lib/ai-model-settings.ts`) moves keys an older version left in localStorage into the keychain and removes each one from localStorage only after its keychain write succeeded. Without a keychain (Browser Preview, plain browsers, the iPad shell) stored keys are dropped.
- **Public AI gate.** `resolveChatAiAccess` in `lib/public-ai-access.ts` keeps trusted access (localhost, `NexNoteNative/x.y` user agent, `NEX_NOTE_ENABLE_PUBLIC_AI=true`) unchanged. On a public host `/api/chat` runs only with a Session Key for Anthropic, OpenAI or Gemini: Ollama is refused, other providers' keys are dropped, and `serverKeyFallback: false` stops `lib/ai-providers.ts` from using `.env` keys.
- **Rate limit.** Public Session Key requests are limited per client in memory (`lib/public-ai-rate-limit.ts`): `NEX_NOTE_PUBLIC_AI_RATE_LIMIT` requests (default 20) per `NEX_NOTE_PUBLIC_AI_RATE_WINDOW_MS` (default 600000). Client addresses are salted-hashed, never logged, and forgotten on restart. The first `X-Forwarded-For` entry is used, so the reverse proxy must overwrite that header.
- **Logging.** `/api/chat` never logs the key, the score or the message text, and redacts keys (`lib/redact-secrets.ts`) from provider errors; an unhandled error answers only with its type.
- **Browser Preview UI.** The server's `aiEnabled: false` from `/api/ollama-models` marks the page as the Browser Preview: the Ollama selector and defaults are hidden, and the assistant shows the Connect AI panel until a Session Key is set.

Missing converters: MSCZ/MuseScore-CLI imports and PDF/photo/scan import answer a typed `missing_tool` error (HTTP 424, `lib/external-tools.ts`) naming MuseScore 4 or Audiveris with the official download page. Import logs carry format, size and page count, never file names.

PDF and photo import (`lib/audiveris.ts`) starts Audiveris through its own launcher, found on the `PATH`, in `Applications` (macOS), in `/opt/audiveris` (the .deb) or as the Flatpak `org.audiveris.audiveris`. The launcher brings Java and the Tesseract library. Language files are separate: those installed in Audiveris are used, else those of a system Tesseract; without any, notes are read, words are not, and the import says so. `lib/omr-input.ts` turns PNG and JPEG photos into PDF pages, upright by their EXIF orientation, and shrinks pages above the 20 megapixels Audiveris accepts.

Playback samples: the desktop app never fetches the remote soundfont fallback (`lib/soundfont-source.ts`); without bundled `public/soundfonts/FluidR3_GM` it plays the built-in oscillator. The Browser Preview keeps `soundfont-player`'s remote fallback (MusyngKite from `gleitz.github.io`).
