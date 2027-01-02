# Physical iPad Direct-Entry QA

Updated: 2027-01-02

## Purpose

Use this checklist on a physical iPad build after `npm run ipad:sync`. Browser
automation verifies the Pointer Events contract, but cannot prove Apple Pencil
hover delivery or WKWebView hardware behavior.

Record the iPad model, iPadOS version, Pencil model, Nex Note build, orientation,
view mode, and zoom for every run. Attach a short screen recording for failures
and include the overlay's `data-ghost-snap-trace` value when possible.

## Fingers without a pencil (IP2)

Run these with a new score and before a pencil has touched the screen since the
app was started; browser tests cover the logic, only a hand can judge the feel.

1. Choose **Notes**. Play a melody and three-note chords on the piano with
   changing values. Every key sounds at once, chords stay together, a legato
   melody never becomes a chord, **Last note** takes back one entry.
2. Hold a finger on an empty bar. The loupe appears after about 0.2 s and is not
   under the finger. Slide to a pitch and beat, lift: the written note equals the
   loupe.
3. Scroll fast and slowly over the staves with one finger, zoom and move the page
   with two. No note, no loupe.
4. Tap a rest and a note. The cursor goes there and the next key writes there.
5. Rest the hand on the screen and write with the pencil. Only the pencil writes,
   from its very first stroke, and the keyboard disappears. **Write with
   fingers** brings it back.

## Handwriting in the writing window

1. Choose **Handwriting**. The window opens below the score, one bar before the
   first empty one, and shows the music of that bar.
2. Write four slashes the way you always do, then a bar of notes. Nothing moves,
   the ink stays, and the signs that were read stand on it.
3. Write an eighth, wait until it is read, then put a dot behind it, close and
   then farther away. It becomes a dotted eighth and is not chosen by the tap.
4. In a bar with music write a dot, strike a note out and write another over one.
   Tap a note and change its pitch and value. The arrow takes back each step.
5. Rest the hand on the glass while writing. It leaves no ink.
6. **Insert**: the score has what the window showed, and one undo takes it back.

Not run by hand yet: on 2027-01-02 this state was installed and started on an
iPad Air 13-inch (M2); the checks above ran only with synthetic pen events.

## Handwriting on the page with the Pencil

1. Choose **Handwriting**, then **Write on the page**. The staves grow; **Notes** or **Markings** brings the
   old zoom back.
2. Write four quarters into an empty bar, the first one at its left edge, with a
   short stop after each. They stand on beats 1 to 4 without rests between them.
3. Write beamed eighths over a quarter, `C△7` above the staff, a dot behind a
   note, and scribble over a note. Undo takes back one step each.
4. Scroll with one finger and zoom with two. No ink appears. Rest the hand on the
   screen while writing: the page stays where it is.

Seen so far (2026-12-31, iPad Air 13-inch (M2), iPadOS 27.2.1): the owner wrote a
strike, a half note, beamed eighths and `C△7`. The last two were misread; both
are fixed and in `test/handwriting.test.ts`, but not yet repeated on the device.

## Required device matrix

| Device/runtime | Status | Notes |
| --- | --- | --- |
| Hover-capable iPad + compatible Apple Pencil | Not run; Pencil model and hover support were not observable on 2026-07-29 | Confirm `pointerType="pen"` hover moves arrive with `buttons=0` before contact. |
| iPad + Apple Pencil without hover | Not run; no physical Pencil interaction channel was available on 2026-07-29 | Confirm contact immediately shows the shadow note and loupe fallback. |
| Finger-only iPad entry | Delivery only on iPad Air 13-inch (M2), iPadOS 26.5.2 | Exact `c91eaa97` standalone build/install/launch passed; finger entry and audible-playback rows were not run. |

Do not mark the hardware pass complete until all available rows have an exact
device and OS version plus pass/fail evidence. If hover events do not arrive in
the supported WKWebView, capture the event trace before considering a native
`UIHoverGestureRecognizer` bridge.

## Scenario matrix

Repeat the core checks in portrait and landscape, page and continuous view, and
low/normal/high zoom.

- Treble, bass, and grand staff.
- Blank, rest-only, dense, chordal, multi-voice, tuplet, and grace-note measures.
- Every staff line and space, then at least three ledger lines above and below.
- A sharp key signature and a flat key signature, including carried and armed
  accidentals.
- Slow single-lane refinement and fast pitch scrubbing.
- Score panning and zooming before entering note-input mode, after leaving it,
  and with the app's visible zoom/view controls while note input owns one-finger
  gestures.

For every case:

1. Hover with Pencil when supported. Verify a shadow note, pitch chip, lane, and
   onset caret appear without changing the document or history.
2. Touch down on blank staff. Verify the document and Undo state remain
   unchanged and the loupe does not sit under the finger.
3. Drift slightly in X while changing Y. Verify pitch changes by exact diatonic
   lanes while onset remains fixed.
4. Drag intentionally in X. Verify the onset changes only after the intent
   threshold and the caret follows it.
5. Jitter near a line/space boundary and between grand-staff rows. Verify the
   lane and staff remain locked until the visible hysteresis boundary is crossed.
6. Read the preview pitch, timestamp, voice, duration/dot, accidental, and
   placement label, then lift with a small release wobble.
7. Inspect the committed note. Preview pitch and onset must equal the committed
   values, with exactly one mutation and no unrelated staff jump.
8. Undo once. The exact prior MusicXML/document state must return.
9. Enable input audition and repeat slow/fast refinement. Sound must change only
   with the stable sounding pitch, previous previews must not accumulate, and
   playback cursor state must not move.
10. Trigger cancellation with Escape, a system gesture/pointer cancellation,
    mode exit, and leaving the score capture area. None may mutate the score;
    each path must release pointer capture and clear the locked preview before
    navigation resumes.
11. Press an existing notehead and drag it. It must select/transpose that note
    without inserting an extra note.
12. Select a note and verify the native contextual action bar appears above the
    safe area. Tap **Delete note** without a hardware keyboard. The selected
    pitch must be removed through the normal semantic/history path, a rhythmic
    rest must remain when required, and one Undo must restore the note.

## Standalone launch and optional live-mode checks

1. Run `npm run ipad:sync`, build in Xcode, and install that build.
2. Stop every Nex Note server on the Mac and launch the installed app.
3. Confirm the editor opens directly and never shows the Mac-server connection
   screen.
4. Import a MusicXML file, tap Play, and confirm playback starts without
   `/api/midi`; the client-side MIDI fallback must drive the score.
5. For the separate live-development configuration, run `npm run ipad:dev`,
   build in Xcode, stop the server, and confirm the connection screen retries
   the generated URL. Restart the server and confirm it reconnects.

## Automated evidence available before hardware QA

- `npx tsx --test test/tablet-entry-session.test.ts test/staff-pitch.test.ts`
- `npx tsx --test --test-name-pattern='ScoreInputOverlay' test/user-visible-components.test.ts`
- `npx playwright test e2e/tablet-entry.spec.ts --project regression`
- `npx playwright test e2e/ipad-native.spec.ts --project smoke`
- `npm test`
- `npm run build`

The dedicated Playwright spec constructs touch and pen Pointer Events and covers
take-off commit, release jitter, cancellation, pen hover/contact continuity, and
the existing mouse click contract. Its burst-refinement case sends 20 touch
moves in one browser task and requires exactly one scheduled frame, one
latest-sample processing pass, at most one stable-target publication, unchanged
MusicXML, and zero semantic document regenerations. It also records latest and
maximum sample-to-frame latency. This is not a substitute for the device matrix
above.

## Local validation record

Recorded on 2026-07-28:

- `npm test`: 1,069 passed, 0 failed.
- `npm run build`: production build and TypeScript validation passed.
- `npx playwright test e2e/tablet-entry.spec.ts --project regression`: 5 passed.
- `npx playwright test e2e/ipad-native.spec.ts --project smoke`: 2 passed.
- Standalone bundle smoke: the editor loaded with no Next server and client-side
  MIDI playback scheduled notes after `/api/midi` was unavailable.
- `npm run electron:refresh`: packaged Electron app rebuilt and verified.
- `npm run ipad:sync`: generated and synchronized the standalone editor payload;
  generated `capacitor.config.json` contained no `server` section.
- `npm run ipad:doctor`: Xcode 26.6, Capacitor dependencies, LAN configuration,
  native project, and available disk checks passed.
- Physical iPad Air 13-inch (M2): signed device build and installation passed.
  A standalone build launched with Mac servers stopped and loaded
  `capacitor://localhost`. The final audio-enabled build was installed; its
  automated post-install launch was blocked only because the device had locked.
- `git diff --check`: passed.

Apple Pencil hover/contact behavior, hands-on finger entry, audible speaker
output, and the final touch deletion gesture still require a manual unlocked
device pass. Automated touch coverage and the signed device build do not replace
those hardware observations.

## Milestone 7 device record

Recorded on 2026-07-29:

| Field | Evidence |
| --- | --- |
| Device | `Director Ipad (3)` |
| Hardware | iPad Air 13-inch (M2), `iPad14,10` |
| OS | iPadOS 26.5.2 |
| Pairing | CoreDevice: `available (paired)` |
| Build | `devel@c91eaa97f25c838ba9793b7f645198b08e48aee9` |
| App | Debug standalone, `app.nexnote.ipad`, `NexNoteNative/0.0.7` |
| Server configuration | None; packaged `capacitor.config.json` contains no `server` section |
| Pencil | Model and attachment state not observable; hover support unknown |
| Orientation/view/zoom | Not observed |

`npm run ipad:sync` stamped the exact commit, a signed command-line device build
succeeded, and CoreDevice installed and launched the app. No Mac Next server was
running, and the physical-device process list contained the installed
`App.app/App` process. This proves the build, signing, installation, launch, and
standalone-configuration path only.

The following rows were **not run** because Codex had no physical touch/Pencil
interaction channel:

- hover-capable Pencil and explicit no-hover Pencil behavior;
- finger entry;
- portrait and landscape;
- page and continuous view at low, normal, and high zoom;
- every staff line/space and three ledger lines above/below;
- treble, bass, grand staff, blank, dense, chordal, multi-voice, tuplet, grace,
  pickup, and TAB material;
- slow movement, boundary jitter, fast pitch scrubbing, pan, and zoom;
- hover, contact, refinement, release, cancellation, Undo, audible playback,
  local editing, and export.

No success was inferred from the running process, and no screen recording or
failure trace exists because no interaction scenario was executed.
