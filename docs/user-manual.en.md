# nex-note User Manual

## OpenAI setup

Open AI settings, enable **OpenAI**, paste an API key, and choose a model. The recommended default is `gpt-6.2-sol`; custom OpenAI model IDs are supported. Maintainers can instead set `OPENAI_API_KEY` and optionally `OPENAI_MODEL` in `.env.local`, then restart nex-note.

nex-note sends the current instruction plus compact semantic score, selection, and recent conversation context to OpenAI. The key is not written to scores or exports. OpenAI returns structured intent, not an XML patch. nex-note treats it as untrusted, validates or repairs commands, reports affected measures and validator findings, and preserves preview/confirmation.

## Local Codex/agent interface

For Claude Desktop no setup in files is needed, see [Claude Desktop](#claude-desktop). Other programs on this computer can use the same opt-in localhost HTTP tool service. Set `NEX_NOTE_ENABLE_LOCAL_AGENT=true` and a long random `NEX_NOTE_AGENT_SECRET` in `.env.local`. Calls to `/api/local-agent` require `Authorization: Bearer <secret>`, a live `scoreKey`, a supported `tool`, and tool `arguments`.

- `list_open_scores`: the scores in open windows, with the `scoreKey` the other tools need.
- `get_score_summary`: identity/revision, metadata, parts/measures, diagnostics, capabilities, and selection summary.
- `get_selection`: compact semantic selection.
- `get_measures`: the notes of a range of bars (`startMeasureNumber`, `endMeasureNumber`, optional `partId` and `withIds`).
- `describe_score_commands`: every command for `preview_score_commands`, with an example.
- `validate_score`: validator findings without mutation.
- `plan_score_commands`: natural-language planning through the existing AI pipeline; never applies.
- `preview_score_commands`: validates/repairs typed commands and returns before/after metadata and the notes the bars would have; never applies.
- `apply_score_preview`: applies one unexpired preview after revision and confirmation checks.
- `discard_score_preview`: invalidates a preview.
- `export_score`: exports MusicXML or MXL into `.nex/agent-exports` using a safe filename.

There is no arbitrary filesystem, shell, URL-fetch, raw XML patch, or unrestricted export-path operation. Preview IDs expire after five minutes and cannot be replayed. Workflow: inspect score → inspect selection → plan → preview → user confirms → apply → validate → export.

An applied change appears at once in the window that has the score open, with a message, and one **Undo** takes it back. If the score changed in the meantime, the change is refused.

Updated: 2027-01-02. This manual covers the current user-facing features in nex-note. Keyboard and mouse shortcuts are documented separately in [keyboard-shortcuts.md](./keyboard-shortcuts.md).

Languages: [Deutsch](./user-manual.md), [English](./user-manual.en.md), [Français](./user-manual.fr.md), [Español](./user-manual.es.md), [中文](./user-manual.zh.md).

## What nex-note is

nex-note is a MusicXML editor for MuseScore-style workflows. You can import scores, edit notation directly in the browser, ask the AI assistant for changes, play the score back, and export to MXL, MusicXML-adjacent formats, or nex-note project files.

## Start and Files

The start screen appears whenever no score is open. **New score** starts a blank piano score with note entry ready. To choose instruments and score information first, use **Templates → Choose template**.

- **Open file** imports a score. You can also drop it anywhere on the start screen. Drop several page images together to import them as one score.
- **Recently opened** shows the last two scores above the templates and older scores below them, with instruments and time. The dashed field below the templates opens files, by a click or by dropping them. Click a score to reopen it. Grid view renders the first systems as cards come into view. List view shows titles and local times without previews.
- **All scores** shows the library. The star marks a favorite, the **…** button opens a score or moves it to the trash. **Favorites** shows only starred scores.
- **Templates** starts a piano, guitar with TAB, string quartet or lead sheet in one click. The lead sheet uses a single concert-pitch treble staff. **Choose template** opens the full catalog, including user templates and template import.
- **Trash** lets you restore scores or permanently delete them after confirmation. Emptying the trash leaves copies saved outside the library alone.

The search box filters scores by title or format. In Templates, it filters the four quick starts by name. The gear opens the settings with language, keyboard preset, AI status, providers and models; the search field at the top finds commands. In the Browser Preview only cloud providers with session keys are available.

Supported import formats include `.musicxml`, `.xml`, `.mxl`, `.abc`, `.pdf`, image files (`.png`, `.jpg`, `.jpeg`, `.tif`, `.tiff`, `.webp`, `.bmp`, `.heic`, `.heif`), `.mscz` and `.mscx`, GuitarPro files (`.gp`, `.gp3`, `.gp4`, `.gp5`, `.gp6`, `.gpx`, `.gtp`), MIDI (`.mid`, `.midi`, `.kar`), Capella (`.cap`, `.capx`), Power Tab (`.ptb`), MEI, Overture (`.ove`), and `.nxn` project files. PDF/image import needs Audiveris; a PDF with several pages is read completely, and if that fails the first page is imported with a notice. Pages without staves, such as a title page, are skipped and named in a notice. Password-protected PDFs are refused with a reason. MSCZ, GuitarPro, MIDI and the other notation formats depend on MuseScore CLI; ABC does not. Sibelius, Finale and Dorico files cannot be opened directly; export MusicXML from those programs.

Opening a file never changes it: nex-note works on its own copy in the Library. Use Save As to write a file. Opened files appear in Recent and the Library with their original format.

## Creating a New Score

The New Score dialog has three tabs:

| Area | Features |
| --- | --- |
| Choose instruments | Search, filter by family, add, remove, and reorder instruments. |
| Create from template | Start from predefined ensembles. |
| Score information | Set title, subtitle, composer, author of the words, copyright, key, time signature, and beat unit. |

The selected instrument order becomes the staff order in the score.

Without the mouse: type a name and press `Enter`, once for each instrument. `Enter` in the empty field goes on to the title, `Tab` from field to field, and `Cmd/Ctrl+Enter` creates the score.

The list has keyboards, strings, woodwinds from piccolo to contrabassoon, four saxophones, brass, voices, guitars and basses with and without tablature, plucked instruments and percussion, among them harpsichord, celesta, harp, English horn, bass clarinet, flugelhorn, euphonium, timpani, vibraphone and marimba. **Voice** is a singer without a register; the lead sheet uses it. Transposing instruments sound right from the first note, and a new score ends with a final barline.

A pickup is bar 0: it has no number on the page, and the first full bar is bar 1, on the page, in the status bar, in the dialogs, in `Find/Go to` and for the AI Assistant.

The **copyright** line of the dialog stands at the foot of the first page, in page view, in print and in the PDF. Change it later in the **Layout** mode under **Title and header**, or in the Inspector under the score information. It is written into the MusicXML file.

## Main Workspace

| Area | Purpose |
| --- | --- |
| Score view | Rendered notation, selection, navigation, ghost-note targets, and playback cursor. |
| Header | File, Edit and View menus, the modes Write, Layout and Playback, command search, Library, Export, and the gear with the settings. |
| Modes | Write shows the palettes, Layout the pages with paper, margins and staff size beside them, Playback the mixer. Turning note input on returns to Write. |
| Notation toolbar | Undo/redo, playback, tempo, metronome, note input, lead mode, and layout cleanup. |
| Note input toolbar | Durations, accidentals, articulations, voices, insert/overwrite, chord symbols, rests, copy/paste/delete. |
| Edit palette | Selection, transposition, articulations, dynamics, ties/slurs, and barlines. |
| Workspace panel | AI, Library, and Inspector tabs; can be collapsed. |
| Footer controls | Navigator, Find/Go to, zoom, and score view mode. Two fingers on the touchpad, or `Cmd/Ctrl` and the wheel, zoom at the pointer. At 100 % the score has the size of the print, as in MuseScore. `Cmd/Ctrl` with `+`, `-` and `0` zoom wherever nothing is typed. |

## Language and Help

The gear in the header opens the settings: **General** (language, keyboard preset), **Note input** (hearing notes, MIDI keyboard, microphone), **Playback** (follow, metronome, repeat, master volume), **Keyboard shortcuts** (preset and the list of all keys) and **AI assistant** (connection, provider, keys and models). A change applies at once. nex-note supports Deutsch, English, Français, Español, and 中文. The selected language is stored locally, restored on the next launch, and updates the UI without a reload. The **Manual** link opens the manual matching the selected language.

**Updates** (Mac and Linux): if you agree to the search for updates, a bar at the bottom of the window shows when a new version is available. It stays until you update or choose **Later**, which hides it for a day or until the next start. Nothing is downloaded without your click, and **Check for Updates…** in the menu looks at once.

All windows, hints and messages of the editor appear in the chosen language. So do the menu bar of the desktop app and the names of the parts in a new score. A score that is opened keeps the names it has.

Next to it, the **Keyboard shortcuts** selector helps people who come from another program: `Nex Note` (default, close to MuseScore), `MuseScore 4`, `Sibelius (keypad)`, `Sibelius (laptop)`, `Finale (Simple Entry)` and `Finale (Speedy Entry)`. A preset gives the keys of note entry and of the common commands the meaning they have in the other program; every other shortcut stays. With the Sibelius presets `F8` to `F12` switch the number pad to more signs and `F7` switches back; with Finale a letter after `Alt/Option+A` sets the articulation. A small panel at the bottom right then shows what each key does. `MuseScore 4` gives `I` (instruments), `Cmd/Ctrl+D` (dynamics), `Shift+ArrowUp/ArrowDown` (selection to the next staff) and `F10` (mixer) the meaning they have there. On a first start the start screen asks which program you come from. The choice is stored per device, and tooltips name the keys of the chosen preset. The exact keys are listed in [keyboard-shortcuts.md](./keyboard-shortcuts.md). The selector is hidden in narrow windows.

Own keys: `Keyboard shortcuts` lists the commands with their keys, and the search finds every other command. Click a key and press the new one. A key already in use is named before it changes hands. The keys can be reset, saved as a file and loaded on another computer.

## Selection and Navigation

The left and right arrow keys go from chord to chord; `Alt/Option+Up/Down` goes through the tones of a chord.

Click a note to select and hear everything that starts there on the staff, the other voice included; another click on one of these notes selects that one alone. Double-click a chord symbol, a syllable, the title, the subtitle or the composer to edit it in place. A click on a text, a syllable, a fingering, a rehearsal mark, a tempo mark, a segno, a coda, a clef, a key signature, a time signature, a repeat barline or an ending selects that sign alone, and `Delete` takes it away: without its clef, key or time signature the music goes on in the one before. A clef or a key that is only repeated at the start of a line is taken away where it changes. A double-click on a staff text, an expression, a rehearsal mark or a tempo mark, or `Enter` while it is selected, opens it for other words; an emptied field takes it away. Click empty space to clear selection. `Shift+Click` marks everything from the last note to this one, both included; `Cmd/Ctrl+Click` adds or removes a note. Arrow keys move between notes, `Shift+Arrow` extends selection, `Cmd/Ctrl+ArrowLeft/Right` jumps by measure, and `Alt/Option+ArrowUp/Down` moves vertically between voices or staves at the same timestamp.

Find/Go to opens from the footer or `Cmd/Ctrl+F`. It accepts measure/page-style targets such as measure numbers and `p2`.

## Note Input

Turn note input on with the toolbar button or `N`.

### Touch screen and iPad

Without a pencil, two ways lead to a note; both use the note value chosen above the keys:

- **Keys**: the piano under the score writes at the cursor and is heard at once. Fingers that land together play a chord; **Chord** adds every further key to the last note. `♭`, `♮` and `♯` apply to the next key: they spell a black key and alter a white one. The arrows beside the keys change the octave, those above them move the cursor, and **Last note** takes back what was entered last.
- **Finger on the staff**: hold it for a moment and a loupe above the finger shows the note. Slide to the pitch and beat you want and lift: only then is the note written. A second finger lets go of it.

**Handwriting** in the same bar (on a computer in the Command Center: **Write by hand**) opens a writing window below the score, with large bars that stay as they are while you write. Bars with music show it, the others are empty.

- Write with the pencil, the mouse, or a finger as long as no pencil is in use. After a short rest of the hand, the notes that were read stand on your ink. Each bar is read as a whole every time, so you can add a stem, a dot or a beam later. Red strokes could not be read.
- **In a bar with music** a dot, a line through a note or a written note changes what stands there, as described below for the page. A dot takes its time from the next note or rest.
- **Tap a note**, written or already there, to change its value, pitch or accidental, to make it a slash or a rest, or to delete it. Tap a chord symbol to type it.
- **Automatic**, **Notes** and **Slashes** say what you are writing. With **Slashes** everything with a head is a rhythm slash.
- The arrow takes back the last stroke or correction, and a long zigzag over the ink rubs it out.
- **Insert** writes what you changed into the score as one undo step. A bar that is too long is named and has to be corrected first; a short one is filled with rests, and bars without ink stay. The last bar stays in sight, the window goes on behind it and adds new ones at the end of the score.

**Write on the page** in that window writes directly into the score, which is meant for corrections in printed music. The staves are shown larger meanwhile, one finger scrolls and two fingers zoom. A short pause ends what you wrote, and it is one undo step.

- **In an empty bar** write notes with stems, flags or beams, rests, accidentals, dots and rhythm slashes. Chord symbols such as `Bb7` go above the staff; `(#11)` behind one adds to it, and `C△7` or `Cj7` becomes `Cmaj7`. You can also write the heads first and add stems, flags or beams afterwards. What you write one after another follows each other, also after a rest that you write yourself. Stay between the barlines.
- **In music that is there** a line or a scribble through a note, an accidental or a chord symbol deletes it. A notehead at another height moves the note, a written note or group takes the place of what stands there, and a beam between two stems shortens the notes.
- **A dot** takes its time from the next note, which becomes shorter and stays. At the end of a bar the value goes on into the next bar with a tie and replaces the music on its first beats.

`Escape` drops what has not been read yet, and otherwise ends handwriting. It does not work on tablature and drum staves yet, nor for the rhythm of tuplets. Everything is read on the device; nothing is sent.

A tap moves the cursor to the nearest note or rest, a swipe scrolls, and two fingers zoom or move the page; none of them writes. As soon as a pencil is used, only the pencil writes and fingers scroll, so a resting hand enters nothing; **Write with fingers** switches back. **Markings** leaves note input and opens the palettes.

The iPad app works without the computer. Every export opens the share sheet: **Save to Files**, AirDrop, Mail. **Print or save as PDF** opens the print dialog with the paper of the score. It opens `.musicxml`, `.xml`, `.mxl`, `.abc` and `.nxn`; PDF, images, MuseScore and other files are converted by nex-note on the computer. The assistant carries out plain orders such as "transpose to G major", "remove all dynamics" or "tempo 90"; what needs an AI provider needs the computer.

### Keyboard and mouse

| Feature | Description |
| --- | --- |
| Durations | `1` to `9` select 64th through longa; `8` is breve/double whole and `9` is longa. |
| Dotted notes | `.` toggles dotted duration. Choosing a new note value (`1`–`9` or the toolbar) clears the dot, as in MuseScore; in duration-first input (`M`) the dot stays with the prepared pitch. |
| Pitch entry | `A` to `G` enter or change notes, nearest to the previous note (after a chord: its lowest note). With no earlier note in the voice, the first note is placed nearest to the staff's middle line, as in MuseScore: `C` is C5 in treble clef and C3 in bass clef. A letter typed on a selected note takes the octave nearest to that note itself. |
| Typing markings at the cursor | With a note selected or in note input, a small field opens at the cursor: `Cmd/Ctrl+L` lyrics (`Space` next note, `-` hyphen, `_` melisma, also under a later note without a syllable: the last one sounds on up to there, `Down` next verse; a syllable that is there already is shown and stays unless you type), `Cmd/Ctrl+K` chord symbols (German names such as `H7` or `Es7` are written as `B7` and `Eb7`; `Space` next beat, `Tab` next bar, `Cmd/Ctrl+6` a half note on), `Alt/Option+Shift+D` dynamics (`mf`, or `<` and `>` for a hairpin over the selection), `Cmd/Ctrl+T` or `Alt/Option+Shift+X` staff text, `Cmd/Ctrl+Shift+T` or `Alt/Option+Shift+S` system text (the second keys are for browsers that keep `Ctrl+T` for a new tab), `Cmd/Ctrl+E` expression, `Cmd/Ctrl+M` rehearsal mark, `Alt/Option+Shift+T` tempo (`Allegro q=96`), `Alt/Option+Shift+K` key (`D`, `Bb`, `f#m`, `2#`), `Alt/Option+Shift+M` time signature (`3/4`), `Alt/Option+Shift+C` clef (`bass`), `Alt/Option+Shift+R` repeats, barlines and endings (`|:`, `:|`, `1.`), `Alt/Option+Shift+O` lines (`8va`, `ped`). The field shows what it understood before anything is written; `Enter` writes it as one Undo step, `Esc` closes without a change. In lyrics every syllable is a step of its own. Double-click a syllable to correct it; an emptied field takes it away. System text stands once, above the first staff, and is in every part. The same entries are in the Command Center under "Type at the cursor". |
| Correcting from the keyboard | Outside note input the value keys `1`–`9`, the dot `.` and `Q`/`W` change the selected note or rest: a shorter value leaves a rest, a longer one writes over the music after it. `Alt/Option+Shift+Up/Down` moves the selected note by one step of the key. In note input `Backspace` takes back the note just entered and puts the cursor on its place; press it again to step further back. |
| Bars and voices from the keyboard | `Insert` puts an empty bar before the bar of the selection, `Cmd/Ctrl+B` appends one at the end, `Cmd/Ctrl+Delete` (Mac laptop: `Fn+Cmd+Backspace`) deletes the bars of the selection (an ending or a repeat that began or ended there goes on to the bar beside it); clef, key and time signature stay with the music, and the final barline then stands at the new last bar. Outside note input `Cmd/Ctrl+Alt/Option+1`–`4` moves the selected notes to that voice and leaves rests behind; where the target voice already has other music nothing is moved and a sentence says where. |
| Selecting and copying between parts | `Cmd/Ctrl+Shift+Left/Right` extends the selection by bars, with all voices of these bars, `Alt/Option+Up/Down` moves to the staff above or below, also into another part. Music pasted into a part with another transposition keeps its sound: the written pitch changes by the difference. After `Delete` or `Cmd/Ctrl+X` the rest that is left is selected. |
| What is copied | The selection of one or several instruments (`Shift`+click reaches over the staves between), with chord symbols, texts, dynamics, hairpins, octave and pedal lines, lyrics and the marks of its notes. One note alone goes without chord symbol and lyric; tempo, rehearsal marks and jumps stay where they are. Pasting begins at the selected note and goes on in the instruments below. In a guitar score with tablature it fills both staves and keeps strings and frets where it can; music beyond the range of the strings is refused. Where a copy of two staves is pasted on the lower staff of a piano, its lower staff has no place: it is left out and the status bar says so. |
| Hairpins and articulations from the keyboard | `<` writes a crescendo hairpin and `>` a diminuendo hairpin over the selected notes (from one note: to its end). `Shift+S` staccato, `Shift+V` accent, `Shift+N` tenuto, `Shift+O` marcato, as in MuseScore; in note input they act on the note just entered. |
| Status line and Inspector | The status line beside the transport names the selection as a musician would: `Bar 3, beat 2.5 · F♯5 · Eighth note · Flute · Voice 1`. The Inspector (`F8`) shows pitch, value, position and voice of the selected note or rest, with controls for the stem direction and for visibility. The mode buttons of the notation tools are labelled `Standard`/`Replace` (entry mode), `Chord`, `Keys` (computer keyboard as piano), `Pitch first` (choose pitches, then a value) and `Lead sheet`. |
| Mouse entry | In note input a click on a rest writes a note of the armed value. A click right on a notehead gives the note, or the whole chord, the armed value; the pitch stays and rests fill the time that becomes free. A click above or below a note of the same value adds a chord tone; with another value it replaces that note. A click never pushes the following music later. `Shift`+click replaces what stands there, `Alt/Option`+click always adds a chord tone, `Cmd/Ctrl+Shift`+click inserts and moves the rest of the bar later. With the entry mode set to Replace every click replaces. |
| Caret and note-input bar | While note input is on, a vertical caret in the colour of the input voice (voice 1 blue, 2 green, 3 orange, 4 purple) marks where the next note will land, for keyboard, mouse and MIDI entry; the view scrolls to keep it visible. A note typed or played appears at once at the caret's place, drawn by the editor; the engraved note replaces it when the score has been drawn again, which in a long score takes noticeably longer. If the bar is spaced anew, the note moves sideways a little at that moment; its line or space does not change. A bar at the right end of the row under the toolbar shows what is armed: note value, dot, accidental, voice, entry mode (`Standard` or `Replace`) and the tuplet the cursor stands in. Every field can be clicked. |
| Rests | `0` enters a rest with the active duration (in note input also `R` before the first note). Outside note input, `0` starts note input at the selected note and writes the rest over it; nothing is pushed later. |
| Longer values over existing notes | A value longer than the note at the cursor overwrites the music that follows in the bar. A note that is cut leaves a rest; a tuplet that is reached is removed as a whole. Notes that are pasted do the same. |
| Repeat last input | In note input, `R` repeats the last entered note. |
| Context menu and rectangle | A right click (or `Shift+F10`) opens the commands for the selection at the pointer; on a note of a larger selection it is about all of it. `Shift` and a drag over the paper select the notes in a rectangle. |
| Repeat selection | Outside note input, `R` repeats the selection directly after itself, over the music that follows, and selects the copy (MuseScore's Repeat selection). |
| Voices | Toolbar or `Cmd/Ctrl+Alt/Option+1...4`. |
| Deleting a range | `Delete` and `Cmd/Ctrl+X` on a range or on whole bars take the chord symbols, dynamics and texts of the staff there along, and lines that begin and end in it. Tempo, rehearsal marks and jumps stay. A single note leaves its dynamic and its chord symbol. |
| Height of a rest | `ArrowUp` and `ArrowDown` move a selected rest by one space of the staff, for example where two voices share it. The Inspector has the same as buttons under **Height**, and **Auto** gives the place back to the page. The height is kept in the file. A rest taken off the paper (**Visible** off) stays pale on the screen, also while it is selected, and is not printed. |
| Rests in a row | Rests that follow each other before a note are written as one value when that is the usual spelling: two typed quarter rests at the start of a bar become a half rest. To split one, select it and choose the shorter value. |
| Duplicate | `Cmd/Ctrl+D` repeats the selection right behind itself, over the music that follows, as `R` does. |
| Closing a gap | `Shift+Delete` takes the selection out and moves what follows up. It does not work inside a tuplet, only on a whole one. |
| The first bar | A bar put before the first one, or the bar after a deleted first one, begins in the tempo the score began with. |
| An empty voice | `Delete` on the rests of voice 2, 3 or 4 takes this voice out of the bar when it holds no notes there. |
| Standard or Replace | `I` or the button in the toolbar switches the entry mode; `Cmd/Ctrl+I` chooses Standard, `Cmd/Ctrl+Shift+I` Replace. Paste always overwrites the music after the paste position, as in MuseScore; it never pushes notes into the next bar. |
| Values across the barline | A value that is longer than the rest of the bar is split at the barline and tied into the next bar in one step, by key, MIDI, touch and mouse; the preview at the pointer shows the tied notes. At the end of the score a bar is added for the rest of the value. |
| Tuplets during note input | Choose the total length (for example a quarter), press `Cmd/Ctrl+3` for a triplet (`2`–`9` for other tuplets). The cursor moves into the new group, the entry value becomes its unit (triplet eighths), and typed pitches fill the units in place. Another value counts in the time of the tuplet: `5` and `4` make a triplet of a quarter and an eighth, and a value longer than the rest of the tuplet goes on after it, tied. Outside note input, `Cmd/Ctrl+2`–`9` divides the selected note or rest. A tuplet stays inside its bar: an insert or a new time signature that would put one across a barline is refused with a message. |
| Chords | `Shift+A...G` adds a chord tone above the highest tone of the note you just entered, as in MuseScore; the cursor stays on the next position. Chord input mode keeps the cursor on the chord instead. |
| Octave of a typed letter | A letter goes nearest to the previous note of the voice you are entering in, or to the clef's middle line when that voice has no earlier note. Other voices do not set the octave. |
| Marking while entering | Articulation keys, `/` (grace), `J` (respell), `X` and `Shift+X` act on the note you just entered, as in MuseScore; the next letter still goes to the next position. `Shift+Left`/`Shift+Right` start a range at that note. |
| Voices while entering | Changing the voice keeps the input position: the next note or rest starts at the cursor in the new voice, also in a bar where that voice does not exist yet. |
| Rests that start a bar | A rest typed at the start of a bar stays that value, also when no notes follow it yet (`C D E F`, `0`, `G` puts G on beat 2 of the next bar). Bars further on stay plain whole-bar rests. |
| Past the end of the score | The next note or rest after the last position appends a bar and goes there, in one Undo step, so the last note is never replaced. `T` at the last position does the same: it appends a bar and ties into it. |
| Values across beats | A note or rest keeps the value you type wherever it begins, as in MuseScore: a quarter after an eighth is one quarter, a quarter rest one quarter rest. Only the barline or the end of a tuplet divides it; a note is tied there. `Delete` leaves a rest of the same value. The rests that fill up the bar are written along the beats. |
| Tied notes and chords | In Note Input, choose the second duration and press `T`; nex-note creates the next same-pitch note or complete chord, ties every tone, and advances once. Outside Note Input, `T` toggles ties on the selection. A new pitch goes to all notes tied to the selected one. |
| Accidentals | Flat, natural, sharp, double-flat, and double-sharp are one-shot tools for the next successful pitched entry; normal measure carry applies afterward. |
| Enharmonic spelling | `J` cycles selected notes through the usual spellings (sharp, flat, natural, on naturals the double signs too) without changing playback pitch. |
| Cursor insert | `Cmd/Ctrl+Shift+A...G` inserts a note at the cursor; the music behind it moves on, chord symbols and marks with it. `Shift+Delete` takes a note out and closes the gap in the same way. |
| Octaves | `Shift+ArrowUp/Down` or `Cmd/Ctrl+ArrowUp/Down`. |
| Between the staves of a piano | `Cmd/Ctrl+Shift+ArrowUp/Down` puts the selected notes on the other staff. They stay in their voice and under their beam, which then goes across both staves. Arrow keys, copies, changes of pitch, lyrics and `Delete` treat the line as one voice. In the Command Center: **Move to the staff below**. A tied note goes only after its tie is taken off. |
| Tuplets: bracket and number | Select a note of the tuplet. In the inspector under **Tuplet** choose the bracket (automatic, shown, hidden) and the number (3, 3:2, none). |
| Colour | Select notes and choose a colour in the inspector (**Colour**). It is printed and saved in the file; black takes it away. |
| Step keyboard | `P` toggles a compact QWERTY step keyboard and enables Note Input if needed. |
| Microphone Instrument Record | Click `MIC REC`, grant microphone access, choose the note value with `1` to `9`, then play one pitch or a chord. Stable detected pitches are committed at the rhythmic cursor. |
| Live MIDI | Click `MIDI` in Entry Modes to use a connected MIDI controller instead of the microphone. |

Keyboard layouts: shortcuts work on US, UK and German/Austrian (QWERTZ) keyboards. Letter, accidental and slash keys follow the printed key: on QWERTZ, `+` (next to `Ü`) is sharp, `-` is flat, `Shift+0` (`=`) is natural, `Shift+7` (`/`) adds a grace note, and `Cmd/Ctrl+Z`/`Cmd/Ctrl+Y` are Undo/Redo by the printed letters. `Shift+.`, `Shift+6` and `Shift+-` (accent, marcato, tenuto) name the physical key, even though QWERTZ prints `:`, `&` and `_` there. Holding a key enters or toggles only once; only arrow, Page and Home/End keys repeat. In Safari and the iPad app, `Option+Shift+0` (double sharp) on a QWERTZ Mac keyboard cannot be recognized; use the toolbar accidental instead.

During mouse entry, the ghost note shows where the next note will be placed. `Shift` prefers insert placement; `Alt/Option` prefers chord placement.
While the step keyboard is active, `Z S X D C V G B H N J M` enter `C4` through `B4`, and `Q 2 W 3 E R 5 T 6 Y 7 U` enter `C5` through `B5` (named by their US positions: the piano keeps its shape on every layout, so on QWERTZ the bottom-left key, printed `Y`, is `C4`), all through the same semantic note-insert path as normal pitch entry. Press `P` again or `Escape` to leave that mode.

Microphone Instrument Record uses the selected duration, voice, and rhythmic cursor. Starting it switches note input on; stopping it leaves note input again when the recording was what switched it on. Starting it disables duration-first, QWERTY step-keyboard, and guitar-fret modes so that `1` to `9` always select the duration. `Single notes` is the default and advances automatically after every accepted pitch. `Build chord` collects individually played tones at the same onset; press Right Arrow when the chord is complete to move to the next rhythmic position. Press `Alt/Option+C` while recording to switch between both recognition modes. Both modes use period-based fundamental detection so instrument overtones do not become extra notes. Choose `Guitar · written +8va` to write every sounding guitar pitch one octave higher, following standard guitar notation. While recording, the toolbar reports `No input signal`, `Input too low`, `Signal good`, or `Input too high` together with the live dB level, then shows the written pitch (and the sounding pitch in Guitar mode). If more than one audio input is available, use the microphone selector beside `MIC REC` to choose the intended device. Held tones are written only once; a stable different pitch can be accepted immediately without a silent gap, while silence rearms the same pitch.

Guitar amp over USB: an amp connected over USB, such as a Positive Grid Spark MINI or REACTOR 50, shows up as an ordinary audio input. While `MIC REC` is running, set the input profile beside it to `Guitar amp · USB`. The profile turns automatic gain off for the line signal, selects `Guitar · written +8va`, and listens down to B1 for drop tunings and seven-string guitars. If exactly one input has "Spark" in its name, it is chosen automatically and the toolbar shows `Amp found`; otherwise choose the amp once in the input list. That choice and the profile are remembered. In this profile every pick writes a note, so the same note picked again is written again without a pause; a hammer-on, pull-off or slide to a different note is written too, and a held note is written once. Tones an octave, a twelfth or a fifth away from the sounding note count as its overtones until the next pick, so a legato step of exactly a fifth or an octave must be picked. A soft re-pick that does not at least double the level, which is most likely with heavily compressed or distorted presets, and notes that fade in without an attack (volume swells) are not written. The level hints judge the loudest note of the last one and a half seconds: `Input too low` means the notes stay below −60 dBFS, `Input too high` means the USB signal reaches full scale. `Concert pitch` stays available in the transposition selector, and `Guitar · written +8va` also works with the microphone profile.

Chords through the amp: with the `Guitar amp · USB` profile the recognition selector offers `Strummed chord` beside `Single notes` and `Build chord`; `Alt/Option+C` steps through all three. In this mode a strummed chord of up to six notes is written at once and the cursor moves on. Single notes are still written one by one. Detection waits about a quarter of a second after the strum for the ringing chord, so a note appears later here than in `Single notes`. The bass note and every note that is not an overtone of a lower string are read reliably. A doubling at the octave or twelfth cannot be told from a loud overtone with certainty: it can be left out, and in a full chord an overtone can appear as an extra chord note in a higher octave. A clean, undistorted sound reads best; distortion creates combination tones that can appear as notes. Very short chords under about a fifth of a second and very fast strumming are not read as chords. Chord detection has been checked with synthetic signals only, not on a real amp.

The separate MIDI button reports connected device names or waits for a controller. A keyboard that was plugged in later is found within a few seconds; **Search for devices again** in the panel **MIDI keyboard** looks at once. MIDI pitches arriving within 35 ms form one chord. For both sources, chromatic pitches prefer flats in flat key signatures and sharps otherwise. System-exclusive messages, sustain-pedal interpretation, and continuous real-time rhythm transcription are not yet supported.

### Drums

Choose the instrument **Drum Set**. On its staff every place is a drum, with the notehead that belongs to it. While the cursor or the selection is on the staff, pads for 18 drums stand under the score; on a touch screen they take the place of the piano.

| Feature | Description |
| --- | --- |
| Letters | `F` bass drum, `C` snare, `G` closed hi-hat, `A` crash, `B` `D` `E` low, middle and high tom, as in MuseScore. With `Shift` the drum joins the one just entered. |
| Pads | A click writes the drum at the cursor, `Shift`+click adds it to the same beat. Outside note input a pad changes the drum of the selected notes. |
| Mouse | The preview names the drum of the place under the pointer; the click writes it. |
| Arrow keys | `ArrowUp/Down` go to the next drum of the set. |
| Hands and feet | Notes in voice 1 have their stems up, those in voice 2 down. |
| MIDI | A key, or a pad of an electronic set, writes the drum with that General MIDI number. |

Files whose percussion part names its instruments open with those drums. Notes with an ordinary pitch under a percussion clef, as some programs write them, stay as they are and are not entered this way.

While note input is on, the panel **Note Input** stands at the top of the inspector: voice, pitch (the arrows change it by a semitone), value, articulation and trill of the note at the cursor. The line **MIDI** shows whether a keyboard is connected and opens its settings and the recording. **Keyboard** at the foot of the window (also in the `View` menu) shows piano keys below the score. The keys of the selected notes are coloured; a click writes the note, and outside note input it is only heard.

## Guitar TAB Input

The guitar view lives in the note input toolbar. Enable `Note Input` or press `N`, select a note or cursor position, then click `TAB`.

| Feature | Description |
| --- | --- |
| Tuning | The strings of the score count: a bass or ukulele with tablature is entered with its own. For six strings Standard, Drop D, DADGAD, and Open G are available directly; the choice is written into the score, the notes keep their pitch and move to new frets. |
| Strings | String buttons or `Alt/Option+1...6` choose the active string. |
| Frets | Fret buttons or number keys set the fret; two digits are accepted as a two-digit fret. |
| Mini TAB | Shows the active note's stored string/fret data as a compact TAB grid. |
| Techniques | Hammer-on, pull-off, slide, bend, vibrato, palm mute, let ring, dead note, harmonic, and pick direction can be toggled. All but the harmonic and the pick direction are heard in the playback and in the exported audio file, not through a MIDI output. Hammer-on, pull-off and slide go to the next note on the same string. |

String, fret, tuning, and guitar techniques are stored as semantic note data. MusicXML import and export preserve them through technical notation so GuitarPro and MuseScore workflows are not reduced to pitch-only data.

Fingering: `Alt/Option+Shift+F` types a finger (`3`, `p`, or `1,3,5` for a chord) and `Space` goes to the next note. Staff text that begins with `Capo 2` raises the sound of the instrument by that many semitones. The Command Center sets the size of a bend, from a half step to two steps.

## Pitch, Accidentals, and Duration

Select a note and use `A` to `G`, the active-note buttons, arrow-key transposition, or the Edit Palette. Plain `ArrowUp/Down` always changes pitch chromatically by exactly one semitone per press throughout Note Input. This applies to active existing notes, individual chord tones immediately after building a chord, explicit multi-note selections, and the duration-first prepared-pitch cursor when no existing note is active. With Input Audition enabled, every such pitch edit plays the resulting pitch. Multiple selected pitches move together and remain selected for repeated presses. Selecting a note before entering or re-entering Note Input makes that selection the active note; clicking a different note while Note Input is active moves the active state to that note. `R` outside Note Input repeats the selection directly after itself, over the music that follows, and selects the copy, as MuseScore's Repeat selection does; the clipboard is not changed. In Note Input, `R` repeats the last entered note. `Q/W` halve or double duration; `Shift+Q/W` do the dotted-aware versions. A shorter value leaves rests after the note, and the following notes keep their place, as in MuseScore. Accidentals can be selected in the toolbar, with `-` for flat, `=` for natural, `+` for sharp, `Alt/Option+-` for double-flat, and `Alt/Option+=` for double-sharp.

In Note Input, an armed accidental is consumed only after the next successful pitched commit. Its sounding alteration then carries to the same letter and octave on that staff until the barline, including across voices; another octave and the next measure have independent context. The explicit written glyph is stored separately from sounding pitch and survives MusicXML, Copy/Paste, paired notation/TAB edits, and Undo/Redo.

Press `J` repeatedly to cycle a note, chord, or range through conventional enharmonic spellings. MIDI pitch, event identity, selection, ties, and same-pitch TAB fingering remain unchanged, and a selection-wide cycle is one undo step. While the QWERTY step keyboard is active, `J` intentionally remains its A-sharp piano key. For an explicitly written accidental, use Edit Palette → Accidentals or the Inspector to mark it cautionary and choose no enclosure, round parentheses, or square brackets. These presentation edits do not change pitch and survive MusicXML, Copy/Paste, paired notation/TAB, and Undo/Redo. Automatic courtesy detection and view-specific concert/transposed-pitch `Cmd/Ctrl+J` remain open.

## Articulations, Dynamics, Ties, and Slurs

| Area | Features |
| --- | --- |
| Articulations | Staccato, staccatissimo, accent, marcato, tenuto, fermata. |
| Ornaments | Trill, trill with a line over the selected notes, short trill, mordent, turn and inverted turn, tremolo strokes for eighths to thirty-seconds, and arpeggio (plain, upwards, downwards). Choose them in the Ornaments palette or by name in the Command Center. The same mark again takes it away; one ornament replaces another. Ornaments, arpeggios and glissandos are heard in the playback, with or without MuseScore. |
| Dynamics | From the palette `pp`, `p`, `mp`, `mf`, `f`, `ff`, `fff`, `sfz`; typed also `pppp`, `ppp`, `ffff`, `sf`, `sffz`, `fz`, `fp`, `sfp`, `rf`, `rfz` and `n`. From the keyboard, `Alt/Option+.` makes the dynamic of the note just entered (or of the selection) one level louder and `Alt/Option+,` one level softer; a note without a dynamic starts from `mf`. `Cmd/Ctrl+D` stays Duplicate (MuseScore uses it to add a dynamic). |
| Tie | In normal mode, links selected pitches to the next matching onset. In Note Input, creates the next note or chord and its ties atomically. Shortcut: `T`. |
| Slur | Spans the selection or the next note. Shortcut: `S`. In a range with several voices every voice gets its own slur. In Note Input, `S` after an entry opens a slur that each following note extends; `S` again ends it. |
| Ends of lines | Select a hairpin, a slur, an octave, pedal or text line. Its ends show handles: drag one to another note, or press `Shift+Left/Right` for the end. `Delete` takes the whole line away and leaves the notes. A new octave or pedal line on the same beat replaces the old one. |
| Lines with words | `Alt/Option+Shift+O` with `rit.`, `cresc.` or any text and `--` draws the words with a dashed line over the selection. A tempo word changes the playback until the line ends; such a line, and a tempo word without a number, count for all instruments and stand in every part. |
| Breath and technique | Breath mark, caesura, scoop, plop, doit, fall, glissando, bow strokes, snap pizzicato, stopped and open string: in the palette or by name in the Command Center. The same group of the palette sets a pedal line and the octave lines `8va`, `8vb` and `15ma` over the selected notes. |
| Double dot, swing | By name in the Command Center. Swing changes the playback and the MIDI file, not the notation. **Straight** takes it away again. |
| Cue notes | **Cue notes** in the Command Center makes the selected notes small. They are not played, and they stand in the full score as well as in the part: both show the same music. A note written over a cue note is an ordinary note. The rests between cue notes are small as well. |
| Grace note | `/` inserts a separate zero-time grace note before the selected anchor without changing the main note's duration; outside note input the new note is selected, so that the next arrow key or letter sets its pitch; several short grace notes before one note share a beam, and `Left`/`Right` reach them in the order in which they sound; `/` on a grace note adds another one before the same main note; barline starts and paired notation/TAB are supported. |
| Tuplets | Select exactly one note, chord, or rest, then divide its duration with toolbar ratios 2:3 through 9:8 or `Cmd/Ctrl+2...9`; the remaining units are editable rests. |

Some notation marks may be visual-only depending on playback support.
The Inspector puts staff text, expression text, dynamics, articulations, fermatas, ties and slurs above or below the staff. Hairpins and octave lines keep the side they have in the file; their ends can be moved (see **Ends of lines**).

A dynamic for a selected range is set once in each staff, at its first note, whether it is typed, clicked in the palette or set with a key; a hairpin is drawn once in each staff. An articulation goes on every selected note and leaves out the rests; only the fermata goes on rests too.

An octave line keeps the sound. Under `8va` the notes are written an octave lower than they sound, so they move down on the staff when the line is set, and back up when it is deleted. `8vb` and the lines over two octaves (`15ma`, `15mb`) work the same way.

## Barlines, Repeats, and Slashes

The Edit Palette can set regular, double, final, start repeat, and end repeat barlines at the selected measure. An ending named for more than one time, such as `1.2.` before `3.`, is played that often. A repeat without endings is played as often as a text in its last bar says, such as `x4` or `4x`, and twice without one. The Inspector and the Command Center add start/end repeats and first/second endings over the selected bars, and take them away again. Segno, coda, To Coda, Fine, D.C. and D.S. are typed with `Alt/Option+Shift+R`; playback follows them, takes no repeat again after a jump and plays only the last ending; `al Fine` passes the coda sign by, `al Coda` passes Fine by. The words `rit.`, `rall.` and `accel.` slow down or speed up until the next tempo mark, `a tempo` or `Tempo I`. The Note Input toolbar can insert a rhythmic slash or fill the current measure with slashes (`Cmd/Ctrl+/`).

## Transposing, Hiding, Bars

**Edit > Transpose…** moves notes to a key, by an interval or within the key. Without a selection it takes the whole score with its key signatures and chord symbols, otherwise only the selected notes. The dialog names the key as it sounds, also when the first part is a transposing one. The letters follow the interval: a major third above E is G sharp, never A flat.

`V` takes notes or rests off the paper. They stay grey in the editor, are missing in print and PDF, and still sound. `V` again shows them.

A bar that repeats what came before: select it, then **Repeat the bar before (%)**, or the two or four bars before, in the Command Center; or type `%1`, `%2` or `%4` in the field for repeats (`Alt/Option+Shift+R`). What the bar held is removed. The same command once more, or `Delete`, takes the sign away, and writing a note into the bar does too. The sign is played.

`Cmd/Ctrl+/` fills the selected bars with slashes. They are silent: only the chord symbols are heard.

**Edit > Insert bars…** adds several bars before or after the selection or at the end. **Split the bar before the selection** in the Command Center makes two short bars, for example for a repeat inside a bar; **Join the bar with the next one** makes one of them again, as long as the time signature allows. **Appoggiatura** writes a grace note without a slash; `/` writes one with it.

## Keys and Transposing Instruments

A key signature is chosen as it sounds. Transposing parts get the key they read: with concert C major a clarinet in B flat shows two sharps, a horn in F one. **Concert pitch** in the status bar (only shown when an instrument transposes) writes all parts as they sound, for reading and entering; the same button brings the players' notation back. Printed parts and part files always stay as the players read them.

Guitar and tenor are written under a treble clef with an 8 below, so they sound an octave below a plain treble clef. Double bass and electric bass sound an octave below their notes.

**Spread onto staves** in the Command Center gives every voice, or every note of the chords, a staff of its own from the selected one down. **Join staves as voices** and **Join staves as chords** bring selected bars of several staves onto the first of them. **Exchange voices 1 and 2** (and every other pair) swaps two voices in the selected bars.

A click between the notes of a bar, or on a staff line, selects the bar. A note dragged up or down goes to the line it is pulled to, with the sharp or flat that holds there.

**Edit > Select up to…**, also in the menu of the right mouse button and beside a selected note on the iPad, selects a range without a key: click the last note or bar afterwards. `Escape` leaves it.

**Edit > Select more…**, also in the menu of the right mouse button, finds notes like the selected one: pitch, note name, note value, beat, voice and staff can be combined. When several notes are selected, the dialog searches within them first, so that of a row of chords only the top notes stay selected.

A clef typed with `Alt/Option+Shift+C` on a note inside a bar begins at that note. The field takes `treble`, `bass`, `alto`, `tenor`, `soprano`, `mezzo`, `baritone` and the short forms `G2`, `F4`, `C3`, each with `8va`, `8vb`, `15ma` or `15mb` after it, such as `treble 8vb`. The palette **Clefs** has the nine that MuseScore shows. Drum staves and tablatures keep their own sign.

Notes an instrument cannot play are red on the screen, those that only a good player reaches are olive, with the ranges and colours of MuseScore. The status bar says `too low` or `too high` beside the pitch of the selected note. Print and PDF stay black. The app judges only parts whose name is that of an instrument in its list; the open strings of a tablature count as in range. **Color notes out of range** in the settings under **Note input** switches the colours off.

## Beams

A score with several instruments has parts. The list beside the view mode (`Score or part`) shows one of them alone: its own music, tempo and rehearsal marks of the score, long rests collected into one, its name at the head. It is the score itself, so a note corrected here is corrected there and the other way round. Page setup, system and page breaks made in a part belong to that part. In note input the collected rests open up. `File > Print all parts` prints every part one after another (in the desktop app, into one PDF).

`File > Page Setup…` sets paper size, orientation, margins, staff size and bar numbers: at the start of each system, over every bar, or none. The page is part of the score and is written into MusicXML; a file from another program opens with its own page. Page view shows the same pages as the print view and the PDF. Systems move closer together before a new page begins; where there is room, they stand further apart. From the second page on, the page number stands at the foot, on the outer side.

The instruments of an open score are changed with `Edit > Instruments…` (also in the Command Center): add, remove, reorder, replace and rename them, and set brackets by hand or by family. On the left, arrow keys choose, `Shift` extends, `Alt` with an arrow key moves and `Delete` removes. `Enter` replaces the chosen one, a name typed on the list looks for one to add after it, or after its bracket when that holds another family (`Enter` takes the first found; names such as `contrabass`, `french horn` and `cor anglais` are known too), and `Cmd/Ctrl+Enter` applies. A replaced part keeps its sound and is written for the new instrument. Everything is one step for Undo.

Eighths and shorter notes are beamed in the groups MuseScore uses for the meter, for example 3+2 in 5/8. A file that brings its own beams keeps them; one without any gets these groups when it opens. An edit regroups only the beats whose rhythm it changes, so changing a pitch never touches a beam. The Beams palette and the Command Center change them by hand: join the note to the one before it (or all selected notes to each other), break the beam before a note, take a note off its beam, or go back to the groups of the meter.

## Chord Symbols, Lyrics, and Text

Chord diagrams of an opened MusicXML file stand below the name of their chord, on screen, in print and in the PDF, and stay in the file. Renaming or transposing a chord removes its diagram, which belonged to the old chord. In tablature a small circle stands above a natural harmonic.

Dynamics, chord symbols, slash fills and staff or expression text apply to the instrument and staff of the selected note. Text added without a selection stays score-wide.

With a note selected, `Cmd/Ctrl+K` opens an inline harmony cursor directly at the score position. Existing chord symbols load for quick overwrite, `Enter` applies, and `Escape` cancels. Without a note selection, `Cmd/Ctrl+K` still opens the Command Center. The Inspector adds rehearsal marks, staff text, expressions, dynamics, and lyric lines. Staff text and expression text can be placed above or below the staff, selected-note dynamics now preload both the current semantic value and placement when available, an existing selected articulation or fermata can be placed above or below, an existing selected tie start can be placed above or below, and an existing slur selected as a semantic span can be flipped above or below without leaving the command path. Pressing `Enter` in rehearsal, staff-text, lyric, or dynamic fields still applies the edit directly through the command path.

## Inspector

The Inspector is the structured editor for score-wide and measure-level commands:

| Section | Features |
| --- | --- |
| Selection | Range transposition, clear articulations, toggle staccato/accent, add `mf`, toggle slur, and above/below placement for an existing selected articulation, fermata, tie start, or slur span. |
| Score Setup | Title, subtitle, composer, arranger, author of the words. |
| Key | C, G, D, A, F, and Bb major presets. |
| Repeats & Endings | Start repeat, end repeat, first ending, second ending. |
| Time & Clef | 4/4, 3/4, 6/8, 2/2; treble, bass, alto clefs. |
| Measure | Insert/delete measure, system break, page break, staff spacing. |
| Text & Rehearsal | Rehearsal marks, staff text vs expression text, and above/below placement for text and dynamics. |
| Lyrics | Attach lyrics to selected notes. |
| Parts & Instruments | Part name, abbreviation, instrument name, transposition, part extraction, layout presets. |

Click an empty place in a bar to select its notes on that staff; `Shift`+click extends to another bar, `Cmd/Ctrl`+click adds one.

To change a measure's meter, select a note or rest in that measure, open **Inspector → Time & Clef**, then choose the target meter. Existing music is rebared into the new meter instead of being discarded; shortening the meter can therefore add a following measure. The change reaches to the next time signature; the music after it stays in its bars, and the last bar before it is filled with rests. Keys, repeats, endings and jumps go with their music or to the nearest barline. The signs C and ¢ are in the palette under time signatures, or typed as `c` and `c|` (`Alt/Option+Shift+M`).

Select a note or rest and press `Delete` or `Backspace` to replace it with a rest of the same duration. In Note Input, entering a note at a selected rest replaces or splits that rest according to the selected duration; two eighth notes entered at a quarter-rest position fill that quarter.

Part extraction opens an individual part as its own working score.

## Edit Palette

The left palette can be expanded, collapsed, or used as an icon rail. It contains selection tools, transposition by octave/semitone/whole step/perfect fifth, articulations, dynamics, ties/slurs, and barlines. Tools are disabled until a compatible note or range is selected.

The Command Center also indexes common palette edits such as transposition, ties/slurs, staccato/accent/tenuto, dynamics, final/repeat barlines, and note-input voice switching, with the same disabled-state reasons as the palette. For chord workflows, `Cmd/Ctrl+K` opens inline harmony entry when a note is selected; without a note selection, the same shortcut still opens the Command Center.
Selection and tie/slur palette actions now expose the same shortcut hints on hover as their keyboard commands.

## Playback

The mode **Playback** shows the mixer beside the score: mute, solo and volume in dB for every part, the instrument it sounds like, a level meter that shows what the part sounds like at that moment, and the master volume. The repeat button in the toolbar plays the selected bars again and again, or the whole score if nothing is selected.

At the top of the mixer you choose the **Playing**. **Interpreted** plays like a musician: phrases with a goal, strong and light beats, small differences in timing, and vibrato on long notes of guitar, bass, trumpet and trombone. The tempo stays the same and the score does not change. **As written** plays every note exactly as it stands. The choice applies to all scores on this device and to the audio export, and is also in the settings under **Playback**.

**MIDI output** at the end of the mixer lets a DAW or a synthesizer play the parts. After **Connect MIDI output** each part has a choice of where it plays, a MIDI channel and an Expression Map. The map decides by the signs in the score which articulation of a sample library plays. Under **Expression maps…** you import maps from Cubase, change the built-in one for Spitfire Audio (UACC) or write your own, with an offset in milliseconds for articulations that speak late. Setup and limits: [midi-output.md](./midi-output.md). The iPad app and Safari cannot send MIDI.

Playback includes play/pause (`Space`), stop, tempo slider, metronome, progress-bar seeking, and a score cursor. The slider starts at the tempo of the score (120 if it names none). A tempo you set there applies to playback of the open score only and changes no mark on the page. If playback is stopped and a note is selected, Play starts from that note. Playback starts at once, also right after an edit; only the sounds of an instrument used for the first time take a moment, and the Play button shows it. Where MuseScore is installed, its rendering of the score takes over at the next start. Chord symbols are played, with the bass low and the chord above middle C. The clock and the tempo shown follow the tempo marks of the score; the slider makes all of them faster or slower in the same proportion.

Sound: every part has its own place in the stereo picture and a share of a common room reverb. Loudness follows the written dynamics; accent, staccato, marcato and sforzato are played, and so is the sustain pedal. Long notes of strings, winds and organ hold for their written length. Percussion staves sound with a built-in drum kit (General MIDI notes 35 to 81), and the metronome click is a woodblock. A clicked note sounds at once, at sounding pitch in transposing parts. There are 22 instrument sounds; an instrument without a sound of its own gets the closest relative. The electric guitar plays recordings of a real Gretsch in three strengths; a clicked note still has the simpler sound.

## AI Assistant

The AI tab opens the chat panel for natural-language score work. You can describe edits directly or use slash workflows such as `/arrange`, `/analyze`, `/practice`, `/layout`, `/repair`, and MIDI/import cleanup prompts. When a note, range, measure, or part is selected, the assistant receives that context and can scope its proposal to the current music.

Arrangement requests now use the arrangement assistant. Provider-backed plans are checked by the critic, then materialized as written-out voices plus chord symbols when the score context supports it. The result is shown as a preview with prepared operations such as clearing the target voice range, inserting realized notes, and adding chords; paired guitar TAB staves are mirrored when playable.

Once a score is open, arranger quick actions appear above the input: **Four-part setting**, **Jazz voicing**, **Figured bass**, **Reharmonize**, **Piano accompaniment**, **Chord symbols** and **Range check**. A click sends the request (for the selection when there is one); `Alt/Option`+click puts the text into the input so you can edit it first. Requests such as "second voice", "counter-melody" or "SATB" reach the arrangement assistant without `/arrange`. Limit: the assistant writes into existing parts and staves; it does not create new parts or staves yet.

Score-changing arrangement, layout, and other risky batches stay preview-gated. The score is not changed when the preview appears. Click **Apply** or type `apply` to write it into the score; click **Cancel** or type `cancel` to discard it. The preview lists affected measures, risks, validator findings, and the prepared command summary. Local chat commands include `undo`, `redo`, `apply`, `confirm`, `yes`, `cancel`, `no`, and their German equivalents.

Provider setup is in **Settings → AI assistant**. Claude and Gemini need their API keys there; Ollama uses your local Ollama server and can use discovered models or a custom `model:tag`. The provider and model are named in assistant responses.

With an Ollama key, requests go to ollama.com; without one, to the Ollama on this computer. If ollama.com rejects the key, the assistant says so. A plain order to transpose the whole score, such as "Transpose in Bb" or "transpose up a whole step", needs no provider at all: notes, chord symbols, key signatures and frets follow, and one undo takes it back. The same holds for deleting chord symbols, dynamics or lyrics: "delete all chords", "remove the dynamics in bars 5 to 8". It also writes chords you name ("Chords: F Dm Gm C7", "G7 in bar 2"), a second voice ("a second voice a third lower") and, over a melody with chord symbols, a piano accompaniment ("write a piano accompaniment"). Questions about the score itself, such as key, tempo, length, the chords of a bar, the range of an instrument or the notes of a bar ("what does the left hand play in bar 1?"), are answered from the score. The small orders of every day need no provider either, several of them in one sentence: tempo, title, composer, dynamics, hairpins, articulations, fermatas, rehearsal marks, repeats, "rit." or "pizz." at a place, bars in and out, a player or a hand up or down an octave ("tempo 92 and a fermata on the last note", "left hand down an octave in bars 1-2"). With notes selected, "staccato" or "slur these" acts on the selection. "Undo that" takes the last step back.

The same area shows AI readiness, also before you open a score. It reports whether local Ollama was detected, whether Claude or Gemini keys are saved, and whether local helper workflows are available. Add keys there, set an Ollama base URL, or adjust default models before starting an assistant task.

When no provider is configured, a provider call fails, or the request matches a deterministic local workflow, nex-note falls back to local helpers. These can analyze the score, suggest practice versions, add chord/expression previews, handle simple arrangements, and run layout cleanup without sending the score to a cloud provider. Local fallbacks still use the same preview/apply/cancel model for score-changing batches.

## Claude Desktop

The Claude app on your computer can work in Nex Note for you, with your Claude account and without an API key: find, open and create scores, write and change notes, look at the finished pages, play and export.

1. Open `nex-note.mcpb` with a double click and install the extension in Claude Desktop.
2. In the desktop app of Nex Note, open **Settings > AI assistant** and switch on **AI agents may work in Nex Note**. It is off at first.
3. Ask Claude, for example: "Open my waltz, make a copy a tone higher for clarinet, check the pages and give me a PDF."

| Claude can | Good to know |
| --- | --- |
| Search the library, open a score, start a new one, work on a copy | It opens only scores of the library, no other files. The open score is saved to the library first. |
| Write down a melody you recorded with AmpBench | Claude sees date, length, tempo and meter of the recordings, not their names or notes, and never the sound itself. |
| Read and change the score | Each change appears at once in the open window, and one **Undo** takes it back. Claude can take back its own last changes too, as long as you have changed nothing since. |
| Look at a page | Claude gets a picture of the page as it is printed and can find crowded or colliding signs. |
| Play, pause, stop, repeat bars, set the playing tempo | Claude hears nothing itself. |
| Go to a bar, select it, change view and zoom, show one part | |
| Export PDF, MusicXML, MIDI, audio, ABC or parts | The file goes to your Downloads folder and never replaces one that is there. |
| Save | The library has every change anyway. Claude overwrites the file you chose with Save As only when you ask for it. |

What Claude reads of a score, the pictures of its pages and the names in your library go to Anthropic as part of your conversation with Claude. macOS may ask once whether Nex Note may use the Downloads folder. **Help > Ask Claude…** (`Cmd/Ctrl+Alt+C`) takes you from the score to a new chat in Claude Desktop. The selected bars are named in the text already; you go on writing and send it yourself.

Nex Note has to be running; if only its window is closed, it opens again as soon as Claude needs it. Switched off, Claude gets nothing more from Nex Note. The browser and iPad versions do not have this switch.

## Other AI Agents

Codex, Gemini CLI, Kimi CLI, Claude Code, opencode and every other program that speaks MCP can do the same in Nex Note as Claude Desktop. A model without such a program works too, whether it runs in Ollama on this computer or at DeepSeek, Kimi, Google or another service with an OpenAI-compatible interface.

1. Switch on **Settings > AI assistant > AI agents may work in Nex Note**.
2. Under **Connect a program** choose yours and copy the text. It says whether it belongs into a settings file or into the terminal. Nothing else has to be installed.

Without such a program choose **Only a model**: the copied line with `ask --model <name> "…"` lets a model in Ollama on this computer do the task. For a service add `--url`, for example `https://api.deepseek.com`, `https://api.moonshot.ai/v1` or `https://generativelanguage.googleapis.com/v1beta/openai`, and put its key into the environment variable `NEX_NOTE_MODEL_KEY`. The model has to be able to call tools. On Windows this section is not there yet.

What an agent reads of a score goes to the provider of its model. Only a model that runs on this computer keeps it here; the cloud models of Ollama do not.

## AI Providers and Benchmarks

nex-note supports Ollama, Claude, Gemini, and Benchmark mode. Ollama models can be selected from the discovered list or added as a custom `model:tag`. Benchmark mode compares provider results, latency, XML validity, and operations. CLI benchmarks are available through `npm run benchmark` and `npm run benchmark:quick`.

## Library and Recent Files

The Library keeps every score you open or create, complete and on this device, until you remove it. There is no limit on the number of scores. You can open scores, mark favorites, filter by title or format, see score statistics, remove individual scores, or clear the library. Removed scores go to the Trash, where you can restore them; only `Delete for good` and `Empty trash` delete, and both ask first. Recent Files provides fast access to recently opened files.

Your work is stored while you edit, about twice a second, and always before a large score is drawn again. The dot beside the name of the score shows the state: green is saved, violet is being saved, red means the last changes could not be stored. In that case, for example because the disk is full, a message stays on screen, and closing the score, opening another one or quitting asks first: save the score as a file, discard the changes, or cancel.

The Mac and Linux app shows the same Library after every restart. Scores that version 0.1.0 stored and no longer showed are added on the first start.

Opening a file whose name is already in the Library never replaces an edited score: other music under the same name gets an entry of its own.

`File > Project folder…` chooses a folder that receives an additional `.nxn` copy of every score you edit, in a subfolder `nex-note-projects`. The same dialog changes the folder or stops using it. The Library does not depend on that folder. Browsers may ask you to allow access again after a restart; Safari, Firefox and the iPad app cannot write into a folder.

## The Same Scores on Every Device

The iPad app and the apps for Mac, Windows and Linux can keep their libraries alike through a folder they share. The browser version cannot.

1. On the first device, choose **Same scores on every device …** in the library or on the start screen, and pick a folder, for example a new one in iCloud Drive.
2. Do the same on every other device and pick **the same folder**.

From then on Nex Note synchronizes by itself: when the app opens, shortly after every change, and every ten seconds. How soon a change arrives depends on the provider of the folder. An open score is updated too, but not while you write or listen.

- If you change a score on two devices at once, **both versions** stay. The older one gets the name of its device, such as `Waltz (iPad)`.
- Trash and favorites count everywhere. Only what you delete for good yourself is deleted elsewhere.
- The scores are in the folder `Nex Note Sync`, and so also with the provider of that folder. **Stop** leaves everything where it is.

## Export and Save

| Feature | Result |
| --- | --- |
| Save (`Cmd/Ctrl+S`) | Stores the current score in the local library. In the Mac and Linux app it also writes the file chosen with Save As. |
| Save As (`Cmd/Ctrl+Shift+S`) | Mac and Linux app: asks for a name, a folder and a format (`.musicxml`, `.mxl`, `.nxn`) and writes the file. Browser and iPad: stores a copy under a new name in the Library. |
| Save project `.nxn` | Downloads an editable nex-note project. |
| Export → Save as PDF | Desktop app: writes a PDF file. In the browser and on the iPad the print dialog saves the PDF (**Print or save as PDF**). |
| Export → MusicXML | Downloads `.mxl`. With a part on the page the menu has two entries: the part alone, as a file of its own, and the full score. |
| Export → MIDI | Saves the sound of the score as `.mid`, repeats played out, using MuseScore CLI or the app's own rendering. With a part on the page, the part alone is offered too. |
| Export → Audio | Writes the score as it is played as `.wav`: the same instruments, volume, mute and solo as in the mixer, at the written tempo. 40 minutes at most. |
| Export → ABC notation | Downloads `.abc` with every instrument and voice, chord symbols and lyrics. Tablature is left out. |
| Open ABC text | Turns a tune written as text, for example by a chat, into a score. On the start screen pasting it is enough. The words around the tune are left out, and bars that do not fit the time signature are named. |
| Write down a recording | Only in the Command Center, not in the menu. Turns a recorded melody into a score for guitar. On the Mac it lists the recordings of AmpBench that were played to its metronome; any WAV file works too when you give tempo, beats in a bar and the time of the first beat. For one note at a time, not for chords. **With tablature** adds string and fret: as played when a camera beside AmpBench saw the hand, otherwise as a playable guess. Bars with notes that were hard to hear are named. |
| Export → Practice pack | Creates a JSON practice pack. |
| Print view / Print score | Opens page preview or browser print. The preview shows the pages as they are printed. `Cmd/Ctrl+P` prints them; `Escape` or **Back to edit view** leaves the preview. |

Continuous view fills the window, so its lines break at other bars than those of the page. Page view and the mode Layout show the lines of the print.

MXL is the main round-trip format for MuseScore, Finale, Dorico, and Sibelius. Developer and release checks can also run `npm run smoke:musescore-roundtrip`; that harness checks MusicXML, app-style MXL, and MSCZ through MuseScore CLI and writes diagnostics under `.nex/musescore-roundtrip-smoke-*`.

## Layout and View

**Stage view** in the `View` menu or the Command Center shows only the score on the whole screen, at a size of its own and with the part that is on the page. Arrow and page keys, a foot pedal or a click turn by whole systems (left third: back), Space plays, `+` and `-` change the size, `Escape` leaves. Nothing can be changed there, and the screen stays on.

The mode **Layout** shows the pages at a size that fits. On the left the **Navigator** shows a picture of every page; a click goes there. The toolbar shows or hides the margins and the breaks written in the score. `Remove all breaks` (also in the Command Center) takes every line and page break out of the score, so that the bars fill the lines again; one undo brings them back. On the right are paper, orientation, margins (the chain changes all four together), staff size, the distance between the staves in the whole score, and title, subtitle, composer and arranger.

`Two pages side by side` in the toolbar of the mode Layout puts two pages in one row. **Distance between systems** (on the right and in `File > Page Setup…`) sets how far the last line of a system is from the first line of the next one, in millimetres; signs between them can ask for more. `Automatic` leaves it to the page. The distance is written into the MusicXML file, and one from a file of another program counts as well.

The zoom field works while you type; `Enter` or `Escape` gives the keys back to the score. Use zoom controls, view mode, Navigator, Find/Go to, AI layout cleanup, system/page breaks, staff spacing, and part layout presets (`Compact`, `Balanced`, `Roomy`, `Choir`) to prepare readable pages. Automatic horizontal layout reserves additional minimum width for long lyric syllables, chord symbols, and expression text, and reflows systems when those measures no longer fit safely. Vertical lyric spacing follows the number of stacked verses rather than the number of syllables, so long vocal passages stay compact while multi-verse text remains separated. A staff-spacing value applies from its measure onward until a later applicable value replaces it; a staff/part-specific value takes precedence over a global value at the same measure. The Measure Inspector also provides `Balanced`, `Relaxed`, and `Open` collision spacing. This policy applies from the selected measure onward on that staff; a later policy replaces it, and the roomier modes enforce additional vertical clearance.

A part has the usual staff size of 7 mm, also where the full score has a small one. Paper, margins, staff size and breaks that you set while a part is shown belong to that part alone.

## Undo, Redo, and History

Undo is `Cmd/Ctrl+Z`; redo is `Cmd/Ctrl+Shift+Z` or `Cmd/Ctrl+Y`. The history keeps up to 1,000 steps, and at least 100 in a very long score. Older steps drop out.

During Note Input, Undo puts the input cursor back where the undone note or rest was entered, and you can keep typing from there; the note before the cursor sets the octave of the next letter. Redo moves the cursor after the redone entry. `Q`/`W` in Note Input change the note just entered and move the cursor past it.

## Debug and Bug Reports

In debug mode, `Report bug` exports a bundle with score data, runtime state, recent actions, and Markdown/JSON reports. Doctor Mode and visual debug tools help diagnose note input, rhythm, layout, and semantic-grid issues.

## Known Limits

AI quality depends on the selected provider and model. PDF/image import depends on Audiveris, which reads printed music, not handwriting. Titles and lyrics are read only when a language is installed in Audiveris under Tools > Languages. MSCZ, GuitarPro and MIDI depend on MuseScore CLI. The roundtrip harness now separates nex-note export failures from local MuseScore crashes; on the current macOS test machine, MuseScore 4.7.3 can still abort on source-baseline conversions with `mutex lock failed`, so MSCZ parity remains an accepted alpha limitation until verified on a stable MuseScore install. Some notation marks may be visual-only for playback. The Sibelius and Finale keyboard presets do not cover every key of those programs, for example those for filters and noteheads; see [keyboard-shortcuts.md](./keyboard-shortcuts.md).
