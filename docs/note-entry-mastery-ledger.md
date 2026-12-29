# Note Entry Mastery: Ledger

Program prompt: [note-entry-mastery-prompt.md](./note-entry-mastery-prompt.md). This ledger is the
live work queue and the only record a new session resumes from. Status values: `open`,
`reproduced`, `fixed`, `not reproduced`, `blocked`. No row is `fixed` without an automated test
that failed before the change for the stated reason.

Started 2026-11-10 on `devel@fe64f3d`.

## Handoff (kept current after every iteration)

**Session 4 (2026-11-11), iterations 24 to 26. Start here.** Scope was O5, R3 and a time-boxed
attempt at gate 3; the owner ended the session at 21:59. Last code commit: `fbc8860` (iteration 26).

- O5 is fixed (`b6992c9`): the cause was the export, not the caret. R3 passes on US, UK and German
  keyboards; gate 4 holds for R1 to R6.
- Gate 3: step 1 (pending note) is built, measured and committed (iteration 25). Steps 2 and 3 are
  not connected. Numbers, what is left and four options are under Decisions, "Gate 3"; the gate is
  blocked on the owner's choice. The recommended next session is option 1: connect
  `src/render-bridge/osmd/render-window.ts` to the render effect of `components/ScoreEditor.tsx`
  (`buildOsmdLayoutBridge` already fixes which bars form a system; start with
  `buildDomMeasureRectsByVisualOrder`, which counts bars from the first bar of the score, and with the
  places that use a bar overlay's `domRect` as a scroll position).
- At 4,096 notes the pending note is at 140 / 151 ms after iteration 26 (budget 150, missed by
  1 ms); 96 ms of it are the semantic command. An export of the changed bars only would settle that
  size.
- One open row from the very end of the session: F55, a single failure of
  `e2e/notation-tools.spec.ts:2000` in a hook run under load. Check it first; it may be the one-frame
  delay of iteration 25.
- Not in scope and untouched: M1 to M6, R7, R8, K5b, K7b, K9 to K11, E1, gate 8 surface runs,
  gate 9. The documentation of iterations 24 to 26 is in `CHANGELOG.md`,
  `docs/user-manual.en.md`, `docs/user-manual.md` and `docs/note-input-architecture.md` ("November
  2026 pending note and render window"). The first three carry another session's uncommitted
  changes; only the lines of this program were staged (the version of `HEAD` with the new lines,
  written to the index). The French, Spanish and Chinese manuals do not have the sentence yet.
- T3 as a script, with the wait for a quiet machine, is described under "Tools"; measure only below
  a load average of 4 and write the load into the table.
- **Two sessions in one checkout.** From 16:47 on a second session of the owner worked in this
  working tree (keyboard presets, PDF import, DMG build), with uncommitted changes in
  `components/NexNoteApp.tsx`, `lib/i18n.tsx`, `package.json`, the manuals and the post-commit hook.
  Stage files by name, never `git add -A`; do not edit files that carry the other session's changes;
  a production build for T3 contains them. Dev-server reloads caused by the other session's edits
  showed up as one "empty document" failure in a corpus cell (6 of 6 on repeat).
- What the old code did that is easy to break again: while the score is drawn again, the bar
  overlays, the staff geometry and the caret of the old drawing must stay (five `app.spec.ts` mouse
  tests and R2 fail otherwise), and a click must keep its timing (no frame of delay for mouse entry).

**Session 3:** iteration 16 was committed after one hook rejection: `e2e/notation-tools.spec.ts:399`
clicked `Voice 3` by title, which the note-input bar duplicates (50 of 51 passed, at load average up to
290); the test is scoped to the notation tools. The same commit carries the waits for F21 and F37; their
evidence runs are iteration 17. MuseScore defaults read this session:
`src/app/configs/data/shortcuts.xml` and `src/engraving/editing/edit.cpp` `Score::cmdDeleteSelection`
at `main@d83c216` (in note input, delete puts the input position on the deleted chord's segment: K3).

Session 1: iterations 0 to 7 (F1, F5, F6, F8 to F13, F18). Session 2: iterations 8 to 14, all
on the Trust gate: F14, F16, F17, F19, F22 to F35, F2, F4 and F15b fixed; F3, F7 not reproduced; F15 and F15a
triaged. The fuzzer passes 2,000 fresh sequences with a byte-level fixed-point check after every
action. Next, in this order:

1. State after iteration 23 (milestone, session 3 ends here at the owner's request): no P0 row open. Reference tasks R1, R2, R4, R5 and R6 give their fixtures by keys alone on US, UK and German keyboards with orientation at every key; R3 gives its fixture and waits for O5 (caret in the lower staff of a piano score with a pickup). Next, in this order: O5 (start with `findRenderedGhostPointForAnchor` and `staffDetailsByMeasureRef` in `components/ScoreEditor.tsx`: which of the two is empty for staff 2 from bar 3 on; the probe is the reproduction in the O5 row), then R3 on three layouts; K5b, K7b, K9 to K11; R7 and R8 with M1 to M3, M4b, M5, M6; E1; gate 3 (speed); gate 8 (surface runs, round trips of the reference fixtures); gate 9 (two review rounds); the final report. A change that lets keys reach a new kind of target must be followed by fresh fuzzer seeds before the commit.
2. S1 and S2 (gate 3). T3 is built; the numbers are under "Latency". The command path is down to
   about 200 ms at 4,096 notes; the visible edit still needs the three steps of the prompt (pending
   note in the overlay, range rendering, viewport rendering). The pending note needs the caret (O1).
3. O3 and O4 (plain labels, inspector note properties, status line as bar and beat, caret in view at
   200 % and in page view). The mode names in the note-input bar are already `Standard` and
   `Replace`; the sidebar still says `INS`.
4. T4, the reference tasks, then P3 and P4.

Verification habits that matter here:

- The pre-commit hook runs only `e2e/notation-tools.spec.ts`; the post-commit hook runs
  `electron:build`. Run `e2e/app.spec.ts` (both projects: 72 tests) and `e2e/entry-trust.spec.ts` by
  hand for any change to entry behaviour, and for pointer changes also `mouse-precision-stress`,
  `exhaustive-mouse-grid`, `tablet-entry`, `manual-hover-fix`, `snap-ghost-debug`,
  `step-time-anchor-validation`, `note-entry-quality` and `guitar-tab-sync` (72 tests, about 13 min). Expected today: 72 tests, all pass except
  intermittently `:2540` (F21) and the file-lifecycle download wait.
- Never run two Playwright invocations at once, and do not edit `app/`, `components/`, `hooks/`,
  `lib/` or `src/` while one runs, the commit hook included: the dev server reloads them under the
  running tests (an edit of `lib/i18n.tsx` during the hook of iteration 15 failed a test with
  "Missing E2E XML state").
- After a fuzzer failure, trace the replay with a scratch test that prints the voice lines and the
  first byte difference between the stored XML and its re-export after every action; most findings
  of this session were visible in that one print.
- To reproduce a timing-dependent browser failure, load the CPU (`for i in 1 2 3 4 5 6; do (yes >
  /dev/null &); done`, afterwards `pkill yes`) and use `--repeat-each`. F4 failed 8 of 15 that way
  and never alone.
- The pre-commit hook is sensitive to machine load (F37). If it fails on a test that the change
  cannot touch, check `uptime`, run the hook's file on the committed code and on the change at the
  same load, and commit again when both pass. Do not bypass the hook.
- Chain ledger edits with `&&` so a failed edit stops the commit.
- Browser tests that press layout-dependent keys pin the layout (`pinKeyboardLayout`); this machine
  reports a German layout.

## Gates

| Gate | State | Evidence |
| --- | --- | --- |
| 1 Trust | Not met | Fuzzer: 2,000 fresh sequences of 40 actions pass (seed 560311, iteration 12 code before the UI-only changes of that iteration; `test/entry-fuzz.test.ts`, 6 fixtures, byte-level fixed point after every action). Every P0 row is fixed or not reproduced as of iteration 17; the 2,000-sequence run has to be repeated on the final commit |
| 2 Preview equals commit | Met on iteration 18; to be repeated on the final commit | `e2e/entry-mouse-corpus.spec.ts`: ten textures (treble, bass, alto, tenor, clef change, pickup, dense two-voice, tuplet, grace, grand staff with three ledger lines) in page and continuous view at 50, 100 and 200 %, 20 of 20 cells: no change on hover, the ghost drawn in the bar it names, commit equal to the preview in pitch, onset, bar, staff, voice and value, nothing twice, the canvas in place. F2 test for idle and busy. Open beside it: M4b and M5 |
| 3 Speed, production build | Not met; blocked on the owner for the part that is left (Decisions, "Gate 3") | Session 4, quiet machine (see Latency). Typed notes (iteration 26): p95 34 / 42 / 88 ms at 32 / 512 / 2,048 notes against 100 / 100 / 150 (held; 2,048 is the size the owner accepts for this session); 151 ms at 4,096 against 150 (missed by 1 ms, median 140). Every other edit waits for the drawing of the score: 314 / 1,234 / 2,767 ms p95 at 512 / 2,048 / 4,096 notes. Pointer preview p95 34 to 36 ms against 33 at every size, as in the baseline; the stage is taken at the second animation frame after the change, which is one frame later than the preview is on screen. Burst of ten keys a second for five seconds at 512 notes: exactly the typed notes (`e2e/entry-pending.spec.ts`) |
| 4 Orientation | Met on iteration 25; to be repeated on the final commit | O1 to O5 fixed. `e2e/reference-tasks.spec.ts` checks after every key of R1 to R6, on three layouts: in note input a caret inside the viewport and the six armed fields; with the entry field open, the field; otherwise the selection named by the status line |
| 5 Keyboard flow | Not met | R1 to R6 reproduce their fixtures by keys alone on US, UK and German keyboards (`e2e/reference-tasks.spec.ts`, iteration 23).  Keys against the MuseScore scripts: R1 57/59 (97 %), R2 233/253 (92 %), R3 163/179 (91 %), R4 40/41 (98 %), R5 40/41 (98 %), R6 65/65 (100 %). Open: K5b, K7b, K9 to K11 |
| 6 Mouse flow | Not met | R7, R8 not built; M1 to M6 open |
| 7 Every row closed | Not met | See queue |
| 8 Surfaces and exchange | Not met | On `6ea4454`: `npm test` 1,689 passed, `npm run build`, `git diff --check`, `npm run ipad:sync` and `npm run ipad:doctor` passed; every commit of session 1 passed the pre-commit `e2e/notation-tools.spec.ts` (51) and the post-commit `electron:build` + `electron:verify`. Not run: `notation-quality-cycle --browser`, reference-fixture MusicXML/MXL round trips (no reference tasks yet), physical iPad, Linux Electron; the Xcode macOS target does not exist |
| 9 Independent review | Not started | |

## Tools (Iteration 0)

| ID | Tool | State |
| --- | --- | --- |
| T1 | Entry fuzzer: `test/entry-fuzz.test.ts`, `test/support/entry-fuzz.ts`. Six synthetic fixtures (single staff, grand staff with two voices, transposing part, tuplets and graces, pickup bar, three parts), 48 weighted key and click actions through the real editor and history hooks. After every action: no new validator error (covers bar sums per voice and meter), no lane outside the addressed part/staff/voice changed, note input keeps a cursor. After every sequence: Undo to the start equals the start XML, Redo to the end equals the end XML. Failures shrink to a minimal replay. `npm test` runs 12 fixed sequences; the gate run is `NEX_FUZZ_SEQUENCES=2000 NEX_FUZZ_SEED=<fresh> npx tsx --test test/entry-fuzz.test.ts` | Built. Voice-level isolation uses the selection's lanes plus the stored entry voice; a bar appended or inserted by the action may add whole-bar rests to every lane |
| T1 (iteration 3) | New invariant after every action: the stored XML holds the music the model holds (a re-export gives the same lanes, including tuplet membership). A byte comparison is too strict because of F14 | Built |
| T1a | App-level harness: `test/support/app-harness.ts` mounts `useScoreDocument` and `useNoteEditor` wired as `components/NexNoteApp.tsx` wires them (selection anchors in command meta, selection restore after history changes, `Cmd/Ctrl+Z` and `Cmd/Ctrl+Shift+Z` to Undo and Redo). The older `test/support/entry-harness.ts` has no history | Built |
| T2 | Browser session driver `e2e/support/entry-session.ts`: boots a synthetic score, key scripts in the harness syntax, pointer moves and clicks, reads the document, voice lines, ghost, caret (`note-input-caret`), armed state (`note-input-bar`), canvas box; one screenshot per step | Built in iteration 9; first used in iteration 10 |
| T3 | Production latency run: `npm run build`, `npx next start --port 3101`, then `NEX_E2E_REUSE=1 NEX_E2E_NO_ARTIFACTS=1 NEX_QUALITY_OUTPUT=<dir> npx playwright test e2e/note-entry-performance.spec.ts` (32, 512 and 4,096 notes, 30 samples, stages from `window.__NEX_NOTE_INPUT_METRICS__`). `NEX_E2E_NO_ARTIFACTS=1` (new in `playwright.config.ts`) switches trace, screenshot and video off: the trace snapshots the DOM inside the page on every key and was about 13 % of the profiled time at 512 notes and most of the pointer-preview time at 4,096 | Built in iteration 15. Results under "Latency" |
| T3 (session 4) | The run has a fourth size (2,048 notes, `large-2048`), `NEX_QUALITY_SIZES=small,medium,large-2048,large` to choose, `NEX_QUALITY_SAMPLES`, and two stages for the pending note: `input-to-pending-commit` (written to the page) and `input-to-pending-frame` (the frame is out). Steps: `npm run build`; wait until `uptime` shows a load average below 4; `npx next start --port 3101`; `NEX_E2E_REUSE=1 NEX_E2E_NO_ARTIFACTS=1 NEX_QUALITY_OUTPUT=<dir> npx playwright test e2e/note-entry-performance.spec.ts --project=regression`; note the load before and after. `NEX_QUALITY_PROFILE=1` writes a CPU profile per size and must not be on for numbers that go into the table | Built |
| T4 | Reference tasks R1 to R8 as fixtures with Nex Note and MuseScore key scripts and counts. R1 exists as `test/support/keyboard-passage.ts`; its MuseScore script is not written | closed 2026-12-29: `test/support/reference-tasks.ts` has R1 to R6 with the MuseScore keys, `e2e/mouse-tasks.spec.ts` R7 and R8 |

Deviation from the prompt: the tools were committed together with the F1 fix, not before it. On
the unchanged code the fuzzer's fixed `npm test` seeds already fail with F1 (`N d Cmd+z` leaves note
input without a cursor, seed 20361111 on the grand staff), so a tools-only commit would have left
`npm test` red.

## Work queue

### P0. Trust

| ID | Finding | Reproduction test | Status | Commit |
| --- | --- | --- | --- | --- |
| F1 | Undo during note input loses the cursor; letters, arrows and new values do nothing afterwards | `test/note-entry-cursor-trust.test.ts` (4 tests failed before: cursor `none`), fuzzer seed 20361111 | fixed | `cfe1f27` |
| F2 | Mouse preview and commit disagree (ghost A4, commit D5). Reproduced 2026-11-10 with the session driver: the canvas top moves from 162 px to 174 px as soon as a note is selected and the transport knows its length. Cause: the playback progress bar under the toolbar (8 px margin, 4 px bar) was rendered only with a selection or during playback; the first click of a mouse entry selects a note, so the score moved 12 px (more than two staff steps) under the resting pointer | `e2e/entry-trust.spec.ts` "F2: the score canvas keeps its place…" (failed before: 162 → 174) and "F2: a click commits the pitch and onset of the ghost…". The bar now lies over the toolbar's bottom edge and takes no room. 3 of 3 runs pass | fixed | iteration 12 |
| F3 | Page stops answering after a mouse commit; 404 for `/soundfonts/FluidR3_GM/flute-mp3.js` | `e2e/entry-trust.spec.ts` "F3: a sound that answers 404 at once…" and "…hangs for 20 s and then fails…", with the real instrument loader: a click commits within 1.5 s, two following keys enter notes, the page evaluates script. 6 of 6 runs pass on the unchanged audio code; the tests stay as guards | not reproduced | iteration 12 |
| F4 | A click on a visible ghost in note input did not always commit what the ghost showed; under CPU load `e2e/app.spec.ts` "mouse note input shows a ghost preview and places a snapped note at the clicked slot" failed 8 of 15: B3 was inserted on beat 3, D4 pushed to beat 4 and E4 lost. Cause: the preview depended on its own history. On hover the editor asked which SVG element lay under the pointer (`composedPath`). On the first move that was the voice-2 notehead under the C4 line, so the ghost became "B3, insert" (cross-voice retarget). Once a ghost was drawn it covered that notehead; the next pointer event at the same position (a click sends one before it presses) found no notehead and gave "C4, chord". The drawn ghost and the commit target then disagreed, and the load decided which one won | `e2e/entry-trust.spec.ts` "F4: the preview at a resting pointer is the same on every pointer event, and the click commits it" (failed before: `B3 insert \| C4 chord \| C4 chord \| C4 chord`). The hover hit-test is geometric only (`findRenderedNoteheadAtPoint`). Under six `yes` processes: the new test 10 of 10, the app.spec test 15 of 15 | fixed | iteration 14 |
| F5 | `R` in normal mode on a full 4/4 bar inserts a rest and drops the bar's last note. Reproduced in the app harness 2026-11-10 (C D E F, `R` on C gave C r D E) | `test/note-entry-repeat-selection.test.ts` (3 of 4 failed before; the end-of-score guard passed). `R` outside note input now repeats the selection after itself in overwrite mode and selects the copy; handbook: `R` "Repeat selection" | fixed | `a2cfbcc` |
| F6 | Default entry mode is `insert`; paste pushes notes over the barline. Reproduced 2026-11-10: copy C D E, paste at bar 2 of G F E D gave C D E G and pushed F E D into bar 3 | `test/note-entry-default-mode.test.ts` (default-mode case failed before). Paste now always overwrites. The default mode itself was not changed, see Decisions | fixed | iteration 5 |
| F7 | Zoom-dependent mouse evidence predates the zoom fix | `e2e/entry-trust.spec.ts` "F7: preview equals commit at 50 / 100 / 200 % zoom": four ghost positions per zoom, committed pitch and bar equal the ghost, 3 of 3 runs each. The full corpus of gate 2 is M7 | not reproduced | iteration 12 |
| F8 | (fuzzer, seed 20761115, "three parts": `N f W`) `W` in note input lengthens the note just entered and the cursor is lost: the commit records the old cursor slot as the selection, the longer note absorbs it, the restore clears the selection | `test/note-entry-cursor-trust.test.ts` "W in note input lengthens…" (failed before: cursor `none`) | fixed | `cfe1f27` |
| F9 | Shortening a note (`Q`, or any shorter value through `changeNoteDuration`) moves the rest of the bar earlier instead of leaving a rest; wrong onsets for unrelated music | `test/note-entry-cursor-trust.test.ts` "W in note input over following notes…" (failed before: E5 at beat 2 instead of 3) | fixed | `2006cfa` |
| F10 | (fuzzer, seed base 7301) Crash `Cannot read properties of undefined (reading 'octave')`. Replays: single staff `["click:397","/","click:879","b","d","g","click:427","0","N","e"]`; transposing `["click:77","Shift+ArrowLeft","a","g","c","Delete","Shift+ArrowUp"]`; pickup `["click:39","c","Cmd+c","Cmd+v","J"]` | `test/note-entry-document-trust.test.ts`: the three replays and a core test (all threw before). Two causes: `changeNotePitch` on a rest read the rest's missing pitch, and the editor's selection kept a copy that still said "note" after `0` or Delete replaced it with a rest. The core now rejects a pitch change on a rest (`pitch_command_rejected`), and the editor refreshes its selection, last entry and range anchor from the document by entity id whenever the document changes | fixed | iteration 3 |
| F11 | (fuzzer, seed 107311, grand staff) `3 N e Q` deletes the voice-2 half notes on beat 3 of bars 1 and 2 of the right hand: lost music in another voice | `test/note-entry-document-trust.test.ts` replay and "F11: a finer value…" (failed before: voice 2 lost both beat-3 halves, bar 1 lost C5 and D5). Cause: a finer value rescaled the division grid of one staff only; MusicXML has one `<divisions>` per part, so the export wrote the other staff's grid. `setStaffDivisionsAtMeasure` now rescales every staff of the part; the two tuplet paths that scaled each staff by a relative factor now pass one absolute grid | fixed | iteration 3 |
| F12 | (fuzzer) An edit in one lane respells the rests of another voice or part (same total, different rest values and onsets). Replays: tuplets `["click:319","Cmd+3","0","0","f","W","click:422","d"]` (voice 1 changes on an edit in voice 2); three parts `["click:311","5","Shift+e","Q","click:199","d"]` (part P2 changes on an edit in P1) | `test/note-entry-document-trust.test.ts`: replays `pickup bar` 409108 `["N","3","ArrowRight","e","6","0"]` and `three parts` 509106 `["click:36","Cmd+3","Delete"]`, and "F12: the stored XML is what the document model exports…" (all failed before). Cause: the hybrid executor exported XML from the raw execution result, while the document state kept the normalized model, which splits rests at beats; the next edit anywhere re-exported them. The XML is now exported from the normalized model. With the fix, 120 fresh sequences (seed 9100) leave one fixture failing the new fixed-point invariant (F13); without it, five of six fail | fixed | iteration 3 |
| F13 | (fuzzer, new fixed-point invariant) A grace note was left before a rest when an edit replaced its main note: in replay 309111 `["click:73","0",".","e","6","Cmd+3"]` the half-note triplet built by `Cmd+3` overwrote the D5 that carried the grace. The importer reads a rest after a grace as `<forward>`, so the next round trip dropped a tuplet member. First diagnosed as missing tuplet stop markers; the diff showed the grace | `test/note-entry-grace-orphan.test.ts` (replay 309111 failed before; replay 307321 and a direct note-input case passed before and stay as guards). `executeCoreCommands` now removes a grace whose main event this edit turned into a rest or removed (MuseScore keeps graces on their chord); graces that already stood before a rest are left alone | fixed | iteration 6 |
| F14 | After voice-2 entry the exporter wrote a trailing `<backup>` with nothing after it; a re-export dropped it, so the file changed on the next unrelated edit. Replay: `single staff` 9105 `["click:918","Cmd+Alt+2","f"]` | `test/note-entry-stored-xml-stable.test.ts` (failed before). The exporter takes back the `<backup>` of a voice that wrote no event. The fuzzer now compares the stored XML with its re-export byte for byte after every action | fixed | iteration 9 |
| F16 | `0` outside note input inserted a rest after the selected note and pushed the bar later, cutting its last note (C D E F, `0` on D gave C D r E) | `test/note-entry-rest-key.test.ts` (2 of 3 failed before; the Undo case passed). `0` now starts note input at the selection and writes a rest of the armed value over it, the cursor moves after the rest. MuseScore `NotationInteraction::putRestToSelection` and `Score::enterRest` | fixed | iteration 8 |
| F17 | After `click:73 0 .` in the tuplet fixture, `e` entered nothing: a dotted quarter in front of a triplet was rejected with the internal text `insertNote: blocking-event:note:1:1:1:8/24`. Same cause as F19 | `test/note-entry-longer-value-overwrite.test.ts` "F17: a value that reaches into a tuplet…" (the entry was rejected before). The entry now overwrites and removes the tuplet as a whole; what is left of it becomes rests (MuseScore `Score::makeGap`: "We have to remove the complete tuplet"). A remaining rejection of this kind shows a sentence instead of the code | fixed | iteration 8 |
| F19 | (found while reproducing F17) In note input a value longer than the note at the cursor was rejected when a note followed in the bar: C D E F, cursor on D, `6 a` entered nothing, while `7 a` overwrote and tied across the barline | `test/note-entry-longer-value-overwrite.test.ts` (3 F19 tests, 2 failed before; the Undo case passed trivially). The keyboard path now overwrites with `replaceWithRest` + `insertNoteAt`, the pair the cross-barline path already used. MuseScore `Score::setNoteRest` → `makeGap` | fixed | iteration 8 |
| F20 | (low, spelling) A value that crosses the middle of a 4/4 bar is written as tied notes: a half note typed on beat 2 becomes quarter tied to quarter. MuseScore writes the entered value | Documented behaviour: `docs/note-input-parity-matrix.md` ("Rhythm spelling respects strong metric boundaries": entered values are split and tied where needed to expose the meter, the half-bar in 4/4 included) and `docs/keyboard-shortcuts.md`. Under the standing decision a documented deviation stays. See Decisions | not reproduced (documented behaviour, kept) | — |
| F18 | `e2e/notation-tools.spec.ts:1990` "eight-bar keyboard replacement preserves correction and MusicXML reopen" failed intermittently after reopening the exported `.mxl`: `page.evaluate: Execution context was destroyed, most likely because of a navigation`; the server log shows the main page loading again where passing runs call `apply-operations`. Introduced by `6ea4454` (F13): 8 of 12 passed there, 24 of 24 on `fe64f3d`, `2006cfa`, `db9011f`, `a2cfbcc` and `b1de120` | Bisection with `--repeat-each`. The grace prune read `graceNotes` without the `?? []` the rest of the code uses for documents that lack the field; with the guard 18 of 18 passed. The exact path that reached the prune without `graceNotes` is not proven | fixed | iteration 7 |
| F15 | 14 tests of the `regression` project of `e2e/app.spec.ts` failed on `fe64f3d`. Triage 2026-11-10: nine were stale setup (notation tools and right panel start collapsed; control titles name the platform's shortcut, e.g. `Voice 2 (Cmd+Option+2)`), two pressed US-layout shortcuts on a machine with a German layout (the app follows `navigator.keyboard`), two asserted the octave of a first note from before `d32b138` (clef middle line), one asserted a `Shift`+letter chord tone at the cursor instead of at the note just entered (documented in `docs/keyboard-shortcuts.md`). One is a real open question, moved to F15b | Helpers in `e2e/app.spec.ts` (`commandCenterButton`, `voiceButton`, `ensureNotationToolsOpen`, `ensureRightPanelOpen`), `e2e/support/keyboard-layout.ts` (`pinKeyboardLayout`), the changes listed under "Assertion changes". 13 of the 14 pass | fixed | iteration 12 |
| F15a | 14 tests of the `smoke` project of `e2e/app.spec.ts` failed on `6606032`. Triage: 13 stale setup as in F15. One real defect: a command-center command for a palette section ("palette transpose") opened the collapsed notation tools but not its section, because the request was sent before the palette was mounted | `e2e/app.spec.ts` "command center opens palette sections and focuses their controls" (failed before on the dialog). The request is cancelable and repeated until a mounted palette acknowledges it. Smoke project: 18 of 18 | fixed | iteration 12 |
| F21 | `e2e/app.spec.ts` "Little Walk Guitar + TAB visible ghost replaces beat 2 and builds a synchronized chord" was flaky: "could not find a fourth higher pitch after E5, B5, G5", 1 of 3 runs on `6606032`. The test went on while the last chord tone was still being committed and drawn, and gave each pitch lane two animation frames to show its ghost | The test waits for the chord tone in the document and for the render of that revision, and for the ghost of each lane (3 s, then the lane is skipped as before). Same assertions. 3 of 3 at load average 50 to 200, then 10 of 10 under six `yes` processes | fixed | iteration 17 |
| F22 | (fuzzer, byte invariant, `three parts` 1271115 `["click:569","Cmd+3","b"]`) A letter on a selected triplet rest outside note input replaced the unit with a plain note and left one orphaned triplet unit and dotted-64th rests | `test/note-entry-fixed-point.test.ts` replay and "F22". The letter now starts note input on that rest and takes the note-input path (tuplet unit entry) | fixed | iteration 9 |
| F22b | (`tuplets and graces` 1071113 `["3","N","T"]`) `T` or `0` with a value other than the unit's on a tuplet unit split the unit and orphaned the others; `T` also tied the grace note and copied it into the tied note | replay and two "F22b" tests. `replaceWithRest` on the first unit removes the tuplet as a whole (MuseScore `makeGap`); on a later unit it is rejected with a sentence. A rejected command now rejects its whole batch in `applyEditorCommands`. `T` leaves grace notes out of the tied chord | fixed | iteration 9 |
| F23 | (`grand staff` 871114 `["N","T","/"]`) A tie into a note with a grace note of the same pitch moved onto the grace on the next export | replay and "F23". The exporter ends a tie on the main note, whichever of the two is stored first | fixed | iteration 9 |
| F24 | (`transposing part` 971105 `["N","T","Cmd+c","Shift+e","Cmd+ArrowRight","Cmd+v"]`) Paste in bar 2 merged a tied pair in bar 1 whose second note carried a chord tone; the chord tone became a note of its own, the bar held five quarters and lost G5 on reopen | replay and "F24, F25". `collapseTiedFragmentsAcrossMeasures` skips onsets with chord tones | fixed | iteration 9 |
| F25 | Paste merged every tied pair of the voice into one value, anywhere in the score, and emptied trailing whole-rest bars | "F24, F25". The merge is limited to the pasted span; bars left out of the flattened timeline get their rests back | fixed | iteration 9 |
| F26 | (`tuplets and graces` 1071116 `["N","Delete"]`) Delete on a note with a grace note treated the grace as a remaining chord tone: the note went, the grace stood alone, the prune removed it and left a hidden gap (`<forward>`) | replay and "F26". `deleteTimedEvent` does not count grace notes as chord tones; the grace prune removes notes only | fixed | iteration 9 |
| F27 | (`three parts` 1271115 `["click:569","b","6","Cmd+3","b","g","T"]`) `T` onto a triplet unit of the armed value wrote the plain value: a chain of tied notes labelled 64th over the next units | replay and "F27". `insertTiedNote` writes into the unit with `editTupletUnit`; `replaceWithRest` of the unit's own value keeps the unit's time | fixed | iteration 9 |
| F28 | (`grand staff` 871114, 17 actions) A paste over the tied-to note left the tie on the note before it, because a grace note of the same pitch stood there until the end of the edit; the next edit in another voice removed it | replay and "F28". Graces are pruned before dangling ties | fixed | iteration 9 |
| F29 | (`pickup bar` 1171108, 16 actions) Undo of the first entry of a voice in a bar removed the cursor's lane and left note input without a cursor | replay and "F29". The cursor falls back to the event of another voice at that position and keeps its onset inside a longer rest | fixed | iteration 9 |
| F30 | (fuzzer, seeds 3305500 and 48200000) Seven replays, four causes: a plain note typed after a tuplet rebuilt the tuplet's rests as plain rests (`coalesceAdjacentRestsInMeasure`); a chord tone took the armed value instead of the chord's, so chords held tones of different length; a letter with another value on a tuplet unit, or a value starting before a tuplet and reaching into it, cut the tuplet; grace notes were beamed with the main notes in id order. Two further replays ("note input has no cursor" after a click) were artifacts of the fuzzer clicking with ids of a re-import; it now clicks with the ids of the live document | `test/note-entry-fixed-point.test.ts`: seven replays and four "F30" tests. Tuplet rests are kept by the rest merge; chord entry takes the chord's value; other values on a tuplet go through the overwrite pair (first unit: tuplet removed, later unit: rejected with a sentence); grace notes are left out of beam groups | fixed | iteration 10 |
| F32 | (fuzzer, seeds 91730000 and 15550000) Six replays: Delete or Backspace on a tuplet unit left plain rests of made-up values (16th, dotted 64th); `R` or copy of one chord tone pasted a chord tone without its note, shifted voice 2 by a beat and dropped D5; slur start and stop on one note changed order on re-export; a note typed at another voice's cursor inside a tuplet cut the tuplet; a chord tone on a note with a grace note took the grace note's value | `test/note-entry-fixed-point.test.ts`: six replays and four "F32" tests. Delete keeps a tuplet unit as a rest of its value; the clipboard promotes a lone chord tone to a note; slurs are written ends first, then by number; `insertNoteAt` rejects an insert that starts inside a tuplet or lands in its rest units; the chord value comes from the main note | fixed | iteration 11 |
| F33 | (fuzzer, `grand staff` 62140015, 12 actions) A bar appended during entry was built in the file by copying the bar before it, with its `<attributes>`: it carried that bar's `<divisions>` as it stood before the export. After a finer value in the bar before, the appended bar stated a grid of 8 while its notes were written on 48: the file reopened with wrong note lengths | replay and "F33". Bars cloned from a neighbour drop the copied `<attributes>`; their own come from the model | fixed | iteration 11 |
| F34 | (fuzzer, seed 7770000) `Q` on a tuplet unit turned it into a plain 16th plus a dotted-64th rest and broke the tuplet; `Shift+S` with the cursor inside a whole-bar rest of another voice lost the cursor | `test/note-entry-fixed-point.test.ts`: two replays and two "F34" tests. A value change on a tuplet unit stays inside the tuplet: shorter leaves a rest unit, longer takes following rest units of the same tuplet if they are used up exactly, anything else is rejected with a sentence (MuseScore `changeCRlen` works in the tuplet's time). The cursor fallback of F29 now also serves edits other than Undo | fixed | iteration 12 |
| F15b | `e2e/app.spec.ts` "note-input replace drag keeps one chord tone active and repitches it in place" showed a `chord` ghost in some runs and `replace` in others. Same cause as F4 | the test, 15 of 15 under CPU load after the F4 fix | fixed | iteration 14 |
| F35 | In note input a letter typed in another voice at an onset where that voice already had a note only changed the pitch: the armed value was not written and the cursor did not advance | `test/note-entry-cross-voice-value.test.ts` (1 of 2 failed before: the half note stayed a half; the Undo case is a guard). The letter now enters over that note like any entry in the input voice. MuseScore `Score::cmdAddPitch` → `setNoteRest` with the input state's duration. Rebuilding the F28 scenario for this showed that a paste over a note with a grace note kept the grace on the pasted note; the grace prune now follows the identity of the main note | fixed | iteration 13 |
| F36 | (found while diagnosing F4) At a click the editor looks for the drawn ghost with `container.querySelector('[data-testid="ghost-note-preview"]')`; the ghost overlay is a sibling of that container, so the lookup always returns null and the commit comes from the pointer lock (`visibleGhostPointerLockRef`), the ghost of the last pointer event. Question was whether a click right after a fast move can commit something that was never drawn for that place | `e2e/entry-trust.spec.ts` "F36: a click right after a fast move commits the preview of the place it lands on": 5 of 5, and 10 of 10 under CPU load. The pointer lock is the preview of the click position; the dead DOM lookup is left alone (see Decisions) | not reproduced | iteration 15 |
| F37 | (flaky test) `e2e/notation-tools.spec.ts:1325` "J cycles rendered enharmonic spelling with stable pitch, identity, and atomic history" failed in two pre-commit hook runs of iteration 14 while the machine was loaded (load average about 20, hook runs of 6.1 and 8.5 min instead of 3.1): `boundingBox()` of the first notehead was null right after `J`, read while the score was being re-rendered. At normal load the whole file passes 51 of 51 with the iteration-14 change and 51 of 51 without it, and the test alone 12 of 12. A keyboard-only test, not touched by the hover change. The test should wait for the re-render before it reads the box | the two hook logs. The test now waits until the canvas shows the document revision (`data-rendered-revision`) and polls the notehead box; the assertion (more than 3 px) is unchanged. 10 of 10 under six `yes` processes | fixed | iteration 17 |
| F38 | (found by the mouse corpus, M7) After Undo of a mouse-entered note the next hover at that onset showed a `chord` ghost on the rest that was left, and the click committed nothing. The editor remembered the last mouse commit to build chords on it and never checked that its note still existed | `e2e/entry-trust.spec.ts` "F38: after Undo of a mouse-entered note the next click in that bar commits what its ghost shows" (failed before: ghost mode `chord`). The remembered commit is dropped when the document no longer has a note at its onset (`recentCommitStillHasNote` in `components/ScoreEditor.tsx`) | fixed | iteration 17 |
| F39 | (found by the mouse corpus, M7) In a score with a pickup bar the mouse preview was missing in most of every bar or drawn in the bar before, and before M4 a click in bar 2 entered its note in bar 3. OSMD counts an implicit first bar as its bar 0 and every later bar one too low; `GeometryProxy.graphicalMeasureNumber` took that count before the MusicXML number, so each bar got the rectangle of the bar after it (overlays `1: 304+131, 2: 435+80` for bars drawn at `169+136, 304+132`) | `test/render-pickup-measure-number.test.ts` (failed before: 0 instead of 1); `e2e/entry-mouse-corpus.spec.ts` pickup fixture, which also asserts that the ghost is drawn inside the bar it names. The MusicXML number comes first | fixed | iteration 18 |
| F40 | (flaky unit test) `test/user-visible-note-editor.test.ts` "note input arrows repitch the active tone after newly entered chord tones regenerate entity ids" failed once in a full `npm test` run of iteration 18 and passed 9 of 9 alone, with and without the changes: new entity ids carry `Date.now()`, and two edits inside one millisecond got the same id | the test gives every edit its own millisecond (`context.mock.method(Date, 'now', …)`); same assertions | fixed | iteration 18 |
| F41 | (found while tracing the corpus) The sentence that explains a rejected entry never reached the screen: `editorError` went into the debug diagnostics only. The prompt's rule is that a rejected action gives visible feedback | `e2e/entry-trust.spec.ts` "F41: a rejected entry says why on screen and moves nothing" (before: no `entry-rejection` element). The message is shown fixed over the page (`role="alert"`), moves nothing, and goes with the next accepted edit | fixed | iteration 18 |
| F42 | (found by the corpus at 200 %) When the score scrolled under a resting pointer (wheel, or the view following the caret after Undo) the drawn preview stayed where it was, and the next click entered the pitch that now lay under the pointer: ghost C5, committed A4 | `e2e/entry-trust.spec.ts` "F42: a preview does not stay on screen when the score scrolls under the resting pointer" (failed before). A scroll clears the preview and the pointer lock; the next pointer event draws the preview of the new place | fixed | iteration 18 |
| F43 | (flaky test, known since session 1) `e2e/app.spec.ts` "file lifecycle covers library open, save-as, downloads, and new-file reset" timed out waiting for the ABC download in some runs. First diagnosis (iteration 18): the route waits for a hanging MuseScore command line; true and fixed (`test/export-abc-route.test.ts`, 25 s before, 1.7 s after; the wait ends on the route's own timer of 10 s), but not the cause: the test failed again in iteration 19 with the route answering in 1.4 s. The server log shows `POST /api/export-abc 200` followed at once by a new `GET /nex-note-app`: the dev server compiles an API route on its first call and reloads every open page, and a reload between the answer and the download loses the download. It happens in the first run after a change that the route's bundle sees | Warming both export routes before the page opens was not enough (4 of 5, then 4 of 5 again): the trace of a failing run has four `[Fast Refresh] rebuilding` messages and a second `[HMR] connected`, caused by what the test itself opens (library, embedded previews). The test now asks for the download again when none arrived within 20 s and the renamed score is back; the assertion on the file name is unchanged. Evidence in the iteration log | fixed | iteration 19 |
| F44 | (stale tests) Three `@smoke` tests of `e2e/inline-chord-visibility.spec.ts` looked up the command button by the title `Commands (Cmd/Ctrl+K)`, which the app has not used since the platform-specific titles; they fail on `75c5e86` without any change. The file was not run in sessions 1 and 2 | the three tests on `75c5e86` (1 of 1 failed), then 4 of 4 in the file with the title pattern `Search commands (` | fixed | iteration 19 |
| F55 | (flaky or new, not settled) `e2e/notation-tools.spec.ts:2000` "eight-bar keyboard replacement preserves correction and MusicXML reopen" failed once in the pre-commit run of the documentation commit after iteration 26, at a load average of 12: `expect.poll(readPassage).toEqual(expected)` at line 2041, all 17 lines of the passage different. Not the reload pattern of F18 and F50 (`Execution context was destroyed`). The commit changed documentation only. The same file passed 51 of 51 in the hook runs of `5c9b452`, `a960388`, `fbc8860`, `ef42d1f`, in the 194-test run on iteration 25 and in the hook run right after the failure. Since iteration 25 the redraw after a typed note starts one frame later; whether that makes this test's 5 s poll too short under load is not established | the hook log of the failed run (1 of 51); next: the test alone with `--repeat-each=10` under six `yes` processes, on `ef42d1f` and on `b6992c9`, and the passage it reads when it fails | open | |
| E1 | (seen in a popover screenshot) A hairpin over a whole bar is drawn as a short wedge at the start of the bar: its stop stands at the end of the bar, where no note is | | fixed as PG4 of the first-class editor ledger (`test/engraved-xml.test.ts`) | |
| K12 | (found while rebuilding a replay for K1) A letter typed on a selected rest took its octave from the middle line of the clef, although the voice had notes before the rest: after C5 D5 E5 and a deleted F5, `g` gave G4; through `N` the same letter gave G5 | `test/entry-keyboard-flow.test.ts` "K12" (failed before: G4). Both ways of starting note input on a rest use the note before it in the voice | fixed | iteration 21 |
| F45 | (found by the fuzzer, seed 21110201, after K1 made the value keys reach a selection) A value addressed to a selected grace note changed the main note at the same onset: `.` on the grace E5 before a quarter D5 made the D5 a dotted eighth and left a sixteenth rest; `R` after that broke the triplet behind it. The core command looked up "the events at this onset" and ignored which event was addressed; the toolbar's value buttons had the same path before K1 | `test/entry-keyboard-flow.test.ts` "F45: a value key on a selected grace note changes the grace note and leaves the main note alone" (before: `D5 16th` for `D5 quarter`) and the replay `runSequence("tuplets and graces", 21410220, ["click:11","ArrowLeft",".","R"])` in `test/note-entry-fixed-point.test.ts`. A value on a grace note changes how the grace note is drawn (MuseScore handbook, "Grace notes": select it and choose a duration); a value on the main note leaves its grace notes alone | fixed | iteration 21 |
| F46 | (found by the pre-commit file, caused by K1 in the working tree, never committed) `Ctrl+W` and `Ctrl+Q` reached the `W` and `Q` value keys: closing a score with a note selected doubled the note first, and the close then stopped at the unsaved-changes question | `e2e/notation-tools.spec.ts` "closing the score cancels an audition waiting for MIDI" failed on the K1 working tree (1 of 1) and `test/entry-keyboard-flow.test.ts` "K1: Cmd+W and Cmd+Q are not value keys". `Q`, `W`, `Shift+Q`, `Shift+W` now require that neither Cmd/Ctrl nor Alt is held | fixed | iteration 21 |
| F47 | (found by the fuzzer, seed 21110347; also on `1a2f914`) A rest of the unit's own value typed on a tuplet unit took its value from the unit's sounding time, and a third of a whole note has no name: the first unit of a half-note triplet became a `64th` in the triplet. Eighth-note triplets were hit as well when the rest was the first entry (`click Cmd+3 N 0` gave `r 64th{3:2}` on `1a2f914`) | `test/entry-keyboard-flow.test.ts` "F47: a rest typed on a unit of a half-note triplet is a half-note unit" (failed before) and the replay `runSequence("single staff", 21110350, …)` in `test/note-entry-fixed-point.test.ts`. The rest keeps the unit's value | fixed | iteration 21 |
| F48 | (found by the same replay; also on `1a2f914`) A chord tone added to a tuplet unit that has a grace note left the tuplet: the editor asked "what stands at this onset", got the grace note, saw no tuplet and wrote a plain note of that name, which is longer than the unit and ran into the next one (`G 64th` tied into a rewritten following unit) | `test/entry-keyboard-flow.test.ts` "F48: a chord tone added to a tuplet unit behind a grace note belongs to the tuplet" (before: `+G4 eighth` without `[3:2]`). A lookup by position now gives the note or rest that takes time there; a grace note is found by its own id only (`findEventReference`) | fixed | iteration 21 |
| F49 | (found by the fuzzer, seed 22110501; reachable since K1) A value key on a unit of a tuplet inside a tuplet grew the note through the inner tuplet into rest units of the outer one: the inner tuplet kept one member, and the file changed on a re-export (`time-modification` 9:4 on the notes after it) | `test/entry-keyboard-flow.test.ts` "F49: a value key on a unit of a tuplet inside a tuplet is rejected with a sentence" and the replay `runSequence("tuplets and graces", 22410576, …)` in `test/note-entry-fixed-point.test.ts` (both failed before). The value of such a unit is not changed; the sentence for a value that does not fit a tuplet is shown | fixed | iteration 22 |
| F50 | (flaky test, same cause as F43) `e2e/notation-tools.spec.ts` "eight-bar keyboard replacement preserves correction and MusicXML reopen" failed once in the run of iteration 22 with `page.evaluate: Execution context was destroyed, most likely because of a navigation`, at the read right after the `.mxl` download: the dev server had compiled the export route for the first time after a change to `src/` and reloaded the page | 1 of 157 in the full run; the file alone on the same tree: 51 of 51. The read that lands in the reload is taken again (`.catch(() => null)` inside the poll); the assertions are unchanged | fixed | iteration 22 |
| F51 | (found by R5 in the browser) After `Delete` or `Cmd+X` the selection was empty until the next render, when the selection anchor restored it. A key typed in between met no selection: `Cmd+X` `Left` `Cmd+V` pasted one beat off | `e2e/reference-tasks.spec.ts` R5 (failed before: the phrase landed on beat 3). The rests that are left are selected at once; after a cut the selection is the first of them, so Paste puts the music back and Right is the next beat | fixed | iteration 23 |
| F52 | (found by R6) A tempo mark typed as `Allegro q=120` stored the metronome number only; the word was lost. A tempo mark written by another program as words and metronome in one direction lost its number on import | `test/inline-entry-core.test.ts` "F52: a tempo mark with a word and a metronome number keeps both" (failed before). The word is kept on the metronome direction (`DirectionNode.text`), exported as `<words>` and `<metronome>` in one `<direction>` and read back from that form | fixed | iteration 23 |
| F53 | (found by R4) Copy and paste between parts that transpose differently kept the written pitch: a flute phrase pasted into a clarinet in B flat sounded a major second lower | `test/entry-keyboard-flow.test.ts` "F53: a phrase copied to a transposing part keeps its sounding pitch" (failed before: `C5` for `D5`). The clipboard carries the transposition of its source part; paste moves the written pitch by the difference, as MuseScore, Dorico and Finale do | fixed | iteration 23 |
| F54 | (found by R3) A slur over a selection that crosses a barline was not written: the last note was looked up in the bar of the first one | `test/inline-entry-core.test.ts` "F54: a slur over a selection that crosses a barline is written" (failed before). The far end of a slur, a slur placement and the stop of a hairpin, pedal or octave line are looked up in the part, not in the bar of the start | fixed | iteration 23 |
| K11 | A value other than the unit's could not be typed inside a tuplet: on the first unit the tuplet was removed, on a later unit the entry was rejected. MuseScore writes the value inside the tuplet and lets the rest go on after it, tied (`Score::setNoteRest`, `Score::makeGap`: "gap does not exceed measure or scope of tuplet") | `test/note-entry-fixed-point.test.ts` "K11" (four tests), `test/entry-long-values.test.ts` "K11" (pointer). `planValueInsideTuplet` in the core makes the room, `buildTupletValue` writes the pieces for letters, MIDI, touch, pointer and rests. Refused as before: a unit inside two tuplets, and a value whose rest would start in another tuplet | fixed | 2026-12-25 |
| F31 | With the cursor past a note that fills the last bar, `Cmd+3` replaced that note with tuplet rests | `test/note-entry-rest-key.test.ts` "F31" (failed before: the whole note was gone). The tuplet is rejected with a sentence; the next letter still continues in a new bar. MuseScore has no chord or rest at that position and does nothing | fixed | iteration 13 |

### P1. Speed

| ID | Finding | Reproduction test | Status | Commit |
| --- | --- | --- | --- | --- |
| S1 | Visible edit 455/495 ms at 512 notes, 3,851/4,781 ms at 4,096 (dev server, Sept 2026). Production baseline of session 4: 227/241 at 512, 911/977 at 2,048, 2,100/2,357 at 4,096 | T3 (table under "Latency") and `e2e/entry-pending.spec.ts` (4 tests; before: no `pending-note` element). Step 1 of the prompt is built: a note typed or played is drawn at once by the editor at the place the caret stood on (`src/score-input/pending-entry.ts`, `components/PendingNoteGlyph.tsx`), the old drawing and the caret stay until the new drawing replaces them in one frame, and the maps are no longer rebuilt from the old drawing before that frame. Typed notes are on screen within 34 / 52 / 90 ms (p95) at 32 / 512 / 2,048 notes and 172 ms at 4,096 (budget 150). Not covered: a rest, Delete, Undo, a value change and a note typed into a bar its own entry appends still wait for the whole score to be drawn again. Steps 2 and 3 are not connected; see Decisions | blocked (owner: choose an option under Decisions, "Gate 3") | `5c9b452` |
| S2 | Every edit runs the semantic command over the whole document and re-renders the whole OSMD score | T3: semantic command 15 / 54 / 111 ms and the drawing of the score 285 / 1,043 / 2,366 ms at 512 / 2,048 / 4,096 notes, both proportional to the score. Built for steps 2 and 3, tested, not yet used by the score view: `src/render-bridge/osmd/render-window.ts` (`test/render-window.test.ts`, 8 tests) cuts the bars of whole systems out of the stored MusicXML as a file of its own, with the divisions, key, time signature, clefs, staves and transposition that hold at its first bar | blocked (owner: same decision as S1) | `5c9b452` |
| S3 | Every edit exported the whole score through the DOM of its source XML: each bar was deep-copied with all its notes and then emptied, every bar lookup scanned a live `getElementsByTagName` list (quadratic in the number of bars), and the source XML of the edit before was parsed again. 92 % of the command path at 4,096 notes (`node --cpu-prof` on `scripts/benchmark-note-entry.ts`) | benchmark table under "Latency": 1,579 → 199 ms median at 4,096 notes, 92 → 29 ms at 512. Bars are copied without their content, indexed once per part and export, and the parsed document of the last export is reused when the next export starts from its XML. The fuzzer compares the cached path with a fresh parse after every action: 900 fresh sequences pass (seed 44120000) | fixed | iteration 15 |

### P2. Orientation

| ID | Finding | Reproduction test | Status | Commit |
| --- | --- | --- | --- | --- |
| O1 | No keyboard caret: nothing marked where the next note would land | `e2e/entry-orientation.spec.ts` "O1: a caret marks the input position from N on and follows every entry" and "O1: the caret follows Undo and a click on another bar" (before: `note-input-caret` did not exist; probe of iteration 12 read `caret: null`). The caret is drawn in `components/ScoreEditor.tsx` from the rendered snap grid at the cursor's onset, over the cursor's staff, in the voice colour (`VOICE_COLOURS`), for keyboard, mouse and MIDI entry; inside a longer rest it is placed by time between its neighbours; the viewport scrolls to keep it in view | fixed | iteration 16 |
| O2 | The armed state was invisible with the tools panel closed | `e2e/entry-orientation.spec.ts` "O2: the note-input bar shows what is armed and follows every change" (before: `note-input-bar` did not exist). `components/NoteInputBar.tsx`: value, dot, accidental, voice, entry mode and tuplet, each a control, at the right end of the always-present row under the toolbar, so it moves nothing (the F2 canvas test covers `N`). First placed in the toolbar row, where it pushed "Note Input", "MIC REC", "Lead" and "Layout" out of view at 1280 px; moved after looking at the screenshot | fixed | iteration 16 |
| O3 | Cryptic labels (`INS`, `CHD`, `STEP`, `DUR`, `LEAD`); wrong "Multi-voice" hover label; inspector has no note properties | `e2e/entry-orientation.spec.ts` "O3: the mode buttons carry musical words, and the preview names what a click will do" and "O3: the inspector shows the properties of the selected note" (before: the labels were there, the preview said `Multi-voice`, `inspector-note-properties` did not exist). The buttons read `Standard`/`Replace`, `Chord`, `Keys`, `Pitch first`, `Lead sheet` (translated); the chord preview says `Add to chord`; `Multi-voice input` is `Chord input`; the Inspector opens with one plain sentence and shows pitch, value, position and voice of the selected note with controls for stem and visibility (`setNoteStyle` takes `hidden`) | fixed | iteration 18 |
| O4 | View-follow during long entry not established; status line shows a raw fraction | `e2e/entry-orientation.spec.ts` "O4: the caret stays in view through long entry at 200 % zoom" (page and continuous view, 64 notes over 16 bars, caret inside the viewport and in the cursor's bar after every key) and "O4: the status line names bar, beat, pitch and value of the selection" (before: `Rest · Flute · M1 · Staff 1 · Voice 1 · 0/48`). `src/score-input/position-label.ts`, `test/position-label.test.ts`; the status reads `Bar 1, beat 2.5 · F♯5 · Eighth note · Flute · Voice 1` | fixed | iteration 18 |
| O5 | (found by R3) In a grand staff with a pickup bar the note-input caret was not drawn in the lower staff from the third bar on. Cause, found with the probe of the row (`Cmd+Home N Alt+Down 5 0 6 . c` on the start score of R3): not the caret but the stored file. The file numbers its pickup 0; the stored file numbers bars from 1; the document kept the numbers it was read with, and the export looked up each bar of the stored file by them. From the second export on every bar was built from the bar before it and the pickup from nothing, so what the export does not write itself moved one bar later with every edit: `<staves>2</staves>` left the first bar, the renderer read a part of one staff (`GraphicSheet.MeasureList` rows of one entry), and the lower staff had no geometry. The same shift followed any inserted or deleted bar, and a bar inserted before bar 1 of a piano score lost `<staves>` at once. `src/render-bridge/osmd/layout-render-xml.ts` looks bars up the same way (system and page breaks on the wrong bar) | `test/export-bar-templates.test.ts` (3 tests, all failed before: `<staves>` in bar 2; the document names bars `1:0, 2:1, 3:2`; no `<staves>` after an insert before bar 1), `e2e/entry-orientation.spec.ts` "O5: the caret follows entry in the lower staff of a piano score with a pickup bar" (the probe before: `caret: null` after `c` and `g`, staff details `["1:P1"]`), `e2e/reference-tasks.spec.ts` R3 without `fixme` on US, UK and German keyboards. After every export the document takes over the bar numbers of the exported file (`adoptExportedMeasureNumbers`); what the first bar says about the part as a whole (staves, brace, instruments, staff details, transposition) stays with the first bar when another bar takes its place; children of `<attributes>` are created in MusicXML order | fixed | `b6992c9` |

### P3. Keyboard flow

| ID | Finding | Reproduction test | Status | Commit |
| --- | --- | --- | --- | --- |
| K1 | Normal mode: `1`–`9`, `Q`, `W`, `.` did not change a selected note; they armed the next value | `test/entry-keyboard-flow.test.ts` (2 K1 tests, failed before). Outside note input the keys change the selected note or rest through `changeNoteDuration` (shorter leaves rests, longer overwrites: `Score::changeCRlen`) and arm the value; a value that does not fit says so on screen | fixed | iteration 21 |
| K2 | No diatonic step; `Alt+Shift+Up` moved an octave | `test/entry-keyboard-flow.test.ts` "K2" (failed before). `Alt+Shift+Up/Down` moves the selection or the note just entered by a step of the key at that bar (MuseScore `pitch-up-diatonic`, `pitch-down-diatonic`) | fixed | iteration 21 |
| K3 | `Backspace` in note input deleted the event at the cursor, not the note just entered | `test/entry-keyboard-flow.test.ts` "K3" (failed before). The note or chord just entered becomes a rest and the cursor stands on its place; again steps further back (MuseScore `Score::cmdDeleteSelection`: the input position goes to the deleted chord) | fixed | iteration 21 |
| K4 | No lyric entry mode. Handbook: `Ctrl+L`; Space next syllable, `-` hyphen, `_` melisma, Down next verse | `e2e/entry-popover.spec.ts` "K4: lyrics are typed under the notes: Space, hyphen, melisma and a second verse" (before: no popover; lyrics only in Inspector fields, always `single`), `test/inline-entry-navigation.test.ts`, `test/inline-entry-core.test.ts` (melisma line; failed before: `Invalid command: setLyricLine`). `Cmd/Ctrl+L` opens the entry under the note; syllables are `single`, `begin`, `middle`, `end` by their hyphens; `_` writes an extender that ends on the last note it passes; a second `Cmd/Ctrl+L` on a note with verse 1 starts verse 2 | fixed | iteration 19 |
| K5 | No entry at the cursor for dynamics, hairpins, tempo, key, time, clef, text, rehearsal marks, octave lines, repeats, barlines. The key list had six majors and applied to bar 1 only | `e2e/entry-popover.spec.ts` (three K5 tests), `test/inline-entry.test.ts` (the typed language), `test/inline-entry-core.test.ts` (failed before: a key at bar 9 changed bar 1, a start repeat only at bar 1, a clef change hit staff 1 of every part, text only on beat 1). One popover (`components/InlineEntryPopover.tsx`, `InlineEntryHost.tsx`, parser `src/score-input/inline-entry.ts`): `Alt+Shift+D` dynamics and hairpins, `Cmd+T`, `Cmd+Shift+T`, `Cmd+E`, `Cmd+M`, `Alt+Shift+T` tempo, `Alt+Shift+K` key (any key by name or count, from the bar of the cursor), `Alt+Shift+M` time, `Alt+Shift+C` clef, `Alt+Shift+R` repeats, barlines, endings, `Alt+Shift+O` octave and pedal lines. Every kind has a Command Center entry ("Type at the cursor: …") with its shortcut | fixed | iteration 19 |
| K5a | (rest of K5) `<` and `>` did not write a hairpin directly (MuseScore `add-hairpin`, `add-hairpin-reverse`); `>` was taken by the accent key `Shift+.` | `test/entry-hairpin-keys.test.ts` (3 tests, all failed before). `<` and `>` write a hairpin over the selection or the note just entered, up to the end of its last note; the accent is `Shift+V`, tenuto also `Shift+N`, marcato also `Shift+O` (MuseScore `shortcuts.xml`); Command Center entries for both hairpins | fixed | iteration 20 |
| K5b | Ornaments, tremolo and arpeggio have core commands and no user interface | | fixed as WF6 of the first-class editor ledger | |
| K6 | Chord symbols: Space/Tab advance not established | `e2e/entry-popover.spec.ts` "K6: chord symbols are typed in one flow …", `test/inline-entry-navigation.test.ts`. `Cmd/Ctrl+K` uses the shared popover: Space to the next beat, note or rest, Shift+Space back, Tab or `Cmd+Right` to the next bar, `;` and `:` by beat, `Cmd+1` to `7` by a note value. MuseScore: handbook chord-symbols page and `navigateToTextElementInNearMeasure` | fixed | iteration 19 |
| K7 | No way to move notes to another voice from the keyboard. MuseScore: `voice-1` … `voice-4` (Ctrl+Alt+1–4) in normal mode move the selected notes (`Score::changeSelectedElementsVoice`) | `test/entry-keyboard-flow.test.ts` (3 K7 tests; 2 failed before) and `e2e/entry-trust.spec.ts` "K8 and K7: …". Outside note input the key moves the selected notes to the voice where it has rests, or into a chord of the same value; rests stay behind; articulations and ties between moved notes go along. Other music in the way, or a tuplet unit: nothing moves, a sentence says why. Slurs and lyrics of the moved notes are not carried (the notes are written anew in the target voice) | fixed | iteration 22 |
| K7b | No beam commands, exchange voices, select similar, selection filter | | fixed except the selection filter | Beams: `setBeam` (WF5). Exchange voices: core command `exchangeVoices`, six commands in the Command Center. Select similar: `Edit > Select more…`, `src/score-core/query/select-more.ts`. `test/spread-staves.test.ts`, `test/select-more.test.ts`, `e2e/select-more.spec.ts`. Open: a filter that leaves marks, lyrics or chord symbols out of a copy |
| K8 | No keys for insert, append, delete bars. Handbook: `Ins`, `Ctrl+B`, `Ctrl+Del`. Found on the way: deleting bar 1 lost clef, key, time signature and divisions of the score; a bar appended after a pickup had the pickup's length; every new bar repeated clef, key and time signature in the file; the last bar of a score could be deleted | `test/measure-keys-core.test.ts` (8 tests; 6 failed before), `test/entry-keyboard-flow.test.ts` (3 K8 tests, failed before), `e2e/entry-trust.spec.ts` "K8 and K7: …". New core command `insertMeasureBefore`; `deleteMeasure` carries what the bar says about divisions, key, time and clefs to the bar after it, ends ties into the bar and is rejected for the last bar; `Insert`, `Cmd/Ctrl+B`, `Cmd/Ctrl+Delete` in the editor. More than one bar: repeat the key, or select a range for delete | fixed | iteration 22 |
| K13 | (found by R5) The arrow keys stopped at the last note of a second voice: `Right`, `Left`, `Cmd+Right` and `Cmd+Left` did nothing where the voice does not go on | `test/entry-keyboard-flow.test.ts` "K13: the arrow keys leave a voice that ends…" (failed before). Navigation goes on in the first voice of the same staff | fixed | iteration 23 |
| K14 | (found by R4) `Cmd+Home` and `Cmd+End` in a score with several parts went to whichever part had the alphabetically first pitch name at that position (a rest of the second part) | `test/entry-keyboard-flow.test.ts` "K14: Cmd+Home and Cmd+End go to the first and the last position of the top staff…" (failed before). MuseScore `first-element` / `last-element` | fixed | iteration 23 |
| K15 | No way to extend a selection by bars. MuseScore `select-next-measure` / `select-prev-measure` (Ctrl+Shift+Right / Left) | `test/entry-keyboard-flow.test.ts` "K15: …". `Cmd/Ctrl+Shift+Right` extends the selection to the first note of the next bar, `Cmd/Ctrl+Shift+Left` takes it back (they extended by one note before) | fixed | iteration 23 |
| K16 | (found by R4) `Alt+Up` / `Alt+Down` stopped at the border of a part, and needed an event at the very same onset | `test/entry-keyboard-flow.test.ts` "K16: …" (failed before). The keys go through chord, voices, staves and parts; a staff without an event at that onset offers what sounds there. MuseScore `up-chord` / `down-chord` | fixed | iteration 23 |
| K17 | (found by R3) In note input the arrow keys, `Cmd+Left/Right` and `Cmd+Home/End` reset the input voice to the voice of the event they landed on, so voice 2 could not be taken to another bar | `test/entry-keyboard-flow.test.ts` "K17: in note input the arrow keys move the cursor and keep the chosen voice" (failed before). A click and `Alt+Up/Down` still take the voice of their target | fixed | iteration 23 |
| K9 | Shortcuts not user-configurable | `e2e/own-keys.spec.ts`, `test/own-keys.test.ts`; `src/score-input/own-keys.ts` | fixed | working tree 2026-12-25 |
| K10 | Only one of four scripted keyboard passages exists | | closed 2026-12-29: replaced by R1 to R6 and the jobs J1 to J5 (`test/support/job-keys.ts`) | |

### P4. Mouse flow

| ID | Finding | Reproduction test | Status | Commit |
| --- | --- | --- | --- | --- |
| M1 | No context menu on score elements | `e2e/context-menu.spec.ts` | fixed | before 2026-12-25 |
| M2 | No rectangle selection | `Shift` and a drag over the paper | fixed | before 2026-12-25 |
| M3 | Palettes: click only, no drag, no search, missing items | Search exists; breath marks, caesura, inflections, glissandi and string marks added on 2026-12-25. No drag from the palette onto the score | open | |
| M4 | Plain click on an existing note in note input replaces it. Handbook: "clicking will add notes to the chord"; "To replace existing notes instead, hold Shift". Before the change the outcome depended on where the pointer stood around the notehead: left of it the click inserted and pushed the rest of the bar later (over the barline in a full bar), on it or right of it it added a chord tone or inserted, out of reach of every notehead it opened an insert point; `Shift`+click inserted | `test/pointer-click-musescore.test.ts` (4 of 6 failed before, plus the value rule). MuseScore `NoteInput::putNote`: a click writes over a rest, adds to a chord of the armed value, replaces a note of another value; `Shift`+click replaces, `Alt`+click adds a chord tone whatever the value, `Cmd/Ctrl+Shift`+click inserts; the pointer belongs to the nearest onset of the bar. The corpus (M7) is the browser evidence | fixed | iteration 18 |
| M4a | A click on a pitch that the chord at that onset already has wrote the pitch into the chord a second time. MuseScore removes the tone when the chord has more notes and does nothing when it is the only one (`NoteInput::putNote`) | `test/pointer-click-musescore.test.ts` "M4a: a click on a tone the chord already has removes it; on the only note of the chord nothing happens" (failed before: two E5 in the chord). `placeNoteAt` in `hooks/useNoteEditor.ts`; one Undo step | fixed | iteration 18 |
| M4b | A press on a note at its own pitch while another value is armed selects the note (and starts a drag) although the preview says `Replace`; MuseScore writes the armed value over it. The drag to repitch in note input is a Nex Note feature that the same press starts | A click on the notehead writes the armed value (`e2e/entry-mouse-corpus.spec.ts`) | fixed | before 2026-12-25 |
| M5 | Mouse entry rejects values longer than the bar; keyboard splits and ties | `src/score-input/long-values.ts`, one path for key, MIDI, touch and mouse; `e2e/mouse-long-values.spec.ts` | fixed | working tree 2026-12-25 |
| M6 | Spanner end handles not surveyed | Handles on hairpins, slurs, octave, pedal and text lines (`e2e/span-handles.spec.ts`) | fixed | working tree 2026-12-25 |
| M7 | Mouse corpus matrix not built | `e2e/entry-mouse-corpus.spec.ts` with `test/support/mouse-corpus-fixtures.ts`: ten textures (treble, bass, alto and tenor clef, clef change, pickup, dense two-voice, tuplet, grace, grand staff with three ledger lines above and below) in page and continuous view at 50, 100 and 200 %. For every click: no change on hover, the ghost is drawn in the bar it names, the click adds what the ghost showed (pitch, onset, bar, staff, voice, value), nothing twice, the canvas keeps its place in the scrolled content, Undo restores the fixture. It found F38 and F39 and the M4 cases | fixed | iteration 18 |

## Latency

Production build, headless Chromium on the owner's Mac, 30 samples per size, milliseconds as
median / p95. The machine was in use during every run (load average 7 to 24), so the numbers are
upper bounds; compare columns measured in the same hour only.

| Stage | 32 notes | 512 notes | 4,096 notes | Run |
| --- | --- | --- | --- | --- |
| Visible edit (`input-to-note-frame`), budget p95 100 / 100 / 150 | 46 / 67 | 413 / 433 | 5,640 / 6,712 | `879ac43`, with trace and video |
| Visible edit | 46 / 105 | 728 / 935 | 3,623 / 8,858 | `879ac43`, without trace and video, load about 10 |
| Pointer preview (`input-to-preview-frame`), budget p95 33 | 33 / 34 | 33 / 36 | 184 / 388 | `879ac43`, with trace and video |
| Pointer preview | 32 / 34 | 33 / 33 | 29 / 40 | `879ac43`, without trace and video |
| Semantic command | 5 / 7 | 66 / 69 | 838 / 1,606 | `879ac43`, with trace and video |
| OSMD load + render | 14 / 31 | 140 / 157 | 1,781 / 2,737 | `879ac43`, with trace and video |

Reading: the pointer preview meets its budget at 32 and 512 notes and is close at 4,096 once the
test tool no longer records a trace. The visible edit misses its budget from 512 notes on. The
measured stages explain about half of it; the rest is React work and the rebuilding of the edit
maps after the render.

### Session 4: gate 3 attempt (2026-11-11)

Production build, `next start`, headless Chrome without trace and video (T3; the run now has a fourth
size, 2,048 notes: 64 bars in 4 parts), 30 samples per size, median / p95 in ms. Every run of this
table was started at a load average below 4; the load at start and end is in the last column. The
visible edit and the pointer preview are measured to the second animation frame after the change
(`markInputFeedback`), which adds one to two frames (17 to 33 ms) to what the eye sees.

| Run | Stage | 32 notes | 512 notes | 2,048 notes | 4,096 notes | Load (start, end) |
| --- | --- | --- | --- | --- | --- | --- |
| Baseline, iteration 24 code | Visible edit (`input-to-note-frame`), budget p95 100 / 100 / 150 / 150 | 44 / 53 | 227 / 241 | 911 / 977 | 2,100 / 2,357 | 3.5, 5.9 |
| | Pointer preview (`input-to-preview-frame`), budget p95 33 | 30 / 36 | 33 / 36 | 31 / 35 | 29 / 33 | |
| | Semantic command | 1 / 2 | 12 / 14 | 41 / 48 | 82 / 94 | |
| | Layout projection | 1 / 2 | 9 / 11 | 30 / 35 | 59 / 68 | |
| | OSMD load | 2 / 3 | 15 / 17 | 58 / 65 | 120 / 143 | |
| | OSMD render | 10 / 20 | 86 / 97 | 385 / 432 | 967 / 1,112 | |
| Step 1a: pending note (first form) | Visible edit: pending note on screen (`input-to-pending-frame`) | 30 / 35 | 76 / 94 | 246 / 315 | 536 / 567 | 3.7, 5.9 |
| | Pending note written to the page (`input-to-pending-commit`) | 15 / 19 | 24 / 37 | 66 / 74 | 115 / 129 | |
| | Score drawn again (`input-to-note-frame`) | 62 / 66 | 254 / 321 | 980 / 1,172 | 2,176 / 2,471 | |
| Step 1b: pending note, and no rebuild of the maps from the old drawing | Visible edit: pending note on screen | 27 / 35 | 34 / 52 | 73 / 86 | 123 / (357) | 3.9, 15.9 |
| | Pending note written to the page | 14 / 21 | 24 / 39 | 64 / 70 | 114 / (336) | |
| | Score drawn again | 60 / 68 | 213 / 237 | 799 / 869 | 1,966 / (6,632) | |
| | Pointer preview, budget p95 33 | 32 / 34 | 31 / 33 | 30 / 32 | 30 / (36) | |
| | Semantic command | 1 / 2 | 13 / 14 | 47 / 52 | 90 / (261) | |
| | OSMD load, OSMD render | 2 / 3, 9 / 21 | 18 / 21, 88 / 100 | 60 / 66, 390 / 427 | 126 / (476), 1,085 / (3,532) | |
| Iteration 25 as committed (the old drawing's overlays stay during the redraw; pending note for keyboard and MIDI only) | Visible edit: pending note on screen, budget p95 100 / 100 / 150 / 150 | 27 / 34 | 37 / 52 | 85 / 90 | 155 / 172 | 3.7, 2.2 |
| | Pending note written to the page | 14 / 21 | 27 / 38 | 74 / 78 | 146 / 160 | |
| | Score drawn again | 62 / 69 | 285 / 319 | 1,043 / 1,170 | 2,366 / 2,739 | |
| | Pointer preview, budget p95 33 | 31 / 36 | 30 / 34 | 27 / 34 | 30 / 36 | |
| | Semantic command | 2 / 2 | 15 / 16 | 54 / 58 | 111 / 125 | |
| | OSMD load, OSMD render | 3 / 4, 12 / 25 | 23 / 25, 122 / 135 | 88 / 94, 499 / 529 | 180 / 245, 1,215 / 1,287 | |
| Iteration 26: the document is normalized once per edit, not twice | Visible edit: pending note on screen, budget p95 100 / 100 / 150 / 150 | 27 / 34 | 34 / 42 | 77 / 88 | 140 / 151 | 2.7, 2.5 |
| | Pending note written to the page | 15 / 21 | 25 / 27 | 67 / 74 | 132 / 139 | |
| | Score drawn again | 61 / 72 | 280 / 314 | 1,055 / 1,234 | 2,308 / 2,767 | |
| | Pointer preview, budget p95 33 | 33 / 35 | 29 / 34 | 31 / 35 | 26 / 36 | |
| | Semantic command | 2 / 2 | 13 / 14 | 47 / 50 | 96 / 105 | |
| | OSMD load, OSMD render | 3 / 4, 11 / 26 | 23 / 26, 117 / 134 | 88 / 93, 513 / 551 | 178 / 185, 1,224 / 1,367 | |

The iteration 26 run is the quietest of the session (load 2.7 at the start, 2.5 at the end) and the
state of the code at the end of session 4.
The run before it is the one that counts for iteration 25. Its machine was slower throughout than
in the step 1b run (every stage, the unchanged OSMD stages included, reads 20 to 40 % higher; the
5-minute load average was 8.8 at its start), so the two runs are not to be compared stage by stage.

Values in brackets are disturbed: during the 4,096-note part of the step 1b run another project's
browser tests started on the machine (load 3.9 at the start, 15.9 at the end), and every stage's p95
tripled against its median. Two repeats of that size were started after waiting 15 minutes each for a
quiet machine, ran at a load of 6 to 62 and are not reported.

How the pending note is timed: `input-to-pending-frame` is taken in the first task after the
animation frame that follows the change, that is when the frame with the note has been produced. The
older stages wait for a second animation frame, which here would come only after the score has been
drawn again. The older way reads about one frame (17 ms) later for the same event.

Profile of the baseline at 4,096 notes (`NEX_QUALITY_PROFILE=1`, 16 edits, 38.5 s of CPU, about
2.4 s per edit): OSMD `render` 41 % (of it `calculateSkyBottomLines` 23 % of the total, drawing
15 %), OSMD `load` 5 %, React 10 %, the semantic command about 4 %, and about a third in the editor's
own work after the render: collecting the rendered notes and building measure overlays, snap grid,
edit map and geometry proxy (`getBBox`, `getBoundingClientRect`, `getScreenCTM` alone are 9 %).
Everything is proportional to the size of the score.

Command path alone (`npx tsx scripts/benchmark-note-entry.ts <out> --prepared`, Node, median ms):

| Step | 32 notes | 512 notes | 4,096 notes |
| --- | --- | --- | --- |
| Before iteration 15 | 6 | 92 | 1,579 |
| Measures cloned without their content | 10 | 76 | 883 |
| Plus measure index and reused parsed document | 2 | 29 | 199 |

### Session 5: edit → redraw path of the editor (2026-11-15)

What changed in `components/ScoreEditor.tsx` (and `src/score-core/GeometryProxy.ts`):

- A mouse or pen entry no longer draws the whole score a second time. The geometry refresh two
  frames after the commit used to bump the viewport revision, a dependency of the render effect, so
  OSMD loaded and drew the score again after the drawing of the entry. The drawing of the new
  revision already builds every map when it lands; the refresh now only syncs the maps of the
  drawing on screen, and does nothing when they are current or the new drawing is on its way (the
  reason it was added, stale snap geometry after a mouse entry, is covered by that check).
- The map sync is subscribed once (one `ResizeObserver`, one window `resize` listener, inputs read
  through refs) and returns at once when the drawing, its layout key and the container size are the
  ones the maps were built for. The duration-independent maps of a drawing (rendered notes, staff
  geometry, merged measure overlays) are kept; a change of the note value rebuilds only the snap
  grid, edit map, ghost index and the grid of the geometry proxy from them. A real size change still
  rebuilds everything. Each rebuild also builds the snap grid once instead of twice (the first grid
  was thrown away before anything read it).
- The snap-grid debug report (`window.__NEX_NOTE_SEMANTIC_GRID__`) is withdrawn from the mouse
  commit, and while a new revision is on its way, until the new drawing publishes its own.
  `e2e/snap-ghost-debug.spec.ts` "hover and click use the same snap…" reads the report right after
  the app state has the note; the editor gets the document one deferred render later, and the
  second full drawing had hidden that window.
- `postProcessTabClefs` returns before measuring the SVG unless the drawn XML has a TAB clef, and
  measures each path once in TAB scores (it measured every path again for each TAB staff).
- `GeometryProxy.update` takes the staff geometry the caller has just built (optional input). The
  measure rects are still read by the proxy itself: passing them changed a snap result in a first
  run; that run was later found to be disturbed by the report race above, so the cause is open.
- The source-XML fallbacks of the OSMD render attempts are built only after the projected XML
  failed (one DOM parse and serialization of the score less per drawing).
- Not kept: memoizing the bar hitbox and navigator elements. With it the pickup fixture of
  `e2e/entry-mouse-corpus.spec.ts` lost its preview at the start of bar 2 in 2 of 4 runs, with and
  without the second drawing restored, and in 0 of 4 runs once the memo was taken out; reverted,
  cause not established.
- Not done: reusing the OSMD instance for zoom and width changes.

Measured on the dev server (`next dev`, headless Chrome, `NEX_QUALITY_SAMPLES=16`), with about nine
other sessions editing the same tree; load average 4.5 to 6.3 during the after run. Median / p95 in
ms, baseline (`perf/baseline2` of the audit) → after:

| Stage | 32 notes | 512 notes | 2,048 notes | 4,096 notes |
| --- | --- | --- | --- | --- |
| Pending note on screen (`input-to-pending-frame`) | 30 / 106 → 31 / 111 | 120 / 142 → 125 / 175 | 190 / 205 → 195 / 210 | 197 / 223 → 194 / 244 |
| Score drawn again (`input-to-note-frame`) | 63 / 197 → 64 / 171 | 365 / 392 → 352 / 408 | 1,160 / 1,336 → 1,085 / 1,368 | 2,433 / 2,633 → 2,349 / 2,923 |
| Pointer preview (`input-to-preview-frame`) | 33 / 39 → 33 / 34 | 40 / 47 → 33 / 45 | 54 / 69 → 53 / 65 | 81 / 102 → 83 / 140 |
| OSMD render | 9 / 10 → 9 / 12 | 99 / 111 → 104 / 127 | 499 / 634 → 498 / 729 | 1,220 / 1,332 → 1,308 / 1,789 |

The keyboard stages move within the noise of this machine (the unchanged OSMD stage reads up to
7 % slower in the after run). The changes show in the per-workflow harness of the audit (main-thread
long tasks per action, 4,096 notes, baseline → after): mouse commit 2 OSMD renders → 1, long tasks
4,938 → 2,254 ms, busy until 5,455 → 2,679 ms; note value keys `5` and `4` 614 → 352 ms and
598 → 272 ms. At 512 notes the mouse commit is 452 → 249 ms (busy until 618 → 324 ms).

Follow-up on the same day (full `smoke` + `regression` run on the combined tree: 277 passed,
24 failed, then 295 passed, 6 failed after the fixes below):

- Removing the second drawing exposed a window in which the editor still showed the drawing of the
  score before a mouse entry or an Undo, with live pointer maps: `NexNoteApp` hands the editor
  `useDeferredValue(coreDocument)`. A hover previewed, and a click was placed with, geometry of a
  score that no longer existed (`e2e/entry-mouse-corpus.spec.ts` "committed nothing", ghost X jump
  256.67 → 253.03 in `e2e/app.spec.ts`). Fix: `ScoreEditor` gets `latestDocumentRevision`; while the
  drawing on screen is not of the newest document there is no preview and a pointer-down in note
  input is ignored (`note-input-commit-miss`, reason `drawing-pending`). `data-document-revision` is
  the app's newest revision, `data-rendered-revision` is written after React committed the overlays
  of the drawing, and the canvas is `aria-busy` while a drawing is on its way. One OSMD drawing per
  mouse entry is kept. Open: on very large scores a fast second click inside that window is dropped.
- The iframe embed stayed on its loading bar: the boot effect was torn down while the score fetch
  was in flight and its one-shot guard blocked the retry. The effect calls the loader through a ref
  and resets the guard when no boot completed.
- Stale tests, not regressions: `e2e/real-score-stress.spec.ts` kept its own dot state (a value key
  clears the dot since `08c14c4`), `e2e/transform-score-stress.spec.ts` expected the right panel open
  and a first-note octave from before the nearest-pitch rule.
- Playback probe: see `docs/playback-sync.md`. The highlight is read half a frame ahead; three
  probe scenarios remain over budget (structure highlight drift, busy highlight p95, playhead drift
  of short runs).

Open after this session, each with a reproduction outside the repository at the time of writing
(to be turned into failing unit tests when picked up):

- An event moved into a bar with a different `divisions` grid keeps its duration number instead of
  being rescaled, so its length changes.
- `changeNoteDuration` on a note next to a tuplet can leave overlapping events in one voice.
- A fermata on the very first note halves the first tempo of the fallback MIDI renderer, and the
  tempo slider scales from that value.
- Call sites of `describeDuration` outside the rhythm speller still use the lenient variant.
- `e2e/notation-tools.spec.ts` "eight-bar keyboard replacement ..." (F55) failed in one of four full
  runs of the day and passed in the pre-commit run; still unexplained.

## Reference sources read

- MuseScore Studio handbook, fetched 2026-11-10: entering-notes-and-rests, editing-notes-and-rests,
  appendix/all-keyboard-shortcuts, selecting-elements (`handbook.musescore.org/basics/...`).
- MuseScore source, `github.com/musescore/MuseScore` `main@8b35869b`, fetched 2026-11-10:
  `src/engraving/editing/cmd.cpp` `Score::changeCRlen` (shorter: "make shorter and fill with rest";
  longer: `splitGapToMeasureBoundaries` and `makeGap`, i.e. overwrite and tie across the barline),
  `src/engraving/editing/editduration.cpp` `EditDuration::incDecDuration` (Q/W act on the selection;
  in note input that is the note just entered), `src/notation/internal/notationinteraction.cpp`
  `increaseDecreaseDuration`.
- MuseScore source `main@a26d4565`, fetched 2026-11-10 (session 2):
  `src/notation/internal/notationinteraction.cpp` `putRestToSelection`, `putRest`;
  `src/notationscene/internal/notationactioncontroller.cpp` (`ENTER_REST_COMMAND`);
  `src/engraving/editing/edit.cpp` `Score::cmdEnterRest`, `Score::enterRest`;
  `src/engraving/editing/cmd.cpp` `Score::makeGap` (removes a tuplet the gap reaches as a whole, fills
  what is removed too much: rests after a tuplet, `addClone` of the cut chord otherwise).
- MuseScore source `main@d83c216`, fetched 2026-11-10 (session 3):
  `src/app/configs/data/shortcuts.xml` (every default shortcut; among them `add-dynamic` Ctrl+D,
  `add-hairpin` `<`, `add-hairpin-reverse` `>`, `lyrics` Ctrl+L, `chord-text` Ctrl+K, `tempo`
  Alt+Shift+T, `staff-text` Ctrl+T, `system-text` Ctrl+Shift+T, `expression-text` Ctrl+E,
  `rehearsalmark-text` Ctrl+M, `insert-measure` Ins, `append-measure` Ctrl+B, `time-delete`
  Ctrl+Del, `pitch-up-diatonic` Alt+Shift+Up, `next-word` Space, `next-syllable` `-`, `add-melisma`
  `_`, `next-lyric-verse` Down, `next-beat-TEXT` `;`, `palette-search` Ctrl+F9; no default shortcut
  for key signature, time signature, clef, voltas, repeat barlines, octave lines or pedal);
  `src/engraving/editing/edit.cpp` `Score::cmdDeleteSelection` (in note entry the input position is
  set to the segment of the deleted chord or rest: K3);
  `src/engraving/editing/noteinput.cpp` `NoteInput::putNote` (a click adds to the chord at the
  position only if it is a chord, replace is off and "chord duration == input duration"; a pitch the
  chord already has is removed when the chord has more notes, else nothing happens; in every other
  case `setNoteRest` writes the input value over what stands there: M4);
  `src/notationscene/internal/notationactioncontroller.cpp` (`navigateToTextElement`,
  `navigateToTextElementInNearMeasure`: while a chord symbol is edited, the move-quickly keys
  Ctrl+Left/Right go to the chord position of the neighbouring bar: K6).
- MuseScore Studio handbook, fetched 2026-11-10 (session 3): text/lyrics (Ctrl+L; Space next note,
  `-` hyphen and next note, `_` melisma, Up/Down verses, Return next verse, Shift+Space back),
  text/chord-symbols (Ctrl+K; Space next beat, note or rest, Shift+Space back, `;` next beat, `:`
  previous beat, Ctrl+1 to 9 by value, Esc leaves; Tab is not stated),
  notation/expressive-markings/dynamics-and-hairpins (Ctrl+D, type, Esc; `<` `>` over a range, or
  "up to the next note" from a single note), text/staff-system-and-expression-text,
  text/rehearsal-marks, text/tempo-markings, text/entering-and-editing-text (Esc ends text entry),
  basics/adding-and-removing-measures (Ins, Ctrl+B, Ctrl+Backspace/Del on selected measures),
  basics/working-with-multiple-voices (Ctrl+Alt+1 to 4 moves the selection to that voice; exchange
  voices is a menu command on whole measures), basics/selecting-elements (Shift+drag rectangle,
  Select similar, selection filter, Ctrl+A the whole score), basics/using-the-palettes (Ctrl+F9
  search; Enter applies the focused item), notation/pitch/key-signatures, clefs,
  rhythm-meter-and-measures/time-signatures, repeats/voltas, pitch/octave-lines,
  idiomatic-notation/keyboard/pedal (all applied from palettes; "does not offer keyboard shortcut
  bindings to palette items"), basics/copy-and-paste (paste replaces the destination; `R`).
- The handbook does not state where the cursor goes after Undo in note input, nor what Backspace
  does there.

## Behaviour changes

Each can be reverted on request.

| Iteration | Change | Reference |
| --- | --- | --- |
| 21 | Outside note input `1`–`9`, `.`, `Q`, `W` change the selected note or rest (was: arm the next value). `Alt+Shift+Up/Down` is a step of the key (was: an octave). `Backspace` in note input takes back the note just entered (was: delete at the cursor). A letter on a selected rest takes its octave from the note before it (was: from the clef's middle line) | Handbook "Editing notes and rests"; `shortcuts.xml`; `Score::cmdDeleteSelection` |
| 20 | The accent key is `Shift+V` (was `Shift+.`); `Shift+.` types `>` on a US keyboard and writes a diminuendo hairpin, `<` a crescendo hairpin. `Shift+N` is tenuto (it used to toggle note input like `N`), `Shift+O` marcato | MuseScore `shortcuts.xml`: `add-sforzato` Shift+V, `add-tenuto` Shift+N, `add-marcato` Shift+O, `add-hairpin` `<`, `add-hairpin-reverse` `>` |
| 19 | With a note selected, `Cmd/Ctrl+T` and `Cmd/Ctrl+M` open the entry popover at the note (was: focus the Inspector field; still so without a selection). `Cmd/Ctrl+K` opens the same popover for chord symbols and stays open to move on with Space or Tab (was: one symbol, then closed). A key signature command can name its bar; a clef change belongs to the part that is named | MuseScore `staff-text` Ctrl+T, `rehearsalmark-text` Ctrl+M, `chord-text` Ctrl+K |
| 18 | Mouse entry follows MuseScore: a plain click adds a chord tone to a note of the armed value, replaces a note of another value and writes over a rest; it never inserts. `Shift`+click replaces (was: insert), `Cmd/Ctrl+Shift`+click inserts (new), `Alt`+click stays chord placement. A pointer between two onsets belongs to the nearer one (was: an insert point). The position of the pointer left or right of the notehead no longer matters | Handbook "Entering notes and rests"; `NoteInput::putNote`, `Score::getPosition` |
| 18 | Labels: `INS`/`OVR` are `Standard`/`Replace`, `CHD` is `Chord`, `STEP` is `Keys`, `DUR` is `Pitch first`, `LEAD` is `Lead sheet`; the state summary says `Standard` instead of `Insert`; "Multi-voice input" is "Chord input"; the chord preview says "Add to chord". The status line reads bar, beat, pitch, value | O3, O4 |
| 5 | Paste always overwrites the music after the paste position; in the default mode it used to push it later. An insert-paste is no longer reachable from the UI (the core still supports `mode: 'insert'`) | MuseScore, Dorico and Finale paste overwrites |
| 4 | `R` outside note input repeats the selection (was: insert a rest after it) | Handbook shortcut table, "Repeat selection" |
| 13 | In note input a letter in another voice writes the armed value over that voice's note and advances (was: pitch change only); a grace note goes when another note takes its main note's place | MuseScore `cmdAddPitch`; grace notes belong to their chord |
| 12 | `Q`, `W` and value keys on a tuplet note act inside the tuplet (was: plain value, broken tuplet) | MuseScore `changeCRlen` |
| 11 | Delete on a tuplet note leaves a tuplet rest (was: plain rests); copying one tone of a chord pastes it as a note | MuseScore keeps the tuplet when a unit is deleted |
| 10 | A tone added to a chord (`Shift`+letter, chord mode, Alt-click) takes the chord's value, not the armed one; a value that reaches into a tuplet removes the tuplet as a whole | MuseScore adds the note to the existing chord; `makeGap` |
| 9 | A letter on a selected rest starts note input on that rest (was: an insert at the rest's onset); `T`/`0` with another value on the first unit of a tuplet removes the tuplet, on a later unit it is rejected; paste no longer merges tied notes outside the pasted span | MuseScore `makeGap`; no reference program respells music outside a paste |
| 8 | `0` outside note input starts note input and writes the rest over the selected note (was: insert a rest after it and push the bar) | MuseScore `putRestToSelection` |
| 8 | In note input a longer value overwrites the following music of the bar, including a tuplet it reaches (was: rejected) | MuseScore `setNoteRest`, `makeGap` |
| 2 | A shorter value no longer moves the following notes of the bar earlier; the freed time becomes rests after the note | MuseScore `Score::changeCRlen` |
| 22 | Outside note input `Cmd/Ctrl+Alt+1`–`4` with notes selected moves them to that voice (was: chose the input voice only). `Cmd/Ctrl+Delete` deletes the bars of the selection (was: deleted the selection like `Delete`). `Cmd/Ctrl+B` appends a bar and `Insert` inserts one (were unbound). A bar inserted or appended no longer repeats clef, key and time signature in the file | MuseScore `voice-1`…`voice-4`, `time-delete`, `append-measure`, `insert-measure` in `shortcuts.xml`; K7, K8 |
| 25 | A note typed or played in note input is shown at once as a pending note at the caret's place, before the score is drawn again; the bar overlays and the caret stay on screen during the redraw. The redraw after such an entry starts one frame later (60 to 68 ms at 32 notes, was 44 to 53) | Prompt, "Direction for the hard parts", speed step 1 |
| 24 | A document read from a file with a pickup numbered 0 names its bars as the stored file does; a bar inserted before bar 1 leaves staves, brace and transposition on the first bar | O5 |
| 23 | After `Delete` and `Cmd+X` the rests that are left are selected at once (after a cut: the first of them). `Cmd/Ctrl+Shift+Left/Right` extends the selection by bars (was: by one note). `Alt+Up/Down` crosses parts. In note input the arrow keys keep the input voice. `Cmd+Home/End` go to the top staff. Paste into a part with another transposition keeps the sound, not the written pitch | F51, K15, K16, K17, K14, F53 |

## Assertion changes

| Iteration | Test | Change | Reason |
| --- | --- | --- | --- |
| 3 | `test/entry-split-values.test.ts` "piano left hand (stored voice 5)…" | Expected `m1@1.75 r eighth` became `m1@1.75 r 16th`, `m1@2 r 16th` | The model always held the rest split at beat 3; the old expectation read the stale XML that F12 left behind. Same strictness, the spelling MuseScore uses for a rest across a beat |

| 12 | `e2e/app.spec.ts` "note input advances after entry…" | Expected `0:C4:eighth`, `0.125:D4:eighth` became `0:C5:eighth`, `0.125:D5:eighth` | The first note of a voice is placed nearest to the clef's middle line since `d32b138` (documented in `docs/keyboard-shortcuts.md`); the test predates it |
| 12 | `e2e/app.spec.ts` "browser shortcut matrix covers note input durations, voices, repeat, and rest entry" | The voice-2 `B` is now asserted as B4 on beat 1, then B5 after `Shift+ArrowUp`, then B4 (was: any B3, then any B4, then any B3 in voice 2) | Same register rule. Stricter than before: the old first assertion was met by a B3 that stood in the fixture |
| 12 | `e2e/app.spec.ts` "note input covers replace, insert-between, and chord tone keyboard flows" | `Shift+E` is asserted to make the chord A+E on the note just entered (beat 2) with the cursor unmoved (was: at least two notes at the cursor's onset) | `Shift`+letter adds to the note just entered, as in MuseScore; documented in `docs/keyboard-shortcuts.md` |
| 12 | `e2e/app.spec.ts`, 26 tests | Setup only: open the notation tools or the right panel before using their controls, match titles with the platform's shortcut names, pin the US keyboard layout. No expectation changed | The UI starts with both panels collapsed and names `Cmd`/`Ctrl` per platform; the tests assumed open panels and literal `Cmd/Ctrl` |
| 13 | `e2e/app.spec.ts` "direct notehead drag can transpose the existing note without toolbar mode buttons" | The drag is 24 px (was 12 px); the expected pitch E5 is unchanged | Until F2 was fixed the mouse-down slid the canvas 12 px under the pointer, so the 12 px drag acted as 24. With the score still, 12 px gives C♯5. Failed twice after iteration 12, 5 of 5 pass now |
| 14 | `e2e/app.spec.ts` "mouse note input activates clicked pitches while preserving the selected input voice" | The click goes to the voice-2 notehead itself (was: 27 px under the voice-1 notehead, a point on the voice-2 stem). Expectations unchanged | The preview takes its pitch from the pointer position (F4); the old point only named G3 because the hover test matched the whole SVG group of the note, stem included |
| 14 | `e2e/guitar-tab-sync.spec.ts` "dragging a TAB fret to another string keeps the pitch and recomputes the fret" | The drag is one TAB line (was 1.5). Expected fret, string and pitch unchanged | Calibrated on the F2 shift like `:3321`: passes with the toolbar of `1d084b4`, failed since iteration 12 without anyone running this file |
| 14 | `e2e/step-time-anchor-validation.spec.ts` "standard step-time note input only targets real note/rest anchors…" | First entered `C` is C5 (was C4) | Clef middle-line rule of `d32b138`; fails on the pre-F2 toolbar too, so it predates this program |
| 16 | `e2e/notation-tools.spec.ts:399` and `e2e/app.spec.ts`, helper `voiceButton` (3 tests) | The button is looked up inside the notation tools (`left-notation-sidebar`). No expectation changed | The note-input bar (O2) has voice buttons with the same title, so the title alone matched two elements |
| 18 | `test/smart-ghost-note.test.ts` "horizontal intent resolves insert, replace, and chord zones around an onset" | The far-left pointer (20 px, out of reach of the notehead) is asserted as `replace` on the note (was: `insert` without an anchor); the left zone within reach is asserted at 8 px and still reads `insert` at this level | M4: a pointer out of reach belongs to the nearest onset. The zone no longer decides the placement; `test/pointer-click-musescore.test.ts` asserts what a click does |
| 18 | `test/smart-ghost-note.test.ts` "mouse note-entry modifiers explicitly override horizontal placement intent" | `Shift` gives `replace` (was `insert`); `Cmd+Shift` gives `insert` (new) | M4: MuseScore's modifiers |
| 21 | `test/note-entry-fixed-point.test.ts` "F29: Undo of the first voice-2 entry in a bar keeps the cursor at its onset" | The cursor after Undo is compared with the cursor read before the entry (was: the constant bar 4, beat 2), and the test asserts that voice 2 had no note in that bar | The fuzzer replay contains `.` outside note input, which armed the dot when it was recorded and changes the selected rest since K1; the entry lands on another beat. What the test guards is unchanged and now stated |
| 21 | `test/note-entry-fixed-point.test.ts` "F30: a chord tone takes the value of its chord, not the armed value" | The replay arms the dot in note input (`N .` for `.`), and the two pitches are G5 and G6 (were G4 and G5); the values (`eighth`, `eighth`) are unchanged | K1 for the dot; K12 for the octave: the old G4 was the register bug |
| 20 | `test/support/keyboard-passage.ts` (passage 1), `test/keyboard-layout.test.ts` (12 layout cases), `test/entry-second-part-audit.test.ts` (3 scripts), `test/note-input-selection-targets.test.ts`, `test/user-visible-note-editor.test.ts`, `e2e/app.spec.ts` "browser articulation shortcuts …", `e2e/notation-tools.spec.ts` (key map of passage 1) | The accent is pressed as `Shift+V` (was `Shift+.`); the layout test asserts that `Shift+.` is no articulation and adds `Shift+V`, `Shift+N`, `Shift+O`. Every expected result is unchanged | K5a: MuseScore's keys; `>` is a hairpin |
| 19 | `e2e/app.spec.ts` "file lifecycle covers library open, save-as, downloads, and new-file reset" | The two downloads are asked for up to three times, each time after the renamed score is on screen again; the expected file names are unchanged | F43: a dev-server rebuild reloads the page while an export is on its way. Not a product path: the production build does not rebuild |
| 18 | `test/user-visible-components.test.ts` (4 tests), `e2e/notation-tools.spec.ts` (`:399`, three `DUR` texts), `e2e/app.spec.ts` (four `DUR` texts) | Quoted labels follow the renaming: status title `Bar 1, beat 1 · C4 · Quarter note · Piano · Voice 1` (was `C4 · Piano · M1 · Staff 1 · Voice 1 · 0/4`), `Standard` (was `Insert`), `Pitch first …` (was `DUR …`), `Chord input off` (was `Multi-voice input off`), `Entry mode: Standard` (was `Entry: insert`) | O3 and O4 are these labels |
| 22 | `test/support/entry-fuzz.ts`, invariant "a lane changes only when it is addressed" | `Cmd+Alt+n` outside note input also addresses the lane of voice n on the staff of the selection | K7: the key now moves the selected notes into that voice; every other check (fixed point, validity, Undo to the start) is unchanged |
| 22 | `e2e/notation-tools.spec.ts` "eight-bar keyboard replacement preserves correction and MusicXML reopen" | The poll for the closed score reads the state again when the read fails because the page is reloading; expected value unchanged | F50: a dev-server rebuild reloads the page after the first export. Not a product path |
| 23 | `test/user-visible-note-editor.test.ts` "Delete shortcut removes the selected note and clears the selection anchor" and "Cut shortcut copies the selection to the clipboard and deletes the selected note" | After the key the rest at that position is selected (was: no selection) | F51: the two tests described the bare hook between two renders; in the app the anchor selected the rest one render later, and a key in between was lost |
| 23 | `e2e/reference-tasks.spec.ts`, R3 | Marked `fixme` | O5 (open): the result of R3 equals its fixture; its orientation check fails in the lower staff. The mark goes when O5 is fixed |
| 24 | `e2e/reference-tasks.spec.ts`, R3 | The `fixme` mark is removed | O5 is fixed; R3 runs with every assertion on three layouts |

## Decisions

- **Gate 3 (speed): what was built, what it gives, and what is left for the owner to choose
  (session 4, 2026-11-11).** The session was cut short by the owner at 21:59; of the eight hours
  planned for the three steps about four were used, and a good part of those waiting for a machine
  quiet enough to measure on.

  *Built and measured.* Step 1, the pending note. A note typed or played in note input is drawn by
  the editor itself in the frame after the key, at the place the caret stood on, in the ink of the
  score; the drawing that was there and the caret stay until the new drawing takes their place in a
  single frame (`e2e/entry-pending.spec.ts` looks at every frame). On the way: an effect rebuilt
  every geometry map from the old drawing after each change of the document, before that frame could
  be shown, and the new drawing threw the result away; it now waits for the new drawing. That alone
  took the pending note at 2,048 notes from 246 to 73 ms and the full redraw from 980 to 799 ms.
  Numbers of the committed code, median / p95 in ms, typed notes: 27 / 34 at 32 notes, 37 / 52 at
  512, 85 / 90 at 2,048 (budgets 100 / 100 / 150: held), 155 / 172 at 4,096 (budget 150: missed by
  22 ms; of the 155, 111 are the semantic command). Baseline: 44 / 53, 227 / 241, 911 / 977,
  2,100 / 2,357. The pointer preview reads 34 to 36 ms p95 against 33 at every size, before and
  after: its stage is taken one animation frame after the preview is on screen.

  *What step 1 does not give.* (1) Only pitched notes entered by key or MIDI have a pending note. A
  rest, Delete, Backspace, Undo, a value key, a hairpin, a pasted phrase, and a note typed into a bar
  that its own entry appends are seen when the score has been drawn again: 285 / 319 ms at 512
  notes, 1,043 / 1,170 at 2,048, 2,366 / 2,739 at 4,096. (2) While the score is drawn the page does not
  take a key; the next note waits. Typing stays correct (burst test) but at 2,048 notes it runs at
  about one note a second. (3) The pending note stands exactly on its pitch line and at the caret;
  when the engraver then spaces the bar anew (a note into an empty bar) the drawn note lands up to
  about 30 px to the left or right of it. With the rhythm of the bar unchanged it lands on the same
  pixel. (4) Mouse entry has no pending note: the preview is at the place already, and a click keeps
  the timing it had.

  *Where the remaining time goes* (profile at 4,096 notes, baseline, 2.4 s per edit): the engraver's
  `render` 41 % (skyline and bottom line 23 % of the total, drawing 15 %), its `load` 5 %, about a
  third in the editor's own collection of the drawn notes and the building of bar overlays, snap grid,
  edit map and geometry proxy, React 10 %, the semantic command 4 %. All of it grows with the score;
  tuning single parts cannot bring 2,000 ms to 150.

  *Steps 2 and 3, not connected.* One mechanism serves both: the engraver is given only the systems
  around the viewport and the caret, as a MusicXML file of their own, so the cost of drawing and of
  every map depends on the window and not on the score. The cutting is built and tested
  (`src/render-bridge/osmd/render-window.ts`); the score view does not use it yet. Connecting it
  means: padding above and below for the systems not drawn (with their measured or estimated
  heights), a new window when the view scrolls or the cursor leaves it, bar rectangles by visual
  order counted from the window's first bar, and the whole score drawn as today for page view, for
  playback (the playback cursor walks the engraver's own score), for print, and for scores with octave
  lines or bar repeats that start before the window.

  *Options for the owner.*
  0. (Small, for 4,096 notes only.) Iteration 26 took the second normalization out of every edit:
     the command went from 111 to 96 ms and typed notes from 155 / 172 to 140 / 151 ms, 1 ms over
     the budget. The command still exports the whole score on every edit; an export of the changed
     bars would settle that size. About two hours with fuzzer runs. It changes nothing for the other
     edits.
  1. **Connect the window (steps 2 and 3).** About one focused session (6 to 8 hours) including the
     gate-2 runs. Expected from the baseline numbers of a 512-note score: every kind of edit drawn
     within about 100 to 200 ms at any length of score, for continuous view; page view stays as it
     is. Risk: the score view is one component of 17,000 lines whose maps assume one drawing of the
     whole score; jumps to bars outside the window, selection across windows and scroll anchoring
     need their own tests. This is what I recommend.
  2. **Widen step 1 instead.** Pending display for rests and for Delete (a rest glyph over the old
     note), and a queue that lets keys through while the score is drawn. About half a session. It
     covers typing, not Undo, paste, value changes or anything with a layout of its own, and leaves
     the redraw at its length; it adds editor-drawn glyphs that have to match the engraver's.
  3. **One engraver per system (or per page) with reuse of untouched systems.** The full form of
     step 2. Also covers page view. Two to three sessions: ties, slurs, hairpins and voltas across
     system breaks, system and page breaking, and every map have to be put together from parts. Only
     worth it if option 1 proves too coarse.
  4. **Accept the state.** Typing notes meets the budget up to 2,048 notes; everything else in a
     large score stays slow. The budgets of gate 3 are then not met for those edits and the gate
     stays blocked.

- **Keys of the entry popover (K4 to K6).** MuseScore's keys where it has them and they are free:
  Cmd+L, Cmd+K, Cmd+T, Cmd+Shift+T, Cmd+E, Cmd+M, Alt+Shift+T. MuseScore has no default key for key
  signature, time signature, clef, repeats, voltas and lines (palette search); they take the pattern of
  its tempo key: Alt+Shift+K, M, C, R, O. Dorico's Shift+letter popovers were not taken: Shift+C,
  Shift+D and Shift+B are chord tones in note input. **Cmd+D stays Duplicate**: `docs/keyboard-shortcuts.md`
  ("Dynamics from the keyboard") records that choice with its reason (Alt+. and Alt+, enter and change
  dynamics), so the dynamics popover is Alt+Shift+D. The owner may ask for MuseScore's Ctrl+D.
- **Enter in lyric entry commits and closes.** In MuseScore Return goes to the next verse and Esc ends
  the entry. Here Down goes to the next verse, and Enter and Esc keep the meaning they have in every
  kind of the popover (commit and close, close without a trace), as the prompt asks.

- **A click in note input follows MuseScore (M4).** The mouse parity ledger had left this to the owner;
  the mastery prompt settles it under its standing decision. `docs/smart-ghost-note.md` described the
  old zone rule (left of the notehead inserts, on it replaces, right of it adds a chord tone) without a
  reason for the deviation, and a plain click that pushes music over a barline loses the user's trust,
  so the rule is MuseScore's `NoteInput::putNote`. The insert placement stays reachable with
  `Cmd/Ctrl+Shift`+click, as `Cmd/Ctrl+Shift+A` to `G` insert from the keyboard.

- **The click commits the pointer lock, not the DOM ghost (F36).** The code that reads the drawn ghost
  back from the DOM at a click never finds it. It is not repaired: the pointer lock is the preview
  computed for the pointer event at the click position, which is what is drawn for a resting pointer
  (F4 test) and what would be drawn one frame later after a fast move (F36 test). Reading the DOM
  instead would commit the previous place after a fast move.

- **Meter-aware spelling of entered values stays (F20).** A value that crosses a strong boundary
  (the half-bar in 4/4, a beat in simple meters, a dotted beat in compound meters) is written as tied
  notes. MuseScore writes the entered value and leaves regrouping to "Regroup rhythms". The existing
  behaviour is documented with its reason in `docs/note-input-parity-matrix.md`, so it stays. `W` on
  an existing note still gives one longer note; the two paths differ on purpose (entry spells to the
  meter, an explicit value change does what it says). The owner may ask for MuseScore's rule.
- **A tuplet past the end of the score is rejected (F31)**, not written into a new bar: MuseScore does
  nothing there. A letter or a rest still appends a bar.

- **What is left of a cut note becomes a rest (F19).** When a longer value overwrites part of a
  following note, Nex Note fills the remainder of that note with rests, as `replaceWithRest`, `W` and
  the cross-barline entry already do. MuseScore `main@a26d4565` `Score::makeGap` re-adds the cut chord
  for the remaining time (`addClone`); its `changeCRlen` fills with rests. Kept as rests for one rule
  across all Nex Note paths; the owner may ask for the `makeGap` variant.

- **Cursor after Undo and Redo in note input.** Undo puts the cursor on the position the undone
  entry was made at; Redo puts it after the redone entry. The note before the cursor in its voice
  becomes the "last entered" note (register of the next letter, target of the selection keys). An
  open input slur and the past-the-end flag are dropped on Undo/Redo. The handbook is silent; this
  follows MuseScore's practice of restoring the input state with the undo step (not verified in
  source).
- **Q/W in note input** keep acting on the note just entered (MuseScore `incDecDuration` acts on the
  selection, which in note input is that note). After a change the cursor moves past the changed
  note.
- **The default entry mode keeps its value (F6).** Changing the default from `insert` to `overwrite`
  was tried in iteration 5: `npm test` passed after small fixes, but 17 of 98 entry-related browser
  tests failed, all in `e2e/app.spec.ts` (shortcut matrix, voices, mouse chord and replace flows,
  lower-staff rests, tuplet tools). The resolvers explain it: the mode named `insert` is the one tuned
  to MuseScore's everyday behaviour (a letter in the cursor's voice replaces,
  `src/score-input/keyboard-resolver.ts` `resolveKeyboardPlacementMode`; a plain click on a note adds a
  chord tone, `src/score-input/pointer-entry-mode.ts`; other voices use the cross-voice path), while
  `overwrite` is a stricter replace-everywhere variant. The user-visible defect was paste, which
  inherited the mode; paste now always overwrites. The label `INS` for MuseScore's default behaviour
  is misleading; renaming the modes (not their behaviour) belongs to O3.
- **Push to `origin/devel`.** Local `devel` was two commits ahead of `origin/devel` at the start
  (`c463b71`, `fe64f3d`, by the owner); `c463b71` adds `DEVELOPMENT_TEAM` to the tracked Xcode project
  and `fe64f3d` moves it into an untracked file. The program's commits were held locally until the
  owner asked for the push; `devel` was pushed at `584a0df` on 2026-11-10, which also published those
  two commits. Later iterations push after each commit, as the prompt says.

## Iteration log

| # | Commit | Measured | Changed | Gates run | Not run |
| --- | --- | --- | --- | --- | --- |
| 0+1 | `cfe1f27` | F1 reproduced in the app harness: after `N 5 a b c` and Undo the selection is empty, `d` does nothing. Fuzzer then found F8 (fixed here, because a fixed `npm test` seed hits it) and F9 to F12 | Ledger; app harness; entry fuzzer; F8: `changeNoteDuration` in note input moves the cursor past the changed note and records no stale selection; history transactions carry `undoSelectionAnchor`/`redoSelectionAnchor`; note-input commits record the cursor before and after the entry; `restoreSelection(anchor, reason)` re-derives the last entered note after Undo/Redo | focused tests; fuzzer fixed seeds; `npm test` (1,668 passed); `npm run build`; `git diff --check`; pre-commit hook: `e2e/notation-tools.spec.ts` 51 passed in Chromium; post-commit hook: `electron:build` and `electron:verify` passed | `ipad:sync`/`ipad:doctor` (run at the end of the batch) |
| 2 | `2006cfa` | `N 5 g W Q` on a bar of quarters: E5 and F5 moved to beats 2 and 3 | `applyDurationChangeToVoice` no longer calls `shiftEventsAfter` when a value gets shorter; the gap is filled with rests | focused tests; `npm test` (1,669 passed); pre-commit hook `e2e/notation-tools.spec.ts` 51 passed; post-commit `electron:build` + `electron:verify` passed | iPad (run at the end of the batch) |
| 3 | `db9011f` | Fuzzer replays for F10 (3 crashes), F11 (voice 2 lost) and F12 (stored XML differs from the model) | Core rejects a pitch change on a rest; editor refreshes its selection from the document; division grids change per part; XML exported from the normalized model; new fixed-point invariant in the fuzzer | focused tests (11, 7 failed before); `npm test` 1,680 passed; `npm run build`; `git diff --check`; fuzzer 120 fresh sequences with and without the export fix; pre-commit Chromium 51 passed; post-commit Electron build verified | iPad (end of batch) |
| 4 | `a2cfbcc` | F5 reproduced in the app harness | `repeatSelection` (copy without the clipboard, paste in overwrite mode after the last selected event); `pastePayloadAt` shared with paste | focused 4 tests (3 failed before); `npm test` 1,684 passed; pre-commit Chromium 51 passed; post-commit Electron build verified. This ledger row and the F5 status were written in iteration 5: the ledger edit of iteration 4 failed on a stale match and the commit went ahead without it | iPad (end of batch) |
| 5 | `b1de120` | F6 reproduced in the app harness. A default-mode flip broke 17 browser tests and was reverted (see Decisions) | Paste passes `mode: 'overwrite'` | focused 2 tests (1 failed before); `npm test` 1,686 passed; full `e2e/app.spec.ts` on this change: 38 passed, 16 failed; pre-commit Chromium 51 passed, post-commit Electron verified; the same file on `fe64f3d` sources: 40 passed, 14 failed (F15). The two extra failures re-run twice each: file lifecycle passed both times (flaky download wait), `:2084` failed once (F4) | iPad (end of batch) |
| 6 | `6ea4454` | F13 replay 309111 failed the fixed-point invariant | `pruneGracesWithoutMainNote` at the end of `executeCoreCommands`; found F16 and F17 while diagnosing | focused 3 tests (1 failed before); `npm test` 1,689 passed; first version of the prune broke 6 grace tests (it missed graces stored after their main event before normalization) and was corrected before commit; pre-commit Chromium 51 passed, post-commit Electron verified; `ipad:sync` and `ipad:doctor` passed on this commit | — |
| 7 | `584a0df` | F18 bisected to `6ea4454` | `graceNotes ?? []` in the grace prune; in the same commit: handoff section, docs index, the program prompts (`note-entry-mastery-prompt.md`, `arrangement-note-entry-iteration-prompt.md`) committed; push to `origin/devel` on the owner's instruction | `--repeat-each` runs above; `npm test` 1,689 passed | — |
| docs | `6606032` | — | Session-1 behaviour in `CHANGELOG.md`, `docs/user-manual.en.md`, `docs/user-manual.md`, `docs/keyboard-shortcuts.md`, `docs/note-input-architecture.md`; stale `R inserts a rest` lines corrected | — | — |
| 8 | `a683223` | F16: C D E F, `0` on D gave C D r E. F17 replay: `e` rejected with an internal code. F19: `N 6 a` on D rejected, `N 7 a` accepted | `0` outside note input starts note input first; keyboard replace with a longer value falls back to `replaceWithRest` + `insertNoteAt`; rejection text for the remaining case | focused 8 tests (5 failed before); `npm test` 1,697 passed; full `e2e/app.spec.ts`, both projects: 43 passed, 29 failed = the 14 known regression-project failures (F15), 14 smoke-project failures and `:2540`; on the `6606032` sources the same 14 smoke tests fail and `:2540` fails 1 of 3 (F15, F21) | iPad (end of batch) |
| 9 | `ef16dd4` | Byte-level fixed-point invariant added to the fuzzer; 240 sequences (seed 771100) failed on all six fixtures, then on four; 360 sequences (seed 3305500) still fail on five (F30) | F14, F22 to F29 as in their rows; T2 driver `e2e/support/entry-session.ts` added, not yet used by a spec | focused 19 tests; `npm test` 1,716 passed; `e2e/app.spec.ts` regression project before the last four core fixes: 38 passed, 16 failed = the 14 of F15, `:2540` (F21) and the file-lifecycle download wait (flaky since session 1) | smoke project (F15a); iPad (end of batch) |
| 10 | `b42a27d` | Fuzzer: seed 3305500 failed on 5 of 6 fixtures; after the fixes 360 sequences of seed 3305500 and 600 of seed 48200000 pass; 600 of seed 91730000 fail on 4 fixtures (F32) | F30 as in its row; fuzzer clicks with live ids | 11 new tests; `npm test` 1,727 passed; `e2e/app.spec.ts` regression project: 39 passed, 15 failed = the 14 of F15 and `:2540` (F21) | smoke project (F15a); iPad (end of batch) |
| 11 | `1d084b4` | Fuzzer: seeds 91730000, 15550000 and 62040000 pass 600 sequences each after the fixes; seed 7770000 fails on 2 fixtures (F34). Clean so far: 3305500 (360), 48200000, 91730000, 15550000, 62040000 (600 each), each measured on the code of its iteration, not on the final commit | F32, F33 as in their rows | 9 new tests; `npm test` 1,738 passed; `e2e/app.spec.ts` regression project: 39 passed, 15 failed = the 14 of F15 and `:2540` (F21) | smoke project (F15a); iPad (end of batch) |
| 12 | `0379ed7` | Gate fuzzer: 2,000 sequences pass (seed 560311). Session driver first used: F2 reproduced (canvas 162 → 174 px). F15/F15a triaged test by test | F34; F2 (progress bar overlays the toolbar edge); palette command request acknowledged; `e2e/entry-trust.spec.ts`; `e2e/support/keyboard-layout.ts`; `e2e/app.spec.ts` setup helpers and the assertion changes above | 14 new unit and 9 new browser tests; `npm test` 1,743 passed; `npm run build`; `e2e/entry-trust.spec.ts` 21 of 21 (3 repeats) plus F3 6 of 6; `e2e/app.spec.ts` both projects: 69 passed, 3 failed = the file-lifecycle download wait, `:2138` (F4) and `:3321` (a test calibrated on the F2 shift, corrected in iteration 13) | iPad (end of batch); `electron:refresh` beyond the post-commit build |
| 13 | `0769cd8` | F35 and F31 reproduced in the app harness | F35, F31 as in their rows; grace prune by main-note identity; F20 closed as documented behaviour | 3 new tests, F27 and F28 scenarios rebuilt for the new entry behaviour (same assertions on the tie, the grace and the triplet); `npm test` 1,746 passed; fuzzer 900 fresh sequences (seed 83310000) pass; `e2e/app.spec.ts` and `e2e/entry-trust.spec.ts`: 79 passed, 1 failed (`:3321`, corrected, then 5 of 5) | iPad (end of batch) |
| 14 | `879ac43` (the hook rejected it twice under machine load, see F37) | F4 reproduced 8 of 15 under CPU load; the preview at one pointer position was `B3 insert` on the first pointer event and `C4 chord` on the next | Hover hit-test by geometry only; new browser test | under load: new test 10 of 10, the two app.spec tests 15 of 15 each. Full runs on the fix: `e2e/app.spec.ts` + `e2e/entry-trust.spec.ts` 78 passed, 3 failed (file-lifecycle download wait, `:2540` F21, `:3207` corrected then 3 of 3); eight pointer and step-time spec files 70 passed, 2 failed (both corrected, see Assertion changes; then 13 of 13 in their two files); `npm test` 1,746 | iPad (end of batch); `e2e/real-score-stress`, `dunhill-old-abbey-stress`, `transform-score-stress`, `semantic-grid-fuzz`, `score-navigation`, `print-output`, `embed`, `chat-arrangement`, `inline-chord-visibility`, `note-entry-performance` not run in this session |
| 15 | `d292e48` (first hook run failed through my own edit of `lib/i18n.tsx` during it) | T3 run: see Latency. `node --cpu-prof` of the command path: 92 % in `exportCoreToMusicXml` | S3 (export without deep clones, measure index, reused parsed document); `NEX_E2E_NO_ARTIFACTS`; F36 test | `npm test` 1,746; fuzzer 900 fresh sequences (seed 44120000) with the cached export compared against a fresh parse; F36 5 of 5 and 10 of 10 under load; `npm run build`; `e2e/app.spec.ts` + `e2e/entry-trust.spec.ts` 82 of 82 | iPad (end of batch); production latency after the change (the machine was loaded) |
| 16 | `e8ae8d1` | Probe of iteration 12: no caret, no armed state on screen | O1 caret, O2 note-input bar, translations (en, de, fr, es), manuals. `voiceButton` helper of `e2e/app.spec.ts` scoped to the notation tools (the bar has voice buttons of the same title); the F21 waits in the same file (see iteration 17) | 3 new browser tests; `npm test` 1,746; `npm run build`; `e2e/app.spec.ts` (both projects) + `e2e/entry-trust.spec.ts` + `e2e/entry-orientation.spec.ts` at load average 13 to 30: 80 passed, 5 failed = three tests that clicked `Voice 2` by title (two buttons now; helper scoped), `:2594` (F21) and one boot timeout of 15 s (`:914`); the five again after the helper fix, 3 runs each at load 50 to 200: 15 of 15 | iPad (end of batch) |
| 17 | `deb7eef` | F21 and F37 under CPU load; the mouse corpus (M7, not committed yet) found F38: ghost `chord` at 0/1 after Undo, click commits nothing, 8 of 18 clicks on the treble fixture | F38 fix; waits in the two flaky tests (committed with iteration 16) | F38 test failed before, passes after; F21 and F37 10 of 10 each under six `yes` processes; `npm test` 1,746; `e2e/app.spec.ts` (both projects), `entry-trust`, `entry-orientation` and the eight pointer and step-time files: 158 of 158 at load average 2 to 6; corpus on the five clef fixtures, both views, three zooms: 10 of 10 | iPad, `electron:refresh` (end of batch); the corpus on pickup, two-voice, tuplet, grace and grand staff fails on M4 behaviour and waits for it |
| 18 | `75c5e86` | The corpus (M7) on ten textures: 12 of 20 cells failed at first. Causes found one by one: plain clicks that insert and push the bar (M4), a second E5 written into a chord (M4a), every bar's rectangle belonging to its neighbour in a score with a pickup (F39), a preview left on screen after the score scrolled (F42), a notehead's hit area taking the click from a ghost at another pitch, a note of another voice taken for a chord to add to, and the intent naming one note while the grid snapped to another | M4, M4a, F39, F40, F41, F42, F43, O3, O4, M7; tool T4 for R1 and R2 (`test/support/reference-tasks.ts`, `test/support/score-summary.ts`, `test/reference-tasks.test.ts`: R1 reproduces its fixture through the editor hook) | `npm test` 1,766 passed; `npm run build`; one Playwright run at load average 3 to 4: corpus 20 of 20, `entry-trust`, `entry-orientation`, `app.spec.ts` (both projects), `notation-tools` and the eight pointer and step-time files: 236 of 236 | fuzzer, iPad, `electron:refresh` (end of batch) |
| 19 | `3d55d6e` | No way to type lyrics, dynamics, key, time, clef, text or repeats at the cursor; five core tests failing for what the popover needs | K4, K5, K6, F44: shared entry popover with host, parser, navigation, Command Center entries, translations (en, de, fr, es, zh); core: `setKey` and `addStartRepeat` at a bar, `setClef` per part, `setLyricLine` with extender, text on a beat | 5 core tests and the popover browser tests failed before; `npm test` 1,784 passed; `npm run build`; one Playwright run at load average 3 to 5 (`entry-popover`, `inline-chord-visibility`, `app.spec.ts` both projects, `notation-tools`, `entry-trust`, `entry-orientation`, corpus, `guitar-tab-sync`): 184 passed, 1 failed (F43, see its row); then the F43 test 8 of 8, each run after touching the route file | fuzzer, iPad, `electron:refresh` (end of batch) |
| 20 | `1a2f914` | R2 typed by a key script lost the first character after the key that opens the entry field, and with it the endings (the field got its focus one frame late); `Cmd+K` in the runner was sent as `Cmd+Shift+K` (runner bug) | The field is open and focused when the opening key returns (`flushSync`, layout effect); K5a hairpin and articulation keys; `e2e/reference-tasks.spec.ts` with `e2e/support/layout-keys.ts` (key events as a US, UK or German keyboard sends them) | 3 hairpin-key tests and the focus test failed before; `npm test` 1,787 passed; `npm run build`; Playwright (`reference-tasks` R1 and R2 on US, UK, DE, `entry-popover`, `inline-chord-visibility`, `app.spec.ts` both projects, `notation-tools`, `entry-trust`, `entry-orientation`): 160 passed, 1 failed (the chord field opened from the Command Center lost its focus to the closing Command Center; fixed, then that test and seven around it 8 of 8) | corpus and pointer files (no pointer change), fuzzer, iPad, `electron:refresh` (end of batch) |
| 21 | `f65b2da` | K1, K2, K3 reproduced in the app harness; K12 found. The value keys now reach a selection, and that opened paths the fuzzer had not walked: three fresh seeds found F45 (seed 21110201), F47 and F48 (seed 21110347); the pre-commit file found F46 | K1, K2, K3, K12, F45, F46, F47, F48 | 12 new tests failed before (`test/entry-keyboard-flow.test.ts`, two replays in `test/note-entry-fixed-point.test.ts`); `npm test` 1,798 passed; fuzzer 600 sequences, seed 21110463: no failure; `npm run build`; one Playwright run (`reference-tasks`, `entry-popover`, `app.spec.ts` both projects, `notation-tools`, `entry-trust`, `entry-orientation`): 156 of 156 at load average 3 to 4 (the run before the fixes: 155 of 156, F46) | iPad, `electron:refresh` (end of batch) |
| 22 | `412cddc` | K8 and K7 reproduced as failing tests (11 failed on `f65b2da`); the fuzzer on the new voice key and on the value keys found F49 | K7, K8, F49, F50 | 13 new tests failed before (`test/measure-keys-core.test.ts`, `test/entry-keyboard-flow.test.ts`, one replay); `npm test` 1,814 passed; fuzzer 900 sequences, seed 22110733: no failure; `npm run build`; one Playwright run (`reference-tasks`, `entry-popover`, `app.spec.ts` both projects, `notation-tools`, `entry-trust` with the new K8/K7 test, `entry-orientation`) at load average 3 to 5: 156 of 157, the one failure F50; `notation-tools` again alone 51 of 51 | iPad, `electron:refresh` (end of batch) |
| 23 | `617c38e` | Reference tasks R3 to R6 written with fixtures and MuseScore scripts; typing them found F51 to F54, K13 to K17 and O5 | F51, F52, F53, F54, K13, K14, K15, K16, K17; T4 for R3 to R6 | every new test failed before its fix; `npm test` 1,824 passed; fuzzer 600 sequences, seed 23110911: no failure; `npm run build`; one Playwright run at load average 3 to 5 (`reference-tasks` with R1, R2, R4, R5, R6 on US, UK and German keyboards, `entry-popover`, `app.spec.ts` both projects, `notation-tools`, `entry-trust`, `entry-orientation`): 166 passed, 3 skipped (R3, row O5) | iPad, `electron:refresh` (end of batch) |
| 24 | `b6992c9` | O5 with the probe of its row: after the first note in the lower staff the staff details of a bar held staff 1 only, `GraphicSheet.MeasureList` had one entry per bar, and the stored file had `<staves>` in bar 2 instead of bar 1. Baseline of gate 3 on a quiet machine (see Latency) | O5: the document takes over the bar numbers of the exported file; part-wide attributes stay with the first bar; `<attributes>` children are created in MusicXML order. R3 without `fixme`. T3 has a 2,048-note size and `NEX_QUALITY_SIZES` | 3 unit tests and the browser probe failed before; `npm test` 1,827 passed; fuzzer 600 sequences, seed 24111101: no failure; `npm run build`; R3 on US, UK and German keyboards and the O5 test: 4 of 4; one Playwright run (`entry-mouse-corpus`, `entry-trust`, `entry-orientation`, `reference-tasks`, `entry-popover`, `app.spec.ts` both projects): 138 passed, 1 failed (corpus, pickup in continuous view: the test read an empty document once, `ParseError: missing root element`, the reload pattern of F43 and F50); the two pickup cells again, 3 times each: 6 of 6 . A second session of the owner edited this checkout from 16:47 to 16:55 (keyboard presets, PDF import, DMG build; uncommitted, not part of this commit), that is during this Playwright run: the dev server reloaded under it, which fits the one failure. Unit tests, fuzzer, build and the R3 runs were finished before | iPad, `electron:refresh` (end of batch) |
| 25 | `5c9b452` | Gate 3, step 1. Baseline and every step on a quiet machine (see Latency). The first form of the pending note was on the page after 15 to 115 ms but on screen only after 30 to 536 ms: an effect rebuilt all maps from the old drawing before the frame. Removing that rebuild outright failed 5 mouse tests of `app.spec.ts` ("element is not attached": the bar overlays left the page during the redraw) and R2 on two layouts (no caret at 2 keys): the rebuild was also what kept overlays and caret alive | Pending note for keyboard and MIDI entry (`src/score-input/pending-entry.ts`, `components/PendingNoteGlyph.tsx`, `hooks/useNoteEditor.ts`, `components/ScoreEditor.tsx`); the redraw after such an entry waits for the frame that shows it; bar overlays, staff geometry and caret of the old drawing stay until the new one replaces them; no rebuild of the maps from a drawing of another revision; stages `input-to-pending-commit` and `input-to-pending-frame`; `src/render-bridge/osmd/render-window.ts` with its tests, not yet used | `e2e/entry-pending.spec.ts` (4 tests, among them the burst of 50 keys at ten a second); `npm test` 1,868 passed; `npm run build`; one Playwright run on the final code (`entry-mouse-corpus`, `entry-trust`, `entry-orientation`, `entry-pending`, `reference-tasks` R1 to R6 on three layouts, `entry-popover`, `app.spec.ts` both projects, `notation-tools`): 194 of 194 at load average 4 to 13; T3 on the final build | Fuzzer (no change to the command or export path), iPad, `electron:refresh` beyond the post-commit build; manual and changelog lines (files carry another session's changes) |
| 26 | `fbc8860` | At 4,096 notes the pending note took 155 / 172 ms, 111 of them in the semantic command; the Node profile of the command path shows three copies of the whole document per edit, two of them in two normalizations of the same document | `applyDocumentCommands` takes the document the executor exported from instead of normalizing it a second time | `npm test` 1,868 passed; fuzzer 600 sequences, seed 25112038: no failure; `npm run build`; `entry-mouse-corpus`, `entry-trust`, `entry-orientation`, `entry-pending`: 47 of 47; T3 at load 2.7 (see Latency) | `reference-tasks`, `app.spec.ts` (run on iteration 25, 194 of 194), iPad, `electron:refresh` beyond the post-commit build |
| docs | `e4aa21a` (the hook rejected it once, see F55) | — | Iterations 24 to 26 in `CHANGELOG.md`, the English and German manual (caret row) and `docs/note-input-architecture.md` | `git diff --check` | — |
