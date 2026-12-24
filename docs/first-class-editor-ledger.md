# First-Class Editor: Ledger

Program prompt: [first-class-editor-prompt.md](./first-class-editor-prompt.md). This ledger is
the live work queue and the only record a new session resumes from.

Status values: `open`, `reproduced`, `fixed`, `not reproduced`, `blocked`. There is no
"partial". A row is `fixed` only with a test, page check or triptych that failed before the
change.

## Handoff (kept current after every iteration)

Iteration 5 closed all MU rows but MU4 and MU8. `test/music-survives.test.ts` holds the corpus at zero
differences with one accepted case. Iteration 6 closed MU4 and MU14, iteration 7 MU8. The state after iteration 7 went to `main` on 2026-12-23 at the wish of the owner, with the open rows below still open. Iteration 8 closed MU15 and MU16. Iteration 9 closed PG1, PG4 to PG9 and PG11 to PG16. The page report fell from 157 findings to 1 (j5). Iterations 10 to 12 closed PG20, PG21 and PG18; `main` is at `15138a6`. Iterations 13 and 14 closed DS1 and WF9. Iteration 15 closed WF11 and MU19. Iteration 16 closed WF10 and WF13. Iteration 17 closed PG19, PG22 and PG23: the page report has no finding left. Iteration 18 closed MU18, the last MU row. Iteration 19 closed PG10, PG17 and PG24. Iteration 20 closed WF6, WF8 and MU20, iteration 21 WF5, iteration 22 WF1, iteration 23 WF4, iteration 24 WF2. Iteration 25 played job J1 by keys in the app and closed what it found (MU21, WF16, WF18). Iteration 26 closed WF19 and MU22. Iteration 27 closed SW2 to SW4 and measured the latency (below the SP rows). Iteration 28 closed WF17. Iteration 29 closed PG26 to PG28 and stretched the last system, iteration 30 closed WF15. Iteration 31 closed WF3. Iteration 32 closed SW5 and SW6 and completed the German texts. Iteration 33 played job J4 in the app and closed what it found (MU23, WF22, WF23). Iteration 34 played job J2 and closed what it found (MU24, PG29, WF24). Iteration 35 closed WF26 and completed the text table. Iteration 36 closed WF25 and compared the keys with MuseScore 4.6 (SW1). Iteration 37 translated the toolbar and the palette and compared DS2. The night of 2026-12-23 ended here.

Iteration 37 closed DS2 and translated the inspector. Iteration 38 rebuilt header, toolbar, palette and modes after the design concept of 2026-12-24 (nine pictures; commits `76c81cd`, `2864ade`), iteration 39 the panels on the right, the layout and playback modes, the export menu, the command search, the settings and the start screen (DS5 to DS9). Left out because the app has no such function: two pages side by side, a dark mode, a choice of what opens at the start, a footer text on the page.

Next, in this order: DS4 (two pages side by side, distance of the systems), WF21 (messages), PG25 (distance of the systems), WF20, SW9, WF7. SP1 needs the drawing of a window of bars (D1) and a day of its own. Jobs J1, J2 and J4 run from the empty app to their end scores (`e2e/job-*.spec.ts`); J3, J5 and J6 do not yet. For the owner: whether `I`, `Cmd+D` and `Shift+Arrow up/down` take MuseScore's meaning (SW1).

Not run in that night: anything on Linux (the machine was not reachable), the app on the iPad itself (synced only), latency at 4,096 notes, printing on paper. Known to fail at times: "dense score stays in sync while the main thread is busy" (WF12) and the drift per minute of the short structure score in `e2e/playback-sync.spec.ts`.

Not run for iteration 39: the app on the iPad itself (not reachable; synced only), latency above 32 bars, and the three stress suites that start from a score of the owner (`real-score`, `dunhill`, `transform`).

## Gates

| Gate | State | Evidence |
| --- | --- | --- |
| 1 Work is safe | Met but for the iPad | Safety spec in the browser and in Electron, 14 of 14. Save As on the iPad simulator not run |
| 2 Music survives | Not met | Baseline 2026-12-23, `scripts/music-survives.ts`: 268 differences over 19 scores and their MuseScore exports. After iteration 5: 6, all one accepted case (MU11). MU18 is open |
| 3 The page | Not met | Baseline 2026-12-23, `scripts/page-triptych.mjs`: 42 things missing, 81 wrong beams, 11 wrong lines, 25 wrong stems, 21 overlaps, 16 spellings, 32 placements, 22 print faults; no corpus score clean. After iteration 5 (20 scores): 29, 0, 12, 19, 16, 25, 31, 25; spellings rose because altered chords are drawn now, with letters (PG7). PG1 to PG16 |
| 4 Speed | Not met | Measured on 2026-12-24 (table below the SP rows): p95 of a visible edit 186 ms at 512 and 540 ms at 2,048 notes, against 100 and 150. Route decided by D1 |
| 5 Jobs by keyboard | Not met | R1 to R6 of the mastery loop pass. J1 reaches its end score by keys alone from the empty app on the US layout (`e2e/job-lead-sheet.spec.ts`); keys not counted against MuseScore, UK and QWERTZ not run; J2 to J5 are not written |
| 6 Jobs by mouse | Not started | |
| 7 Parts and print | Not met | WF1, WF2, WF4 |
| 8 A healthy build | Not met: rows are open | 2026-12-23: unit tests, `npm run build`, `ipad:sync`, `ipad:doctor` pass; quality cycle, fuzzer and `electron:refresh` not run |
| 9 Fresh eyes | Not started | |

## Work queue

Found on 2026-12-22 at `devel@f7edd81`. Each row is a lead to reproduce, not a proven
diagnosis. Evidence labels:

- **app**: seen in the running web app in headless Chrome
- **script**: shown by calling the product's own functions with synthetic data
- **picture**: seen by comparing drawings of one file by MuseScore 4.7.3, a bare OSMD 1.9.9 and
  the app
- **code**: read in the source, not run
- **doc**: taken from an older document. "Matrix" is
  [arrangement-feature-matrix.md](./arrangement-feature-matrix.md)

### LW: lost work

| ID | Finding | Evidence | Status |
| --- | --- | --- | --- |
| LW1 | A score of 96 KB of MusicXML or more (about 45 bars of plain piano) cannot be kept in the library. Open a 48-bar piece, change a note, `Cmd/Ctrl+S` ("Saved … to the library"), change another note: the autosave 1.6 s later replaces the stored music with an empty text. After a reload the library says "Could not open … Reimport the original file" and the work is gone. Before the first `Cmd/Ctrl+S` nothing is stored at all. By the same line a score begun in the app is emptied when it grows past that size (code, not run). What keeps the work today is Save Project (.nxn), a download. `persistXml: … !shouldDeferImportPipeline(xml)` in `components/NexNoteApp.tsx`, `DEFERRED_IMPORT_XML_BYTES` | app. **Fixed:** `e2e/work-is-safe.spec.ts` (100 KB and 2 MB, failed before: "Could not open"), `test/user-visible-storage.test.ts` | fixed |
| LW2 | When browser storage is full, `persistLibrary` in `lib/score-library.ts` empties the music of every entry, the old ones too, and the app still reports success. At a 5 MB limit the fourth score of 1.5 MB left all four at 0 characters | script. **Fixed:** safety spec "full localStorage…" (failed before), `test/user-visible-storage.test.ts`: a refused write rejects and leaves the stored music alone | fixed |
| LW3 | The 31st score silently removes the one opened longest ago, a favourite included (`MAX_LIBRARY_ITEMS`) | code. **Fixed:** safety spec "forty scores…" (failed before: the first was gone) | fixed |
| LW4 | Nothing marks a score as unsaved. Closing it (`handleCloseScore`), opening another and quitting ask nothing and drop what the autosave has not written yet: up to about 3 s of edits, or everything where LW1 applies. No recovery after a crash | code. **Fixed:** every way out writes first and asks only when that fails (`mayLeaveScore`, `electron/close-guard.cjs`, `components/AppDialog.tsx`). Safety specs: "an edit that could not be stored…", "…quitting asks…", SIGKILL | fixed |
| LW5 | The Mac app has no way to write a score file from Save or Save As: `electron/main.cjs` writes PDFs only, Save goes to the same library, and Save As calls `window.prompt` (`handleSaveAs`), which throws "prompt() is not supported." in Electron 45.4.1. So Save As cannot work there; not tried in the packaged app itself | code; script for `prompt`. **Fixed:** `electron/score-files.cjs`; safety spec "Save As writes a file, Save writes it again…" | fixed |
| LW6 | The `.nxn` project folder, the only complete automatic storage, cannot be chosen: nothing in the product calls `chooseNxnProjectDirectoryHandle` (`lib/nxn-project-directory.ts`), although `docs/user-manual.en.md` describes the dialog. On the iPad the browser function behind it, `showDirectoryPicker`, does not exist | code. **Fixed:** `File > Project folder…`. The folder dialog itself is a system dialog and was not driven by a test | fixed |
| LW7 | "Clear all" in the library deletes every score on one click, without a question or Undo; "Remove" does the same for one score | code. **Fixed:** trash with Restore; safety spec "a removed score comes back from the trash…" | fixed |
| LW8 | The packaged app starts its server on a random free port (`findOpenPort` in `electron/main.cjs`). Browser storage belongs to one origin, port included, so every start of the Mac and Linux app begins with an empty library, and with default settings | script: two starts of the repository's Electron on random ports, the second read `null`. **Fixed:** fixed ports (`electron/app-origin.cjs`: 27417 Release, 27418 Developer App); libraries of former ports come back once (`electron/library-rescue.cjs`). `e2e/work-is-safe-electron.spec.ts` (restart, SIGKILL, former library), `test/electron-library-rescue.test.ts` | fixed |
| LW9 | Opening a file whose name is already in the library replaced the entry of that name, edits included (`findExistingScore` matched by name) | code. **Fixed:** `test/user-visible-storage.test.ts` "opening another score under a taken name…". The same music under the same name is still one entry | fixed |
| LW10 | While a large score is drawn the page stands still, timers included; an edit made just before was not written until the drawing ended (2 MB: still missing 4 s later) | safety spec, 2 MB case on the first version of the new store. **Fixed:** the write is handed to the browser before the drawing starts, with an explicit `commit()` | fixed |

### MU: music changed or lost

| ID | Finding | Evidence | Status |
| --- | --- | --- | --- |
| MU1 | Chord alterations are lost on import: `C7♭9`, `D7♯9` and `E♭7♯11` become `C7`, `D7` and `E♭7`. The import does not read `<degree>`; the export can already write it (`splitHarmonySuffixDegrees`) | script: 3 `<degree>` in, 0 out; code. **Fixed:** `src/musicxml-adapter/chord-symbol.ts` reads and writes `<degree>`; the page draws the alterations now (their ♭ and ♯ are PG7) | fixed |
| MU2 | A chord symbol that stands between two notes moves to the start of its bar. MuseScore writes it with `<offset>`, and `directionTimestamp` in `src/musicxml-adapter/import/import-musicxml.ts` ignores that. Example: a dotted half with `Gm7` on beat 1 and `C7` on beat 3 shows both on beat 1. The rule is decided by D5; "files saved by earlier nex-note versions (cursor plus equal offset) keep their direction position" in `test/direction-staff-roundtrip.test.ts` has to stay green | script, on a file MuseScore exported. **Fixed:** D5: position is cursor plus `<offset>`; files of older versions, where every offset repeats the cursor, are recognised and open as before | fixed |
| MU3 | Changing the pitch of one note rewrites the beams of its voice in that bar. Eighths beamed in pairs by hand in 4/4 become groups of four; the 3+2 and 3+2+2 groups MuseScore writes in 5/8 and 7/8 disappear altogether. `rebuildDefaultBeams` counts pitch as a change of rhythm | script. **Fixed:** `src/score-core/beaming.ts`: an edit regroups only the beats whose rhythm it changed; pitch does not count | fixed |
| MU4 | A key change writes the same key signature into every part. In a score with B♭ clarinet and horn in F, a change to concert C major leaves both without accidentals; right is two sharps and one sharp. `case 'setKey'` in `src/score-core/commands/core-command-executor.ts` | script. **Fixed:** The key is chosen as it sounds and every part gets the key it reads (`src/score-core/part-key.ts`), as with the key palette of MuseScore; Inspector, `K` field and assistant use the same command. A key past seven accidentals is respelled. The inverse of a key change names the right bar | fixed |
| MU5 | `C7sus4` leaves the app as `<kind text="7sus4">other</kind>` instead of `suspended-fourth`, and the page shows `C` | script, picture. **Fixed:** `suspended-fourth` with degree 7 | fixed |
| MU6 | Changing one note strips bold and italic from every tempo and staff text of the score: the export writes `<words>` without its attributes | script. **Fixed:** A direction is written back as it was read as long as it says the same; a changed word keeps its style | fixed |
| MU7 | `<multiple-rest>` is neither imported nor exported | doc (matrix T7). **Fixed:** `multiMeasureRest` keeps the number of bars; a note typed into one of them shortens it | fixed |
| MU8 | From session 5 of the mastery loop: an event moved into a bar with other `divisions` keeps its number; `changeNoteDuration` beside a tuplet can leave overlapping events; a fermata on the first note halves the first tempo of the fallback MIDI; a fast second click is dropped on very large scores. The page corpus finds the second one: `test/core-fix-export-divisions.test.ts` "property: save and reopen…" fails on `j2.musescore`, sequence 0, step 8 (a triplet eighth of 0.3333 is cut to 0.2917); the corpus is left out of that test until this row is fixed | doc; script. **Fixed:** Causes: a bar could have its own division grid, also after entering one short note, and music moved over a barline is placed by offsets from the start of the staff, so a part now has one grid from its first edit on. A chord tone kept the asked length instead of that of its chord and stayed outside its tuplet; notes of a chord were sorted by id; new notes could get the id of an older one, so an edit hit both; a meter or an insert could push a tuplet over a barline (now refused). A first note with a fermata no longer changes what the chosen tempo is compared with. The dropped second click on very large scores is a matter of drawing speed and goes on as SP4 | fixed |
| MU9 | A metronome mark loses its beat unit: `♪ = 184` comes back as `♩ = 184`, twice as fast, and `♩. = 60` as `♩ = 60` | script (`music-survives.ts`, j2 and pg1-tempo). **Fixed:** `beatUnit` and `beatUnitDots` in the model; playback and `<sound tempo>` count quarters | fixed |
| MU10 | The text of an ending is lost (`<ending>1.</ending>`); a text like `1.–3.` would be too | script (j1). **Fixed:** The text of the ending is kept | fixed |
| MU11 | MuseScore writes a later tempo as text with a note glyph from its music font (`Più mosso`, glyph, `= 184`) and `<sound tempo>`. The import keeps `Più mosso` and drops the rest | script (j2, MuseScore export). **Fixed:** The glyph text becomes the metronome mark it stands for (accepted difference in the music report, j2 from MuseScore) | fixed |
| MU12 | After an edit a whole-bar rest without `<type>` is written with one, in every bar of the score | script (j4, mu7, MuseScore exports). **Fixed:** `measureRest` says whether the rest came with a type | fixed |
| MU13 | A whole-bar rest in 5/4, 7/8 or 9/8 was split into several rests after any edit, and `measure="yes"` was lost everywhere. Found while fixing MU12; corpus score `mu13-bar-rests`. **Fixed:** one rest in every meter, also when a rest is typed over it | script, 12 meter and type cases | fixed |
| MU14 | New scores wrote transposing instruments upside down: a clarinet or trumpet in B flat sounded a tone above its notes, a horn in F a fifth, an alto saxophone a sixth, in playback and in the exported MusicXML. The part also got the concert key. Giving a part to such an instrument (assistant) did the same and changed its sound. Found while fixing MU4. **Fixed:** the right transposition and key; a part given to another instrument keeps its sound; files of versions up to 0.1.1 are recognised by name and value and open right | code, `test/part-key.test.ts` | fixed |
| MU15 | Instruments that sound an octave below their notes do not in new scores: double bass and electric bass have no octave transposition, guitar and tenor no octave clef. The guitar has its own convention for tablature (`guitarWrittenToSoundingPitch`), so notes, TAB, playback and export have to be settled together | code. **Fixed:** As the instruments of MuseScore Studio 4 (`share/instruments/instruments.xml`): guitar and tenor have a treble clef with an 8 below, double bass and electric bass transpose by an octave. Tablature, microphone and arrangements follow the clef (`src/score-core/guitar-octave.ts`), so older files with a plain clef keep their notation an octave above the tablature. New tablature staves state their strings; without them MuseScore showed fret 0 for every note. Stems and slashes follow the octave of the clef | fixed |
| MU16 | A rest whose length is no note value (a twelfth of a quarter, left beside a duplet entered off the triplet grid) is split into other rests when an edit of another voice makes the grid finer. Notes stay as they are. Also before iteration 7 | fuzzer: `runSequence("three parts", 5620049, ["N","Cmd+3","a","Cmd+Alt+2","a","e","b","g","Cmd+Alt+1","a","e","Q"])`. **Fixed:** The step that keeps note values in step with lengths compared lengths in divisions, so a finer grid looked like a change | fixed |
| MU17 | Backspace pressed right after a Shift-click on bars cleared only the bars of the selection before, though the page showed both as selected. Older than this loop; found when the commit hook failed. **Fixed:** the key handler reads what the page shows | `e2e/notation-tools.spec.ts` "measures selected with the mouse…": 7 of 14 runs failed before, 30 of 30 pass now | fixed |
| MU18 | Tablature of bass and ukulele is entered with the strings of a guitar, and the notation of a bass with tablature sounds an octave too high (its part cannot transpose while the tablature holds sounding pitches) | code. **Fixed:** The open strings are part of the model (`tabTunings`, read from and written to `<staff-tuning>`), and entry, repitch, chords, dragging, arrangements and the fret tools count by them (`src/score-core/tab-tuning.ts`). Choosing a guitar tuning is an edit of the score (`setTabTuning`): pitches stay, frets move, a tuning that cannot play a note is refused. A new bass with tablature has a bass clef with an 8 below instead of a transposition: MuseScore 4.7.3 reads either wrong frets or a wrong octave from a transposing part with tablature. Ukulele notation is written where it sounds. MuseScore plays and frets bass, ukulele and guitar as entered; `test/tab-tuning.test.ts`, `e2e/guitar-tab-sync.spec.ts`. Tablature with seven strings and more still counts six | fixed |
| MU19 | The app's own MIDI rendering, which the iPad and every Mac without MuseScore use, left out chord symbols: 70 of 294 notes of j1 | script. **Fixed:** the keys MuseScore 4.7.3 plays for a symbol, each held until the next one (`lib/chord-symbol-playback.ts`); 49 of 50 chord types are the same key for key, `13sus4` lacks one doubled tone. j1 294 of 294, pg7 45 of 45 | fixed |
| MU20 | Every tremolo was written outside `<ornaments>`, where no other program reads it, and a file that had one beside an ornament got it twice after an edit | picture (MuseScore drew none). **Fixed:** written as an ornament, read from both places; `test/note-marks.test.ts` | fixed |
| MU21 | Double, final and dashed barlines typed in the entry field stood in the document but were written with an empty `<bar-style>`, so they were gone after a save; dashed, dotted, heavy, tick and hidden barlines of other programs were lost on the first edit | job J1; script. **Fixed:** one list of barlines for typing, reading and writing (`src/score-core/barlines.ts`); `test/inline-entry-core.test.ts` | fixed |
| MU22 | "Delete" from the Edit menu or the Command Center emptied the whole bar when several notes in it were selected; the Delete key removed only the notes | found while building the context menu. **Fixed:** both do the same; `e2e/context-menu.spec.ts` | fixed |
| MU23 | Rehearsal marks were written into every part and staff, and a new score or `setTempo` put a tempo into every part: MuseScore showed each of them over every staff of an exported quartet | J4 | run. **Fixed:** they stand once, over the top staff; a typed tempo replaces the silent ones of older files; a part that is printed or taken out gets them | fixed |
| MU24 | Typing a second voice moved every pedal line, hairpin, octave line and dynamic after it by the typed values, in some cases by several bars | J2 | run. **Fixed:** marks move only with the first voice that has notes there; the same when a second voice is deleted (`marksFollowVoice`) | fixed |

### PG: the page

"Source" says whether the app spoils it (own loss) or OSMD draws it like that from the untouched
file with the app's options (engraver), and where the repair probably lies.

| ID | Finding | Source, repair | Evidence | Status |
| --- | --- | --- | --- | --- |
| PG1 | Metronome marks are never drawn or printed. `sanitizeXmlForOsmdRender` in `components/ScoreEditor.tsx` removes every direction that has one, with the tempo word in it. OSMD 1.9.9 draws `♩ = 96` from the untouched file. `test/render-bridge.test.ts` "sanitizeXmlForOsmdRender removes metronome and empty direction-type nodes that break OSMD" pins the removal; the empty `<direction-type>` is the half worth keeping | own loss | picture, code. **Fixed:** Metronome marks and tempo words are drawn and printed. `src/render-bridge/osmd/engraved-xml.ts` only drops directions without content | fixed |
| PG2 | A file without `<beam>` tags opens with a flag on every eighth: 0 beams and 111 flags in a 12-bar piano study, and the README screenshots show the same. Typing four eighths beamed that voice in that bar only | engraver; beams from the core in the render XML | app, picture. **Fixed:** A file without any `<beam>` gets the default groups on opening; 0 wrong beams in the corpus (81 before) | fixed |
| PG3 | Default beam groups differ from MuseScore. Sixteenths in 4/4 are joined over two beats (MuseScore: one beat). Eighths in 3/8, 5/8 and 7/8 get no beams unless the meter carries explicit groups (MuseScore: 3, 3+2 and 3+2+2). `resolveBeamGroupUnitDivisions` | own loss | script. **Fixed:** `src/score-core/default-beams.ts`, checked against MuseScore 4.7.3 on 481 random bars in 15 meters (`test/default-beams.test.ts`). One bar accepted: a triplet right after a 16th in 3/2. In 4/8, 6/16, 7/4 and 8/8 MuseScore beams whole bars; here the beat decides (D4) | fixed |
| PG4 | A hairpin or octave line that ends at the end of a bar is drawn over its first beat only; the rest of an 8va passage then stands an octave higher without the line. The export writes the stop as `forward`, stop, `backup` before the notes. MuseScore reads that, OSMD does not. This is row E1 of the mastery loop | own loss; order in the export or render XML | picture, script. **Fixed:** The end of a line goes behind the note it belongs to (`src/render-bridge/osmd/engraved-xml.ts`) | fixed |
| PG5 | In two-voice bars an upper-voice note gets its stem down where the lower voice has no note at the same time. Example: soprano dotted quarter and eighth over two alto quarters, and the eighth points down. Voices cannot be told apart | engraver; `<stem>` in the render XML | picture. **Fixed:** Where two voices sound together the stems point apart (`src/render-bridge/osmd/engraved-xml.ts`) | fixed |
| PG6 | Bar numbers stand at every second bar instead of at the start of each system | engraver; option `drawMeasureNumbersOnlyAtSystemStart` | picture. **Fixed:** Number at the start of each system only (`src/render-bridge/osmd/engraving-rules.ts`) | fixed |
| PG7 | Chord symbols use the letters `b` and `#` instead of ♭ and ♯, and `F6` is drawn as `Fmaj6` | engraver; rule `resetChordAccidentalTexts` for the accidentals | picture. **Fixed:** Chord symbols are written out by the app as MuseScore spells them, with ♭ and ♯ (`src/render-bridge/osmd/engraved-xml.ts`) | fixed |
| PG8 | The tempo in the transport bar is 120 for every score until the slider is moved (`tempoOverride ?? 120` in `components/NotationToolbar.tsx`), also for one marked `♩ = 96` | own loss | app, code. **Fixed:** The transport bar shows the opening tempo of the score, and a tempo set for one score is not kept for the next (`openingTempo`) | fixed |
| PG9 | Collisions: a rehearsal mark lies on the chord symbol, the bar number and a tie; "D.S. al Coda" lies on a chord symbol | engraver; layout pass | picture. **Fixed:** OSMD 3.0.0 keeps the marks apart | fixed |
| PG10 | Uneven systems: the 12-bar lead sheet with two verses breaks into 2, 2, 6 and 2 bars | engraver; system breaks of our own | picture. Gone since OSMD 3.0.0: a 12-bar lead sheet with two verses breaks into 2, 3, 3, 2 and 2 bars, MuseScore into 2, 3, 4 and 3 | not reproduced |
| PG11 | Dynamics and hairpins of one staff stand at different heights, and a hairpin runs past the dynamic it leads to (`docs/screenshots/editor-piano.png`) | not known | picture. **Fixed:** OSMD 3.0.0 aligns them; a hairpin that ends at a barline ends with the bar before (`src/render-bridge/osmd/engraved-xml.ts`) | fixed |
| PG12 | The app draws with OSMD 1.9.9 of May 2026; 3.0.0 came out on 2026-11-21. Its changelog names repairs that may touch PG2 (`autoBeam` beams each voice on its own, 3.0.0), PG9 (marks lying on chord symbols and on each other, 2.2.1 and 2.3.1) and PG11 (dynamics and hairpins at one height, 2.2.1), and faster drawing in 2.1.2, 2.2.0 and 2.3.0. Nothing of it has been tried here. The traps are listed under "Tools". The update stays in when no triptych got worse and `e2e/entry-mouse-corpus.spec.ts` passes; repair what it breaks, and where that fails go back to 1.9.9 and record why. Afterwards look at every PG row again and take the latency table again | engraver; update in an iteration of its own, version pinned | doc (OSMD changelog); code. **Fixed:** OSMD 3.0.0 with `vexflow` 1.2.93 pinned. No triptych got worse but for PG17. The latency table is not taken again: the load of the Mac was never under 4 | fixed |
| PG13 | The PDF of any score higher than one page begins with empty pages, and what follows the first sheet is cut off: j1, j2, j3, j4 and pg6 print two empty pages and then the top of the score, 76 words of j1 are gone. The drawing is one SVG, which a printer cannot break. This is the worst fault of the page: printing does not work for real scores | own loss; one SVG per page in the print view | page report, picture. **Fixed:** Every page is an SVG of its own, A4 with the staff size and margins of MuseScore | fixed |
| PG14 | Staff texts are drawn twice on one spot and look bold and ragged (`dolce`, `Tutti`; also `To` of To Coda) | not known; engraver suspected | page report. **Fixed:** Gone with OSMD 3.0.0 | fixed |
| PG15 | The PDF collects empty bars into one rest across a change of meter and swallows the new meter: `mu13-bar-rests` prints "2" for bars 4 and 5 and never shows 3/4. The screen draws both bars. OSMD does the same with the untouched file | engraver; `autoGenerateMultipleRestMeasuresFromRestMeasures` | picture, page report. **Fixed:** Empty bars are no longer collected (`src/render-bridge/osmd/engraving-rules.ts`) | fixed |
| PG16 | The last bar of j1 is drawn with a repeat sign the file does not have (`light-heavy` only). The untouched file shows it too, and the page checks did not notice: they need a check for barlines | engraver | picture, file. **Fixed:** Gone with OSMD 3.0.0. A page check for barlines is still missing (PG19) | fixed |
| PG17 | A chord symbol between two notes is put above its neighbour when the bar is narrow (j1 bar 4: C7 over Gm7), and tempo words stand under the number instead of beside it | engraver; layout pass | picture. **Fixed:** The engraver measured the distance between chord symbols from the wrong place and gave the bar no room for them; both are completed in `src/render-bridge/osmd/engraver-patches.ts`. The tempo number is moved behind its word after the drawing, on screen and in print (`page-touch-up.ts`), onto the line that is free; the page report checks it | fixed |
| PG18 | System and page breaks set by the user are never drawn: the rules `NewSystemAtXMLNewSystemAttribute` and `NewPageAtXMLNewPageAttribute` are off, and the projected XML marks the breaks of our own plan as well | own loss | code | fixed: only the breaks of the user and the file reach the engraver, on screen and in print; the engraver's own break before a coda, one bar early, is taken out (`keepBreaksOfXml`). In continuous view a page break begins a system, in one line there is none; `e2e/system-breaks.spec.ts` |
| PG19 | The page checks do not look at barlines, and in j5 the string number 2 touches a beam | page report | page report. **Fixed:** The report compares barlines, repeats and endings with the file (three planted defects), and measures a slanted beam by its outline: the string number stands clear of it. It found double barlines before each key change (j2, j4) that no file asks for: the engraver's habit, switched off (`drawBarlinesOfScore`). Page report: 0 findings over 20 scores | fixed |
| PG20 | Since OSMD 3.0.0 a grace note is drawn inside the group of its main note, and the app took the head of one for the head of the other: a click on a note with a grace note selected the grace note, and at 200 % a click with the preview on A5 entered nothing | own code; mapping of drawn notes | browser test | fixed: heads in the group of another note no longer count (`findNoteheadCandidates`); `e2e/grace-note-selection.spec.ts` |
| PG21 | Chrome on Linux opens a new browser tab with `Ctrl+T`, and the page never sees the key (key listener on the page: no event, one more tab). So staff text had no working key in the web surface there, and R6 of `e2e/reference-tasks.spec.ts` failed on all three layouts | browser; keys | browser test | fixed: `Alt+Shift+X` staff text and `Alt+Shift+S` system text beside MuseScore's keys; R6 types the second key on Linux only |
| PG22 | Tablature under a staff showed beams over its eighths but no stems for the longer notes (j5). **Fixed:** the staff above has the rhythm, as in MuseScore's common tablature style; tablature on its own keeps its beams (`leaveRhythmToTheStaff`) | own choice of rule | picture | fixed |
| PG23 | Instrument names were printed with a letter, "Clarinet in Bb" (j4). **Fixed:** the page shows ♭ and ♯, the document keeps the name (`instrumentNameOnPage`), with a page check | own loss | picture | fixed |
| PG24 | "rit." that the file puts below the staff in italics is drawn above it and bold (j2 bar 23): the engraver takes the word for a tempo mark | engraver | picture. **Fixed:** Below the staff such words are passed on as plain text (`leaveTempoWordsBelow`) | fixed |
| PG25 | The PDF of j2 needs a second page for its last two bars, where MuseScore fills one: our systems stand further apart, and the fifth just misses the foot of the page. The last system is also not stretched, as MuseScore does from 30 % of the width on | engraver; rules for distances | picture. **Reproduced:** The last system now goes to the margin when more than 30 % of the line is filled (`fillsLastSystem`). The distance of the systems, and with it the second page of j2, is open | reproduced |
| PG26 | A bracket whose barlines run through all its staves (`<group-barline>yes`) is drawn, but the barlines stop at every staff | engraver | picture. **Fixed:** barlines go through a group unless the file says `no`, as MuseScore reads it (`barline-patches.ts`) | fixed |
| PG27 | The author of the words (`<creator type="lyricist">`) is never drawn in a score (`drawLyricist: false` in `lib/musicxml-metadata-display.ts`) | own loss | code. **Fixed:** shown at the left above the first system when the file names one | fixed |
| PG28 | Dashed, dotted, heavy, tick and short barlines are drawn as plain ones; they are kept in the file since MU21 | engraver (`addMeasureLine`) | code. **Fixed:** dashed, dotted, heavy, heavy-light, tick and short, also through grand staves and groups | fixed |
| PG29 | A typed tempo word the engraver does not know, such as "Più mosso", stood below the staff, away from its number | J2 | picture. **Fixed:** tempo marks say where they stand, and those without a placement are drawn above | fixed |

### WF: missing steps

| ID | Finding | Jobs | Evidence | Status |
| --- | --- | --- | --- | --- |
| WF1 | Instruments can be chosen only in the New Score dialog. There is no command to add, remove, reorder or replace a part, and no control over brackets and braces | J3, J4 | code; doc (matrix S1, S5). **Fixed:** `Edit > Instruments…`, also in the native menu and the Command Center (`components/InstrumentsDialog.tsx`); one command, `arrangeParts`, names the whole list (`src/score-core/part-arrangement.ts`). New parts take over bars, meters, sounding keys and barlines; tempo, rehearsal marks and jumps stay on top; a replaced part keeps its sound; a change that would lose music is refused. Brackets are part of the model, and a score that has some is now edited like any other instead of by the old XML path. `test/part-arrangement.test.ts` (10), `e2e/instruments.spec.ts`. Parts with tablature cannot be handed to another instrument | fixed |
| WF2 | An extracted part is a copy (`lib/part-extraction.ts`): a later correction in the score does not reach it. No layout of its own, no collected rests, no PDF of all parts | J4 | code; doc (matrix S4, W6). **Fixed:** A part is a view of the score (`src/score-core/part-view.ts`): the same notes with the same ids, so every correction is in both. The list beside the view mode or the Command Center shows one; page setup and breaks made there are its own (`setPartLayout`, kept in the file in a field of our own, since MusicXML has one layout per file); long rests are collected up to the next mark and open up for note input; `File > Print all parts` gives one PDF with every part on its own pages. `test/part-view.test.ts` (5), `e2e/part-view.spec.ts` (3), the PDF looked at. "Open extracted part" in the inspector still makes a copy | fixed |
| WF3 | No switch between concert and transposed pitch | J4 | doc (matrix S2). **Fixed:** a button in the status bar and an entry in the Command Center write every part as it sounds and back. The score itself is rewritten, so a typed letter names the sound; each part remembers how its player reads it (`<concert-score/>`, `<for-part>`). Printed parts and part files stay transposed. In the view of one part on the screen the score's pitch is shown, as its notes are edited there | fixed |
| WF4 | The page is A4 portrait with fixed margins (`@page` in `app/globals.css`, `A4_P` in `components/ScoreEditor.tsx`). Paper size, orientation, margins and staff size cannot be set | J4, J6 | code. **Fixed:** `File > Page Setup…` after board screen 04, also in the native menu and the Command Center: eight papers, orientation, four margins, staff size (`src/layout/page-setup.ts`, `components/PageSetupDialog.tsx`). The page is part of the document and of MusicXML `<defaults>`; files of other programs keep theirs. Page view draws the same paper as the PDF, so systems break alike. `test/page-setup.test.ts`, `e2e/page-setup.spec.ts` (screen, print view and the PDF itself) | fixed |
| WF5 | Beams cannot be broken or joined by the user | J1, J2 | doc (mastery ledger K7b). **Fixed:** A Beams palette and the Command Center join, break and remove beams or give a bar the groups of its meter back (`setBeam`, `editBeam` in `src/score-core/beaming.ts`); a selection is joined as a whole. Beams over a rest are not offered, and a score in which the last beam is taken away opens with the default groups again. `test/beam-edits.test.ts`, `e2e/entry-popover.spec.ts` | fixed |
| WF6 | Ornaments, tremolo and arpeggio have commands and no user interface | J2 | doc (mastery ledger K5b). **Fixed:** An Ornaments palette and entries of the Command Center set five ornaments, tremolo and arpeggio and take them away (`toggleNoteMark`), for a chord as a whole. MuseScore draws all of them from our file; before, it lost every tremolo (MU20) | fixed |
| WF19 | No context menu and no rectangle selection (split from WF7) | J1, J2, J4 by mouse | doc (mastery ledger M1, M2) | fixed: a right click selects what is under it, keeps a larger selection, and offers editing, marks, beams, entry fields and bars at the pointer, also with `Shift+F10`; Shift and a drag over the paper select the notes in a rectangle; `e2e/context-menu.spec.ts`. The Command Center named keys for accent, marcato and tenuto that do nothing (`Shift+.`, `Shift+6`, `Shift+-`); it names the working ones now |
| WF20 | There is no line "rit. - - -" over chosen bars as in MuseScore (gradual tempo change with a range, an end and a factor); the word alone works since WF15 | J1, J2 | code | open |
| WF21 | A third of the texts stay English when another language is chosen: 250 of 721 in German, 304 in French and Spanish, 313 in Chinese, among them the Command Center, the note values, the palette and the New Score dialog; many texts of the panels are not in the table at all | J1 to J6 | counted. German complete since iteration 32. **Reproduced:** The table is complete in all five languages, and a test keeps it so; the status bar is translated. The inspector, the palette, the mixer and the messages of the editor still hold texts that are not in the table. **Reproduced:** The table is complete in all five languages, and a test keeps it so; status bar, note toolbar and edit palette are translated. Left: the inspector (about 50 texts), "Rhythm, tuplets and MIDI" inside (about 25), the microphone controls, the guitar fret input and the messages of the editor **Reproduced:** The inspector is translated (its undo labels are not). "Rhythm, tuplets and MIDI" and the microphone controls are translated too. Left: the long tooltip of `MIC REC`, the guitar fret input, the mixer tooltips and the messages of the editor | reproduced |
| WF22 | Fermata and staccatissimo have a button only: neither a command nor a key | J4 | run. **Fixed:** both are in the Command Center, and a title that contains the typed word comes before other matches | fixed |
| WF23 | When the Command Center was opened again, its field was emptied after it was shown: what was typed at once was lost, and Enter ran another command (a clarinet note went up a semitone instead of getting a fermata) | J4 | run. **Fixed:** every opening begins anew, with the focus in the field | fixed |
| WF24 | After `Alt`+digit added an interval in note input, the next letter went into the same chord instead of the next beat | J2 | run. **Fixed:** the input goes on, as after `Shift` and a letter | fixed |
| WF25 | `Cmd+Shift+Arrow right` selects up to and including the first note of the next bar, so a hairpin or pedal line typed on it reaches too far. Whether MuseScore stops at the end of the bar could not be settled from its handbook; look at it in the program | J2 | run. **Fixed:** settled in the source of MuseScore 4.6.0 (`Score::nextMeasure`): first to the end of the bar, then bar by bar, and back to the end of the bar before | fixed |
| WF26 | A change to 5/8 and back to 4/4 in an empty score leaves more bars than there were (24 became 34) | J2 | run. **Fixed:** bars that are left over and empty in every staff go; 24 bars stay 24 after a change and back, or 26 with four bars of 5/8 between | fixed |
| WF7 | Palettes by click only, no search in them; mouse entry rejects values longer than the bar; ends of hairpins, slurs and lines cannot be dragged as surveyed | J1, J2, J4 by mouse | doc (mastery ledger M3, M4b, M5, M6) | open |
| WF8 | `setTempo` writes to bar 1 only; gradual tempo changes are missing | J1, J6 | code; doc (matrix T4). **Fixed:** `Alt+Shift+T` writes the mark at the selected beat, with any note value (`q.=60`, `h=88`), and replaces only a mark at the same place. The command `setTempo` of the assistant still means the opening tempo. Gradual changes go on as WF15 | fixed |
| WF9 | The space bar does not start playback in the packaged Mac app, reported by the owner on 2026-12-23 after opening `82d52cb`. Reproduced in the package: after a list such as the view mode was used with the mouse, the list kept the key, and so did sliders and number fields. It played in six other cases (nothing selected, note selected, after a toolbar button, note input, after a click into the score, right after opening) | J6 | app | fixed: space plays unless a text field, a check box or a list reached with Tab has the focus; a list used with the mouse gives the focus back after a choice (`ownsSpaceKey`). A sound output that fails while warming up is now reported by `play`. Test in `e2e/notation-tools.spec.ts`. Left: the first start right after opening a score took 2.5 s once; the owner has to confirm that this was the case met |
| WF10 | Two browser tests fail now and then: `e2e/work-is-safe.spec.ts` (100 KB) waits 30 s for "Saved ... to the library" after `Ctrl+S` right after an edit, and the Ctrl+wheel zoom of `e2e/score-navigation.spec.ts` stays at 100 %. On an idle Linux machine 1 and 0 of 8 at `b15bfe1`, 1 and 1 of 8 at `15138a6`. Settle first whether a save or a wheel turn is lost or only its message | J1 | run. **Fixed:** The save was never lost, only its message: it was cleared 1.2 s after it was set, also when the page spent that time drawing, and the clock of one message cleared the next. The time now counts only while the page answers (`lib/timed-status.ts`); `e2e/work-is-safe.spec.ts` "the message after a save outlives…" failed before. The zoom test goes on as WF14 | fixed |
| WF11 | The first playback right after a score was opened starts late: 2.5 s and 4.8 s after the space bar in the packaged Mac app with an empty profile, 17 to 66 ms afterwards. Nobody has looked at what the page shows meanwhile. It may be what the owner met as "space does not start" (WF9). Find where the time goes (MIDI, sound font, audio output), start sooner, and show at once that playback is on its way | J6 | app. **Fixed:** Every start waited for the MIDI file of the server, which starts MuseScore for it (1.7 to 2.4 s in the browser), also after each edit; and one click or key called the preparation off for good. Play now waits 150 ms at most, then plays the app's own rendering; the one of MuseScore serves the next start (`readyWithoutWaiting` in `hooks/usePlayback.ts`). A click or key only postpones the preparation, and instruments load with it. Production build, two-staff choir: 2,006 → 291 ms right after opening, 2,207 → 187 ms after an edit, 1,707 → 22 ms after an edit, an arrow key and 6 s; twelve staves (j6) 3.5 s right after opening, 11 ms a few seconds after a click (2,055 before). `test/playback-quick-start.test.ts`, `e2e/notation-tools.spec.ts` "the first playback does not wait…" | fixed |
| WF12 | The highlight of the played note leaves its budget when the main thread is kept busy: `e2e/playback-sync.spec.ts` "dense score stays in sync while the main thread is busy" fails 3 of 4 times at `b282130` and 4 of 4 after WF11 (p95 16 to 21 ms against 20, single notes up to 43 ms against 34). The playhead stays within 16 ms. The suite is not part of the Linux runs, so nobody saw it | J6 | run | open |
| WF13 | The Developer App rebuilds itself for two to four minutes at its next start after any commit, also one that changed only documents, and after an untracked file appeared in the checkout. The window says "Refreshing the local devel app…" meanwhile | all | app. **Fixed:** The fingerprint of a build is made of the files of the commit without `docs/` and `*.md` (`electron/build-state.cjs`); `test/electron-launch-helpers.test.ts`. The next start after this change still rebuilds once | fixed |
| WF14 | The Ctrl+wheel zoom of `e2e/score-navigation.spec.ts` stayed at 100 % in 1 of 8 runs on the Linux machine. On the Mac 16 of 16 pass under load, and the code shows no way to lose a turn of the wheel; to be settled on Linux, which was not reachable in the night of 2026-12-23 | J1 | run | open |
| WF15 | "rit." and "accel." are words without effect on playback, and there is no line for them with a range as in MuseScore (gradual tempo change) | J1, J2 | code. **Fixed:** the words rit., rall., allarg., accel. and string. (with poco and molto) change the tempo by degrees until the next tempo mark, "a tempo" or "Tempo I", in MuseScore's rendering and in ours. Without such a mark they reach the end when it is within 8 bars, else the end of the next bar. The line with a range is WF20 | fixed |
| WF16 | Segno, coda, D.S., D.C. and Fine could only be set by the assistant | J1 | job J1 | fixed: typed in the field of `Alt+Shift+R`; a jump stands at the last note of its bar; `2.-` leaves the bracket of an ending open |
| WF17 | Playback does not follow D.C., D.S., Fine and coda, neither with MuseScore's rendering nor with our own (j1: 52.7 s in both) | J1 | script. **Fixed:** the playhead, MuseScore's rendering and our own follow D.C., D.S., To Coda and Fine; repeats are not taken again and only the last ending is played after a jump. MuseScore's importer keeps the jumps as text, so the bars are written out in playing order before it gets them (`lib/playback-jumps-xml.ts`), with the tempo, key, metre and dynamics of the place played. j1 lasts 67.3 s instead of 52.7 | fixed |
| WF18 | The New Score dialog had no focus of its own and knew neither Enter nor Escape, and "Find/Go to" scrolled to a bar without selecting anything there | J1 | job J1 | fixed: the search field has the focus, Enter adds the first instrument found, `Cmd/Ctrl+Enter` creates the score, Escape closes; going to a bar selects its first note or rest, as in MuseScore |

### SP: speed

| ID | Finding | Evidence | Status |
| --- | --- | --- | --- |
| SP1 | Every edit except a typed note waits until the whole score is drawn again: p95 314, 1,234 and 2,767 ms at 512, 2,048 and 4,096 notes. Budgets: gate 4 | doc (mastery ledger S1, S2) | open |
| SP2 | A typed note at 4,096 notes: p95 151 ms against 150; an export of the changed bars only would settle it | doc | open |
| SP3 | Pointer preview p95 34 to 36 ms against 33. The stage is taken one frame after the preview is visible: settle first whether the code or the measurement is late | doc | open |
| SP4 | On very large scores a second click made while the drawing of the first is on its way is dropped (reason `drawing-pending`); from MU8 | doc | open |

Measured on 2026-12-24 (production build after iteration 26, MacBook, load 3 to 4, 20 samples, median / p95 in ms; 4,096 notes not run):

| Notes | Edit visible | Command | Projection | OSMD load | Render | Preview | Typed note |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 32 | 62 / 66 | - | - | - | - | 26 / 34 | 14 / 20 |
| 512 | 145 / 186 | 16 / 20 | 10 / 21 | 14 / 31 | 35 / 42 | 28 / 35 | 26 / 30 |
| 2,048 | 482 / 540 | 55 / 59 | 48 / 61 | 52 / 60 | 138 / 155 | 31 / 35 | 72 / 77 |

The edits are faster than on 2026-11-11 (p95 314 and 1,234 at 512 and 2,048) but still over the budget of gate 4.

### SW: people who come from MuseScore, Sibelius or Finale

Added on 2026-12-22 at the owner's request. Selected like `WF` rows, after those that J1 to J5 need.
The presets of November 2026 (`src/score-input/keyboard-preset.ts`: Nex Note, Sibelius, Sibelius
laptop, Finale) cover note entry only. A preset maps onto existing semantic commands and owns no
editing behaviour. Every reference key is read in the maker's own documentation before it is built.

| ID | Finding | Evidence | Status |
| --- | --- | --- | --- |
| SW1 | There is no preset called MuseScore: the default is only "close to MuseScore", and nobody has compared it key by key with the MuseScore 4 defaults. Do that; then either name the default after it or add a preset for the differences | code. **Reproduced:** Compared with `shortcuts.xml` of MuseScore 4.6.0; the differences are a table in keyboard-shortcuts.md. New: `H` for B, `Shift+K`, `Shift+T`, `Enter` and `Cmd+Enter` for breaks, `Cmd+Shift+Home/End`. Open: whether `I`, `Cmd+D` and `Shift+Arrow up/down` follow MuseScore too, which changes keys people of this app may know (a decision of the owner), and the keys that are still missing | reproduced |
| SW2 | The Sibelius preset lacks the keypad layouts behind F7 to F12, intervals below (`Shift`+digit) and all keys with Cmd/Ctrl (`translateSibelius` returns early), so the program's own keys for text, lyrics, chord symbols, expression, clef, key, time signature, lines and instruments do nothing or do something else | code, doc (keyboard-shortcuts.md). **Fixed:** `Shift`+1 to 9 adds the interval below and `T` opens the time signature, as a [library guide to Sibelius](https://libguides.library.nd.edu/notation/sibelius-shortcuts) lists them; the rest is SW9 | fixed |
| SW3 | The Finale preset covers part of Simple Entry; Speedy Entry and the keys for articulations, expressions, clef, key and time signature are missing | code, doc (keyboard-shortcuts.md). **Fixed:** intervals below, clef, time and key signature (`Alt+C`, `T`, `K`) and expression (`X`), from the [Finale 2012 manual](https://usermanuals.finalemusic.com/Finale2012Win/Content/Finale/Simple_Entry2.htm) and the [Finale blog](https://www.finalemusic.com/blog/finale-quick-tips-keeping-it-simple/); the rest is SW9 | fixed |
| SW4 | Tooltips, Command Center and the shortcut overview show Nex Note's keys whichever preset is active | doc (keyboard-shortcuts.md); not run. **Fixed:** tooltips, menus and Command Center name the key of the active preset and change with it. Some fixed texts ("Insert rest (R or 0)") still name ours | fixed |
| SW9 | Rest of SW2 and SW3: Sibelius' keypad layouts behind F7 to F12 and its keys for text, clef, key signature, lines and instruments; Finale's Speedy Entry and articulation keys. No page of the makers could be read for the Sibelius keys on 2026-12-24; do not add them from memory | code | open |
| SW5 | The choice is a small select in the header. Ask on first start "Which program do you come from?", with a way to skip it, and keep it changeable in the settings | code. **Fixed:** a device that never chose keys is asked on the empty start screen; "None of these" leaves them as they are, and the settings keep the choice. Somebody who already has scores is not asked | fixed |
| SW6 | Functions are hard to find under the names people know. The Command Center finds an action by the MuseScore, Sibelius and Finale term too, in every language, and shows its key in the active preset | not checked. **Fixed:** the Command Center also searches the terms of MuseScore, Sibelius and Finale and the names in the five languages, with or without accents (`lib/command-synonyms.ts`) | fixed |
| SW7 | Single keys cannot be reassigned (K9 of the mastery ledger). Own keys on top of a preset, with a warning for a key already in use, reset, and export and import as a file | doc (mastery ledger K9) | open |
| SW8 | Nothing measures a switcher's work. Play J1 and J2 with the documented Sibelius and Finale keys on US and QWERTZ layouts, with and without a number pad; a key that does something other than in the source program is a row | not run | open |

### DS: the interface follows the design board

Added on 2026-12-22 at the owner's request: function first, then the design. Selected after all LW,
MU, PG, WF, SW and SP rows. UI that those rows touch is built in the new look at once.

| ID | Finding | Evidence | Status |
| --- | --- | --- | --- |
| DS1 | Start screen: library, templates and trash do not look like board screen 01 | not compared | fixed: built with Codex after the board and compared side by side; recent scores with engraved previews, library, templates and trash with search, grid and list. Left out: menus that need a score, cloud and inviting people, which do not exist. `e2e/start-screen.spec.ts` at four window sizes |
| DS2 | Score view: header, toolbar, palettes and status bar do not look like board screen 02 | not compared. **Reproduced:** Compared on 2026-12-24 at 1586 × 992. The board has: a header with the name of the score as a menu, three modes in the middle (Schreiben, Layout, Wiedergabe), then search, Export and settings; ours has eleven icons, four selects and the status of the model there. The board has the note values, rest, dot, tie and accidentals in the toolbar; ours has them in the palette. The palette is 250 px wide with drawn signs in groups; ours is 380 px with two lines of text per group. The board shows bar, beat and voice at the bottom left; ours shows them in the toolbar. Fixed on the way: labels in "Entry modes" that ran into each other **Fixed:** The header has the name and the menus on the left, the modes Write, Layout and Playback in the middle, search, library, Export and the gear on the right; provider, model, keys and language live behind the gear. The toolbar has the note values, rest, dot, slur and accidentals from 1400 px on (`QuickNoteTools`); the palette is 296 px wide with one line per group; bar, beat and voice stand at the foot. Left as they are: the file name instead of a name menu, the row "Rhythm, tuplets and MIDI" and the icon strip of the palette (`e2e/score-view-chrome.spec.ts`) | fixed |
| DS3 | Note entry panel, keyboard and MIDI state do not look like board screen 03 | not compared | open |
| DS4 | Page layout panel and page view do not look like board screen 04 | not compared **Reproduced:** The Layout mode shows the pages with the page setup beside them; a change is drawn at once and is one step to undo. The pages open at a zoom that fits; margins and written breaks can be shown; the distance of the staves in the whole score is drawn now, where the buttons had no effect on the page; title and names are edited beside the page (`e2e/concept-panels.spec.ts`, `test/staff-spacing.test.ts`). Open: two pages side by side, the distance of the systems as a field | reproduced |
| DS5 | Inspector and assistant do not look like pictures 01 and 07 of the concept | compared at 1586 × 992 | fixed: rows with name and value, groups that open one at a time, stem as three buttons, a switch for "visible"; the assistant shows the prepared change with its bars and Apply and Discard, and a failed request says in plain words what to do. `test/command-preview.test.ts` |
| DS6 | The navigator was a strip of boxes at the foot | concept picture 03 | fixed: a column with a picture of every page (`components/ScoreNavigator.tsx`, `src/layout/navigator-entries.ts`); rehearsal marks lead to their bars. `test/navigator-entries.test.ts`, `e2e/concept-panels.spec.ts` |
| DS7 | The mixer had no master volume, no level and no loop | concept picture 04 | fixed: volume in dB, a meter fed by the sound of the part, master volume behind the clipper, and a loop over the selected bars or the score that goes on in time. `test/playback-mixer.test.ts`, `test/playback-scheduler.test.ts`, `e2e/concept-panels.spec.ts` |
| DS8 | Export, command search and settings do not look like pictures 05, 06 and 08 | compared | fixed: export in groups with the file endings; the search with icons and its keys at the foot; one settings dialog with five areas in place of three popovers. `e2e/score-view-chrome.spec.ts`, `e2e/ai-settings-popover.spec.ts`, `e2e/concept-panels.spec.ts` |
| DS9 | The start screen does not look like picture 09 | compared | fixed: library with all scores and favorites as sections, two large cards with instruments, a star on every card, a field to drop files. `e2e/start-screen.spec.ts` |
| DS10 | A page printed on Letter landscape gave a second, empty sheet in the PDF; a click on the score drew a blue frame around it; the box behind a fret number turned blue with it | `e2e/page-setup.spec.ts` failed; pictures | fixed: nothing beside the pages is printed; the frame shows for the Tab key only; the number alone takes the colour. `e2e/page-setup.spec.ts`, `e2e/concept-panels.spec.ts` |
| DS11 | A score opened after the score view was loaded once (the second score of a session) did not follow the view: Ctrl and wheel did not zoom, the page number and the snap points stayed where they were, a new width was not drawn | `e2e/concept-panels.spec.ts` "the view follows the wheel…" fails on the build before; "variable meter long score…" failed at times before | fixed: the first render came without the music, so the listeners found no viewport; they start again once it is there |
| DS12 | In a low window the field of the assistant lay over the edit presets below it | `e2e/app.spec.ts` "assistant workflow…" could not click them | fixed: the column scrolls when it is too low |
| FB1 | (feedback of the owner, 2026-12-24) Half note armed, click on a beat that holds a chord of quarters: the tone joins the chord as a quarter while the preview says "Add to chord · Voice 1 · Half note" | `e2e/feedback-errors.spec.ts` "FB1" (both failed before) | fixed: the place of the click before counted as a chord whatever was armed since; now another value replaces it (MuseScore `NoteInput::putNote`, M4). Where a tone does join a chord (`Alt`, chord mode), preview and status name the value of the chord. `test/pointer-click-musescore.test.ts` |
| FB2 | Opening a MuseScore file shows nothing for a long time, or an error of the converter | `test/musescore-convert-route.test.ts`, `test/release-pipeline.test.ts` "FB2", `e2e/feedback-errors.spec.ts` "FB2", `e2e/feedback-errors-electron.spec.ts` (failed before; the dropped file by a run of the app before the fix) | fixed, five causes: MuseScore 4.7.3 aborts at its own exit in about half of the runs (5 of 8 measured) after it has written the whole file, and Nex Note threw that file away as "timed out after 60s"; the Developer App fetched from git for up to 60 s before it opened a window (now 2.5 s at most); a file opened during the rebuild of the Developer App was forgotten; a file the system could not read was only logged; a file dropped on an open score was ignored. Every way of opening now names the file at once (9 to 66 ms measured), and a stopped or slow converter is explained in the language of the app |
| FB3 | A MuseScore file with guitar and TAB, piano and bass shows 13 bars in 13 lines | `test/musescore-breaks.test.ts`, `test/musescore-convert-route.test.ts` "FB3", `e2e/feedback-errors.spec.ts` "FB3" (route and browser test failed before); an invented 13-bar piece saved by MuseScore 4.7.3: 13 lines before, 2+3+3+3+2 bars now, the same as its MusicXML | fixed, two causes. After every import a layout cleanup removed the breaks of the file and wrote estimated ones and staff distances into the score: an import no longer changes the layout (`/layout-cleanup` stays a command). And MuseScore exports the automatic breaks of its own layout like breaks of the user: a `.mscz` or `.mscx` now keeps exactly the line, page and section breaks, frames and system locks that its file holds. Open: music in sixteenths takes one bar per line at 100 %, MuseScore two to three, because MuseScore draws the staff about 1.6 times smaller against the page; at 60 % the lines are the same. Breaks from MIDI, Guitar Pro and PDF still come from the converter |
| FB4 | The blue bar of the playback covers the TAB | `e2e/concept-panels.spec.ts` "a selected fret number takes the colour" | fixed before as DS10 |
| FB7 | Staff lines run beyond the white sheet on the right | `test/zoom-anchor.test.ts`, `e2e/feedback-errors.spec.ts` "FB7" (failed before at 300 %) | fixed, two causes: with the listeners missing (DS11) the drawing kept its width when the navigator took a part of the window; and the endless view kept the sheet as narrow as the window at a large zoom, so that the notes were crushed and ran past the barline. The sheet now grows with the zoom |

### Taken over from other ledgers

Open there and part of this loop. Their text stays where it is.

- [Mastery ledger](./note-entry-mastery-ledger.md): F55, K7b (exchange voices, select similar,
  selection filter), K9, K10, K11.
- [Mastery prompt](./note-entry-mastery-prompt.md), "Reference tasks": R7 and R8, not built yet.
- [Arrangement matrix](./arrangement-feature-matrix.md), where a job needs it: T3 (clef change
  inside a bar), P1 (double dots), P8, E3 (breath mark, caesura), E4 (trill line), L4 (cue notes),
  X3 (bar repeats). The matrix is of 2026-11-04 and partly overtaken: look at the code before you
  trust a row.

## Engraver limits

None yet. A row comes here with its triptych after render XML, engraving rules and our own layout
pass have each been tried (D2).

## Tools

Built:

- **Page corpus** `test/fixtures/page-corpus/`, written by `node scripts/build-page-corpus.mjs [name…]`
  (three seconds, with the MuseScore exports). J6 is 700 KB and drawn on request only: name `j6`.
- **Page report and triptychs**: `node scripts/page-triptych.mjs [name…]` prints the report of the whole
  corpus (one to two minutes with pictures, 30 seconds with `--no-pictures`) and leaves
  `report.json`, `<name>.screen.png` and `<name>.print.png` in `test-results/page-triptych/`. It serves the
  production build itself, or takes `--url`. `--from-musescore` opens the MuseScore exports,
  `--file` any other score. `test/page-checks.test.ts` plants a defect of every kind (27 cases). Cross-check:
  the MuseScore exports carry beams and stems, and there the report finds no beam and no stem fault.
- **Music report** for gate 2: `npx tsx scripts/music-survives.ts [name…] [--all]`, five seconds. Import and
  export of every corpus score, and what else differs after one changed note.

- **Safety spec** `e2e/work-is-safe.spec.ts` with `test/support/safety-fixtures.ts`. Fast and closest
  to the shipped app on the production build: `npm run build`, `npx next start --hostname 127.0.0.1
  --port 3101`, then `NEX_E2E_REUSE=1 NEX_E2E_NO_ARTIFACTS=1 npx playwright test
  e2e/work-is-safe.spec.ts --workers=3 --fully-parallel` (about one minute). It is one Playwright run
  with several workers, so the rule on port 3101 holds. `e2e/app.spec.ts`, `e2e/embed.spec.ts` and the
  safety spec together take under three minutes that way.
- **Safety spec for the desktop app** `e2e/work-is-safe-electron.spec.ts`: starts the checkout as the
  packaged app does (`NEX_NOTE_ELECTRON_STANDALONE=1`, port from `NEX_NOTE_APP_PORT`, profile in a
  temporary folder). Needs `npm run build`; `--workers=3`, about 35 seconds.
- **Unit tests in shards**: `npx tsx --test --test-shard=1/4 test/**/*.test.ts` to `4/4` side by side
  take about one minute together.

Known to fail only on an overloaded machine (load far above the number of cores), each passes alone:
`test/playback-scheduler.test.ts` "starting from a note keeps the AudioContext…" (reads a running
clock) and pointer cases of `e2e/app.spec.ts` (:2595, :3179; time limits). Unchanged by this loop.

What the first day taught, so that it need not be found out again:

- **Load a score in the browser**: put `{ xml, filename }` as JSON into `localStorage` under
  `nex-note:e2e-boot` before opening `/nex-note-app/?locale=en`, or set the file on the first
  `input[type="file"]`. The second way takes the same path as a user and is the one for LW rows.
- **Page view**: the select labelled "Score view mode", value `page`. Wait until the "Rendering…"
  note is gone; a picture taken earlier shows the score faded.
- **MuseScore panel**: `lib/musescore-cli.ts` finds the program.
  `mscore -r 110 -o out.png in.musicxml` draws, `-o out.musicxml` gives the export. It can end with
  exit code 134 after it has written the file, so judge by the file.
- **Engraver panel**: a blank page with `opensheetmusicdisplay.min.js` from `node_modules`, the
  untouched file and the options of `initializeOsmd` in `components/ScoreEditor.tsx`. Drawing the
  app's own export there as well tells whether import and export or the later steps spoil the page;
  that is how PG4 was found.
- **Electron in Playwright**: `e2e/playback-sync.spec.ts` already launches it, a pattern for the
  safety spec.
- **`autoBeam` is not the repair for PG2.** In 1.9.9 it drew 56 beams in the piano study and looked
  right there, and in a choir on two staves it joined notes of different voices.
- **Traps of the OSMD update (PG12)**, read from its
  [changelog](https://github.com/opensheetmusicdisplay/opensheetmusicdisplay/blob/develop/CHANGELOG.md)
  and our code, not tried:
  - `components/EngravedNoteGlyph.tsx` imports `vexflow`, which OSMD no longer installs from 3.0.0
    on. `package.json` then needs `vexflow` 1.2.93 itself. The package is in the tree today, so D6
    does not apply.
  - Single shapes lose the group around them (`SVGMergeSingleChildGroups`, 2.3.0). The pointer maps
    search for `.vf-notehead` and read its box.
  - `render()` removes only the pages of its own instance (3.0.0). The editor makes a new instance
    for every drawing and empties the container before it, so look for doubled pages when two
    drawings overlap.
  - `load()` keeps the zoom (3.0.0); the comment beside `osmd.Zoom` in `components/ScoreEditor.tsx`
    says it resets it.
  - Our own glyph cache (`src/render-bridge/osmd/glyph-bounds-cache.ts`) does part of what 2.1.2
    does. Measure with and without it.
- **MuseScore's default groups**, read from its export (4.7.3). Eighths: 4+4 in 4/4, 2+2+2 in 3/4,
  2+2 in 2/4, 3+3 in 6/8, 3 in 3/8, 3+2 in 5/8,
  3+2+2 in 7/8. Sixteenths: one group for each beat in 4/4 and
  3/4.
- **The four studies of 2026-12-22** were scratch files and are not kept. They were: a 12-bar piano
  study with two voices, tuplets, 8va, pedal and hairpins; a 12-bar lead sheet with two verses and
  two endings; a 12-bar quartet of flute, B♭ clarinet, horn in F and cello; an 8-bar choir on two
  staves. The page corpus replaces them.

## Decisions

The standing decisions D1 to D6 are in the prompt. Decisions made during the loop follow here,
with date and reason.

- **2026-12-22, owner: look of the interface.** UI that this loop builds or changes follows the
  owner's design board (four desktop screens, kept outside the repository). The engraving follows
  D4, not the drawings of music on the board. Function first, then the design: the DS rows bring the rest of the interface to the board.
- **2026-12-22, owner: switchers.** Users of MuseScore, Sibelius and Finale shall find their own
  keys and functions: the SW rows. Of the source programs we take keys, terms and working order,
  not their names for our product, their icons or their artwork.
- **2026-12-22, background to D2: why update OSMD and not replace it.** The engraver's `load` and
  `render` take 46 % of an edit at 4,096 notes (2.4 s, mastery ledger), so even an engraver that
  needs no time leaves about 1.3 s. Of PG1 to PG11 four are our own losses and four more can be
  repaired by input or options. No LW or MU row depends on the engraver. The pointer maps, the
  preview and the selection read OSMD's drawing and would have to be written anew. The candidates:
  - Verovio 6.5.0 (LGPL-3.0, maintained): the strongest one for a later ADR. It works on MEI, its
    [documentation](https://book.verovio.org/toolkit-reference/toolkit-methods.html) marks the edit
    methods as experimental, and it names no way to lay out only a part of a score again.
  - [webmscore](https://www.npmjs.com/package/webmscore) 1.2.1 (GPL), MuseScore's own engraver in
    the browser: last release January 2023; it gives positions of bars and segments, and its readme
    names none for single notes.

## Behaviour changes

One line per change the owner may want to revert.

- The library has no limit of 30 scores any more, and opening a file under a taken name makes a second entry.
- Between 1200 and 1600 px the header shows icons without labels, so that the name of the score is readable. A dot beside the name shows whether the score is saved.
- The desktop app serves itself at a fixed port. If another program holds that port, the app waits six seconds and then asks to try again or quit, instead of opening with an empty library.
- "Unsaved edits" in gate 1 means edits the library could not store: every way out writes first and asks only when that fails. A question after every edit would ask about work that is safe.
- "Remove" and "Clear all" in the library move scores to a trash.
- Opened files are still never overwritten; Save writes a file only after Save As has chosen it.
- Previews in the library are drawn for scores under 96 KB, as before; larger ones, which are complete now, show an empty frame.
- A file without any beams gets the default beam groups when it is opened, and saving writes them (PG2).
- Playback right after opening or an edit uses the app's own rendering, and MuseScore's from the next start on; ornaments can sound slightly different between the two (WF11).
- No double barline before a key change unless the score has one; no beams in tablature under a staff (PG19, PG22).
- New scores for bass with tablature have a bass clef with an 8 below, and the tuning chosen in the fret tools is stored in the score and moves the frets of all notes (MU18).
- Page view is as wide as its paper at every zoom, and no longer as wide as the window; files with a page of their own are drawn and printed on it (WF4).
- The start screen has no header of the editor any more; there is a lead sheet template (DS1).
- Breaks stored in a file are now drawn, so older scores with breaks can look different (PG18).
- The engraver is OSMD 3.0.0, and pages break at A4 in print (PG12, PG13).
- New scores for guitar and tenor have a treble clef with an 8 below, and double and electric bass sound an octave below their notes (MU15).
- An insert or a new meter that would put a tuplet across a barline is refused with a message (MU8).
- Setting a key names the sounding key; a clarinet in B flat then shows two sharps more (MU4). Scores made by versions up to 0.1.1 with clarinet, trumpet, horn or alto saxophone play lower than before, which is where these instruments sound (MU14).
- A rest typed over a whole-bar rest leaves that rest as it is, in every meter (MU13).
- Rehearsal marks and the tempo are written once, into the top part, no longer into every part (MU23).
- The gear opens one settings dialog; the AI popover, the keyboard list and the language list in the header are gone (DS8). The start screen has its settings behind the same gear, and its file menu became entries at the left (DS9).
- Favorites are a section of the library and no longer a filter within a section (DS9).
- The title of the first page starts at the top margin; it stood lower before (DS4).
- A distance between the staves that every bar shares is drawn, 72 to 124 tenths; files that carry such a value in every bar look different (DS4).
- On a Mac, menus write `⌘S` instead of `Cmd S`; tooltips keep the words.

## Assertion changes

Test, old assertion, new assertion, reason.

- `test/user-visible-storage.test.ts` "library stores native .nxn metadata without putting the project payload in localStorage" and "library read migration strips legacy native project payloads and xml bodies": both asserted that the music of such entries is dropped (`xml === ''` with no other copy). Replaced by "the store keeps the complete music, the list in localStorage holds none" and "entries of older versions move into the store with their music": the pinned behaviour was the loss itself.
- `test/user-visible-components.test.ts` "ScoreLibrary filters…": "Clear all" now asks first; the test answers. `e2e/app.spec.ts` "file lifecycle…": Save As is a dialog of the app, not `window.prompt`.
- `e2e/app.spec.ts` "file menu supports keyboard navigation…": "Project folder…" is a third entry that works without a score; the arrow keys and End reach it.
- `e2e/app.spec.ts` "assistant workflow…": the Save button of the preset form is looked up beside its field. On this machine the AI connection card shows a second Save button; the test failed on the unchanged commit too.
- `e2e/notation-tools.spec.ts` "Electron menu history routes…": the word is entered in one step instead of five keys; under load Chrome split it into two undo steps (2 of 3 runs failed). The assertions are the same.
- `test/score-roundtrip-golden.test.ts` "exports common chord-symbol suffixes…": expected `Bb7#11` as `<words>`, which was the loss of MU1. Now expects `dominant` with degree 11 raised, and no words.
- `test/score-architecture.test.ts` "applyDocumentCommands can fit a part to a transposing instrument…": expected a clarinet with chromatic 2, which was MU14; now -2.
- `test/guitar-tab-semantics.test.ts` "Guitar Pro 1-3-0 controls…" and `e2e/app.spec.ts` "visible guitar TAB controls…": the notation staff of a new guitar score holds C4 under an octave clef, not C5 under a plain one (MU15).
- `test/render-bridge.test.ts` "engravedXml keeps the metronome mark…": the mark stays, where the old test wanted it removed (PG1).
- `test/layout-render-xml.test.ts` and `test/perf-document-index.test.ts`: the projection no longer writes the breaks of our own plan; new tests ask for exactly the breaks of the user (PG18).
- `e2e/work-is-safe.spec.ts`, `e2e/work-is-safe-electron.spec.ts`, `e2e/app.spec.ts`, `e2e/ai-settings-popover.spec.ts`: they find a score, the file menu and the settings where the new start screen has them; the start file menu leaves out what needs a score instead of listing it as unavailable (DS1).
- `test/inline-entry.test.ts` "K5: repeats, barlines…": "da capo" is a jump now, so another wrong text is refused; a typed double barline is `double`, the name the document uses, not `light-light`, which was MU21.
- `test/support/reference-tasks.ts`: R2 expects `G7b9` as a chord symbol, not as words (MU1).
- `e2e/inline-chord-visibility.spec.ts`: the page shows `F♯m7♭5`, not `F#m7b5` (PG7), and `B♭7♯11` is stored as a chord, not as words (MU1).
- `test/new-score.test.ts` "combined notation and TAB staves…": the staff details now also state the open strings (MU15).
- `test/note-duration-command.test.ts` "insertNoteAt leaves displaced tuplet events unsplit…": expected a tuplet that overflows its bar with a warning; the edit is refused now and nothing changes (MU8). `test/editor-fix-selection-clipboard.test.ts` "Copy after an eighth triplet…" expected a bar with its own `<divisions>`; a part has one grid now.
- `test/core-fix-export-divisions.test.ts` allowed three sequences with overlapping voices; none is allowed now, the page corpus is included, and every event must have its own id (`test/support/round-trip.ts`, `test/edits-keep-*.test.ts`).
- `scripts/page-report/music-facts.mjs`: beams are not compared when the source file has none, since the default groups are added on purpose (PG2).
- `test/score-input-resolvers.test.ts` "resolveKeyboardIntervalShortcut…": Alt+Shift+digit was no key; now it adds the interval below (SW2).
- `test/entry-keyboard-flow.test.ts` "K15": expected the first note of the next bar in the selection; now the end of the bar, as in MuseScore's source (WF25). `test/support/reference-tasks.ts` R3 and `e2e/job-lead-sheet.spec.ts` press the key once more for the same bars.
- `e2e/work-is-safe.spec.ts`, `e2e/work-is-safe-electron.spec.ts`: the library of the start screen is called "All scores" (DS9).
- `e2e/work-is-safe-electron.spec.ts` "scores that older versions left…" waits until the first start has read its library before it writes the old list; that start took the list over itself. Same assertions.
- `test/ai-model-settings-popover.test.ts` is gone with the popover it placed; `e2e/ai-settings-popover.spec.ts` asks the same of the dialog: inside the window at three widths, every field reachable (DS8).
- `test/user-visible-components.test.ts` "WelcomeScreen surfaces AI readiness…" asks the settings area for the same texts, since the status moved there; `test/i18n.test.ts` takes the manual link from the same place (DS8).
- `e2e/app.spec.ts` "start file menu…" became "the start screen offers the file actions that need no score…": same actions, same absence of Save, reached with Tab instead of arrow keys (DS9).
- `e2e/app.spec.ts`, `e2e/notation-tools.spec.ts`, `e2e/note-entry-quality.spec.ts`, `e2e/score-view-chrome.spec.ts`, `e2e/page-setup.spec.ts`, `e2e/entry-popover.spec.ts`, `e2e/chat-arrangement.spec.ts`, `e2e/guitar-tab-sync.spec.ts`, `e2e/start-screen.spec.ts`: new names and places of the same controls (export entries, orientation buttons, settings, sections, TAB group). The start screen draws two previews at once on a desktop, not three.
- `e2e/mouse-precision-stress.spec.ts`: the search for a pitch leaves a row whose ghost has another pitch; it asked 25 places per row before and ran out of time. The assertions are the same.

## Iteration log

| # | Date | Row | What changed | Evidence | Commit |
| --- | --- | --- | --- | --- | --- |
| 1 | 2026-12-23 | LW1, LW2, LW3, LW9, LW10 | Music in IndexedDB through one write path (`lib/score-store.ts`, `lib/score-library.ts`, `lib/score-autosave.ts`), migration of old entries, save state beside the name. One commit for five rows: they are one store | Safety spec: 5 of 6 cases failed before, all pass; `e2e/app.spec.ts` and `e2e/embed.spec.ts` pass with it (82); unit tests, build | this commit |
| 2 | 2026-12-23 | LW8 | Fixed port per app instead of a random one; scores stranded at former ports are read from the profile (own LevelDB reader, no dependency) and added to the library once | Electron: restart, kill and rescue pass (3), unit tests | this commit |
| 3 | 2026-12-23 | LW4, LW5, LW6, LW7 | One leave check for close, open, new, part and quit; score files through the native dialog; project folder in the File menu; trash. Committed with iteration 2 | Safety specs 14 of 14 in browser and Electron, unit tests, build | this commit |
| 4 | 2026-12-23 | Iteration 0 | Page corpus, triptychs, page report, music report, baseline. `lib/engraver-handle.ts` publishes the engraver's model for the checks | `test/page-checks.test.ts`; reports above. New rows MU9 to MU12, PG13, PG14 | this commit |
| 5 | 2026-12-23 | MU1, MU2, MU3, MU5, MU6, MU7, MU9 to MU13, PG2, PG3 | The adapter keeps what it reads: chord degrees, offsets, tempo units, text styles, ending texts, collected and whole-bar rests. Beams belong to the document. One commit: the rows share the import, the export and the beam module | Music report 268 to 6 differences (one accepted case); page report 250 to 157 findings, beams 81 to 0; `npm test` 2,329 pass; 200 fresh fuzzer sequences (seeds 41001, 52001, 63001, 74001); build | this commit |
| 6 | 2026-12-23 | MU4, MU14 | Keys and instruments of transposing parts. One commit: both rest on the same interval | `test/part-key.test.ts` (6); `npm test` 2,335 pass; 1,200 fresh fuzzer sequences (seed 81001); build | this commit |
| 7 | 2026-12-23 | MU8, MU17 | One grid per part, own ids, chord tones in tuplets, tuplets at barlines, opening fermata | `test/one-grid-per-part.test.ts`, `test/chord-tones-and-ids.test.ts`, `test/edits-keep-*.test.ts` (1,944 random edits), 2,345 unit tests, 2,000 fresh fuzzer sequences (seed 120001): one finding, now MU16; quality cycle with 99 browser tests; page report unchanged at 157; `electron:refresh`, `ipad:sync`, `ipad:doctor` | this commit |
| 8 | 2026-12-23 | MU15, MU16 | Octave instruments as in MuseScore; odd rests stay | `test/part-key.test.ts`, `test/entry-fuzz.test.ts` "kept"; new score of five instruments played and drawn by MuseScore 4.7.3 at the right octave and fret; unit tests; fresh fuzzer sequences (seed 131001) | this commit |
| 9 | 2026-12-23 | PG1, PG4–PG9, PG11–PG16 | OSMD 3.0.0, one pass before the engraver for screen and print, A4 pages | Page report 157 → 1, all 20 triptychs; `test/engraved-xml.test.ts`, `test/opening-tempo.test.ts`; 2,356 unit tests; browser suites on Linux 286 of 298 passed. Of the 12 failures six expected the old chord text, two pass alone on the Mac, three are PG21 (open) and one was PG20 (iteration 10). `ipad:sync` and `ipad:doctor` pass; no run on a real iPad | this commit |
| 10 | 2026-12-23 | PG20 | Heads of grace notes and main notes told apart | Grace tests 3 of 3 on the Mac, 2,356 unit tests on Linux | this commit |
| 11 | 2026-12-23 | PG21 | Second keys for staff and system text | R6 on three layouts and the new test in `e2e/entry-popover.spec.ts` on Linux and on the Mac; 2,356 unit tests | this commit |
| 12 | 2026-12-23 | PG18 | System and page breaks are drawn | Triptychs of j1 and pg9 break where MuseScore does; page report still 1 finding (j5). 2,358 unit tests. The browser suites on Linux ran on the state before `keepBreaksOfXml`: three tests of `e2e/snap-ghost-debug.spec.ts` ran out of time under load and pass alone on the idle machine with the final state | this commit |
| 13 | 2026-12-23 | DS1 | The start screen follows the board | 2,359 unit tests, browser suites on Linux; three tests of `e2e/score-navigation.spec.ts` ran out of time under load, and pass 12 of 12 on the idle machine, as fast as before | this commit |
| 14 | 2026-12-23 | WF9 | Space plays after lists, sliders and number fields | New browser test failed before and passes after; 2,360 unit tests; browser suites on Linux with two failures that the state before has too (WF10) | `b15bfe1` |
| 15 | 2026-12-23 | WF11, MU19 | Play starts without waiting for MuseScore; chord symbols sound without it | 2,365 unit tests; `e2e/app.spec.ts`, `e2e/notation-tools.spec.ts` and `e2e/playback-sync.spec.ts` 131 of 133, one of the two failures passes alone, the other is WF12. Every check ran on the Mac: the Linux machine was not reachable | this commit |
| 16 | 2026-12-23 | WF10, WF13 | The save message waits for a page that is busy; documents alone do not rebuild the Developer App | Safety spec 10 of 10 in the browser; unit tests; Ctrl+wheel and 100 KB cases 24 of 24 under load | this commit |
| 17 | 2026-12-23 | PG19, PG22, PG23 | Barlines in the page report, and what it found | Page report 4 → 0 findings; triptychs of j1, j2, j4 and j5 looked at; unit tests | this commit |
| 18 | 2026-12-23 | MU18 | The tuning belongs to the score | `test/tab-tuning.test.ts` (6), tablature, tablet and entry suites in the browser, drawing and MIDI of MuseScore for three instruments | this commit |
| 19 | 2026-12-23 | PG10, PG17, PG24 | Tempo number beside its word, room for chord symbols, "rit." below the staff | Page report 0 findings over 20 scores with one check more; triptychs of j1, j2, j4, pg1 and pg9 on screen and in print; `test/page-touch-up.test.ts`; unit tests; `e2e/entry-mouse-corpus.spec.ts` | this commit |
| 20 | 2026-12-23 | WF6, WF8, MU20 | Ornaments, tremolo and arpeggio have buttons; tempo marks on any beat | `test/note-marks.test.ts`, `test/inline-entry-core.test.ts`, `e2e/entry-popover.spec.ts`; a page with every mark beside MuseScore's | this commit |
| 21 | 2026-12-23 | WF5 | Beams by hand | `test/beam-edits.test.ts` (4), browser test with the drawn beams | this commit |
| 22 | 2026-12-23 | WF1 | Instruments of an open score | `test/part-arrangement.test.ts`, `e2e/instruments.spec.ts` by mouse and by keys, dialog and page looked at | this commit |
| 23 | 2026-12-24 | WF4 | Page setup; page view is the page of the PDF | All browser suites on the Mac 304 of 306, the two others pass alone; page report 0 findings; PDF size read from the file | this commit |
| 24 | 2026-12-24 | WF2 | Parts as views with a layout of their own | Unit and browser tests, PDF of the four parts of j4 looked at page by page | this commit |
| 25 | 2026-12-24 | MU21, WF16, WF18 | Job J1 played from the empty app | `e2e/job-lead-sheet.spec.ts`: notes, chords, two verses, tempo, marks, endings and jumps equal to the fixture; unit tests | this commit |
| 26 | 2026-12-24 | WF19, MU22 | Context menu, rectangle selection, Delete from the menu | `e2e/context-menu.spec.ts` (3); browser suites of selection and entry | this commit |
| 27 | 2026-12-24 | SW2, SW3, SW4 | Keys of Sibelius and Finale for intervals below, clef, key, time signature and expression; shown keys follow the preset; latency measured | `test/keyboard-preset.test.ts` (3 new), `e2e/entry-popover.spec.ts` "SW2, SW3", latency run | this commit |
| 28 | 2026-12-24 | WF17 | Playback follows D.C., D.S., To Coda and Fine | `test/playback-jumps.test.ts` (4); 16 synthetic scores through MuseScore 4.7.3, all in the expected order; browser probe "D.S. al Coda": 55 of 55 notes, at most 16.4 ms off. The older structure probe passed 2 of 5 on the idle Mac: highlight drift per minute of a 25 s piece is noise, see docs/playback-sync.md | this commit |
| 29 | 2026-12-24 | PG26, PG27, PG28, part of PG25 | Barlines through groups and in all styles, author of the words, last system to the margin | `test/barline-patches.test.ts` (4); a page with every barline style and two groups beside MuseScore's; page report 0 findings over 20 scores; all browser suites on the Mac | this commit |
| 30 | 2026-12-24 | WF15 | rit. and accel. are heard | `test/playback-tempo-changes.test.ts` (5); two scores through MuseScore 4.7.3: the same tempo map as our own renderer, beat by beat | this commit |
| 31 | 2026-12-24 | WF3 | Concert pitch | `test/concert-pitch.test.ts` (7): the way back gives the same score over the whole corpus, the sound never changes; `e2e/concert-pitch.spec.ts`; j4 in concert pitch beside MuseScore's | this commit |
| 32 | 2026-12-24 | SW5, SW6, part of WF21 | Question for the former program, search by its terms, German texts | `e2e/start-screen.spec.ts` "SW5" (2) and "SW6"; `test/keyboard-preset.test.ts`; start screen looked at | this commit |
| 33 | 2026-12-24 | MU23, WF22, WF23 | Job J4 played from the empty app: a trio becomes a quartet, one instrument is replaced, all marks, a correction in a part | `e2e/job-wind-quartet.spec.ts` ends with the fixture's music; the file looked at in MuseScore 4.7.3; `test/system-marks.test.ts` (3) | this commit |
| 34 | 2026-12-24 | MU24, PG29, WF24 | Job J2 played from the empty app: 24 bars of piano with two voices in each hand and all marks | `e2e/job-piano-study.spec.ts` ends with the fixture's music; `test/second-voice-marks.test.ts` (2), `test/keyboard-preset.test.ts` "WF24", `test/engraved-xml.test.ts`; the page looked at beside MuseScore's | this commit |
| 35 | 2026-12-24 | WF26, part of WF21 | Bars after a change of meter; texts in German, French, Spanish and Chinese; translated status bar | `test/meter-change-bars.test.ts` (2), `test/i18n.test.ts` "every language…"; all browser suites on the Mac | this commit |
| 36 | 2026-12-24 | WF25, part of SW1 | Selection by bars as in MuseScore; its default keys compared one by one, six added | `test/entry-keyboard-flow.test.ts` "K15", `test/inline-entry.test.ts`, `test/keyboard-preset.test.ts` "SW1", `e2e/musescore-keys.spec.ts` (2) | this commit |
| 37 | 2026-12-24 | part of WF21, DS2 compared | Note toolbar and edit palette in five languages, labels that overlapped | `test/user-visible-components.test.ts`, `test/i18n.test.ts`; the palette looked at in German; all browser suites on the Mac | this commit |
| 38 | 2026-12-24 | DS2, part of DS3 | Header, toolbar row, palette and modes after the concept, panels on the right | all browser suites on Linux with the later fixes of iteration 39 | `76c81cd`, `2864ade` |
| 39 | 2026-12-24 | DS5 to DS12, part of DS4 | Inspector, assistant, navigator, page setup, mixer with loop and meters, export, search, settings, start screen | 2,464 unit tests; the browser suites split between Linux (230 pass) and the Mac (122 pass); playback timing and the four desktop tests on the Mac; the nine pictures compared at 1586 × 992 in German | this commit |
