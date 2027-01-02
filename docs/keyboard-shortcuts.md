# Keyboard Shortcuts

Updated: 2026-12-27. Deutsch: [keyboard-shortcuts.de.md](./keyboard-shortcuts.de.md). This list holds the shortcuts that are wired in the code. `Cmd` on macOS is `Ctrl` on Windows and Linux unless a row says otherwise.

## Workspace

| Shortcut | Action | Where |
| --- | --- | --- |
| `Cmd/Ctrl+K` | open the Command Center | everywhere |
| `Cmd/Ctrl+Alt+C` | Ask Claude: a new chat in Claude Desktop that names the selected bars | desktop app, while AI agents may work in Nex Note |
| `Cmd+Q` (macOS) / `Ctrl+Q` (Windows/Linux) | quit Nex Note | desktop app, everywhere |
| `Cmd/Ctrl+N` | open the New Score dialog | everywhere but in text fields (chat, Inspector) |
| `Cmd/Ctrl+O` | open a file | everywhere |
| `Cmd/Ctrl+S` | save the score in the local library | score view |
| `Cmd/Ctrl+Shift+S` | Save As: a file in the Mac and Linux apps, otherwise a copy in the local library | score view |
| `Cmd/Ctrl+W` | close the score | score view, but not in text fields |
| `Cmd/Ctrl+Z` | Undo; in note input the cursor goes back to where the undone entry stood | everywhere |
| `Cmd/Ctrl+Shift+Z` / `Cmd/Ctrl+Y` | Redo | everywhere |
| `Cmd/Ctrl+T` | open the Inspector at the staff text field | score open, nothing selected, not in text fields |
| `Cmd/Ctrl+M` | open the Inspector at the rehearsal mark field | score open, nothing selected, not in text fields |
| `Space` | start or pause playback, like the play button; from the selected note when playback is stopped | everywhere but in text fields |
| `Escape` | leave note input and clear the selection | note editor |
| `Cmd/Ctrl+Shift+E` | export a PDF (vector, on the paper of the page setup) | desktop app, score open |
| `Cmd/Ctrl++` / `Cmd/Ctrl+-` / `Cmd/Ctrl+0` | zoom in, zoom out, reset the zoom | desktop app, score open |

## Linux (Omarchy)

On Linux the native menu bar is hidden, since the window manager tiles. The menus `File`, `Edit` and `View` stand in the app instead, and the main process handles these keys itself: `Ctrl+N`, `Ctrl+O`, `Ctrl+S`, `Ctrl+Shift+S`, `Ctrl+Shift+E`, `Ctrl+F`, `Ctrl+K`, `Ctrl++`, `Ctrl+-`, `Ctrl+0` and `Ctrl+Q`. Editing keys (Undo, copy, paste, Delete) stay with the page. Labels show `Ctrl` and `Alt` instead of `Cmd` and `Option`.

## Workspace keys without a modifier

| Shortcut | Action | Where |
| --- | --- | --- |
| `?` / `F1` | list of shortcuts: the Command Center with the actions that have a key, searchable (`?` not in text fields) | everywhere |
| `F8` | show or hide the Inspector (as in MuseScore) | score open |
| `F9` | show or hide the palettes on the left (as in MuseScore) | score open, not in the print view |

The keys are defined in `lib/workspace-shortcuts.ts` (unit test: `test/workspace-shortcuts.test.ts`). The default bindings of Hyprland on Omarchy use no function keys without a modifier.

## Header menus

| Shortcut | Action | Where |
| --- | --- | --- |
| `ArrowDown` / `ArrowUp` | open the menu and go to its first or last active entry | focus on `File`, `Edit` or `View` |
| `Enter` / `Space` | open the menu | focus on `File`, `Edit` or `View` |
| `ArrowLeft` / `ArrowRight` | go between `File`, `Edit` and `View`; an open menu passes on to its neighbour | menu bar of the header |
| `Home` / `End` | first or last menu | menu bar of the header |
| `Tab` | close the menu and move on | open menu |
| `Escape` | close the menu and go back to its button | open menu |

## Score view

| Shortcut | Action | Where |
| --- | --- | --- |
| `Cmd/Ctrl+F` | open Find/Go to | score or search field |
| `Enter` | search | Find/Go to field |
| `Cmd/Ctrl+P` | print the pages | score |
| `Escape` | leave the print view | print view |
| Arrow keys, `PageUp` / `PageDown`, `Space`, `+` / `-`, `Escape` | turn, play, change the size, leave | stage view |
| `Escape` | close Find/Go to, otherwise clear the selection | score |
| `Cmd/Ctrl+0` | zoom to 100 percent | anywhere while nothing is typed and no dialog is open |
| `Cmd/Ctrl++` / `Cmd/Ctrl+=` | zoom in | anywhere while nothing is typed and no dialog is open |
| `Cmd/Ctrl+-` | zoom out | anywhere while nothing is typed and no dialog is open |
| `Cmd/Ctrl` + mouse wheel | zoom at the pointer; the place under it stays there | score |
| `PageDown` / `PageUp` | scroll by about one screen | score |
| `Cmd/Ctrl+PageDown` / `Cmd/Ctrl+PageUp` | scroll by about the height of the view | score |
| `Home` / `End` | scroll to the start or the end of the view | score |

## Selection, navigation and editing

| Shortcut | Action | Where |
| --- | --- | --- |
| `ArrowLeft` / `ArrowRight` | previous or next chord or rest, not through the notes of a chord (as in MuseScore); a grace note comes before its main note; `Alt/Option+ArrowUp/ArrowDown` goes through those | note editor |
| `Shift+ArrowLeft` / `Shift+ArrowRight` | extend the selection | note editor |
| `Cmd/Ctrl+Shift+ArrowLeft` / `Cmd/Ctrl+Shift+ArrowRight` | extend the selection by bars or take it back: first to the end of the bar, then bar by bar; all voices of these bars (as in MuseScore) | note editor |
| `Cmd/Ctrl+ArrowLeft` / `Cmd/Ctrl+ArrowRight` | previous or next barline | note editor |
| `Cmd/Ctrl+Home` / `Cmd/Ctrl+End` | start or end of the score | note editor |
| `Cmd/Ctrl+Shift+Home` / `Cmd/Ctrl+Shift+End` | extend the selection to the start or end of the voice (as in MuseScore) | note editor |
| `Shift+Home` / `Shift+End` | extend the selection to the start or end of the line (as in MuseScore) | note editor |
| `Cmd/Ctrl+Alt/Option+ArrowUp` / `Cmd/Ctrl+Alt/Option+ArrowDown` | highest or lowest note of the chord (as in MuseScore) | note editor |
| `Alt/Option+ArrowUp` / `Alt/Option+ArrowDown` | go up or down: note of the chord, voice, staff, and on to the next part (as in MuseScore); where nothing begins at that moment, what sounds there | note editor |
| `ArrowUp` / `ArrowDown` | selected note a semitone up or down; a selected rest a space of the staff up or down (as in MuseScore) | note editor |
| `Cmd/Ctrl+Shift+ArrowUp` / `Cmd/Ctrl+Shift+ArrowDown` | move the selected notes, chords and rests to the staff above or below (as in MuseScore): voice, marks and beams stay, the beam then runs across both staves. A single note of a chord goes alone; a selection of rests alone goes to the matching rest of the other staff | note editor |
| `Cmd/Ctrl+ArrowUp` / `Cmd/Ctrl+ArrowDown` | selected or last entered note an octave up or down | note editor |
| `Shift+ArrowUp` / `Shift+ArrowDown` | selected or last entered note an octave up or down | note editor |
| `Alt/Option+Shift+ArrowUp` / `Alt/Option+Shift+ArrowDown` | selected or last entered note up or down a step of the key (as in MuseScore) | note editor |
| `Shift+ArrowLeft` / `Shift+ArrowRight` on a selected hairpin, slur or line | move the end of the line to the previous or next note; with the focus on a handle (`Tab`) `ArrowLeft`/`ArrowRight` move that end. The handles can be dragged as well | line selected |
| `Cmd/Ctrl+A` | select all notes of the active voice; with nothing selected the notes of the whole score | note editor |
| `Cmd/Ctrl+D` | duplicate the selection right behind itself, over the music that follows | note editor |
| `Alt/Option+.` / `Alt/Option+,` | dynamic of the note just entered or of the selection one level louder or softer (`pp p mp mf f ff fff`); without a dynamic the level starts at `mf` (`.` gives `f`, `,` gives `mp`). Only in the part of the note | note editor or note input |
| `Cmd/Ctrl+X` | cut the selection; if it cannot be copied (an incomplete tuplet, for example), the music stays and a message says so | note editor |
| `Cmd/Ctrl+C` | copy the selection, also over several instruments, with chord symbols, texts, dynamics and the marks of the notes. The copy uses the common grid (`<divisions>`) of the copied bars | note editor |
| `Cmd/Ctrl+V` | paste at the selection; overwrites the music that follows, as in MuseScore, in insert and overwrite mode alike. Several copied instruments go to the instruments below, guitar with tablature to both staves | note editor |
| `Delete` / `Backspace` | delete the selection; bars selected with the mouse are emptied, their rests stay; a range or whole bars take the chord symbols, dynamics and texts of the staff along; a selected clef, key, time signature, repeat or ending goes, and the one before it holds; in a chord only the selected note goes; on the rests of voice 2 to 4 without notes in this bar the voice goes. In note input `Backspace` takes back the note just entered: it becomes a rest again and the cursor stands in its place (as in MuseScore), each further press goes one note back | note editor or note input |
| `Shift+Delete` / `Shift+Backspace` | delete and close the gap; chord symbols, dynamics, lines and texts of the staff move with their notes | note editor or note input |
| `Cmd/Ctrl+Backspace` | delete and close the gap | note editor or note input |
| `Insert` | insert an empty bar before the bar of the selection; the selection then stands in the new bar (as MuseScore's `Ins`). Before bar 1 the new bar takes over clef, key and time signature; nothing is inserted before a pickup | note editor or note input |
| `Enter` / `Cmd/Ctrl+Enter` | begin a new line or a new page after the bar of the selection; once more takes the break away (as in MuseScore). While a text, an expression, a rehearsal mark or a tempo mark is selected, `Enter` opens it for other words | note editor, not in note input |
| `Cmd/Ctrl+B` | add a bar at the end (as in MuseScore) | note editor or note input |
| `Cmd/Ctrl+Delete` (Mac laptop: `Fn+Cmd+Backspace`) | delete the bars of the selection, the music behind moves up (as MuseScore's `Ctrl+Del`). Clef, key and time signature of a deleted bar stay with the music behind it; the last bar of a score cannot be deleted | note editor or note input |
| `Cmd/Ctrl+Alt/Option+1` … `4` | in note input, and with no note selected: voice for the next entry. Otherwise: move the selected notes to that voice (as in MuseScore), rests stay in the old one. If there is other music in that voice, nothing moves and a message says where | note editor |
| `Cmd/Ctrl+Shift+Delete` / `Cmd/Ctrl+Shift+Backspace` | empty the active voice in this bar down to a whole-bar rest | note editor or note input |

## Note input

| Shortcut | Action | Where |
| --- | --- | --- |
| `N` | note input on or off | note editor |
| `I` | switch the entry mode, **Standard** or **Replace**, as the button in the toolbar names it | note editor |
| `Cmd/Ctrl+I` | entry mode Standard | note editor |
| `Cmd/Ctrl+Shift+I` | entry mode Replace | note editor |
| `1` … `9` | in note input the value of the next note; otherwise change the value of the selected note or rest (as in MuseScore): a shorter one leaves rests, a longer one overwrites the music that follows | note editor |
| `1` / `2` / `3` | 64th, 32nd, 16th | note editor |
| `4` / `5` / `6` | eighth, quarter, half | note editor |
| `7` / `8` / `9` | whole, breve, longa | note editor |
| `.` | dot on or off (outside note input on the selected note or rest); a newly chosen value (`1`–`9`, toolbar) takes the dot away, as in MuseScore, but not in the duration-last mode `M` | note editor |
| `Q` / `W` | halve or double the value; outside note input of the selected note, in note input of the note just entered, with the cursor moving behind it; time that is set free becomes rests | note editor |
| `Shift+Q` / `Shift+W` | dotted value one step smaller or larger | note editor |
| `A` … `G`, `H` | change the pitch or enter a note (`H` and `B` give the same note, as in MuseScore). In note input the octave nearest to the previous note is taken, on a selected note the one nearest to that note. Without a sign of your own the last sign on the same line of this bar counts, then the key | note editor |
| `J` | respell the selected notes; each press goes on to the next usual spelling (a black key only as sharp or flat), the sound stays | note editor or note input, QWERTY piano off |
| `Cmd/Ctrl+Shift+H` | chord input on or off | note input |
| `P` | show or hide the QWERTY piano; switches note input on when needed | note editor |
| `Shift+A` … `Shift+G` | add a note above the highest one of the chord just entered (as in MuseScore); the cursor stays at the next position. Without an earlier entry the selected note counts | note input |
| `Alt/Option+1` … `9`, `0` | add an interval above the active note, or above every selected note (unison to ninth, `0` tenth), in the key | note editor or note input, note selected |
| `Alt/Option+Shift+1` … `9`, `0` | the same interval below the active note | as above |
| `Cmd/Ctrl+Shift+A` … `G` | insert a note at the cursor; the music behind it moves on | note input |
| `Z` `S` `X` `D` `C` `V` `G` `B` `H` `N` `J` `M` | QWERTY piano: `C4` to `B4` | note input, QWERTY piano on |
| `Q` `2` `W` `3` `E` `R` `5` `T` `6` `Y` `7` `U` | QWERTY piano: `C5` to `B5` | note input, QWERTY piano on |
| `R` | in note input: repeat the last note. Otherwise (MuseScore's "Repeat selection"): write the selection again right behind itself, over the music that follows, and select the copy; the clipboard does not change, and nothing happens at the end of the score | note editor |
| `0` | write a rest of the active value; outside note input the key starts note input at the selection and overwrites the selected note | note editor |
| `-` / `=` / `+` | flat, natural or sharp for the next note; outside note input on the selection | note editor |
| `Alt/Option+-` / `Alt/Option+=` | double flat or double sharp for the next note; outside note input on the selection | note editor |
| `X` | turn the stem of the selected note | selection |
| `V` | hide or show the selected notes and rests (as in MuseScore); grey in the editor, gone in print | selection |
| `Shift+X` | slash notehead on or off | selection |
| `T` | in note input write the next note or the whole chord with the active value and tie it; otherwise tie on or off | note input or selection |
| `S` | slur on or off | selection |
| `Shift+S` | staccato on or off | selection |
| `Shift+V` | accent on or off (as in MuseScore; `Shift+.` until November 2026) | selection |
| `Shift+O` / `Shift+6` | marcato on or off (`Shift+O` as in MuseScore) | selection |
| `Shift+N` / `Shift+-` | tenuto on or off (`Shift+N` as in MuseScore) | selection |
| `<` / `>` | crescendo or diminuendo hairpin over the selection (as in MuseScore), with one note to its end; in note input at the note just entered or over the `Shift+Arrow` range | selection |
| `Cmd/Ctrl+2` … `9` | in note input (as in MuseScore): the active value is the length of the whole tuplet at the cursor (quarter + `Cmd/Ctrl+3` = eighth triplet); the cursor goes into the group and its unit becomes the value. Otherwise: divide exactly one selected note, chord or rest into a tuplet of 2:3 to 9:8 | one position; values that cannot be written, ranges, ties and nested tuplets are refused with a message |
| `/` | grace note before the selected note | selection; the main note does not change; on a grace note another one before the same main note |
| `Cmd/Ctrl+/` | fill the selected bars with rhythm slashes | selection |
| `Cmd/Ctrl+K` | chord symbol at the selected note, with the present one ready to edit | selection |

While the QWERTY piano is on, its keys go before the single-letter shortcuts of the same name; `P` or `Escape` ends it.

A sign set in note input counts once, as in MuseScore: its button goes out after the next note. The sign on the page then counts for the same line of the same staff up to the barline, across voices. Another octave and the next bar follow their own signs or the key. `J` keeps the sound, the ties and the tablature fingering, and a selection of several notes is one Undo step.

Cautionary accidentals have no key. The Edit Palette (**Accidentals**) and the Inspector set them plain, in round or in square brackets, without changing the pitch.

## Drums

On a drum staff each place is a drum. Letters, places and noteheads are those of MuseScore Studio 4 (`src/score-core/drums.ts`). There are no accidentals.

| Shortcut | Action | Where |
| --- | --- | --- |
| `F` `C` `G` `A` | bass drum, snare, closed hi-hat, crash cymbal | note input or selected note |
| `B` `D` `E` | low, middle, high tom | note input or selected note |
| `Shift` with one of these letters | add the drum to the same beat | note input |
| `ArrowUp` / `ArrowDown` | next drum of the set up or down | note on a drum staff |
| pads below the score | write any of the 18 drums at the cursor, with `Shift` to the same beat; outside note input change the drum of the selected notes | cursor or selection on a drum staff |

## Guitar tablature

| Shortcut | Action | Where |
| --- | --- | --- |
| button `TAB` | show or hide the entry by string and fret, and switch note input on | toolbar |
| `Alt/Option+1` … `6` | choose string 1 to 6 | TAB entry on |
| `0` … `9` | enter a fret; two digits in a row are one number | TAB entry and note input on |

Tunings are standard, Drop D, DADGAD, Open G and those of the file. String, fret, tuning and techniques such as hammer-on, pull-off, slide, bend, vibrato, palm mute and let ring belong to the notes and are kept in MusicXML. Values, dots, voices, insert or overwrite and chord mode work as in normal note input.

## Text fields and dialogs

| Shortcut | Action | Where |
| --- | --- | --- |
| `Enter` / `Shift+Enter` | send the message / new line | chat |
| `Enter` | add the first instrument found; in an empty field go on to the title | New Score, search field |
| `Cmd/Ctrl+Enter` | create the score or apply the changes | New Score and Instruments |
| `Enter` | replace the selected instrument; in the search field take the first one found | Instruments |
| a letter | search an instrument to add behind the selected one | Instruments, list |
| `Alt/Option+ArrowUp/ArrowDown`, `Delete` | move or remove the selected instruments | Instruments, list |
| `ArrowUp` / `ArrowDown` | back to the list, one row up or down | Instruments, search field |
| `Enter` / `Escape` | apply the chord symbol / go back to the present one and leave the field | chord symbol field |
| `Enter` | apply a rehearsal mark, staff text, lyric or dynamic | text fields of the Inspector |
| `Enter` / `Escape` | add a provider or model of your own / close the field | provider field |
| `Enter`, `ArrowUp` / `ArrowDown`, `Escape` | run the action, move the choice, close | Command Center |

The Command Center takes several words in any order, `score create` for `Create new score`. Its actions are grouped: `Text input` (texts at the selection), `View` (navigator, find, zoom, page and continuous view), `Structure` (bars, repeats, endings, breaks), `Inspector` (opens a section of the Inspector) and `Palette` (opens a section of the Edit Palette). The name of a group finds what belongs to it.

## Typing at the cursor

One field opens at the cursor or the selection. It shows what it understood before anything is written. `Enter` writes it as one Undo step and closes, `Escape` closes without a trace. It needs a selection or note input.

| Shortcut | Entry | What to type |
| --- | --- | --- |
| `Cmd/Ctrl+L` | lyrics (as in MuseScore) | a syllable; `Space` next note, `-` hyphen and next note, `_` melisma, `Shift+Space` back, `ArrowDown`/`ArrowUp` next or previous verse, `Enter` done. On a note that has verse 1 the entry begins in verse 2. A syllable that is there already is shown and stays unless you type. `Alt/Option+-` and `Alt/Option+_` type the characters themselves |
| `Cmd/Ctrl+K` | chord symbol (as in MuseScore) | `Cmaj7`, `F#dim7`, `C/E`; `Space` next beat or note, `Shift+Space` back, `Tab` or `Cmd/Ctrl+ArrowRight` next bar, `Shift+Tab` or `Cmd/Ctrl+ArrowLeft` previous bar, `;` next beat, `:` previous beat, `Cmd/Ctrl+1` … `7` on by a note value (`6` = half) |
| `Alt/Option+Shift+D` | dynamics | `pp`, `mf`, `sfz` …; `<`, `>`, `cresc`, `dim` write a hairpin over the selection (with one note to its end) |
| `Cmd/Ctrl+T` or `Alt/Option+Shift+X` | staff text (as in MuseScore) | any text at this place. Chrome on Linux opens a new tab with `Ctrl+T`; use the second key there |
| `Cmd/Ctrl+Shift+T` or `Alt/Option+Shift+S` | system text (as in MuseScore) | any text |
| `Cmd/Ctrl+E` | expression (as in MuseScore) | for example `dolce` |
| `Cmd/Ctrl+M` | rehearsal mark (as in MuseScore) | a letter or number |
| `Alt/Option+Shift+T` | tempo (as in MuseScore) | `Allegro`, `q=96`, `Allegro q.=60`; note values `w` `h` `q` `e` `s`, dotted with a full stop; `q=e.` writes ♩ = ♪. and works out the tempo; it stands at the selected note |
| `Shift+K` (as in MuseScore) or `Alt/Option+Shift+K` | key from the bar of the selection on | `D`, `Bb`, `f#m`, `2#`, `3b`, `0` |
| `Shift+T` (as in MuseScore) or `Alt/Option+Shift+M` | time signature from the bar on | `3/4`, `6/8`, `c`, `c\|`, `3+2/8` |
| `Alt/Option+Shift+C` | clef from the bar on, with a note inside the bar from that note on; this staff only | `treble`, `bass`, `alto`, `tenor`, `soprano`, `mezzo`, `baritone` (also `g`, `f`, `c1` … `c5`), then `8va`, `8vb`, `15ma` or `15mb`: `treble 8vb` |
| `Alt/Option+Shift+R` | repeats, barlines, endings | `|:`, `:|`, `||`, `|]`, `1.`, `2.` (brackets over the selected bars; `2.-` stays open at the end), `segno`, `coda`, `To Coda`, `Fine`, `D.C.`, `D.S. al Coda` (also `al Fine`), `%1`, `%2`, `%4` (the selected bars repeat the one, two or four before them) |
| `Alt/Option+Shift+O` | lines over the selection | `8va`, `8vb`, `15ma`, `15mb`, `ped`; `rit.`, `accel.`, `cresc.`, `dim.` or any text with `--` behind it give the text with a dashed line; tempo words change the playback up to the end of the line |
| `Alt/Option+Shift+F` | fingering | `3` or `p`, `1,3,5` for a chord from the bottom up; `Space` next note, `Enter` done |

MuseScore has no default key for clefs, repeats and lines (it searches the palettes with `Ctrl+F9`); Nex Note follows the pattern of its tempo key `Alt+Shift+T`. Without a selection `Cmd/Ctrl+T` and `Cmd/Ctrl+M` open the field of the Inspector. MuseScore's `Ctrl+D` (dynamics) duplicates the selection here, so the field for dynamics has `Alt/Option+Shift+D`; with the preset "MuseScore 4" `Cmd/Ctrl+D` opens it too.

## Mouse with modifiers

| Click | Action | Where |
| --- | --- | --- |
| click | outside note input: select. In note input (as in MuseScore): on a rest write a note of the active value; on a note of the same value add a note to the chord; on a note of another value replace it. A click never moves the music behind it. In the mode `Replace` every click replaces | score |
| `Shift+click` | outside note input: select a range. In note input: replace what stands there (as in MuseScore) | score |
| `Cmd/Ctrl+click` | add to the selection; deleting, transposing and removing articulations act on the chosen notes only, across lines and voices, as one Undo step | score |
| `Cmd/Ctrl+Shift+click` | insert at the shown place and move the rest of the bar on (as `Cmd/Ctrl+Shift+A` … `G`) | score, note input |
| `Alt/Option+click` | add a note to the chord at the shown place, whatever its value | score |

## Differences from the default keys of MuseScore 4

Compared on 2026-12-24 and 2026-12-26 with [`shortcuts.xml` of MuseScore 4.6.0](https://github.com/musescore/MuseScore/blob/v4.6.0/src/app/configs/data/shortcuts.xml). Keys for note input that are not listed here are the same. The last column holds with the keyboard preset "MuseScore 4".

| MuseScore | there | Nex Note (default) | with "MuseScore 4" |
| --- | --- | --- | --- |
| `I` | instruments | Standard or Replace; instruments are in `Edit` and the Command Center | as MuseScore; Standard or Replace with the button of the toolbar |
| `Cmd/Ctrl+D` | dynamics | duplicate the selection; dynamics with `Alt/Option+Shift+D` | as MuseScore; duplicate from the Command Center, `R` repeats the selection |
| `Shift+ArrowUp` / `Shift+ArrowDown` | extend the selection to the staff above or below | octave up or down | as MuseScore; octave with `Cmd/Ctrl+ArrowUp` / `ArrowDown` |
| `Cmd/Ctrl+Shift+H` | insert the note B | chord input | as MuseScore; chord input with its button |
| `Cmd/Ctrl+Shift+I` | re-pitch | Replace | Replace |
| `Alt/Option+ArrowLeft` / `ArrowRight` | next element (marks too) | no key | no key |
| `Cmd/Ctrl+R`, `{` / `}` | reset, bar narrower or wider | no key | no key |
| `F7`, `F10` | instruments, mixer | other keys, see "Workspace" | as MuseScore; `F7` opens the window "Instruments" |
| `F11`, `F12` | full screen, timeline | no key | no key |
| `Alt/Option+Shift+B`, `Cmd/Ctrl+Insert` | add or insert several bars | no key | both open "Insert bars", which asks where |
| `Cmd/Ctrl+G`, `Z`, `Cmd/Ctrl+Shift+X` | figured bass, symbols, swap with the clipboard | does not exist | does not exist |

## Keys of your own

`Keyboard shortcuts` (gear or Command Center) shows all commands that have a key; its search finds the others too. Click a key and press another one to change it. If that key is taken, the row names the command that has it and asks; keys of the system are refused. Your keys count in addition to the preset, can be reset one by one or all together, and can be saved to a file (`nex-note-keys.json`) and loaded again.

## Presets for people from other programs

The choice `Keyboard shortcuts` stands beside the language in the settings. It is stored per device (`nex-note.keyboardPreset`). A preset changes only the keys listed below; all others of this page stay. Tooltips and lists show the keys of the chosen preset.

A preset translates the key into the Nex Note key of the same action before the handlers see it (`src/score-input/keyboard-preset.ts`, test: `test/keyboard-preset.test.ts`). It does nothing in text fields and menus.

### MuseScore 4

| Key | Action |
| --- | --- |
| `I`, `F7` | instruments |
| `Cmd/Ctrl+D` | dynamics |
| `Shift+ArrowUp` / `Shift+ArrowDown` | extend the selection to the staff above or below, over the same time |
| `F10` | mixer |
| `Alt/Option+Shift+B`, `Cmd/Ctrl+Insert` | insert several bars |
| `Cmd/Ctrl+Shift+H` | insert the note B at the cursor |

All other keys of Nex Note are those of MuseScore anyway; what is missing stands in the table above. Keys that open a command of the Command Center (`PRESET_COMMAND_KEYS`) give way to a key of your own.

### Sibelius (keypad)

| Key | Action |
| --- | --- |
| `Keypad 1 … 6` | 32nd, 16th, eighth, quarter, half, whole |
| `Keypad 7 / 8 / 9` | natural / sharp / flat |
| `Keypad 0` | rest |
| `Keypad .` | dot |
| `Keypad Enter` | tie |
| `Keypad / * -` | accent, staccato, tenuto |
| `1 … 9` | add an interval above |
| `Shift+1 … 9` | add an interval below |
| `F8 … F12, F7` | more notes, beams, articulations, jazz, accidentals on the keypad; back |
| `Alt/Option+1 … 4` | voice 1 … 4 |
| `Shift+V` | swap voices 1 and 2 |
| `H / Shift+H` | crescendo / diminuendo hairpin |
| `Space (S, H)` | after S or H: one note longer (with Shift: shorter) |
| `ArrowUp / ArrowDown` | a step up / down |
| `Shift+PageUp / PageDown` | a semitone up / down |
| `T` | time signature |
| `Q / K / L` | clef, key, line |
| `I / M` | instruments, mixer |
| `Cmd/Ctrl+Alt/Option+T / Cmd/Ctrl+R` | tempo, rehearsal mark |
| `Enter` | respell |
| `J` | bend (tablature) |
| `Shift+T` | transpose |
| `Cmd/Ctrl+Shift+B / Cmd/Ctrl+Backspace` | insert a bar / delete bars |
| `Cmd/Ctrl+Shift+H` | hide or show |
| `Cmd/Ctrl+Shift+A` | select more |
| `Shift+ArrowUp / ArrowDown` | extend the selection to the staff above / below |
| `W` | score or part |
| `Shift+P` | page or continuous view |
| `Cmd/Ctrl+Shift+T` | concert pitch |
| `Cmd/Ctrl+Alt/Option+G` | go to bar |
| `Cmd/Ctrl+D` | page setup |
| `N, A–G, R, S, X` | note input, pitches, repeat, slur, turn the stem (as in Nex Note) |

**Keypad layouts.** `F8` to `F12` change what the keypad does, `Keypad +` goes to the next layout, `F7` back to the note values. While a layout is open, a small window at the bottom right shows its keys; a click there does the same.

| Layout | Keys of the keypad |
| --- | --- |
| `F8` more notes | `0` whole-bar rest, `2` double dot, `4` 64th, `5` 128th, `8` breve, `/` appoggiatura, `*` acciaccatura, `.` glissando, `Enter` cue notes |
| `F9` beams and tremolos | `1` tremolo with 1 stroke, `2` 2 strokes, `3` 3 strokes, `7` break the beam, `8` join the beam, `*` no beam |
| `F10` articulations | `0` remove all articulations, `1` fermata, `4` stopped, `5` up-bow, `6` down-bow, `8` marcato, `.` open string |
| `F11` jazz, arpeggios, bar repeats | `1` repeat one bar, `2` two bars, `4` four bars, `5` plop, `7` scoop, `8` fall, `9` doit, `/` arpeggio, `*` arpeggio up, `-` arpeggio down |
| `F12` accidentals | `7` natural, `8` sharp, `9` flat, `/` double sharp, `*` double flat |

The signs are named as on a Windows keypad. On the Mac they lie one key further, as in Sibelius: `=` for `/`, `/` for `*`, `*` for `-`; `-` leads to the first layout.

### Sibelius (laptop)

| Key | Action |
| --- | --- |
| `1 … 6` | 32nd, 16th, eighth, quarter, half, whole |
| `7 / 8 / 9` | natural / sharp / flat |
| `0` | rest |
| `Shift+1 … 9` | add an interval above |
| `Keypad` | as in the preset Sibelius (keypad) |
| `F8 … F12, F7` | more notes, beams, articulations, jazz, accidentals on the keypad; back |
| `Alt/Option+1 … 4` | voice 1 … 4 |
| `Shift+V` | swap voices 1 and 2 |
| `H / Shift+H` | crescendo / diminuendo hairpin |
| `Space (S, H)` | after S or H: one note longer (with Shift: shorter) |
| `ArrowUp / ArrowDown` | a step up / down |
| `Shift+PageUp / PageDown` | a semitone up / down |
| `T` | time signature |
| `Q / K / L` | clef, key, line |
| `I / M` | instruments, mixer |
| `Cmd/Ctrl+Alt/Option+T / Cmd/Ctrl+R` | tempo, rehearsal mark |
| `Enter` | respell |
| `J` | bend (tablature) |
| `Shift+T` | transpose |
| `Cmd/Ctrl+Shift+B / Cmd/Ctrl+Backspace` | insert a bar / delete bars |
| `Cmd/Ctrl+Shift+H` | hide or show |
| `Cmd/Ctrl+Shift+A` | select more |
| `Shift+ArrowUp / ArrowDown` | extend the selection to the staff above / below |
| `W` | score or part |
| `Shift+P` | page or continuous view |
| `Cmd/Ctrl+Shift+T` | concert pitch |
| `Cmd/Ctrl+Alt/Option+G` | go to bar |
| `Cmd/Ctrl+D` | page setup |
| `N, A–G, R, S, X` | note input, pitches, repeat, slur, turn the stem (as in Nex Note) |

The row of digits is the keypad, in the layouts `F8` to `F12` too. In Sibelius the tie is on the `Enter` of the keypad; without a keypad that is `Fn+Enter`.

### Finale (Simple Entry)

| Key | Action |
| --- | --- |
| `Keypad 1 … 8, Cmd/Ctrl+Option+1 … 8` | 64th … breve (as the digits of Nex Note) |
| `Alt/Option+1 … 8` | change the note value |
| `1 … 8` | add an interval above |
| `Shift+1 … 9` | add an interval below |
| `9` | triplet |
| `= / +, -, N` | sharp, flat, natural |
| `Shift+= / Shift+-` | double sharp / double flat |
| `\ / Alt/Option+E` | respell |
| `ArrowUp / ArrowDown` | a step up / down |
| `Keypad + / -` | a semitone up / down |
| `Cmd/Ctrl+ArrowUp / ArrowDown` | next note of the chord |
| `Shift+Enter` | rest |
| `R` | turn into a rest |
| `/` | break the beam |
| `L` | turn the stem |
| `H` | hide or show |
| `Option/Alt+G` | grace note |
| `Alt/Option+A / Keypad *` | articulation: then a letter (A accent, S staccato, E tenuto, F fermata …) |
| `X / Alt/Option+X` | expression (dynamics and hairpins) |
| `Option/Alt+C / T / K` | clef, time signature, key |
| `Shift+Option/Alt+1 … 4` | layer (voice) 1 … 4 |
| `Shift+N` | note input on or off |
| `Cmd/Ctrl+Shift+G` | go to bar |
| `Cmd/Ctrl+E` | page or continuous view |
| `A–G, T, .` | pitches, tie, dot (as in Nex Note) |

**Articulation with a letter.** After `Alt/Option+A` (or `Keypad *`) a window shows the letters, and the next one sets the mark: `S` staccato, `A` accent, `E` tenuto, `V` marcato, `X` marcato, `F` fermata, `T` trill, `K` mordent, `J` turn, `U` up-bow, `D` down-bow, `O` open string, `R` arpeggio, `B` breath mark, `C` caesura. `Escape` cancels.

With this preset `Shift+N` is not tenuto (`Shift+-` stays).

### Finale (Speedy Entry)

| Key | Action |
| --- | --- |
| `Shift+N` | Speedy Entry on or off |
| `ArrowUp / ArrowDown` | choose the pitch |
| `1 … 8` | write a note: 64th … breve |
| `S / F / N / X / V` | sharp, flat, natural, double sharp, double flat |
| `+ / -` | a semitone up / down |
| `9` | respell |
| `T / =` | tie |
| `.` | dot |
| `R / Backspace` | turn into a rest |
| `Delete` | remove the note and close the gap |
| `; / G` | grace note |
| `Cmd/Ctrl+2 … 8` | duplet … octuplet |
| `/ / B` | break the beam |
| `Shift+B` | beam by the time signature |
| `L` | turn the stem |
| `H / O` | hide or show |
| `[ / ]` | previous / next bar |
| `Shift+ArrowUp / ArrowDown` | staff above / below |
| `0` | leave Speedy Entry |

The preset switches entry by duration on when the entry starts: the arrows set the pitch, a digit writes the value.

### What the presets leave out

Without a counterpart in Nex Note and therefore not assigned: 256th and 512th notes, triple dots, tremolos with more than three strokes and between two notes, buzz rolls, partly joined beams, signs after a natural; in Sibelius the notehead keys, filters, ideas, colours, the symbol window `Z` and the keys that reset the layout; in Finale the other metatools. These keys keep their meaning in Nex Note.

Sources: Sibelius First 8.7 Reference Guide (Avid), the key list of Sibelius (`keyboard_shortcuts.pdf`), the Finale manual for Windows and Mac, pages "Keyboard Shortcuts and Special Mouse Clicks" and "Metatools".

## Where the keys are defined

- `hooks/useNoteEditor.ts` and `src/score-input/keyboard-resolver.ts`: notes, selection, clipboard, values, accidentals and navigation.
- `components/NexNoteApp.tsx` and `lib/workspace-shortcuts.ts`: workspace, Command Center, Undo, Redo and playback.
- `components/ScoreEditor.tsx`: score view, Find/Go to, zoom and scrolling.
- `src/score-input/keyboard-preset.ts`, `key-sheets.ts` and `own-keys.ts`: presets, keypad layouts and your own keys.

## September 2026 advanced entry controls

Open **Rhythm, tuplets and MIDI** below the notation toolbar. Select an onset
before bounded insert/delete/resize, custom tuplets, grace-sequence editing or
local duration spelling. Scope and stop bar are explicit. These controls use
one Undo action per accepted operation and display rejected-range feedback.

In Note Input (`N`), `M` enables pitch-before-duration: select/play the pitches,
then press a duration key. MIDI chords are collected until all physical keys
are released; sustain is ignored. Choose the MIDI input device in the same
panel. **Record MIDI** starts the configured count-in/metronome; **Stop take**
keeps a reviewable take without changing the score. **Apply / requantize take**
commits it. See [limitations and evidence](note-entry-quality-2026-09-13.md).


## Keyboard layouts (November 2026)

Shortcuts are resolved by `src/score-input/keyboard-layout.ts` and the resolvers in
`src/score-input/keyboard-resolver.ts`, with unit tests for US-QWERTY, UK and
German/Austrian QWERTZ on macOS and Windows/Linux, with and without a layout map
(`test/keyboard-layout.test.ts`).

| Shortcut family | Rule | QWERTZ example |
| --- | --- | --- |
| Letters (`A`–`G`, `N`, `T`, `S`, `J`, `Cmd/Ctrl+Z/Y/K/T/M`) | the printed letter; the physical key is used only when the produced character is not a Latin letter (Option glyphs, non-Latin layouts) | `Cmd/Ctrl+Y` (printed Y, physical `KeyZ`) is Redo |
| Accidentals `-` `=` `+` | the produced character | `-` flat, `Shift+0` natural, `+` (BracketRight) sharp |
| Double accidentals `Alt/Option+-`, `Alt/Option+=` | the base character of the pressed key, from the layout map, the built-in layout table or the macOS Option glyph | `Option+-`, `Option+Shift+0` |
| `Shift+6`, `Shift+-` | the physical base key | QWERTZ prints `&`, `_`; `Shift+ß` (`?`) stays the shortcut overview |
| `<`, `>` hairpins | the produced character | US `Shift+,` and `Shift+.`; QWERTZ the `<` key and `Shift+<` |
| `/` grace note, `Cmd/Ctrl+/` slash fill | the produced character | `Shift+7` |
| Durations `1`–`9`, intervals `Alt/Option+1`–`9`, tuplets `Cmd/Ctrl+2`–`9`, TAB strings `Alt/Option+1`–`6` | a produced digit, or the physical digit row when a modifier or the layout replaced the character | plain `Shift+digit` never selects a duration (`Shift+7` is `/`) |
| QWERTY piano (`P`) | physical positions, named by their US letters | bottom-left key (printed `Y`) is `C4` |

The layout map comes from `navigator.keyboard.getLayoutMap()` (Chromium, Electron) and is
refreshed when the window gains focus. WebKit (Safari, the iPad app) has no layout map: every
rule above still works there except `Option+Shift+0` (double sharp) on a QWERTZ Mac keyboard,
whose Option glyph does not identify the key. Use the toolbar double sharp in that case.

Held keys: only `ArrowLeft/Right/Up/Down`, `PageUp/PageDown` and `Home/End` auto-repeat in the
note editor. A held note name, rest, `Delete`, `T`, `N` or any other entry or mode key acts once
per physical press. Held `Space` never restarts playback.

Voice changes and chords (November 2026, MuseScore parity): changing the voice keeps the input
position, so the next note or rest in the new voice starts at the cursor. Entry continues into
the next bar even when the active voice does not exist there yet. A plain letter after a chord is
resolved nearest to the chord's lowest note.
First note of a passage: with no earlier note in the voice, `A`–`G` resolve nearest to the
middle line of the effective clef (treble B4, bass D3, alto C4, tenor A3), as MuseScore does, so
the first `C` is C5 in treble and C3 in bass clef. Only notes of the entry voice set the
register: after a voice change a letter follows that voice's previous note, or the clef's middle
line when it has none, never the note in the other voice. `M` starts from the same pitch.

Values that cross a beat: a note or rest keeps the value typed, as in MuseScore (a quarter after an
eighth is one quarter); only a barline or the end of a tuplet divides it. The rests that fill up the
bar are written along the beats. The cursor moves past the whole value, so `4 C 5 D E` gives an eighth C, a quarter D and E on beat 2½.

Past the end of the score: the next note, rest, MIDI key or `M` commit after the last position
appends one bar and writes there, in one Undo step, as in MuseScore. A click or arrow key on the
last note overwrites it instead.
`T` at the last position of the score also appends one bar and writes the tied note (every note of a
chord, in the same voice) there, in one Undo step, as MuseScore's `EditTie::cmdAddTie` does.

Selection keys during note input (MuseScore parity): after entering a note, the articulation
keys (`Shift+S`, `Shift+.`, `Shift+6`, `Shift+-`), `/` (grace note), `J` (respell), `X` (stem)
and `Shift+X` (slash notehead) act on the note just entered, as in MuseScore, while the input
cursor stays on the next position. An explicit range selection is used as selected.
`Shift+Left`/`Shift+Right` right after an entry start the range at the note just entered, so
`C D E` followed by two `Shift+Left` and `S` slurs C to E, as in MuseScore.

Slurs during note input (MuseScore parity, read from `NotationActionController::addSlur`,
`NotationInteraction::doAddSlur` and `NoteInput::addPitch`): `S` after an entry opens a slur on the
note just entered, and every note entered after it extends the slur to itself, in the same Undo step as
the note. `S` again closes it, as does leaving note input. `S` on a `Shift+Arrow` range slurs the range
and also leaves that slur open, so the next entered note extends it (MuseScore does the same). A range
selected in note input does not move the input cursor: the next entry goes after the last entered note.

## Dynamics from the keyboard

`Alt/Option+.` makes the dynamic louder and `Alt/Option+,` softer, on the note just entered in note input
or on the selection (every note of a range, one Undo entry). The levels are `pp p mp mf f ff fff`; a note
without a dynamic starts from `mf`, so `Alt+.` gives `f` and `Alt+,` gives `mp`. At `pp` or `fff` nothing
happens. The dynamic is written in the part and staff of the note only. `sfz` stays available from the Edit
Palette and the Inspector.

Choice of key and MuseScore difference: MuseScore binds `Ctrl+D` to add-dynamic (a popup) and
`Alt+.`/`Alt+,` to increase/decrease-dynamic of an existing dynamic (`src/app/configs/data/shortcuts.xml`).
nex-note keeps `Cmd/Ctrl+D` as Duplicate, and its `Alt+.`/`Alt+,` also create the first dynamic, so one
key pair covers entry and change. The keys have the same physical code (`Period`, `Comma`) on US, UK and
German/Austrian layouts; on macOS Option replaces the printed character, which the handler ignores.

## Note-entry trust fixes (November 2026)

From the note-entry mastery program ([ledger](note-entry-mastery-ledger.md)); each one follows
MuseScore Studio 4:

- **Undo and Redo in note input** keep the input cursor: Undo puts it where the undone note or rest
  was entered, Redo after the redone entry, and typing continues from there.
- **`Q`/`W` in note input** change the note just entered; the cursor moves past it. A shorter value
  leaves rests after the note, and the following notes keep their onsets (`Score::changeCRlen`).
- **`R` outside note input** is Repeat selection: the selection is written again directly after
  itself, over the following music, and the copy is selected. The clipboard does not change.
- **`Cmd/Ctrl+V`** always overwrites the music after the paste position, whatever the
  Insert/Overwrite toggle says.
