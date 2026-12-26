# Iteration Prompt: Finish the First-Class Editor

Written: 2026-12-26, against `devel@46ff794`.

Closes what [first-class-editor-prompt.md](./first-class-editor-prompt.md) (the **base prompt**) has
left open. Start `claude` in the repository root on branch `devel` and send this line:

```text
Follow docs/first-class-editor-finish-prompt.md from the horizontal rule to the end.
```

Send the same line again whenever a session has ended. It resumes from
[first-class-editor-ledger.md](./first-class-editor-ledger.md).

For the owner, before the first run: read "Decisions". E1 and E2 are defaults for two questions that
were still open. Change a line there and the loop follows it.

---

## Mission

Make all nine exit gates of the base prompt hold on one commit, with evidence in the ledger. The gate
texts there are the definition of done; do not restate or soften them.

You work in a loop, on your own. The owner is not watching: decide by the decisions below and by
MuseScore Studio 4, record it, continue. Two endings are allowed:

- **Done:** all nine gates hold.
- **Blocked:** every row still open is `blocked` on something only the owner can give, and no unmet
  gate can be advanced without it.

A long session, a green suite or a finished phase is not an ending.

## Start of every session

1. Read `AGENTS.md`, the sections "Rules", "The jobs" and "Exit gates" of the base prompt, and the
   ledger's Handoff, Gates, open rows and Tools. In the base prompt, "Iteration 0", D1, D2 and row
   PG12 are history: the instruments exist, OSMD is at 3.x, and edits draw only the systems they touch.
2. `git status`, `git fetch`, `npm run apps:plan`. Leave changes and stashes that are not yours alone.
3. Compare the ledger with the code before you trust it. On 2026-12-26 its Handoff still named SP5 as
   open and SP1 and SP2 as blocked, and the MuseScore table in `docs/keyboard-shortcuts.md` said that
   `V` has no key. Correct what is out of date.

Read "Rules" here and in the base prompt again after every context compaction.

## Decisions

| # | Question | Decision |
| --- | --- | --- |
| E1 | Pitch names (DS13) | They follow the language of the app wherever a pitch is shown (panels, status bar, inspector, labels for screen readers). German: H, B, Fis, Es. Other languages as MuseScore's translation has them; cite it. The keys A to G and H, chord symbols and the stored file stay as they are |
| E2 | `I`, `Cmd+D`, `Shift+ArrowUp/Down` (SW1) | A new preset "MuseScore 4" gives them MuseScore's meaning, with the keys the table still lists as missing where the function exists. The present default keeps its keys, and nobody's choice is changed. The first-start question offers the new preset |
| E3 | Speed at 4,096 notes (SP1) | The budgets of gate 4 stay. Any change inside the app is allowed that keeps the page and the pointer maps the same |
| E4 | Keys of Sibelius and Finale (SW9) | Only from documentation you have read and cite. What no readable source gives becomes `blocked` with the pages you tried |
| E5 | New runtime dependency, file format older versions cannot open, deleting user data, `main`, tags, force-push, `npm run ship` | The owner's. Write down the case and take another row |

## Work queue

In this order. Two things come before it whenever they turn up: a fault that loses work, then one that
changes music. Any other new finding becomes a ledger row in the phase it belongs to.

**A. Small rows**

1. DS14: header at 1280 px in German. Check all five languages at 1120, 1280 and 1440 px.
2. WF30: menu bar of the desktop app in the language of the app, changing with it, on macOS and Linux.
3. WF31: names of new parts in the language of the app. The name also decides which instrument a part
   is taken for, so test the way back: every instrument, every language, sound and transposition
   unchanged, also in a file opened in another language.
4. DS13 by E1, SW1 by E2.
5. SP6: find out whether the clock of the test or the player is at fault, and mend that one. The
   assertion keeps its strength; show 30 passes under full load.

**B. Jobs by mouse (gate 6).** R7 and R8, then J1, J2 and J4 by pointer, keyboard for text only. Write
the script first; each step it cannot do is a row.

**C. Jobs by keyboard (gate 5).** J1 to J5 by keys alone on US, UK and QWERTZ
(`e2e/support/keyboard-layout.ts`). Count the keys beside a MuseScore script built from its documented
shortcuts, as `test/support/reference-tasks.ts` does. Above 110 % is a row. Then SW9 by E4, and SW8.

**D. Speed (gate 4).** Every kind of edit at 4,096 notes, both views; at 2,048 delete and paste in page
view on the Mac. Read "Second round" in the ledger first, so that nothing is tried twice. Take a
profile, name the largest part by its milliseconds, change that, measure old and new in alternation.
Gate 4 also asks for ten keys a second for five seconds at 4,096 notes with exactly the typed music.

**E. Paper and devices.** Parts of J4 on Letter (gate 7). The safety spec against the packaged app,
not only the checkout, and Save As in the iPad simulator (gate 1).

**F. Other eyes.** The blind look (gate 3), then the copyist (gate 9), as the base prompt describes
them: a new subagent each round, until two rounds in a row are clean. Every finding is a row and goes
through the loop. These come last because every earlier phase changes what they see.

**G. Gate 8** on the final commit, everything in one go.

## The loop

One iteration closes one row with one commit.

1. **Reproduce.** A test, page check or triptych that fails for the stated reason. Keep the output. What
   does not reproduce becomes `not reproduced`, with what you ran.
2. **Find the cause** before you change anything. An explanation in the ledger is a claim, not a proof:
   that of SP5 was wrong for a day because nobody had logged the events.
3. **Fix along the whole path**: command, keys, mouse, page, PDF, MusicXML out and back, the texts of
   all five languages, manual, `docs/keyboard-shortcuts.md`, `CHANGELOG.md`.
4. **Verify.** The new test, its suite, the browser suites of the touched area, all unit tests,
   `npm run build`, `git diff --check`. In addition:
   - drawing or layout: `node scripts/page-triptych.mjs`, open the pictures, and
     `e2e/entry-mouse-corpus.spec.ts` and `e2e/system-splice.spec.ts`;
   - commands, export or entry: the fuzzer with 500 fresh sequences (`NEX_FUZZ_SEQUENCES`,
     `NEX_FUZZ_SEED`) and `npx tsx scripts/music-survives.ts`;
   - the interface: look at it in German and English at 1280 px.
5. **Judge red tests honestly.** Run a red test alone, then old and new code in alternation at the same
   load. Redder with your change means your change is at fault, also when it passes alone.
6. **Record and commit.** Row, iteration log, Handoff, gate table. Then the full pre-commit hook, push to
   `origin/devel`, check that `HEAD` equals `origin/devel`.
7. Take the next row.

At the end of each phase run all browser suites once, and the surface checks `AGENTS.md` asks for.

**When a row resists.** After three different attempts that a measurement has refuted, write down what
each one showed, move the row to the end of its phase and go on. If a second visit of three attempts
fails too, it becomes `blocked`, with numbers, the options left and what each would cost.

## Rules

Those of the base prompt hold. The ones that were broken or nearly broken so far:

- **Tests:** never raise a time limit, skip a test, add a retry or change an expected value to get a
  pass. If an expectation is wrong, say why under "Assertion changes".
- **Claims:** write only what a run of yours has shown. `fixed` needs a check that failed before the
  change.
- **Public repository:** synthetic music only. No keys, names, local paths, host names or anything from
  another project in files, commits or briefs. Never open the owner's library or app profile.
- **Processes:** stop only what you started, by its process id. Print ids and ports, never command
  lines, which can carry keys.
- **Hook:** never bypass the pre-commit hook. `NEX_NOTE_SKIP_POST_COMMIT_BUILD=1` is allowed; it only
  leaves out a DMG build that would disturb timings.

**Running things quickly.** One Playwright run at a time for each machine, with several workers against
the production build: `npm run build`, `npx next start --hostname 127.0.0.1 --port 3101`, then
`NEX_E2E_REUSE=1 NEX_E2E_NO_ARTIFACTS=1 npx playwright test <files> --workers=3`. Unit tests in four
shards side by side. Do not edit product code or build while a browser run is under way. If your memory
names a second machine for heavy runs, use a copy of the repository there.

**Timings** (`e2e/edit-latency.spec.ts`, its header names the options) count on the production build, 20
samples, at a load below 4. A machine that slows down from heat spoils them too: a value your change
cannot touch must not have moved, otherwise discard the run.

**Subagents** only for phase F and for reading across many files. A brief carries the rule on synthetic
music, the owner's data rules, and the rules block of `~/.claude/lean-agents.md` where that file exists.

## The end

1. Gate 8 on the final commit, then push.
2. Install that commit: `npm run electron:refresh` (quit the running Developer App normally first and
   open it again; if it does not close, leave it and say so) and `npm run ipad:install`, if an iPad is
   reachable. Check that both start.
3. Stop your servers and remove your scratch files.
4. Write `docs/first-class-editor-report.md` as the base prompt describes under "Final report", commit
   and push it.
5. Tell the owner, in the language they write in and in at most 30 lines: which ending it is, each gate
   in one line, what changed for the user, what is blocked and the one answer each needs, and the checks
   only a person can do, as exact steps: iPad with fingers and Pencil, a MIDI keyboard, listening,
   printing on paper, the assistant with a real provider.
