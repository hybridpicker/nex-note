# Prompt: Nex Note Live, the stage app for the iPad

Work in the nex-note repository on `devel`. Build **Nex Note Live**: a second native iPad app to play from at gigs, in
the spirit of forScore, whose scores are always the newest ones from Nex Note, carried by a Google Drive folder.

One rule decides every open question: **the gig comes first**. On stage there is no network, no time and no second
chance. What is on the iPad opens at once, and nothing changes, asks or moves by itself while a score is being played.

Read first: `AGENTS.md`, `docs/multi-app-development-flow.md`, `docs/ipad-private-testing.md`,
`docs/adr/0005-scores-synchronized-through-a-shared-folder.md` and "Synchronized libraries" in `docs/development.md`.

## What is decided

- **An app of its own**, beside the editor: name "Nex Note Live", bundle id `app.nexnote.live`, a second Capacitor
  shell on the same shared core. It installs, updates and crashes apart from the editor. Record this as an ADR, and add
  "Nex Note Live" to `GLOSSARY.md`.
- **Scores are only read.** Live has no editor, no AI, and no path that writes a score or a sync file. What it keeps
  itself (setlists, markings, size and part of each score) lives in its own storage on the iPad.
- **The stage view is the reading surface.** Build on `components/StageView.tsx` and `lib/stage-view.ts`; they turn by
  whole systems, know pedals and hold the wake lock. If they are missing from the checkout, stop and ask: they may still
  be uncommitted. Improvements to them go into the shared files, so the editor gets them too.
- **Two sources in one chosen Drive folder**:
  1. `Nex Note Sync/`, which the desktop app writes by itself. This is what makes Live current without an export. Read it
     through the version rules of `lib/score-sync.ts` (several device files per score, `seen` counters, deleted markers),
     as a reader that never sends. Extract the reading part; do not write a second set of rules.
  2. `.musicxml`, `.mxl` and `.pdf` files in the folder and its subfolders, for scores that are not in the library.
- A score that comes from both sources appears once when its music is the same (`hashScoreXml`), and the library wins.

## Phase 0: prove the way to Google Drive

Do this before any interface. It is the one part that may not work, and the rest depends on it.

Developers report that Google Drive stays greyed out when an app asks the Files dialog for a **folder**, though picking
single files works (Apple Developer Forums 120257, 764710). `NativeSyncPlugin.swift` asks for a folder, and its check for
files that are not downloaded yet knows only iCloud.

1. On the physical iPad, with the Google Drive app installed, try `UIDocumentPickerViewController(forOpeningContentTypes:
   [.folder])` on the Drive folder. If it can be chosen, prove the rest too: the bookmark survives a restart, a file
   changed on the Mac arrives with Live in front, and a file that was never opened can be read.
2. If any of that fails, use the Google Drive API: OAuth with PKCE through `ASWebAuthenticationSession`, the token in the
   Keychain, the narrowest scope that can read the folder, and the changes feed so that only new files are loaded. Check
   Google's current documents for two traps: refresh tokens of a project in "Testing" are reported to expire after 7
   days, which would cut off the sync before a gig, and scopes that read existing files may need a review by Google.
3. The desktop half: choose the Drive folder under the sync settings in Nex Note Dev and confirm that an edit
   reaches Drive.

Use one made-up score for all of this. **Done when** an edit on the Mac is visible on the iPad, with the measured time,
or when the reasons against both ways are written down. Then stop, report in a few lines, and get the owner's yes for the
way chosen. Creating a Google Cloud project, signing in, and the desktop app's sync folder are the owner's to do or allow.

## Phase 1: play a gig from it

- **Library.** The newest change is on top, with its time ("today 11:20") and a mark on what changed since it was last
  opened. Search by title and composer. Sorting by title is one tap away.
- **Offline copy.** Every score is stored whole on the iPad as soon as it is seen, with its last good version. A new
  version replaces the old one only after it was read and drawn without an error. The home screen says in plain words
  how things stand: "42 scores, all on this iPad, checked at 11:20", or which ones are missing.
- **Updates wait for the song.** The open score, and the scores of a running setlist, keep their version until the player
  leaves them or accepts the update.
- **Setlists.** Create, name, order by dragging, copy; the same score may stand in several. Each entry can carry its own
  part, size and a short note. At the end of a score one more turn opens the next, and a small line shows its title.
- **Stage.** Full screen; turn by tap, swipe and Bluetooth pedal (arrows and page keys). Half-page turns as an option:
  the top shows what comes next while the bottom is still being played. Part and size are remembered for each score. A
  dark look for dark stages, readable from 1.5 m. The screen stays on through `isIdleTimerDisabled`.
- **Gig lock.** One switch that hides everything except turning and leaving, so that a stray touch does no harm.

**Done when**, on the physical iPad in flight mode, after a restart: a setlist of 15 scores, four of them longer than 60
bars, is played through with the pedal from the first to the last page; each next score is readable within one second;
and a new version that arrived before is offered afterwards, not during.

## Phase 2: what makes it personal

Start it only after the owner has used phase 1 at a rehearsal or gig. Ask what was missing, and let that set the order.

- Markings with the Apple Pencil, tied to bar and staff rather than to the page, since the lines break anew at another
  size or after an edit. A marking whose bar is gone is shown in a list, never dropped.
- Jumps: a tap on a repeat, D.S. or Coda goes to its target.
- Metronome with the tempo of the score, as a silent flash or a sound; transposing for display only.
- PDF scores with crop and the same markings, tied to the page.
- Backup of setlists and markings as one file through the share sheet.

## Guard rails

- The repository is public. Fixtures are made-up music; real titles, scores, the Google client configuration, account
  names and team ids stay out of it, and out of logs. Signing follows `docs/ipad-private-testing.md`.
- The music goes only between the iPad and the chosen folder. Live has no analytics and loads nothing else from the net.
- The installed editor `app.nexnote.ipad` and its data stay untouched.
- Commit, push and release only when the owner asks.

## How to work

- Live is a new application surface: add it to `AGENTS.md`, `docs/multi-app-development-flow.md` and
  `scripts/app-surface-plan.mjs`, with `live:sync`, `live:doctor` and `live:install` beside the `ipad:` commands. Share
  their scripts through a parameter.
- Keep the bundle small: Live's entry page must not load the editor's panels or the AI code.
- Test first what can spoil a gig: choosing versions, replacing the offline copy when a file is broken or half loaded,
  turning to the next score, holding back updates. A browser test plays a setlist with a temporary folder as the source.
- Texts in all five languages of `lib/i18n.tsx`; a page in `docs/` tells the owner how to set up the folder and how to
  check the iPad on the day of the gig.
- Finish each phase with the checks of `AGENTS.md`, the run on the physical iPad, and a report of what was verified
  there and what was not.
