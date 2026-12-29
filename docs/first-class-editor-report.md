# First-Class Editor: Final Report

Ending: **closed at the wish of the owner; gate 9 is not met**, on commit `90cbc5a` (2026-12-28). The work queue with every row, measurement and decision is in
[first-class-editor-ledger.md](./first-class-editor-ledger.md); this report sums it up.

## Gates

| Gate | State | Evidence |
| --- | --- | --- |
| 1 Work is safe | Met | `e2e/work-is-safe.spec.ts` in the browser, `e2e/work-is-safe-electron.spec.ts` against the packaged app; Save As, a killed process and the start after it in the iPad simulator |
| 2 Music survives | Met, one accepted case (MU11) | `test/music-survives.test.ts` over the page corpus and MuseScore's exports. 22 differences in three scores that MuseScore exported (268 on 2026-12-23), all of them texts that become the sign they stand for: a tempo, Segno, Coda |
| 3 The page | Met | No finding in the page report (250 on 2026-12-23), on screen and in the PDF. Blind look: rounds 11 to 20 found no certain defect of ours that could mislead a player, and in each of them fewer defects in all than on MuseScore's pages; one reader marked the turn in bar 18 of J2 as mild, with low certainty. The six pages of the last commit are, pixel for pixel, those of rounds 19 and 20 |
| 4 Speed | Met, narrowly at 4,096 notes in continuous view | 20 samples a value on the Mac. Highest p95: 85 ms up to 512 notes (limit 100), 143 at 2,048 (limit 150). At 4,096 notes, limit 150: page view 136; continuous view 151, 150 and 135 in three runs. The 151 is one value, undo in the first run. Measured before the last two fixes (WF196, WF197) and the merge; they touch neither the commands nor the drawing. Measured again after WF199: page view 117; continuous view 143, 142 and 151 in three runs, the 151 again for undo |
| 5 Jobs by keyboard | Met | `e2e/job-keys.spec.ts`: J1 to J5 on US, UK and QWERTZ, 15 of 15; keys below |
| 6 Jobs by mouse | Met | `e2e/mouse-tasks.spec.ts` (R7, R8), `e2e/job-mouse.spec.ts` (J1, J2, J4) |
| 7 Parts and print | Met | `e2e/job-wind-quartet.spec.ts`, `e2e/part-view.spec.ts`, `e2e/page-setup.spec.ts`, `e2e/print-output.spec.ts`. Seen as PDF, not on paper |
| 8 A healthy build | Met | On `90cbc5a`: `npm test` 3,100 of 3,100; `npm run build`; `notation-quality-cycle.mjs --browser` 105 of 105 in the browser; `electron:refresh`, the package verified; `ipad:sync`, `ipad:doctor`; `git diff --check`; 2,000 fresh fuzzer sequences (seeds 970000 to 973000); no open row in the queue. The hook ran 56 browser tests, Linux 253 passed and 1 skipped in the ten suites that the merge touches |
| 9 Fresh eyes | **Not met** | Twenty-four rounds, a new user each on a fresh copy of the app. No two in a row were clean; round 16 with one wrong result came nearest. The last two gave 6 and 3 wrong results, no lost work and no missing step. What they found is mended (WF190 to WF195, PG114, PG115), judged to be none, or named below |

## The six jobs before and after

Each picture shows, from left to right, the first page with music at the baseline of 2026-12-23, the app now and MuseScore. J2 printed on five sheets at the baseline, two of them empty, and takes one now.

**J1, lead sheet**

![J1, lead sheet: before, now, MuseScore](./first-class-editor/j1.png)

**J2, piano study**

![J2, piano study: before, now, MuseScore](./first-class-editor/j2.png)

**J3, choir on two staves**

![J3, choir on two staves: before, now, MuseScore](./first-class-editor/j3-two-staves.png)

**J3, choir on four staves**

![J3, choir on four staves: before, now, MuseScore](./first-class-editor/j3-four-staves.png)

**J4, wind quartet**

![J4, wind quartet: before, now, MuseScore](./first-class-editor/j4.png)

**J5, guitar**

![J5, guitar: before, now, MuseScore](./first-class-editor/j5.png)

## Speed before and after

p95 in ms from the key to the frame after the change, production build, on the Mac.

| Notes | 2026-12-23, every edit but a typed note | Now, page view | Now, continuous view | Limit |
| --- | --- | --- | --- | --- |
| 512 | 314 | 57 | 65 | 100 |
| 2,048 | 1,234 | 104 | 143 | 150 |
| 4,096 | 2,767 | 120 | 151, 150, 135 (three runs) | 150 |

The columns for now hold the slowest of change of pitch, change of value, delete, undo and paste. A typed note at 4,096 notes takes at most
136 ms (151 before). Every value stands in the ledger under "The last measurement".

## Keys

| Job | Nex Note | MuseScore | Share |
| --- | --- | --- | --- |
| J1 lead sheet | 619 | 659 | 94 % |
| J2 piano study | 843 | 832 | 101 % |
| J3 choir | 509 | 490 | 104 % |
| J4 wind quartet | 433 | 417 | 104 % |
| J5 guitar | 217 | 221 | 98 % |

What is assumed about MuseScore stands in `test/support/job-keys.ts`.

## Behaviour changes

The full list, one line each, is under
[Behaviour changes](./first-class-editor-ledger.md#behaviour-changes) in the ledger. Those a user meets first:

- A letter on a selected note takes the octave nearest to that note and the accidental of the key and the bar (WF91, WF39).
- The left and right arrow go from chord to chord; `Alt` with the arrows goes through the notes of a chord (WF35).
- A new time signature changes the bars up to the next one; the music after it stays in its bars (WF90).
- A pickup is not counted; the first full bar is bar 1 (WF42).
- A dynamic on a range is set once for each staff (WF41).
- The play button pauses while the music plays (WF101).
- 100 % is the size of the print (FB9).
- A note held with a finger is written also when the finger lifts while the page is busy (WF197), and a tempo that is not shown on the page is
  played without MuseScore too, as on the iPad (WF196). Both came out of the last browser run on Linux.
- Notes out of the range of their instrument are coloured on the screen, with a switch in the settings (WF48).
- The up and down arrow move a selected rest by a space; the Inspector has the same as a field (WF188). A hidden rest or note stays pale
  while it is selected (WF189).

## Engraver limits

None. Everything found could be mended in the file for the engraver, its rules or our own patches, so no ADR was needed.

## Blocked rows

None. The one open question is answered: a note or rest typed beside the beat keeps its value, as in MuseScore (decided by the owner on
2026-12-28, WF198 and WF199).

## Known and left as it is

What the copyists named and nobody mended:

- Rests of a tuplet stand at the height of the notes around them.
- `Cmd+Shift+A` to `G` moves all the music behind it to the end of the piece, as the manual says.
- Texts and dynamics cannot be dragged, and the Inspector shows nothing for a selected slur, hairpin or dynamic.
- There is no hairpin above the staff and no arpeggio over both staves of a piano. (The pedal is in the palettes since 2026-12-29.)
- `Escape` closes an opened section of the palettes, and the dialog for a new score does not begin note input.
- Engraving: the line of a melisma after a new meter, a fermata on the first of two tied notes after a new meter, the number of a triplet
  beside a dynamic, the beams of 3/4 as 2+2+2, a hairpin through a dynamic inside it, and a long tempo mark in the last bar of a line.
- A part has no running header. (A part has a MIDI file of its own since 2026-12-29.)

## Surfaces

| Surface | Checked |
| --- | --- |
| Web | All browser suites on Linux on 2026-12-28 before WF196 and WF197 (684 passed, 5 skipped, 4 red; two of the four were these rows, all four green afterwards); then the pointer suites (106 of 106), and on the merged state the ten suites that both sides touch |
| macOS app (Electron) | The four desktop suites on the state before WF196 and WF197; the package of `90cbc5a` built and verified |
| iPad | `90cbc5a` built, installed and started on an iPad Air 13-inch. Nothing was tried by hand there |
| Linux app (Electron) | The package was not built again; its shared code ran in the browser suites on Linux |
| Xcode app for macOS | Does not exist yet |

Not run on the last commit: the stress suites of large real scores, and the latency at the four sizes.

## Checks only a person can do

1. **iPad with fingers.** Open Nex Note on the iPad and make a new score for piano. Turn note input on, hold a finger on the staff, slide to
   the pitch in the loupe and lift it. Write four notes, two of them right beside a barline. Then pinch to zoom and scroll with two fingers.
   Each note stands where the loupe showed it, and no gesture writes a note.
2. **iPad with the Pencil.** In the same score tap eight places with the Pencil while the palm rests on the screen. Eight notes, none from the palm.
3. **MIDI keyboard.** Connect it to the Mac, open the Developer App, turn note input on, choose a quarter and play C, E, G one after the other,
   then the three together. Three quarters and a chord follow.
4. **Listening.** Open a score with a repeat, two endings and a tempo change and press `Space`. The order of the bars, the change of tempo and
   the mark on the page agree with what you hear. Then set an instrument to solo in the mixer.
5. **Paper.** Print a piano score on A4 at 100 % ("actual size", not "fit to page"). A staff is 7 mm high unless the page setup says otherwise,
   and nothing is cut off at the edge.
6. **Assistant with a real provider.** Enter a key in the settings, select four bars and ask "Add a second voice a third below". The preview
   shows only these four bars changed; accept it, then `Cmd+Z` takes it back in one step.
