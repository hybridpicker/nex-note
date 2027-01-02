# Changelog

All notable changes to nex-note are documented here.

## Unreleased

### Added

- **Stage view** (View menu, Command Center): the score alone on the whole screen, to play from. Arrow and page keys or a foot pedal turn by whole systems, Space plays, `+` and `-` change the size, Escape leaves. Notes cannot be changed there, and the screen stays on. On a tablet the button stands over the score, and a tap turns: on the left third back, elsewhere on.

- **Nex Note Live**, a second iPad app to play from at gigs (private test build): the scores of a Google Drive folder, kept whole on the iPad, with setlists, part and size for each score, two-step turns, a dark look and a gig lock. It only reads. See `docs/nex-note-live.md`.
- In the stage view a swipe to the side turns too.

### Fixed

- A click on a silent note, such as a rhythm slash, is no longer heard.
- A repeat with a text such as `x4` or `4x` in its last bar is played that often. It was played twice.
- Playback reads "D.S.: to B" as written: it passes the words at first, and after the D.S. goes on at the rehearsal mark B. It used to jump back at once.
- The view that follows playback no longer cuts off the chord symbols, diagrams and endings over the staff.

## 0.1.10 - 2027-01-02 (Public Beta)

### Added

- **The writing window shows the music that is there**: its bars stand in the window with their notes and chord symbols, and you can improve them there. Write a dot, a line through a note or another note on them, or tap a note to change its pitch, value, dot or kind. Nothing moves while you write, and **Insert** changes only what you changed. The window opens one bar before the first empty one, and the last bar you inserted stays in sight.
- The arrow in the writing window also takes back corrections.

### Fixed

- A dot written behind a note that was read already now lengthens it. A short tap of the pencil close to the note chose the note instead, and behind a single slash the dot was lost.
- A single rhythm slash in an empty bar is shown in the writing window. It was read, but drawn outside the window.
- A rhythm slash with a flag is read as an eighth or sixteenth slash.

## 0.1.9 - 2027-01-02 (Public Beta)

### Added

- **A writing window for handwriting**: **Handwriting** now opens large empty bars below the score. They keep their size and place while you write, your ink stays, and the notes that were read stand on it at once. A bar is always read as a whole, so you can finish a sign later. Tap a note to correct its value, pitch or accidental, or to make it a slash or a rest; tap a chord symbol to type it. Say **Notes** or **Slashes** if you write only one of them. Strokes that could not be read are red, and a long zigzag rubs out. **Insert** puts the bars into the score as one undo step, adds bars at the end if needed, and goes on with the next ones. **Write on the page** is the way it was before, for corrections in printed music.
- **New versions stay in sight**: when a newer Nex Note is available, a bar at the bottom of the window says so until you update or choose **Later**, which hides it for a day or until the next start. It shows the progress of the download, offers a retry if it fails, and links to what is new. Installations from a package manager on Linux are told too, and updated the way they were installed. As before, Nex Note looks for new versions only if you agreed, and loads nothing without your click.

### Fixed

- Rhythm slashes drawn fat, to and fro or as two lines, are read as slashes. Before, only a single thin line was.
- An update that you downloaded and put off with **Later** is now installed when you quit.

## 0.1.8 - 2027-01-01 (Public Beta)

### Fixed

- The first note lights up with its sound. It lit up as soon as you pressed Play, which was clearly too early with Bluetooth headphones.
- The updater of the desktop apps reads its version file with `js-yaml` 4.3.3, which closes a known weakness: a crafted file could overload the app. The build tools `glob`, `minimatch` and `tar` are patched too.
- The server for AI agents checks its input with `zod` 4, which closes another weakness: very large input could use up the memory.

## 0.1.7 - 2027-01-01 (Public Beta)

### Added

- **Handwriting**: write notes, rests, accidentals, dots, beams, rhythm slashes and chord symbols on the staff with the Apple Pencil or the mouse, and they become real notes. In music that is there, a line or a scribble deletes, a written note replaces, a dot shortens the next note, and a value that goes over the bar line is tied into the next bar. Notes written one after another follow each other, and the staves are shown larger meanwhile; two fingers zoom. On the iPad it is a button beside **Notes**, on a computer a command of the Command Center. Chord symbols are read in the usual spellings (`C△7`, `Cmaj7`, `Cj7`, `C-7`, `Cø7`, `C7alt`, `C6/9` …). What cannot be read is left out, with a message. Everything is read on the device. Tablature, drum staves and the rhythm of tuplets are not supported yet.
- **The same scores on every device**: choose a folder that your devices share, for example in iCloud Drive, and the libraries of the iPad and desktop apps keep each other up to date, the open score too. It is off until you choose a folder. A score changed on two devices at once stays in both versions, and only what you delete for good is deleted elsewhere. Not in the browser.
- **Every AI agent can work in Nex Note**: Codex, Gemini CLI, Kimi CLI, Claude Code, opencode and other programs with MCP, and models without one, from Ollama on your computer to DeepSeek, Kimi and Gemini. The switch in the settings is now called **AI agents may work in Nex Note**, and below it is the text that connects each program, ready to copy. Nothing else has to be installed.
- Agents write whole bars in plain words, the same words in which they read them: notes, chords, tuplets, slurs, articulations, lyrics and frets. Before a change they see every bar and setting it will touch.
- **ABC notation opens**: a tune written as text, such as the answer of a chat, becomes a score. Paste it on the start screen, choose **Open ABC text**, or open an `.abc` file, on the iPad too. Bars that do not fit the time signature are divided or filled, and named.
- **Write down a recording**: a melody played to the metronome becomes a score for guitar, with triplets, swing, hammer-ons and key. Find it in the command search, and choose a recording of AmpBench on the Mac or any WAV file with its tempo. A tablature staff can come along. AI agents can do it too and then go on with the score. One note at a time for now; strings that ring into each other are read less surely.
- **Guitar techniques are heard**: bends rise to their pitch, slides glide to the next note, hammer-ons and pull-offs sound on without the pick, and vibrato, tapping, palm mute, dead notes and let ring have a sound of their own, in the playback and in the exported audio file. Parts that play through a MIDI output do not have them yet.
- **Playback interprets the score**: phrases rise to their goal and fall, beats differ in weight, a melody stands above its chords, notes no longer fall together to the millisecond, and long notes of guitars, basses, trumpets and trombones get a vibrato. On guitars and electric basses a slur is played by the left hand. The beat, and the score, stay as they are. The mixer and the settings switch between **Interpreted** and **As written**; a MIDI output gets the touch, timing and length of the notes too.
- **A real electric guitar**: the electric guitar plays recordings of a Gretsch, soft, medium and hard, with hammer-ons, staccato and changing takes, in place of one sample per pitch.

### Fixed

- A bend from a Guitar Pro file has its full size. A whole step was written as a half step. The end of a slide in a MusicXML file no longer becomes the start of another slide.
- The ABC export writes every instrument and voice, with chords, naturals, tuplets, slurs, grace notes, lyrics and chord symbols. It wrote only part of them, and a natural sign could be lost. It no longer starts MuseScore, which writes no ABC.
- A wrong edit command of an agent is refused with the reason and a hint. Before, it was dropped without a word, and one with an unknown part changed the first part.
- Music pasted into a notation staff whose tablature came from MuseScore no longer doubles the tablature in a second voice.
- The assistant writes marcato as the accent that other programs read.

- The iPad app opens again when it is built with the iOS 27 SDK. iPadOS stopped it at launch, because it did not use the scene life cycle.

## 0.1.6 - 2026-12-29 (Public Beta)

### Fixed

- A quick second click on a tone of a chord during note input selects that tone. Made right after an entry, while the page was still being drawn, it took the tone out of the chord.
- Escape ends **Select up to…** and the drag of the end of a slur or hairpin, and leaves the selection as it was. It cleared the selection as well.

## 0.1.5 - 2026-12-29 (Public Beta)

### Added

- **MIDI output**: every part can be played live by another program or device, such as a DAW with sample libraries, on its own port and channel. The mixer connects it; the choice stays with the score. Not on the iPad and in Safari.
- **Expression Maps**: the signs in the score choose the articulation of the library (slur, staccato, tremolo, *pizz.*, *con sord.* …), and dynamics and hairpins follow on a controller. Maps are read from Cubase (`.expressionmap`), written in Nex Note, or taken from the built-in one for Spitfire Audio (UACC). Each articulation has an offset in milliseconds for libraries that speak late.

### Fixed

- On Linux the playhead no longer jumps against the sound during the first ten seconds of playback. The app keeps the delay of the audio output, so from the second start on the two agree from the beginning.
- **Manual** in the settings opens the manual. The link led to a page that does not exist, on the website and in the apps.

## 0.1.4 - 2026-12-29 (Public Beta)

### Added

- The palette sets a pedal line and the octave lines 8va, 8vb and 15ma over the selected notes. They are in the group **Breath & technique**, and its search finds them.
- With a part on the page the export offers the part as a MIDI file of its own, with the tempo and the repeats of the score.
- **Search for devices again** in the panel for the MIDI keyboard. The panel opens from the Command Center too.

### Changed

- The assistant's models are the current ones: GPT-6.2 Sol, Claude Opus 5.6 and Gemini 4 Hydrogen, with GPT-6.3 Astra, Claude Sonnet 5.6 and Gemini 4 Carbon as a choice. Settings that still have a former default change by themselves; a model added by hand stays.
- Git hooks: a documentation-only commit no longer runs the notation-tools browser suite (pre-commit) or the DMG build (post-commit); for code the suite runs on a free port, so commits in two worktrees no longer collide on port 3101. Electron is pinned to 45.4.1, because electron-builder rejects a version range in a checkout without `node_modules/electron`.

### Fixed

- A single photo and a PDF with one page open with Audiveris installed. Until now both needed a script that only existed on the developer's Mac, and the app asked for Audiveris even when it was there.
- Audiveris is found on Linux too (the .deb package, the Flatpak and the `PATH`), and Tesseract no longer has to be installed beside it.
- Photos that a phone stores turned on their side are read upright, and photos and PDF pages of more than 20 megapixels are made smaller instead of being refused.
- When Audiveris has no language installed, the import says that titles and lyrics were not read.
- The assistant reads the answers of current Claude models. They begin with a part that is not the answer, and Nex Note took it for an empty one. A request that Claude declines says so.
- Gemini and an Ollama on the same computer are asked for JSON, so fewer answers are lost to words around the commands.

## 0.1.3 - 2026-12-29 (Public Beta)

### Added

- The website shows what the app does: a tour in nine chapters with pictures of the app in English and German, and a download section with the Mac app, the Linux AppImage and the command for Omarchy and Arch. The other system's download stands beside the button for the visitor's own. A shared link shows a picture, and search engines get the address of each language, `robots.txt` and a sitemap.
- An extension for Claude Desktop: Claude works in Nex Note with the user's own Claude account, without an API key. It finds, opens, creates and copies scores of the library, reads and edits them, looks at the finished pages, plays, shows a place, exports PDF, MusicXML, MIDI, audio, ABC and parts to Downloads, and takes back its own changes. If the window of Nex Note is closed, it opens again when Claude needs it. **Ask Claude…** (`Cmd/Ctrl+Alt+C`) goes from the score to a new chat in Claude Desktop that names the selected bars. The desktop app has a switch for it under Settings > AI assistant, which is off at first. `npm run claude:extension` builds `nex-note.mcpb`.
- The local agent interface edits the score in the open window: the change is on the page at once, and one Undo takes it back. `list_open_scores` names the open scores.
- Chord diagrams of an opened MusicXML file are drawn below the names of their chords, on screen, in print and in the PDF. A small circle above the tablature marks a natural harmonic.
- The rest of the app speaks German, French, Spanish and Chinese: the messages of the editor, the names of instruments and templates, the fields for frets, MIDI and microphone, the bug report, and the previews while typing at a note.
- A **Note Input** panel at the top of the inspector while note input is on: voice, pitch, value, articulation and trill of the note at the cursor, and whether a MIDI keyboard is connected.
- **Keyboard** at the foot of the window shows piano keys below the score. The keys of the selected notes are coloured, and a click writes a note.
- The key preset **MuseScore 4**: `I` opens the instruments, `Cmd/Ctrl+D` the dynamics, `Shift+ArrowUp/ArrowDown` extends the selection to the next staff, `F10` shows the mixer. The keys of Nex Note stay as they were unless the preset is chosen. The question at the first start offers it to people who come from MuseScore.
- The key presets for Sibelius and Finale know the keys for clef, key and time signature, lines, text, instruments, bars, views and more. In Sibelius `F8` to `F12` switch the number pad to more notes, beams, articulations, jazz signs and accidentals, and `Space` makes a new slur or hairpin longer. In Finale a letter after `Alt/Option+A` sets the articulation. A small panel shows what each key does.
- The key preset **Finale (Speedy Entry)**: the arrows set the pitch, a digit writes the note.
- New keys as in MuseScore: `Alt+0` adds a tenth, `Shift+Home/End` selects to the ends of the row, `Cmd/Ctrl+Alt+ArrowUp/ArrowDown` goes to the highest or lowest note of a chord.
- **Edit > Select up to…** selects a range without a key: click the last note or bar afterwards. It is also in the menu of the right mouse button and beside a selected note on the iPad.
- The clefs with an 8 or a 15: the palette has nine clefs, and the clef field takes `treble 8vb`, `bass 8va`, `treble 15ma` and the like, also soprano, mezzo-soprano and baritone.
- The palette has the time signatures 6/4, 3/2, 4/8, 5/8 and 7/8, and **Time…** for any other.
- **Two pages side by side** in the mode Layout.
- **Distance between systems** beside the pages and in `File > Page Setup…`, in millimetres or automatic. A file from another program that names a distance is drawn with it.
- **New Score** and **Instruments** work without the mouse from the first key to the last: `Enter` takes the instrument found, goes on to the title or replaces the chosen instrument, `Cmd/Ctrl+Enter` creates or applies.
- The copyright line can be edited beside the pages in the layout mode and in the inspector. It stands at the foot of the first page.
- Twenty more instruments for new scores, among them harpsichord, piccolo, bass clarinet, more saxophones, timpani, vibraphone and voice.
- Notes an instrument cannot play are red on the screen, those only a good player reaches are olive, with the ranges of MuseScore. The status bar says "too low" or "too high". `Settings > Note input` switches the colours off; print and PDF stay black.
- The keyboard shortcuts are described in English and in German. The manuals explain the pickup, the copyright line, octave lines, cue notes and the staff size of parts.
- With a part on the page the export offers the part as a MusicXML file of its own, beside the full score.
- A double click on a syllable opens it for correction. An emptied field takes it away.
- The print view has a button back to the edit view, and `Escape` leaves it. `Cmd/Ctrl+P` prints the pages in the browser too.
- A double click on a text, an expression, a rehearsal mark or a tempo mark opens it for other words, as does `Enter` while it is selected. An emptied field takes it away.
- New scores have the brackets of their instrument families, and two of a kind are numbered ("Vln. 1", "Vln. 2").

### Changed

- A note typed beside the beat keeps its value, as in MuseScore: a quarter after an eighth is one quarter and no longer two tied eighths. Only a barline or the end of a tuplet divides it.
- A typed rest beside the beat keeps its value too, and so does a rest of an opened file when its bar is edited. `Delete` leaves one rest as long as the note. The rests that fill up a bar follow the beats as before.
- A click selects an octave, pedal or text line. Its ends are moved by dragging or with `Shift+Left/Right`, `Delete` takes the whole line and no note, and a new line on the same beat replaces the old one. Copying takes octave lines along.
- Undo goes back up to 1,000 steps, and at least 100 in a very long score. It was 100 for all.
- Bars with lyrics are as wide as their notes and syllables need. One long syllable no longer stretches its whole bar, so lines break as in MuseScore.
- `Alt/Option` and a digit add the interval to every selected note. A tuplet typed over one of the same length replaces it.
- The field for lyrics or fingering stays open after the last note until `Enter` or `Escape`; the next key changed a note before.
- Transpose begins with the key as it sounds, and replacing an instrument spells the chord names in the new key.
- A new instrument between two that share a bracket stands inside it.
- The zoom field works while a number is typed.
- A note beside the beat is written over rests also when the next bars hold music, and a note value that finds no room is said in words. Both did nothing before.
- `Cmd/Ctrl+Shift+A` … `G` inserts a note at the cursor and moves the music on, as the manual says. It added a chord tone.
- `Shift+Delete` and an inserted note move chord symbols and staff texts with their notes.
- After Undo behind the last note of the score the next letter adds a bar again.
- After a tuplet from a dotted value the entry goes on with its unit. A new tuplet has a bracket only where no beam holds it together.
- `al Fine` passes the coda sign by and `al Coda` passes Fine by, in playback and in MIDI files.
- `Cmd/Ctrl+A` with nothing selected selects the notes of the score.
- A new score can count dotted beats (`♩. = 66`). Words of a tempo mark without a number are bold.
- A hairpin that leads to a dynamic ends before it, the dashes behind `rit.` keep off the staff in the next line, short melismas have their line, and the page number has the same size on any paper.
- A click on a text, a syllable, a fingering, a rehearsal mark, a tempo mark, a segno or a coda selects that sign alone, and `Delete` takes it away. It selected the note beside it, and `Delete` took the note.
- A value too long for the last bar of the score adds a bar and goes on with a tie. It was refused.
- Notes pasted over the beginning of a long note leave the rest of its time empty, as in MuseScore.
- Swing writes no word into the score. It is a way of playing; type **Swing** as a text where it should be read.
- Rests in plain meters are written on the beats, a half rest and a quarter rest instead of a dotted one.
- Playback shows its time and its tempo by the tempo marks of the score. The slider changes all of them in the same proportion.
- Chord symbols typed with German names (`H7`, `Es7`, `Fis/Cis`) are written with English ones.
- The lyrics field shows the syllable that stands under the next note.
- A new time signature changes the bars up to the next time signature. The music after it stays in its bars, and repeats, endings, jumps and keys go with their music.
- A letter typed on a selected note takes the octave nearest to that note. It was the octave nearest to the note before.
- `/` on a grace note adds another one before the same main note.
- `Delete` on the rests of a second voice without notes takes the voice out of the bar.
- The play button pauses while the music plays, as `Space` does. With a note selected it started again from there.
- A fermata can be set on a rest from the palette, the toolbar, the note input panel and the Command Center.
- A letter typed on a selected note takes the accidental of the key and the bar. The sharp or flat of the note before went over to it.
- A half on beat 2 of 4/4 stays one half, as in MuseScore. It was written as two tied quarters.
- Selecting whole bars, rows or to the end of the score with the keys takes every voice.
- A tempo word without a number ("Più mosso") and a tempo line ("rit. --") stand in every part. They belonged to the staff they were typed in.
- `J` offers a black key as sharp or flat only, no longer the double sharps and flats between.
- The arrow keys reach a grace note before its main note, in the order in which they sound.
- Two or more short grace notes before a note share a beam, with one stroke.
- Expression text below the staff is exported in italics.
- The cards of the library show the title and the first bars. The list of commands beside it is called "Saved commands" in English too.
- A message of the editor goes away after eight seconds.
- System text stands once in the file, above the top staff, and is shown in every part.
- The name of a part stands at the top left beside the title.
- A click on a note no longer selects its grace note with it.
- A pickup bar is not counted: the first full bar is bar 1 on the page, in the status line and in the dialogs.
- A dynamic on a selected range is set once for each staff, and an articulation leaves out the rests.
- A part has the usual staff size, also where the full score has a small one. A new score ends with a final barline.
- In the field for expression text a dynamic such as `mf`, or `<` and `>`, becomes that dynamic or hairpin, as with one key in Sibelius and Finale. Other words stay text.
- In the preset Sibelius (laptop) `Shift` and a digit add the interval above, as in Sibelius. It was the interval below.
- In input by duration an accidental key changes the prepared notes, and `Alt+Shift+ArrowUp/ArrowDown` moves them by one line or space.
- Outside note input `ArrowLeft` and `ArrowRight` go from chord to chord, as in MuseScore. `Alt/Option+ArrowUp/ArrowDown` goes through the tones of a chord, now from top to bottom in the order of the page.
- A slur over a range with several voices is one slur for each voice. It ended at the last note of the range before, whichever voice that note had.
- A letter goes to the nearest octave by the letters alone, as in MuseScore: after B flat an E is the one a fourth above. It went a fifth down when the key had flats.
- After `/` the new grace note is selected, so that the next key sets its pitch.
- Edits in large scores answer about twice as fast. In a score of 2,048 notes a change of pitch, a deletion or an undo is on the page after about a tenth of a second. A typed note in a score of 4,096 notes no longer waits for the whole file to be written.

### Fixed

- A note held with a finger is written also when the finger lifts while the page is busy; now and then it was lost.
- Without MuseScore on the device, as on the iPad, a score plays at its own tempo also when the tempo is not shown on the page; it played at 120.
- The up and down arrow keys move a selected rest by a space, and the Inspector has buttons for it. The height is kept in the file, and that of an opened file is no longer lost.
- A hidden note or rest stays pale while it is selected; it looked like a visible one.
- In page view a click on the second page wrote the note on the first one, and Go to did not leave the first page. Both know the later pages now, and so do the signs of written breaks.
- Pasting into the middle of a tuplet is refused with a message; it broke the bar.
- The keys for the highest and the lowest note of a chord work on chords that were just typed.
- A slur over a line that goes from one piano staff to the other is one slur.
- A hairpin over one note ends with that note beside a longer one of another voice, and a dynamic stands before the hairpin whichever was entered first.
- A bracket around more players replaces the smaller ones within it.
- Notes that were moved to the other staff of a piano belong to their voice: the arrow keys, a copied bar, a change of pitch, marks, lyrics and `Delete` take them along. A copied bar lost them.
- Music in B major is written with flats for an alto saxophone, as its key signature is; the chord symbols too.
- A text that is no chord symbol, such as "(D7)", is refused with a reason; it was accepted, not drawn and lost when the file was saved.
- Bars filled with slashes are silent.
- `Cmd/Ctrl+D` writes over what follows, as `R` does; it moved one staff against the others.
- The line behind a syllable can be made longer afterwards, also to the last note, and what is typed behind the last note no longer runs into its syllable.
- A "cresc." or "dim." with dashes is played.
- A rehearsal mark stands above the bar number, the status line names a corrected syllable, and a file that is opened twice has one entry in the library.
- `Shift+Delete` inside a tuplet says why it does not work; it broke the tuplet and moved all the music after it by a fraction of a beat.
- A paste or `R` leaves the rests of later bars as they are written, and hidden ones hidden.
- A score keeps its opening tempo, and major or minor, when its first bar is deleted or a bar is put before it.
- Endings such as "1.2." and "3." are played as often as they say, in the MIDI file too, and the MusicXML file names the count.
- Copying a piano bar whose notes cross the staves, or giving it another meter, prints no extra rests; a note sent to the other staff and back leaves none behind.
- An emptied syllable takes the end of its line along.
- **Instruments** finds "contrabass", "french horn" and "cor anglais", and puts an instrument of another family behind a bracket, not into it.
- Play pressed while the sound of a note just written is still loading: that note is no longer heard ahead of the music.
- A note sent to the empty left hand keeps a voice of its own there; the next note typed in the left hand replaced it.
- A tie ends when the note it leads to is deleted with its bar or by `Shift+Delete`, and `Shift+Delete` leaves the notes before the place as they are written.
- Every tempo and every text stands by itself: two texts on a note have a line each with the tempo above, words without a number take none from another tempo, and "Meno mosso" is bold.
- A slur over stems of both directions stands above, a rehearsal mark over its beat, a melisma line at its verse, and a change of meter behind a pickup is drawn.
- A new meter leaves the lines before it alone, and a score whose last bars are deleted ends with a final barline.
- An instrument moved past a bracketed pair in **Instruments** leaves the bracket as it is.
- `_` in the lyrics field after a `Space` draws the line of the last syllable on to the note.
- `Cmd/Ctrl` with `+`, `-` and `0` zooms after a click on a button too, and a new score made in the layout mode keeps its own zoom.
- The status line shows the words of a text as they are now, and follows the selection while playback is paused.
- A click selects a clef, a key signature, a time signature, a repeat barline or an ending, and `Delete` takes it away. The music goes on in the clef, key or meter before it.
- Deleting or cutting a range or whole bars takes their chord symbols, dynamics, texts and lines along. Tempo, rehearsal marks and jumps stay.
- **Start repeat**, **1st ending** and **2nd ending** in the Command Center and the inspector stand at the selected bars, endings close with them, and the same menus take them away again.
- A clef, key or time signature that holds already, set over a change, removes the change.
- With a menu open the keys go to the menu alone, and the view follows a selection that is moved by keys.
- **Remove all breaks** looks at the part when a part is on the page, and a click on a dynamic colours no second one in another part.
- Chord symbols, dynamics and texts of an empty bar stand at their beats, and a rest of the second voice keeps off a note that still sounds.
- The rests between cue notes are small as well, and the preview in **Instruments** shows nested brackets as the page does.
- Line and page breaks of a part move with their bars when bars are added or deleted or the meter changes.
- A pasted line that ends at a barline ends in its own bar.
- Fingerings keep clear of the number of a tuplet, start repeats behind a key change stand in line in all staves, and a syllable that waits for its next one keeps its hyphen.
- MusicXML files keep the order of the format inside notes and in a tempo without a marking, and a file with swing names version 4.0.
- `Space`, `-` and `_` in the lyrics field go over syllables that are there already. They stopped, or took a syllable away.
- A bar deleted at the beginning or the end of an ending or a repeat no longer leaves half of it behind.
- A jump back to a bar with its own tempo mark no longer changes the tempo of the bars before it.
- Notes of the left hand moved to the upper staff leave the stems of the other notes alone.
- `F△7`, `Cm△7` and chords with `♭` or `♯` play all their notes and follow a transposition; so does the bass of `C6/9/E`.
- Notes keep their distance from a final barline and an end repeat, a new key between two repeats stands between their signs, and a collected rest is as wide as a bar.
- The keys for the zoom work after Find, cue notes have no range colour, and a tempo mark over high notes is whole on the card of the start screen.
- A note written into an empty place of a second voice no longer moves the later music of that voice.
- A new pitch goes to all notes tied to the selected one. The tie was lost.
- Music pasted onto the same beats keeps its values and ties.
- A tuplet can begin in a voice that does not exist yet in the bar.
- The MIDI file has the swing of the score, once and the right way round, and a note tied out of an octave line sounds once.
- After a pickup of one eighth the swing falls on the right notes, in the playback and in the MIDI file.
- **Straight** takes the swing away. It wrote a word of its own.
- A new score begins in voice 1, whichever voice was in use before.
- A click that writes a note leaves the page where it was scrolled to.
- The line of a melisma ends under its last note also when no other syllable follows.
- The brackets in a chord symbol such as `C7(b9)` stay.
- A range taken to other staves with the keys ends with the first staff. The copy lost the end of the others.
- The final barline moves to the end when a new time signature needs more bars, and stays when the last bar is deleted.
- `Cmd/Ctrl+0` resets the zoom. It also wrote a rest over the selected note.
- A note typed over a cue note is an ordinary note. It stayed small and silent.
- `T` in the second voice works when the next bar has no second voice yet.
- Deleting the last bar of a hairpin shortens the hairpin. It was gone.
- Of several grace notes before a note, a click takes the one under the pointer, and the keys change that one.
- With a part on the page the Layout panel shows the page setup of that part.
- In the mode Playback a click beside the page no longer moves the play position.
- Beside a triplet the cursor of the second voice stands at its beat.
- The value a note already has is no longer refused with a message.
- A start repeat without an end no longer shows an end repeat at the last bar.
- Text above a note and expression below it are two texts, no longer one line.
- The line of a melisma ends at its last note, before the next syllable. A hairpin over two lines keeps clear of the notes.
- A part taken out of the score keeps its own line breaks, staff size and collected rests.
- With a pickup, Go to, the playback line and the cards of the start screen count the bars as the page does.
- A copy of two staves no longer goes twice into the lower staff of a piano.
- A grace note with a slash is short in the exported MIDI file.
- Text above the staff looks the same whatever it says; "D.S. al Coda" ends at its barline; the last syllable of a bar keeps clear of the next bar.
- Another part or another score opens at the head of the page.
- A file whose bars have numbers such as "X1" or "2a", or one number twice, no longer loses a bar at the first edit.
- In the view of one part, keys and the palette change only that part.
- The toolbar fits a window of 1440 points with both side panels open, and arrows at its ends reach what does not fit in a narrower one. The button for note input looks pressed only while note input is on.
- A range that ends on a rest can be transposed.
- A note of a tuplet that is made shorter and longer again no longer takes a rest of the tuplet away.
- Long ties are arched and keep clear of the lines of the staff. "D.S. al Coda" is written out.
- A file with an 8 at a C clef, an 8 above a bass clef or a 15 at any clef opens. The score showed an error instead.
- Another clef at the start of a bar no longer keeps the 8 of the clef before, and the clef buttons of the inspector change the selected staff only. They changed the first staff of every part.
- Drum staves and tablatures keep their sign when a clef is set on them.
- The list of keys in the **New Score** dialog names them in the language of the app.
- Edits in very large scores show sooner, a paste most of all.
- The page reads more like MuseScore's: notes, staves and lines have more room, the second and later pages have numbers, rehearsal marks stand at the barline, and a tempo begins at the time signature with its word first.
- In print and in the PDF the tempo word and its number are on one line also over a fingering. Two players have more room between their staves, and a dynamic stands on the level of the hairpin before it.
- Segno and coda in files from MuseScore are read; they were empty boxes on the page, and playback did not jump. "D.S. al Coda" is on the page also where no segno stands before it.
- "To Coda", "Fine", "D.C." and "D.S." stand over the bar they belong to, also when it holds a single note. They were drawn one bar too early.
- Beams are as flat as MuseScore's. Words begin with their note, dynamics keep clear of the barline, and rehearsal marks and the numbers of endings are easier to read.
- Notes stand at distances that follow their durations, as in MuseScore. The widths of bars follow from the same rule, so lines can break at other bars than before; breaks you set yourself stay, and a file from another program keeps its lines also where they are a little full. Accents stand outside the staff, bar numbers above the clef, and the figures of tablature under the middle of their notes.
- A hairpin stays at the staff of its instrument. Stems beside grace notes, beams with a wide reach and triplets below their beam point the way engravers set them.
- A tempo over a rest of one or several bars stands on one line from the beginning of the bar, on screen and in print.
- `Cmd/Ctrl+F` finds a bar and leaves the selected note alone. In the browser it also made that note an F, and a digit typed at once after it changed the note's value.
- With note input on, a click writes exactly what its preview shows. Beside a barline, behind a dotted note or close to a note of another staff it could change that note's value, write on another beat or do nothing.
- Marks, lyrics and slurs on a note with a grace note before it stay on that note. They went to the grace note before.
- A chord of three or more notes at the end of a triplet stays in the triplet when a score is opened. Its upper notes became a triplet of their own before.
- A new grace note of the same pitch as its main note can be dragged. The main note moved instead.
- A slur from the lower note of a chord leads to the next note, not to another note of the chord.
- After a chord tone written with the mouse, a value button sets the value of the next note and leaves the chord alone, as the keys do.
- A click between the notes of a full bar selects the bar. It took the nearest note before, however far it was.
- A note dragged up or down goes to the line it is pulled to, with the sharp or flat that holds there. Each line counted as a semitone before.
- In a bar with notes the mouse reaches four ledger lines above the staff, as in an empty bar.
- Pitches have the names of the language of the app wherever one is shown: "H4", "Fis5" and "Es4" in German, "Si4" and "Fa♯5" in French. The keys A to G, chord symbols and files stay as they are. The buttons for key signatures name their keys too, "B-Dur / g-Moll" instead of "B♭ · Gm".
- The keys listed for a key preset, and the number of selected items, are in the language of the app. Arrow keys are written ↑ ↓ ← →.
- The French and Spanish texts of the command search and the zoom buttons have their accents.
- The parts of a new score, and parts added later, are named in the language of the app: "Klarinette in B" in German. A part named in any of the five languages is recognised as its instrument, so sound and transposition are right.
- The menu bar and the dialogs of the desktop app speak the language chosen in the settings, on macOS and Linux. The app no longer goes back to English when it starts.
- An artificial harmonic in tablature stays one when the score is saved. It became a natural harmonic before, also in files from Guitar Pro.
- The dot for "saved" and the menus no longer lie on the name of the score in a window up to 1440 px wide.
- A slow double click on a fret number opens its field too.
- A click on the bar at the foot of the window no longer reaches a note hidden behind it. With note input on it could write into a bar out of sight.
- When an edit is refused, the message says why in a sentence, without the name of an internal function before it.

## 0.1.2 - 2026-12-26 (Public Beta)

Version 0.1.1 was not released.

### Added

- Drums. The instrument **Drum Set** in the New Score dialog and in `Edit > Instruments…` has a staff on which every place is a drum. The letters write MuseScore's drums (`F` bass drum, `C` snare, `G` closed hi-hat, `A` crash, `B` `D` `E` toms), `Shift` with a letter adds one to the same beat, and 18 pads under the score write any of them by mouse or finger, on the iPad in place of the piano. Arrow up and down go to the next drum; outside note input a pad changes the drum of the selected notes. The preview at the pointer names the drum. A MIDI keyboard or an electronic set writes the drum of its General MIDI key. Noteheads, stems and the sound of each drum are kept in MusicXML.
- Ends of hairpins, slurs, octave, pedal and text lines can be moved: select the line, then drag one of its handles, or press `Shift+Left/Right`.
- Lines with words: `rit.`, `accel.`, `cresc.` or any text with `--` behind it, typed with `Alt/Option+Shift+O`, spans the selection with a dashed line. A tempo word changes the playback until its end.
- Breath mark, caesura, scoop, plop, doit, fall, glissando (straight or wavy), bow strokes, snap pizzicato, stopped and open string: in the palette and the Command Center, drawn on the page.
- A clef can begin inside a bar, at the selected note (`Alt/Option+Shift+C`).
- Double dots, cue notes and swing (straight, light, triplet feel, hard) in the Command Center.
- Guitar: fingering typed note by note (`Alt/Option+Shift+F`), "Capo 2" as staff text raises the sound, and bends of a half to two steps in the Command Center.
- `Edit > Select more…`, also in the menu at the pointer: every note with the pitch, name, value, beat, voice or staff of the selected one, in the whole score or within a selection, or only the top or bottom note of each chord.
- Two voices can be exchanged in the selected bars (Command Center).
- `Edit > Transpose…`: to a key, by an interval, or within the key; the whole score with key signatures and chord symbols, or only the selected notes. The letters move with the interval, so that a major third above E is G sharp and not A flat.
- `V` hides notes and rests: they stay grey in the editor, are missing in print and PDF, and still sound. `V` again shows them.
- `Export > MIDI` saves the sound of the score as a `.mid` file.
- `Export > Audio` writes the score as it is played, with the settings of the mixer, as a WAV file. It works without an internet connection and without MuseScore.
- `Edit > Insert bars…` adds several bars at once. A bar can be split before the selected note, for a repeat inside a bar, and short bars can be joined again (Command Center).
- 128th notes: `Q` halves a 64th, or choose **128th note** in the Command Center. A file that has them keeps them when notes beside them are edited.
- Long grace notes without a slash (**Appoggiatura** in the Command Center).
- Voices or chord notes can be spread onto staves of their own, and several staves joined into one as voices or as chords (Command Center).
- Beams across both staves of a piano: `Cmd/Ctrl+Shift+Up/Down` puts notes on the other staff, under the beam they had. Beams, tuplets and slurs that go from one hand to the other in an opened file are kept and drawn as one.
- Copy and paste take several instruments at once, and bring chord symbols, playing directions, fermatas, tremolos, arpeggios and glissandos along. In a guitar score, what is pasted goes into notes and tablature, on the strings it had. Until now copying across instruments and pasting into tablature were refused.
- Notes and rests in colour: five colours in the inspector under **Colour**, on the page, in print and in the file.
- Signs that repeat the last bar, the last two or the last four (%), in the Command Center or typed as `%1`, `%2`, `%4` in the field for repeats (`Alt/Option+Shift+R`). They are played, also in the MIDI and audio export.
- The time signatures C and ¢, in the palette or typed as `c` and `c|`. An opened file keeps them.
- The mixer has a sound for every part: a flute part can play as a clarinet, a voice as a violin. The notes and the name stay, and the file keeps the choice.
- Metric modulation: `q=e.` in the tempo field (`Alt/Option+Shift+T`) writes ♩ = ♪., and the playback goes on in the new tempo.
- Bar numbers at the start of each system, over every bar, or none, in `File > Page Setup…`.
- The author of the words can be entered and changed in `File > Page Setup…` and in the inspector, beside the composer and the arranger.
- Triplets and other tuplets: the bracket (automatic, shown, hidden) and the number (3, 3:2, none) can be chosen in the inspector.
- **Trill with line** in the ornaments palette and the Command Center: the line goes from the first to the last selected note.
- Trills, mordents, turns, arpeggios and glissandos are played by the app itself too, on the iPad and wherever MuseScore is not installed, and are in the MIDI and audio export. A trill takes the accidental written at it.
- Own keys: `Keyboard shortcuts` lists every command; a click on a key changes it. A key already in use is named first. The keys can be saved as a file, loaded and reset.

### Changed

- A click on an empty place in a bar selects the notes of that bar on that staff: they can be copied, moved, deleted or written over at once. `Shift` and `Cmd/Ctrl` add bars. Before, `Delete` cleared the bar on all staves, and the other keys did nothing.
- `Cmd/Ctrl+/` fills every selected bar with slashes, on every selected staff; it filled one bar.
- An edit draws only the systems it touches. In a score of 512 notes the change is on the page after 89 ms (before: 160), at 2,048 notes after 234 ms (before: 751), in half of all cases; when the line breaks move, the lines at the edit appear first and the lines behind them follow, without holding up the next key.
- A click with the mouse writes a value longer than the rest of the bar as tied notes over the barline, as the keys do; the preview shows it. A click made while the page is still being drawn is carried out afterwards instead of being lost.
- Inside a triplet or another tuplet any value can be written, by keys, mouse, MIDI and touch: a quarter and an eighth, or a dotted eighth, a 16th and an eighth. A value longer than the rest of the tuplet goes on after it, tied. Before, the tuplet was removed or the note refused.
- `R` in note input repeats the whole chord; it repeated its last note only.
- More systems fit on a page: they move closer before a new page begins, as in MuseScore. Page view, print and PDF can have fewer pages than before.
- Typing "guitar" or "violin" in the search for instruments puts the plain instrument first.

- Notes on the iPad and other touch screens without a pencil: a piano under the score writes at the cursor, and a finger held on a staff places a note under a loupe. Tap moves the cursor, swipe scrolls, two fingers zoom. As soon as a pencil is used, only the pencil writes, as before.

### Fixed

- The colour of the played note keeps up with the sound better while the app is busy, for example during a save.
- After a click with `Shift` on the page, `Cmd/Ctrl+C` could copy the text of a chord symbol in place of the notes.
- The bar after a repeat sign (%) of an opened file was drawn with that sign too, in place of its notes, and repeated bars were silent in the app's own playback.
- Where a player changes the instrument in the middle of an opened file, from clarinet to flute for example, the notes after the change sounded in the wrong key.
- In long scores, slurs, hairpins, tuplets and glissandos got numbers in the file that are higher than MusicXML allows, from the seventeenth on; another program could join the wrong ends.
- Every triplet has its 3. From the third equal one on, the number was missing on the page and in print. A bracket that a file hides stays hidden.
- Saving right after an edit could end without "Saved …", although the score was saved. The message now comes.
- "Saved …" could be gone after a moment when the score was saved while it was still being drawn. It now stays as long as always.
- A coda sign was drawn as "To Coda" at the end of its bar as long as the score had no "To Coda". It stands where it was set.
- A change of key shows only the new accidentals. Naturals stand there only for C major and A minor, as in MuseScore.
- A slur over a line break began in the new line left of the clef. It begins before the first note.
- A bar whose notes are all deleted has one rest for the whole bar, in every time signature. In 3/4 and 6/8 it had several, or a dotted one.
- Cue notes were played by the app's own playback; they show what another player has and are silent now, as in MuseScore.
- A part muted in the mixer stayed muted in the next score that was opened. Volume, mute and solo now belong to the score and are there again when it is opened.
- A dynamic after the last copied note was copied as well, and a hairpin that ends outside the copied notes left a half one behind.
- What Nex Note cannot set itself, it keeps when a file of another program is edited: the loudness of single notes, dashed slurs, feathered beams, quarter tones, ties into nothing, angled and square fermatas, and marcato signs that point down.
- The clef of the left hand of a piano was not saved when the clef of the right hand had been changed, and a clef that had been taken away stayed in the file.
- Clefs inside the score move with the music when bars get another length, and when music is inserted or taken out before them.
- Bars are not joined over a repeat sign or an ending; the app says why.
- Transposing guitar chords keeps each note on a string of its own and keeps the fingering where the neck allows it; what the neck cannot play is refused before anything changes.
- Notes that a voice of an opened file writes on two staves stand at their right time.
- A capo is raised by "Capo 2" only, not by a barré, and goes when its text is deleted.
- The preview of a drum shows the place where the click writes it.
- Hidden notes of an opened file were silent in the app's own playback, and nothing in the editor showed that they were there.
- Drums struck together in an opened file stood one after the other on the page, a drum staff with few notes was drawn with one line, and the slashed head of a side stick was missing its slash.
- Several glissandos on one note, measure slashes and the lines of a staff are kept when a score is edited; editing such a score no longer goes through the old XML path.
- A click or tap on a rest means that rest. In a bar of rests only, and where several rests stand before the first or after the last note, the rests were given each other's beats: a tap on the first one put the cursor on beat 2.25, and the caret and the blue mark stood at different rests.
- The piano on the touch screen and MIDI keys write a value that is longer than the rest of the bar as tied notes over the barline, and a longer value over the notes that follow, as typed letters do. They answered "insertMidiChord: overflow-rejected". Letters, too, now write such a value when it takes more than two notes. In the last bar the message is a sentence.
- 23 reported vulnerabilities in packages of the build tools and of the update check are closed: `tar` 8.1.9, `minimatch` 11.0.13, `semver` 7.8.6 and `cross-spawn` 7.1.2. The tools that use them still ask for the old major versions, so `package.json` sets them under `overrides`.
- The assistant can mute rhythm slashes: "Die Slashes ab Takt 3 sind lautlos" keeps them written and leaves them out of playback, and "make the slashes audible again" brings the sound back. It answered that the suggestion would not change the score, because a note could not be silent at all. The setting is kept in the file (`dynamics="0"` on the note).
- Scores are stored completely and without a limit. Before, the music of a score of 96 KB or more was not kept in the library, a full browser storage emptied every stored score, and the 31st score removed the oldest one. The music now lives in IndexedDB, existing entries move there on the first start, and "Saved" appears only after the write has finished. Opening a file no longer replaces an edited score of the same name.
- The iPad app exports, prints and opens `.mxl` without a server. Nothing happened on any export before, without a message; now the share sheet of the iPad opens with the file, and the print dialog with the paper of the score. Files that need a converter say so.
- The assistant carries out plain orders on the iPad and names what needs an AI provider. It answered every request with "Network error". It no longer asks there for a key that cannot be used.
- "Transponer a sol mayor" is answered in Spanish, not in French, and 移调到 G 大调 is understood.
- Playback works on the iPad without a server. It failed with "Failed to load MIDI.", also during note entry, and a score without notes could not be played at all.
- Save As works in the desktop app: it asks for a place and a format (`.musicxml`, `.mxl`, `.nxn`), and Save writes the same file again. In the browser and on the iPad it asks for the name in the app.
- Closing a score, opening another one and quitting ask first when the last changes could not be stored.
- `File > Project folder…` chooses the folder for additional `.nxn` copies again.
- Removed scores go to a Trash and can be restored; deleting for good asks first.
- The desktop app keeps its library and settings from start to start. It used another local address on every start, and browser storage belongs to one address, so each start began empty. Scores that earlier versions left behind are added to the library once.

### Changed

- The desktop apps no longer ask GitHub for the latest Release when Impressum or the privacy policy are opened. The answer was cached inside the installed app, which is read-only on Linux (`/opt/nex-note`) and signed on macOS; found by a Linux test of the Omarchy package.
- The AI settings popover stays inside the window: it opened to the left of its button beside the logo and ran off the screen on the website, and it now scrolls when it is taller than the space below.
- Omarchy and Arch: every Release carries its `PKGBUILD`, and the website and release notes show `curl -LO …/PKGBUILD && makepkg -si` until `nex-note-bin` is on the AUR (registration there is paused).
- `npm run ship` stops before publishing if `main` or `devel` moved during the build, signs, notarizes and staples the DMG itself, and retries soundfont downloads.
- nex-note.com serves the playback instruments itself; the Browser Preview no longer loads them from gleitz.github.io.

## 0.1.0 - 2026-11-23 (Public Beta)

### Added

- Public Beta distribution. Releases come from `main` as a universal, Developer ID–signed and notarized macOS DMG and a Linux AppImage (plus the Omarchy/Arch package `nex-note-bin`, for now installed from the `PKGBUILD` attached to each Release), published on GitHub Releases by `npm run ship`; `npm run release:setup` guides through the one-time signing setup. See `docs/release.md`.
- Update Check for Releases: the app asks once whether to look for updates, then offers each new Release before downloading and installing it. No usage data is sent.
- The Developer App is now "Nex Note Dev" (own bundle id, settings and Linux launcher `nex-note-dev`), so it runs beside the Public Beta. It fast-forwards a clean `devel` checkout from origin at start and hourly, then rebuilds itself. Its first start copies the previous "Nex Note" settings and library.
- New website for nex-note.com in English and German: download buttons for the visitor's system, "Try in browser", formats, privacy and AI, FAQ, Impressum and privacy policy. Until the first Release is published it says "Public Beta – coming soon" and leads to the Browser Preview; the downloads appear on their own within about ten minutes of `npm run ship`. `/de` and `/en` open the page in that language, and the logo, tab and home-screen icons are the app icon. See `docs/website.md`.
- Keyboard presets for people who come from Sibelius or Finale: the selector beside the language menu offers `Nex Note / MuseScore`, `Sibelius (keypad)`, `Sibelius (laptop)` and `Finale (Simple Entry)`. A preset changes the note-entry keys only (values, accidentals, rest, tie, intervals, voices); see `docs/keyboard-shortcuts.md`.
- The AI panel has arranger quick actions above the input: four-part setting, jazz voicing, figured bass, reharmonize, piano accompaniment, chord symbols and a range check. A click sends the request, `Alt/Option`+click puts it into the input to edit. Requests such as "zweite Stimme", "counter-melody" or "SATB" now go to the arrangement workflow.
- More files open: uncompressed MuseScore (`.mscx`), Capella (`.cap`, `.capx`), Power Tab (`.ptb`), MEI, Overture, Guitar Pro 3 (`.gp3`, `.gtp`) and MIDI karaoke (`.kar`). Sibelius, Finale and Dorico files are answered with the export step that makes them openable.
- A PDF with several pages is read completely (only the first page was). A password-protected or damaged PDF, a missing Audiveris and a page without recognizable music each get a sentence that says so.
- Instrument Record has an input profile for a guitar amp connected over USB (Positive Grid Spark MINI, REACTOR 50): `Guitar amp · USB` beside `MIC REC` turns auto gain off, writes guitar notation and listens down to B1 for drop tunings and seven-string guitars. A single input with "Spark" in its name is chosen automatically; any other amp is chosen once and remembered with the profile. In this profile every pick writes a note, the same note picked again is written again without a pause, a hammer-on, pull-off or slide writes the new note, and overtones an octave, twelfth or fifth away are ignored until the next pick. Detection on the real amp is not verified yet; see `docs/development.md` under "Note Input Sources".
- Instrument Record reads strummed chords from the guitar amp: the recognition mode `Strummed chord` (amp profile, `Alt/Option+C` steps through the modes) writes up to six notes played together at once and moves on. The bass note and every note that is no overtone of a lower string are read reliably; a doubling at the octave or twelfth can be left out, and a loud overtone can appear as an extra chord note. Checked with synthetic signals only; see `docs/development.md` under "Note Input Sources".
- `npm run dmg:latest` builds a DMG of the latest commit into `dist/dmg/Nex Note-latest.dmg` without touching the working tree; the post-commit hook runs it in the background.
- Markings are typed at the cursor: one entry field for lyrics (`Cmd/Ctrl+L`), chord symbols (`Cmd/Ctrl+K`, with `Space`, `Tab` and `Cmd/Ctrl+6` to move on), dynamics and hairpins (`Alt/Option+Shift+D`), staff, system and expression text, rehearsal marks, tempo, key, time signature, clef, repeats, barlines, endings, octave and pedal lines. A key signature can start at any bar, a clef change belongs to one part, lyrics carry melisma lines.
- Note input shows a caret in the colour of the input voice at the position of the next note, and a bar with the armed note value, dot, accidental, voice, entry mode and tuplet; every field is clickable.
- A note typed or played in note input is on screen at once: the editor draws it at the caret's place in the frame after the key, and the engraved score takes its place when it has been drawn again. In a score of 2,048 notes that is under 90 ms instead of about a second. A rest, Delete, Undo and a value change still wait for the score to be drawn again.

### Changed

- The desktop apps run on Electron 45.4.1 (was 41, which no longer gets security fixes). macOS 13 Ventura is now the minimum for the Mac app; Electron dropped macOS 12. Saved AI keys use the asynchronous keychain calls and stay readable from earlier versions. Runtime dependencies (`next`, `@capacitor/ios`, `@xmldom/xmldom`, `sharp`, `postcss`) moved to patched versions.
- Playback: the playhead and the played-note highlight now stay on the note being heard (within one frame, no drift; measured in `docs/playback-sync.md`). One shared timeline drives sound, picture, metronome and start-from-selection. Positions are correct in 3/4, 6/8 and other non-4/4 bars, across tempo changes and repeats, and with swing. The output latency is compensated, the playhead follows the engraved notes instead of moving evenly through the bar, it no longer flashes to the end of the next bar at each barline, and it is drawn every frame outside React. Audio runs from a worker timer and keeps playing in hidden windows. Press to sound takes about 35 ms, start-from-selection no longer reloads the instruments, and the metronome follows tempo and time-signature changes. `npm run soundfonts:fetch` before a build bundles the instruments, so the first Play does not download them.
- Measures selected with the mouse are cleared by `Delete` and `Backspace` (only the toolbar and menu did that), and `Shift`- or `Cmd/Ctrl`-click on a further measure extends the measure selection instead of replacing it by one note.
- Stopping Instrument Record (`MIC REC` or MIDI) leaves note input when the recording had switched it on. It stayed on, so afterwards a digit only armed the next note value and measures could not be selected with the mouse.
- In note input `Left` and `Right` move from chord to chord. They stepped through the tones of the chord under the cursor in letter order, so after `Build chord` an arrow could stay on the same beat.
- Microphone Instrument Record reacts about 90 ms sooner: pitch detection read the older half of the analyser buffer instead of the newest samples.
- A PDF whose title page (or any page) has no staves opens: Audiveris rejected the whole file for that one page and the import failed. The readable pages are now exported from Audiveris' book file, and a notice names the skipped pages.
- macOS: after the last window was closed, opening a file from Finder, `open -a`, a second launch or `File > Open` did nothing while Nex Note kept running without a window. These now open a new window and load the file.
- A piano score with a pickup bar numbered 0 keeps its lower staff through edits: the stored file lost `<staves>` in its first bar with the second edit, the lower staff could no longer be written on and the note-input caret did not show there. A bar inserted before bar 1 leaves staves, brace and transposition on the first bar.
- While the score is drawn again after an edit, the caret and the bar frames of the previous drawing stay on screen.
- Copy and paste between parts that transpose differently keeps the sound: a flute phrase pasted into a clarinet in B flat is written a major second higher.
- A tempo typed as `Allegro q=120` keeps its word beside the metronome number, in the file as well; tempo marks of other programs in that form keep both on import.
- A slur over a selection that crosses a barline is written. After `Delete` and `Cmd/Ctrl+X` the rests that are left are selected at once, so the next key is not lost.
- Navigation: `Cmd/Ctrl+Shift+Left/Right` extends the selection by bars, `Alt/Option+Up/Down` crosses parts, `Cmd/Ctrl+Home/End` go to the top staff, the arrow keys leave a second voice where it ends, and in note input they keep the chosen voice.
- Bars from the keyboard, as in MuseScore: `Insert` puts an empty bar before the selection, `Cmd/Ctrl+B` appends one, `Cmd/Ctrl+Delete` deletes the bars of the selection. Deleting the first bar no longer loses clef, key and time signature, a bar added after a pickup is a whole bar, and new bars no longer repeat clef, key and time signature in the exported file.
- Outside note input `Cmd/Ctrl+Alt/Option+1`–`4` moves the selected notes to that voice (it only chose the input voice). In note input, and with a rest or nothing selected, it chooses the voice as before.
- A value key on a selected grace note changes the grace note; it used to rewrite the main note beside it. A rest typed on a unit of a half-note triplet keeps the unit's value, and a chord tone added to a tuplet unit behind a grace note stays in the tuplet.
- Outside note input the value keys, the dot and `Q`/`W` change the selected note or rest, as in MuseScore; they used to arm the next value only. `Alt/Option+Shift+Up/Down` moves a note by a step of the key (it moved an octave). `Backspace` in note input takes back the note just entered and puts the cursor on its place. A letter typed on a selected rest takes its octave from the note before it.
- `<` and `>` write hairpins over the selection, and the accent key is `Shift+V`, as in MuseScore; `Shift+.` (which types `>` on a US keyboard) no longer sets an accent. `Shift+N` (tenuto) and `Shift+O` (marcato) are added beside `Shift+-` and `Shift+6`.
- With a note selected, `Cmd/Ctrl+T` and `Cmd/Ctrl+M` open the entry field at the note instead of the Inspector.
- Mouse entry follows MuseScore: a click in note input adds a chord tone to a note of the armed value, replaces a note of another value and writes over a rest; it no longer inserts and pushes the bar when the pointer stands left of a notehead. `Shift`+click replaces, `Cmd/Ctrl+Shift`+click inserts, `Alt/Option`+click adds a chord tone.
- The mode buttons of the notation tools read `Standard`/`Replace`, `Chord`, `Keys`, `Pitch first` and `Lead sheet` instead of `INS`/`OVR`, `CHD`, `STEP`, `DUR` and `LEAD`; the status line names bar, beat, pitch and value instead of an onset fraction; the Inspector shows pitch, value, position, voice, stem and visibility of the selected note.

### Fixed

- In a score with a pickup bar the mouse preview was missing or drawn in the neighbouring bar, and a click could enter its note one bar late.
- After undoing a note entered with the mouse, the next click in that bar previewed a chord tone on the note that was gone and entered nothing.
- Undo during note input lost the input cursor, so later keys did nothing; Undo and Redo now keep it.
- `W` in note input lost the cursor; `Q`/`W` now change the note just entered and move the cursor past it.
- A shorter note value moved the rest of the bar earlier; the freed time now becomes rests.
- A finer value in one staff of a grand staff deleted notes of the other voice and of the bar.
- Three crashes when a pitch change reached a note that had become a rest.
- The saved MusicXML could spell rests differently from the score on screen.
- A grace note left in front of a rest was lost, together with its tuplet place, on reopening.

- In note input a value longer than the note at the cursor was rejected when notes followed in the bar; it now overwrites them, as in MuseScore.

- A letter typed on a triplet rest broke the triplet; `T` onto a triplet note wrote wrong values.
- Delete on a note with a grace note left a hidden gap in the bar.
- Paste rewrote tied notes elsewhere in the voice and could overfill a bar that held a tied chord.
- A tie could move onto a grace note, or stay behind after its second note was replaced.
- Undo of the first note of a voice in a bar lost the input cursor.
- The saved file could contain a stray `<backup>` that vanished on the next edit.

- A note typed after or into a triplet could respell or cut the triplet; a chord tone could get a different length than its chord.

- A bar added while entering notes could be saved with a wrong `<divisions>` value and reopen with wrong note lengths.
- Delete on a triplet note left rests of odd values; repeating or copying one tone of a chord could shift another voice.

- The score moved 12 px down as soon as a note was selected, so a mouse click could land two staff steps away from its preview.
- `Q`/`W` and the value keys on a triplet note broke the triplet; they now work inside it.
- A command-center command for a palette section did nothing while the notation tools were collapsed.

- In note input a letter typed in another voice only changed the pitch of that voice's note; it now writes the armed value and moves on.
- `Cmd/Ctrl+3` with the cursor at the end of the score replaced the last note.

- The mouse preview could change pitch and mode without the pointer moving, and under load a click then inserted a different note and pushed the bar's last note out.

- Every edit is faster in larger scores: the MusicXML export no longer copies and re-parses the whole score (about eight times faster at 4,096 notes).

### Changed

- `0` outside note input starts note input and writes the rest over the selected note, as in MuseScore (it used to insert a rest and push the bar's last note out).

- `R` outside note input repeats the selection after itself, as in MuseScore (it used to insert a rest and push the bar's last note out).
- Paste always overwrites the following music, as in MuseScore, Dorico and Finale.

- Playback sound: every part has its own place in the stereo picture and a share of a common room reverb; loudness follows the written dynamics with a wider range and is about 19 dB louder overall without clipping. Long notes of sustaining instruments (strings, winds, organ) hold for their written length instead of stopping after about three seconds, and notes end with a short fade instead of a click. The sustain pedal is played. Percussion staves sound (a built-in drum kit for General MIDI notes 35 to 81); they were silent. The metronome click is a woodblock. See "Sound" in `docs/playback-sync.md`.
- Parts get the instrument they name: 21 more instrument names and MIDI programs map to the bundled sounds, and a part without a sound of its own no longer falls back to the piano when the file names its program.
- A note clicked in the score sounds at once and at its sounding pitch in transposing parts; it used to wait for the playback data to load.
- When MuseScore is not installed, or on the iPad, the built-in playback renderer now plays accents, staccato, marcato, sforzato and dynamics like the MuseScore rendering does.
- Entering a note with the mouse or pen draws the score once instead of twice, so large scores respond about twice as fast after a click (4,096 notes: about 2.3 s of blocked time instead of 4.9 s on the development server). Changing the note value and moving the pointer over a large score are faster as well.
- The header stays on one line: below 1200 px (and on the iPad in portrait) the provider, language and keyboard-preset controls move into an overflow menu at the right end. The notation toolbar scrolls sideways instead of cutting buttons off. Every control shows a focus ring when reached with the keyboard, and buttons are at least 44 px high on touch screens.
- Note input bar, on-score input overlay, welcome screen and upload area have larger text and stronger contrast; the colour of voice 2 is a clearer blue-violet.
- `Cmd/Ctrl+T`, `M`, `N` and `W` no longer fire while typing in a text field.

### Fixed

- After a click or Undo the mouse preview could show, and a click could be placed on, the score as it was before the edit while the new score was still being drawn. The preview now waits for the new drawing, and a click in that moment is ignored instead of entering a note in the wrong place.
- The played-note highlight is centred on the sound (about half a frame early or late) instead of trailing it by up to one frame.
- An embedded score (iframe) could stay on its loading bar and never show the music.
- `Esc` closes the command center even before its search field has focus; the provider menu no longer lays its entries out in a row.
- Playback could fail when MuseScore crashed on exit although it had already written a complete MIDI file; the file is now used.
- Transposing a range in a part with tablature left the tablature on the old frets.
- Paste into a grand staff or several parts could put all lanes into one staff; each copied staff now lands on its own staff.
- Copy over bars with different internal grids could change note lengths in the pasted music.
- Cut removed the selection even when copying it had failed.
- Transposing a selection that spans several staves or voices moved only part of it.
- A tie could stay on a note whose partner was replaced by a rest; rests in 6/8 and other compound metres were split on the quarter-note grid.
- A note could keep the written value of its old length after an edit (a quarter shown as a half).
- A dotted half note on beat 1 of a 4/4 bar was split into two tied notes.
- Inserted bars could share an internal id with an existing bar, which changed note lengths; rests beyond the end of the last bar were appended to it.
- The saved MusicXML could carry a `<divisions>` value that no longer matched the bar's notes, so the file reopened with different lengths.

### Validation

- 1,689 unit tests, including a seeded entry fuzzer over six synthetic scores; build; `e2e/notation-tools.spec.ts` (51) in Chromium; Electron package build and verify; `ipad:sync` and `ipad:doctor`. 14 tests of `e2e/app.spec.ts` already failed before these changes and are tracked in `docs/note-entry-mastery-ledger.md` (F15).
- 2026-11-15 (sound, speed, core and interface pass): 2,132 unit tests; build; the complete `smoke` and `regression` end-to-end projects in Chromium: 298 passed, 3 failed, 6 skipped. The three failures: `e2e/notation-tools.spec.ts` "eight-bar keyboard replacement ..." (F55 in `docs/note-entry-mastery-ledger.md`, passed in the run before) and two playback probe scenarios over the playhead drift budget (`small` 5.5 against 5 ms/min, `start from a selected note` 30.8 over nine notes; see `docs/playback-sync.md`). `electron:refresh` with package verify, `ipad:sync` and `ipad:doctor` passed; nothing was tried on a physical iPad or on Linux.

## 0.1.0, earlier changes (collected since 2026-10-02)

### Added

- Linux (Omarchy/Hyprland) desktop app: native Wayland, tiled frameless window, installer/update/uninstall scripts, `nex-note` launcher, MIME types and icon entry.
- Vector A4 PDF export (File > Export PDF..., Ctrl+Shift+E) and Export All Parts (ZIP).
- Per-part playback mixer (volume, mute, solo).
- Selectable notation font (Bravura default, Petaluma, Gonville), applied at next start.
- Offline-first playback samples via `npm run soundfonts:fetch` (FluidR3_GM).
- MIDI port rescan on a 3-second timer and window focus for unreliable ALSA/PipeWire hotplug events.

### Fixed

- Files passed on the command line or opened from the file manager were lost when sent before the renderer had registered its listener; delivery now waits for a renderer-ready signal.
- Menu accelerators did not fire on Linux with the native menu bar hidden; the main process now handles file, zoom, find and command-center shortcuts.
- Shortcut labels showed Cmd/Option on Linux in many places; they are now formatted centrally in `translate()`.
- Print/PDF output used US Letter with a dark page margin; it now uses A4 with zero page margin.
- Removed a stale machine-specific MuseScore path.

### Validation

- 1,135 unit tests pass. Verified in the packaged Linux app with a synthetic score: window class and native Wayland, command-line file open, key chords reaching the main process, export handler output (A4, tagged, vector). The GTK save dialog and mixer/notation-font menus were not exercised by hand.

## 0.0.7 - 2026-07-25

### Changed

- Plain Arrow Up and Arrow Down now always move pitch chromatically by exactly one semitone throughout Note Input.
- The duration-first prepared-pitch cursor now uses the same chromatic behavior as active existing notes and chord tones instead of moving by diatonic staff steps.

### Validation

- Added hook and browser regressions for the prepared cursor sequence C4 → C-sharp4 → D4 → C-sharp4 without committing score content.

## 0.0.6 - 2026-07-25

### Fixed

- Arrow Up and Arrow Down now repitch the active individual tone in a chord created during the current Note Input session.
- Chromatic transpose commands carry pitch identity as a fallback when subsequent chord insertion has regenerated the active tone's semantic entity ID.
- The transposed tone is resolved back to its canonical entity so repeated arrow presses keep only that chord tone active.

### Validation

- Added hook and browser regressions that build a C–E–G chord through the visible interval-entry workflow, repitch only the active G to G-sharp, and restore it with the next keypress.

## 0.0.5 - 2026-07-25

### Fixed

- Arrow Up and Arrow Down in Note Input now transpose every pitched note in an explicit multi-note or chord selection together instead of collapsing the edit to one active tone.
- Repeated chromatic-arrow presses keep the complete moved selection active.

### Validation

- Added hook and browser regressions for multi-note Note Input transposition, including repeated keypresses and selection preservation.

## 0.0.4 - 2026-07-25

### Fixed

- Re-entering Note Input now promotes the currently selected existing note to the active input note, so Arrow Up and Arrow Down repitch that note instead of a stale note from an earlier input session.
- Local app launch verification now distinguishes the packaged Nex Note build from a stale Electron development wrapper registered under the same display name.

### Validation

- Added unit, browser, and packaged Electron coverage for selecting a different note between Note Input sessions and repitching it chromatically.

## 0.0.3 - 2026-07-25

### Fixed

- Arrow Up and Arrow Down now repitch the active existing note by one chromatic semitone per press in Note Input, even when input-by-duration is armed, while preserving prepared-pitch navigation when no existing pitched note is active.

### Validation

- All 992 unit and integration tests pass.
- The focused browser regression and the Next.js production build pass.

## 0.0.2 - 2026-07-23

### Changed

- Added MuseScore-style multi-note selection feedback so every selected chord tone remains visibly active.
- Added live ghost-note feedback while dragging notes vertically.
- Changed replace dragging to repitch the addressed note or chord tone in place instead of creating another event.
- Restored first-note and repeated multi-note mouse entry, including Guitar + TAB synchronization.
- Improved contextual TAB voicing and standard-notation octave mirroring.
- Prevented menus, dialogs, and other interactive overlays from leaking pointer events into the score.
- Upgraded Next.js to 16.2.11 and refreshed security overrides; the production dependency audit is clean.

### Validation

- 991 unit and integration tests pass.
- Coverage gates pass at 85.59% lines, 78.13% branches, and 86.74% functions.
- The production build and all 30 browser smoke tests pass.
- Long-form chord and score-transformation stress workflows pass with updated rhythmic-anchor fixtures.
- The MuseScore 4.7.3 roundtrip harness exits successfully with `passed-with-local-musescore-limit`; the local MuseScore installation remains intermittently crash-unstable on source baselines.
