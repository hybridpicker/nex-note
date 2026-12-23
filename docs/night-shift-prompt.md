# Night shift: carry the first-class editor on

Work from 22:00 until 05:00 local time (Vienna) on `devel`, alone and without questions. The mission,
the rules and the exit gates are in [first-class-editor-prompt.md](./first-class-editor-prompt.md)
(from the horizontal rule to the end); the queue is [first-class-editor-ledger.md](./first-class-editor-ledger.md).
Read both first, the Handoff section above all, and read the Rules again after every compaction.

## Order for this night

1. **WF9, the space bar**: the owner opened the packaged Mac app and the space bar did not
   start playback. Reproduce it before you change anything, in the packaged app and in the browser:
   nothing selected, a note selected, after a click on the toolbar, after a change in a select or the
   zoom field (`isTextEntryTarget` in `hooks/useNoteEditor.ts` hands the key to a focused select or list
   box), in note input, right after a file was opened, and on the very first start with an empty profile.
   The handler is in `components/NexNoteApp.tsx` (`e.key === ' '`). It says nothing when the sound is not
   ready: a start that fails must show a visible reason. Compare with MuseScore, where space plays from
   the selection. Test what you find in the browser and in the packaged app.
2. PG19: the page checks look at barlines; the string number on a beam in j5.
3. MU18: the tuning belongs to the score, so that tablature of bass and ukulele is entered with its own
   strings and a bass with tablature sounds in its octave.
4. PG17 and PG10 (layout pass), then WF1 to WF8, SW1 to SW8, SP1 to SP4, DS2 to DS4 (DS1, the start screen, is done; do not build it again). Function comes before
   design. Every fifth iteration play a job in the real app; that is overdue.

## Rhythm

- One row per iteration: reproduce, fix the whole path, test, look at the triptychs, record in the ledger,
  commit, push to `devel`. Nothing half done is left in the tree.
- Heavy checks go to the Linux machine of the owner; MuseScore, the Mac app and the iPad project stay on
  the Mac. A test that fails under load is run again alone on an idle machine before it is called a load
  problem. A push needs the commit hook, the unit tests and the browser tests of the touched area green.
- Do not change files while `electron:refresh` runs: it stops when the tree changes.
- No new row after 04:15. From then on finish or put away what is open, run the unit tests and the browser
  suites, then `npm run electron:refresh`, `npm run ipad:sync` and `npm run ipad:doctor`, start the packaged
  app once with an empty profile, and update the Handoff. Be done at 05:00.
- If the weekly usage limit has 1 % left, finish the same way at once.

## Limits

- `main`, tags, releases, force-push and `npm run ship` belong to the owner. So do a new runtime
  dependency, an incompatible file format and the deletion of user data: write such a row down as
  `blocked` with the question and go on with the next.
- All music in fixtures, pictures, logs and commits is synthetic. Never open the owner's library or
  profile; start the app with an empty profile. No keys, `.env` files, names or local paths in the
  repository or on another machine.
- Close only programs you started yourself. If the owner has the app open, leave it open and skip the refresh.

## Morning report

The last message, in German, short: rows done and open, what the owner will notice in the app, what broke
or was not tested, blocked questions, the commit on `devel`, and whether the Mac app is built from it.
