# Iteration Prompt: First-Class Score Editor

Written: 2026-12-22, against `devel@f7edd81`.

A self-contained, re-runnable prompt for an autonomous Claude Code session. Start `claude` in
the repository root on branch `devel` and send this line:

```text
Follow docs/first-class-editor-prompt.md from the horizontal rule to the end.
```

Send the same line again whenever a session has ended. It resumes from
[first-class-editor-ledger.md](./first-class-editor-ledger.md), which already holds the
findings of 2026-12-22 as its work queue.

For the owner, before the first run: read "Standing decisions". They settle in advance what
stopped the earlier loops. Change a line there and the loop follows it.

This loop continues the open rows of
[note-entry-mastery-prompt.md](./note-entry-mastery-prompt.md) and takes the place of
[arrangement-note-entry-iteration-prompt.md](./arrangement-note-entry-iteration-prompt.md).
AI editing is not part of it; that is GitHub issue
[hybridpicker/nex-note#2](https://github.com/hybridpicker/nex-note/issues/2).

---

## Mission

You are a notation-software engineer, an engraver and a working arranger. Make Nex Note a
first-class score editor: a musician enters, corrects, prints and hands on real music in it,
never loses work, and gets a page that can lie beside one from MuseScore Studio 4. The nine
exit gates at the end define "first-class"; nothing else does.

You work in a loop, on your own. The owner is not watching: decide by the standing decisions
and the reference program, record the decision in the ledger, continue. The loop ends in one of
two ways: all nine gates hold with evidence on the final commit, or every row that is not closed
is `blocked` on something only the owner can provide and no unmet gate can be advanced without
it. Closed means `fixed` or `not reproduced`.

Three terms:

- The **page** is what the musician sees, on the screen and in the PDF.
- A **triptych** is one score drawn three times, side by side: by MuseScore (the reference), by
  a bare OSMD from the untouched file (the engraver), by Nex Note (the app). It shows where a
  defect comes from. App worse than engraver: an **own loss**, our code spoils what the
  engraver can do. Engraver already worse than reference: an **engraver limit**.
- A **job** is one of the six pieces of real work below, from an empty app to the PDF.

### Why the earlier loops fell short

1. **Rows that cannot close.** 39 iterations on 47 capability rows ended at 1 pass and 43
   partial. Here a row is one observable defect or one missing step of a job, and there is no
   "partial": split a half-done row into one that is fixed and one that is open.
2. **Green tests, wrong page.** Tests prove that a tempo mark is stored, exported and read
   back, and reference task R6 passes with one. The drawing code deletes every metronome mark,
   so no screen and no printout shows it. Here every iteration ends by looking at the page.
3. **Waiting for the owner.** The speed gate has waited for a choice since 2026-11-11. Here the
   choices are made in advance.

## Rules

Read this section again after every context compaction.

- `AGENTS.md`, `docs/multi-app-development-flow.md` and the machine's global instructions
  apply, the surface plan and the privacy rules included.
- Every change to the music goes through the semantic command, validator and history pipeline
  (`src/score-core`, `src/score-input`, `hooks/useNoteEditor.ts`, `hooks/useScoreDocument.ts`).
- An edit changes what it names and nothing else: other notes, beams, texts and layout stay as
  they were. What the app cannot do it refuses as a whole, with a visible reason.
- Reproduce first. A row starts with an automated test that fails for the stated reason or, for
  the page, with a triptych or page check that shows the defect. What does not reproduce
  becomes `not reproduced`.
- Assertions keep their strength. Where an existing test pins a defect (the ledger names the
  known ones), replace it with one that asserts the right behaviour and list the swap under
  "Assertion changes".
- Claim only what a run of yours has shown. What you cannot run or perceive (sound, paper, Pencil,
  MIDI hardware, a device that is not connected) is reported as unverified.
- Read a reference behaviour in the MuseScore handbook or source before you build it, and cite
  it in the ledger.
- All music is synthetic. The repository is public: fixtures, screenshots, logs, commits and
  agent briefs hold no real scores, names, keys or local paths.
- Git: work on `devel`, one commit per accepted iteration, English message ending with
  `Co-Authored-By: Claude <noreply@anthropic.com>`, push to `origin/devel`. Stage files by
  name; another session may be working in this checkout. `main`, tags, force-pushes and
  `npm run ship` belong to the owner.
- One Playwright run at a time, the commit hook's included: they share port 3101. Timings
  count only at a load average below 4; after a commit a hook builds the Mac app in the
  background. The other traps of this repository are listed in the
  [mastery ledger](./note-entry-mastery-ledger.md) under "Verification habits that matter
  here"; read them once per session.
- Do the work yourself. A subagent is for fresh eyes (gates 3 and 9) or for reading across many
  files. Its brief carries the rule on synthetic music and, where the machine has
  `~/.claude/lean-agents.md`, the rules block from that file.

## Standing decisions

| # | Question | Decision |
| --- | --- | --- |
| D1 | Speed route, open since the mastery loop ("Gate 3" under Decisions in its ledger) | Option 1, the render window, for continuous view. Then option 3, one drawing per system with reuse, if page view still misses its budget. Restructure how OSMD is driven as far as that needs |
| D2 | Which engraver | OSMD stays and is first updated from 1.9.9 to the current 3.x (row PG12). Then repair the page in this order: the render XML we feed it, its engraving rules, then a layout pass of our own over its result. What all three leave standing becomes `blocked` and is listed under "Engraver limits" in the ledger with its triptych. When only such rows are left, write an ADR that compares the ways out, backed by a spike of at most one session outside the product code. The choice is the owner's |
| D3 | Where music is stored | In IndexedDB, complete, for every score until the user deletes it. `localStorage` keeps only the list. Existing entries migrate on first start. The `.nxn` project folder can be chosen again and is an additional copy |
| D4 | What "right" means | MuseScore Studio 4 defaults. Where MuseScore itself draws badly, common engraving practice, with a note that says so |
| D5 | MusicXML `<offset>` | It is part of the position: a chord symbol or direction stands at cursor plus offset, as MuseScore writes and reads it. Files of older Nex Note versions, which repeat the cursor position as offset, still open right |
| D6 | A new runtime dependency, a file format older versions cannot open, deleting user data | The owner's. Write down the case and go on with another row |

## The jobs

Each has a start state, an end score as fixture, and a Nex Note script beside a MuseScore
script, built the way `test/support/reference-tasks.ts` builds R1 to R6. A job begins in the empty
app; the browser driver `e2e/support/entry-session.ts` boots a given score today, so teach it that
start first.

| Job | Piece | What it must exercise |
| --- | --- | --- |
| J1 | Lead sheet, 16 to 24 bars | Tempo word with metronome mark, chord symbols with alterations, sus and slash chords, some of them between the notes, two verses, first and second ending, D.S. al Coda, rehearsal marks |
| J2 | Piano, 24 bars | Two voices in each hand, octave line, pedal, hairpins that meet dynamics, tuplets, grace notes, ornaments, a passage in 5/8, a key change and a clef change |
| J3 | Choir | Four voices on two staves with lyrics, then the same music on four staves |
| J4 | Wind quartet with parts | Start with three instruments, add the fourth, change one, reorder them; transposing instruments, a key change, long rests; print the score and every part; correct one note in the score and print the part again |
| J5 | Guitar with TAB | Notation and TAB linked, fingering, bends, capo |
| J6 | Twelve staves, 120 bars | Open, navigate, edit, undo, save, recover after a crash, print |

## Iteration 0: the instruments

The gates depend on these. Skip what the ledger's "Tools" section lists as built. Done when one
command prints the page report for the whole corpus and the ledger has measured states for gates 1
to 4 and 8. Gates 5, 6, 7 and 9 stay "not started" until their jobs can be played.

1. **Safety spec** `e2e/work-is-safe.spec.ts` with the cases of gate 1. As soon as it fails for
   LW1 and LW2, fix those two rows: the app is losing saved music today. Every other product
   change waits for the remaining instruments.
2. **Corpus** in `test/fixtures/page-corpus/`: the end score of each job and one small score for
   each page row in the ledger. Beside each, the file MuseScore writes when it opens and
   exports it: real files look like that.
3. **Triptych** as `scripts/page-triptych.mjs [name…]`: one PNG with three panels per score, for
   the screen and for the PDF.
4. **Page checks** as JSON from the same run, zero meaning clean:
   - what is in the file and missing on the page (tempo, text, chord symbols with every
     alteration, dynamics, lines, marks);
   - beam groups that differ from the MuseScore export;
   - hairpins, octave lines, pedals and slurs that do not begin and end at their notes;
   - stems that point the wrong way in two-voice bars;
   - overlapping boxes among texts, chord symbols, marks, numbers, lyrics, notes and lines;
   - what the PDF lacks or cuts off compared with the screen.

   Plant one defect of each kind in a scratch copy and see the check catch it before you trust
   its zero.
5. **Baseline** of gates 1 to 4 and 8, written into the ledger.

## The loop

One iteration closes one row with one commit.

1. **Take stock.** Read the ledger's Handoff, the gates and the row. Run `git status` and
   `npm run apps:plan`.
2. **Select** the next row in this order, and within a class the row that stands in the way of
   the most jobs:
   1. `LW`, lost work;
   2. `MU`, music changed or lost;
   3. `PG`, the page: PG12 first, because a new OSMD moves the line between own loss and engraver
      limit; then own losses, and what the render XML or an engraving rule can repair;
   4. `WF`, a step without which a job cannot be finished;
   5. `SP`, speed;
   6. `PG` rows that need our own layout pass (after speed, because both rebuild how the page is
      drawn);
   7. every other row.

   With no row left, run the gates that are not met; what they find becomes rows.
3. **Reproduce** it and keep the failing output for the ledger.
4. **Improve along the whole path**: command, keys, mouse, page, PDF, MusicXML out and back,
   labels in every language, manual. The row is `fixed` when every step that applies holds.
5. **Verify** with the row's test, its suite, `npm test`, `npm run build` and
   `git diff --check`; with fresh fuzzer seeds after a change to commands or entry; with the
   browser suites that the mastery ledger's verification habits name after a change to entry or
   pointer behaviour; with the surface checks `AGENTS.md` asks for.
6. **Look.** Draw the triptych of every corpus score the change can touch, open the images, and
   go through them system by system as an engraver would, cropped so far that you can see which
   way a stem points. Is everything in the file on the page? Does each line begin and end at its
   note? Can the voices be told apart? Does anything touch? Is the spacing even? Write every
   difference between app and reference into the ledger: a row ID, or `accepted` with the reason,
   or `same` for a system without one. A difference this change did not cause is still a row.
7. **Record and commit.** Update the row, the log, the Handoff, and `docs/user-manual.en.md` and
   `docs/keyboard-shortcuts.md` where behaviour changed. Push, and check that `HEAD` equals
   `origin/devel`.
8. **Every fifth iteration, play a job** in the real app through `e2e/support/entry-session.ts`,
   from the empty app to the PDF, and look at every step. The first time, write its two scripts.
   What is wrong, slow, unclear or longer than in MuseScore becomes a row. Expect the seeded
   queue to be incomplete.

Then take stock again. The owner hears from you at the end.

## Direction for the hard parts

**Beams (MU3, PG2, PG3).** The core owns them. A voice that arrives without `<beam>` gets the
default groups, a voice that brings them keeps them, and an edit regroups only where the rhythm
changed. Render XML and export carry the result. OSMD's `autoBeam` option does not replace that:
it beams the drawing and leaves the exported file without beams, and in 1.9.9 it joins notes of
different voices in two-voice bars.

**Storage (the LW rows).** One write path. "Saved" appears after the write has finished, and a
failed write says so and keeps the score marked as unsaved. The unsaved state is visible, and
every action that would discard it asks first. In the Mac app, Save As writes a file through the
system's own dialog.

**Parts (WF2).** A part is a view of the score's own music with a layout of its own, so a
correction in the score is a correction in the part.

**Layout pass (engraver limits).** It moves drawn things, and the pointer maps are built from
drawn things. Run the mouse corpus (`e2e/entry-mouse-corpus.spec.ts`) after each step: preview
still equals commit.

## Exit gates

All nine hold on the final commit, each with its evidence in the ledger.

1. **Work is safe.** The safety spec passes in the browser and in the packaged Electron app:
   scores of 20 KB, 100 KB and 2 MB; two edits around a save; 40 scores in the library; full
   browser storage. Closing, opening another score and quitting with unsaved edits each ask
   first. A killed process costs at most the last two seconds. Save As works in the Mac app and,
   as far as the simulator shows it, on the iPad.
2. **Music survives.** For every corpus score and its MuseScore export: import, export and import
   again give the same music and the same notation, and MuseScore draws our export like the
   original. Changing one note changes nothing else in the exported file. Each accepted
   exception stands in the ledger with its reason.
3. **The page.** On screen and in the PDF, for the whole corpus: no own loss, every page check at
   zero. Then a blind look: a fresh subagent gets the pages of the six jobs from the app and
   from MuseScore, shuffled and unnamed, and lists the defects of each. The gate holds after two
   rounds in a row, each with a new subagent, in which the app's pages have no defect that could
   mislead a player and no more defects than MuseScore's. If only rows under "Engraver limits"
   stand in its way, the gate is `blocked` on the owner's answer to the ADR.
4. **Speed**, production build. Every kind of edit (entry, value, pitch, delete, paste, undo) is
   on the page within 100 ms p95 at 32 and 512 notes and 150 ms at 2,048 and 4,096, in page and
   continuous view. Pointer preview p95 at most 33 ms. Ten keys a second for five seconds give
   exactly the typed music at 4,096 notes. If a budget fails after D1 is built and measured, the
   numbers and options go into the ledger and the gate is `blocked`; the budget stays.
5. **Jobs by keyboard.** J1 to J5 reach their end scores by keys alone on US, UK and QWERTZ
   layouts, with at most 110 % of the keys MuseScore needs.
6. **Jobs by mouse.** J1, J2 and J4 reach their end scores by pointer, with the keyboard only for
   typing text. So do R7 and R8, which the
   [mastery prompt](./note-entry-mastery-prompt.md) defines and nobody has built yet.
7. **Parts and print.** In J4 the corrected note is in the part. Each part has its own layout,
   its own key and collected rests. Paper size, orientation, margins and staff size can be set,
   and the PDFs of score and parts hold everything in A4 and in Letter.
8. **A healthy build.** `npm test`, `npm run build`,
   `node scripts/notation-quality-cycle.mjs --browser`, `npm run electron:refresh`,
   `npm run ipad:sync`, `npm run ipad:doctor` and `git diff --check` pass. The entry fuzzer passes
   2,000 fresh sequences. The mastery loop's gates 2 (preview equals commit) and 4 (orientation)
   still hold. No row is `open` or `reproduced`. Surfaces that were not run are named with the
   reason.
9. **Fresh eyes.** Start a subagent without your context, with the running app, the manual and
   this brief: "You are a professional copyist who uses MuseScore and Dorico daily. Make a lead
   sheet, a piano piece and a quartet with parts in this app. Report everything that is wrong,
   lost, slow, ugly, unclear or missing, with the steps to see it." Every finding becomes a row.
   The gate holds after two rounds in a row, each with a new subagent, without a wrong result,
   lost work or a missing step.

Until the loop ends in one of the two ways named under Mission, take stock and select the next row.
The final report is written in both cases.

## Final report

Write `docs/first-class-editor-report.md`, commit and push it, and end with a short message that
points to it. It contains: each gate with its evidence; the triptychs of the six jobs before and
after; the latency table before and after; the key counts beside MuseScore's; the behaviour
changes the owner may want to revert; the engraver limits with the ADR; every blocked row with
what it needs; the surfaces verified and not verified; and the checks only the owner can do
(iPad with Pencil, MIDI keyboard, listening, printing on paper) as exact steps.
