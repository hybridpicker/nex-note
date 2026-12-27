# Arrangement Feature Matrix

Created: 2026-11-04 (iteration 0). Owner document for the **Completeness** half of the
[arrangement and note-entry program](arrangement-note-entry-iteration-prompt.md). The
[iteration ledger](arrangement-iteration-ledger.md) records every change to this table.
Entry-precision rows remain in the [note input parity matrix](note-input-parity-matrix.md).

## How to read this table

- Status values: `PASS`, `PARTIAL`, `MISSING`, `BLOCKED` (with a named external dependency).
- A row is `PASS` only when every applicable column is `PASS` and has automated evidence.
  `n/a` marks a column that does not apply musically.
- **Undo/Redo.** Every editor, palette, inspector and AI action goes through
  `onApplyCommands`, then `hooks/useScoreDocument.ts` `applyCommands`, then
  `executeHybridCommands` and `executeCoreCommands`. Each accepted batch is one history entry,
  using derived inverse commands where they exist and a snapshot otherwise. `1 entry` below
  means this path. Whether Redo restores the batch exactly has to be proven per workflow.
- **Render.** The column covers page view, continuous view, print preview and PDF. It is
  `PASS` only with a rendered test in all four. `unverified` means no rendered evidence exists
  for this capability yet.
- **Playback** has two paths. The primary path exports MusicXML and renders MIDI with the
  MuseScore CLI (`app/api/midi/route.ts`). The fallback is the client-side
  `lib/midi-export.ts` builder, which also makes the MIDI and audio export and all sound on the
  iPad. It plays dynamics, articulations, pedal, tremolos, ornaments, arpeggios, glissandos,
  fermatas, tempo changes, repeats and jumps. `MS` means the capability sounds only through the
  MuseScore path. That counts as `PARTIAL` because the fallback ignores it.
- **MusicXML** means nex-note export and reimport, plus a reopen in the MuseScore CLI harness
  (`npm run smoke:musescore-roundtrip`). External reopen evidence is still
  `PARTIAL / local MuseScore crash classified` for every row (see the parity matrix,
  Milestone 6).
- Source of each finding: an iteration-0 read-only code survey on 2026-11-04 at `c419c97`
  plus local `838063d`. Entries marked *suspected* are survey findings that the selecting
  iteration must first reproduce with a failing test.

Abbreviations:

| Short | Path |
| --- | --- |
| CCE | `src/score-core/commands/core-command-executor.ts` |
| EXP | `src/musicxml-adapter/export/export-core-to-musicxml.ts` |
| IMP | `src/musicxml-adapter/import/import-musicxml.ts` |
| UNE | `hooks/useNoteEditor.ts` |
| CC | Command Center |
| INS | `components/ScoreInspector.tsx` |
| PAL | `components/EditPalette.tsx` |
| NIT | `components/NoteInputToolbar.tsx` |

## Summary

| Status | Rows |
| --- | --- |
| PASS | 33 |
| PARTIAL | 14 |
| MISSING | 0 |
| BLOCKED | 0 |
| Total | 47 |

## Score and parts

| # | Capability | Core model | Keyboard path | Mouse path | Undo/Redo | Render | Playback | MusicXML | Automated evidence | Status | Next action |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| S1 | Add, remove, rename, reorder parts; instrument change within a part | `arrangeParts` (add, remove, reorder, replace, rename); `setPartName`, `setPartTranspose`. `setInstrumentChange` writes only the words "Instrument: X" | `Edit > Instruments…` dialog by arrow keys; CC | dialog; INS parts section | 1 entry | rendered in e2e | the transposition of a mid-part change in a file is played | parts round-trip; a change of transposition is modeled, `<instrument-change>` is kept | `part-arrangement`, `e2e/instruments` | PARTIAL | Setting an instrument change within a part, and its sound |
| S2 | Transposing instruments; concert vs transposed view; per-part key signatures | `setConcertPitch`; `chromaticTranspose`/`diatonicTranspose`; each part gets its own key signature from the sounding key | CC "concert pitch" | status bar button; INS transposition fields | 1 entry | rendered in e2e | sounding pitch | `<transpose>` incl. `octave-change` PASS; file and paper stay transposed | `concert-pitch`, `part-key`, `transposing-playback`, `e2e/concert-pitch` | PASS | none |
| S3 | Staff types: single, grand staff, TAB paired with notation, unpitched percussion, one-line rhythm staff | single, grand staff, linked TAB, drum staff (`NoteEvent.unpitched`, `PartNode.drums`). One-line staff: no evidence found of a way to set it | letters for drums, TAB keys | New Score and Instruments dialogs, drum pads | 1 entry | rendered in e2e | drums sound | unpitched and staff-details kept | `drums`, `unpitched-percussion-roundtrip`, `guitar-tab-semantics`, `e2e/drums`, `e2e/guitar-tab-sync` | PARTIAL | Choose the line count of a staff (one-line rhythm staff) |
| S4 | Part extraction with part layout, multi-measure rests, cue notes | part view (`src/score-core/part-view.ts`) with collected rests; `setPartLayout`; `lib/part-extraction.ts`, `lib/parts-archive.ts`; cue notes | CC (show part, print all parts) | `Score or part` list; INS "Open extracted part"; Electron menu (ZIP, PDF) | 1 entry | rendered and printed in e2e | n/a | page and breaks per part kept in the file; parts export | `part-view`, `part-extraction`, `parts-archive`, `e2e/part-view` | PASS | Cue-size staves (see L4) |
| S5 | Score order and bracket/brace grouping | `PartGroup` (symbol, barline joining), set by `arrangeParts` | `Edit > Instruments…` dialog; CC | dialog: by hand or by family | 1 entry | rendered in e2e | n/a | `<part-group>` both ways | `part-arrangement`, `e2e/instruments` | PASS | none |

## Structure

| # | Capability | Core model | Keyboard path | Mouse path | Undo/Redo | Render | Playback | MusicXML | Automated evidence | Status | Next action |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| T1 | Key signature change at any barline, mid-score and per part | `setKey {fifths, measureNumber}` from any bar, all parts, transposed per part | `Shift+K` or `Alt+Shift+K`: `D`, `f#m`, `3b` | typed field; INS presets (6 major keys) | 1 entry | rendered in e2e | n/a | per-measure `<key>` PASS | `inline-entry`, `part-key`, `e2e/entry-popover` | PARTIAL | Independent key for one part (`setKey` takes no part); all keys as INS presets |
| T2 | Time signature change, pickup, irregular/additive meters, cut/common time | `setTimeSignature {measureNumber, beatGroups, symbol}` with rebarring; pickup at score creation (`lib/new-score.ts`) and by splitting a bar | `Alt+Shift+M`: `3/4`, `3+2/8`, `c`, `c\|` | palette and INS presets, C and ¢ among them | 1 entry (inverse) | rendered by OSMD | MIDI time signature honored | beats, beat-type, `3+2`, implicit and `symbol` PASS | `measure-timing`, `rhythm-speller`, `note-entry-advanced`, `score-roundtrip-golden`, `measure-repeat`, `inline-entry` | PASS | Different meters at the same time |
| T3 | Clef change at measure start and mid-measure | `setClef` (G, F, C) at a bar or at a note inside it, per staff and part; `removeClefChange` | `Alt+Shift+C`: `treble`, `bass`, `alto`, `tenor`, `soprano`…, with `8va`, `8vb`, `15ma`, `15mb` | typed field; INS Treble/Bass/Alto | 1 entry | rendered in e2e | n/a | clefs inside the bar and `clef-octave-change` PASS | `clef-inside-bar`, `clef-octave-change`, `e2e/entry-popover` | PASS | Choosing octave and percussion clefs for an existing staff |
| T4 | Tempo marks, tempo text, metric modulation, gradual tempo changes | `addTempoText` at any note, with `equals` for a modulation (2026-12-26); `setTempo` for the opening; `rit.`/`accel.` with a dashed line | `Alt+Shift+T`: `Allegro q=96`, `q=e.`; `Alt+Shift+O`: `rit. --` | palette, inspector | 1 entry | rendered in e2e | discrete, gradual and modulated changes followed | `<metronome>` with a number or a second note value, `<sound tempo>` PASS | `core-command-executor`, `playback-cursor`, `inline-entry`, `metric-modulation`, `e2e/mixer-sound` | PASS | n/a |
| T5 | Repeats, 1st/2nd/3rd endings, D.C., D.S., Segno, Coda, Fine, To Coda | repeats at any bar, endings 1–9, `addSegno`/`addCoda`/`addToCoda`/`addFine`/`addDacapo`/`addDalsegno` | `Alt+Shift+R`: `\|:`, `:\|`, `1.`, `segno`, `To Coda`, `D.S. al Coda` | typed field; INS repeats and endings; PAL barlines | 1 entry | rendered in e2e | repeats, endings and jumps followed by playhead and both renderers | repeats, endings, segno, coda and jumps with `<sound>` PASS | `inline-entry`, `playback-jumps`, `playback-measure-order`, `e2e/job-lead-sheet` | PASS | Jump and marker buttons in PAL |
| T6 | Insert, delete, split and join measures with renumbering | PARTIAL: `insertMeasureAfter`, `deleteMeasure`, `renumberMeasures`. `splitMeasure` and `joinMeasures` (`src/score-core/split-measure.ts`) since 2026-12-25. Since iteration 19 an inserted bar is plain (no cloned repeats, endings or breaks) and layout hints shift with insert/delete | CC only | INS measure section | 1 entry (snapshot) | unverified | n/a | PASS | `inverse-commands`, `score-document-history`, `note-entry-workflows`, `insert-measure-structure`, `split-measure`, `e2e/bars` | PASS | Joining past the time signature is refused |
| T7 | Multi-measure rests | imported and exported; collected in a part view. `setMultiMeasureRest` has no UI | choose a part (CC) | `Score or part` list | 1 entry | rendered in the part view | n/a | `<multiple-rest>` both ways | `music-survives`, `part-view`, `core-command-executor`, `e2e/part-view` | PARTIAL | Set or break a multi-measure rest in the score itself |
| T8 | System and page breaks, rehearsal marks, measure numbers | `setSystemBreak`, `setPageBreak`, `setMeasureLayoutHint`, `addRehearsalMark`, `addRehearsalMarksEvery`; bar numbers per system, per bar or none (`PageSetup.barNumbers`) | `Enter`, `Cmd/Ctrl+Enter` (breaks); `Cmd/Ctrl+M` (rehearsal) | INS, Page Setup | 1 entry | breaks rendered in e2e | n/a | `<print new-system/new-page>`, staff distance, rehearsal PASS | `page-setup`, `written-breaks`, `system-marks`, `e2e/system-breaks` | PASS | Numbers every five or ten bars (MusicXML has no such setting) |

## Pitch and rhythm

| # | Capability | Core model | Keyboard path | Mouse path | Undo/Redo | Render | Playback | MusicXML | Automated evidence | Status | Next action |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| P1 | All durations from longa to 128th, single and double dots | `durationType`, `isDotted`, `dotCount`; double dots and 128ths since 2026-12-25 | `1`–`9` (64th to longa), `.` (a new value clears the dot, as in MuseScore), `Q`/`W`, `Shift+Q`/`Shift+W` | NIT duration buttons incl. breve and longa | 1 entry | unverified | MS + fallback | single and imported multiple dots round-trip (`dotCount`, iteration 9) | `note-duration-command`, `score-input-resolvers`, `rhythm-speller`, `double-dot`, `short-values`, `e2e/short-values`, `entry-matrix` (eighths, sixteenths, dotted pairs, 3/4, 6/8) | PASS | none |
| P2 | Tuplets of every ratio incl. nested and cross-beat, bracket/number styles | `TupletSpan` with bracket/showNumber, `addTuplet`, nesting to 4 levels, `setTupletStyle`, range conversion; any value inside; one bar and one voice only | `Cmd/Ctrl+2`–`9` (the active value is the total length, as in MuseScore) | NIT ratio buttons; AdvancedNoteInput custom ratio; bracket and number in INS | 1 entry | print preview and PDF tested for nested tuplets | MS + fallback | full | `nested-tuplet-render`, `note-entry-advanced`, `entry-split-values`, `entry-matrix`, `tuplet-style`, `e2e/tuplet-style`, `e2e/notation-tools` | PASS | - |
| P3 | Ties within and across barlines and systems; tie chains through chords | PASS: `tieStart`, `toggleTie`, `setTiePlacement`; export pairs ties by pitch across barlines and chords | `T`; a keyboard value longer than the rest of the bar is split and tied at the barline (iteration 7) | PAL ties; INS placement | 1 entry | unverified across systems | MS + fallback | PASS | `inverse-commands`, `note-entry-workflows`, `entry-matrix` (barline splits), `e2e/notation-tools`, `e2e/dunhill-old-abbey-stress` | PARTIAL | Rendered tie across a system break in page/continuous/print |
| P4 | Grace notes: acciaccatura and appoggiatura, single and grouped | PARTIAL: `GraceNoteLink.slash`, `addGraceNote`, `moveGraceNote`, `removeGraceNote`, groups. `/` writes a slash, CC "note-appoggiatura" none | `/` | NIT button; AdvancedNoteInput grace sequence | 1 entry | rendered in e2e | MS + fallback | `<grace slash>` PASS | `note-entry-advanced`, `core-command-executor`, `e2e/notation-tools` | PASS | none |
| P5 | Chords any size in any voice; four voices per staff; cross-staff notes and beams | PARTIAL: `insertNoteAt.asChord`, `ChordGroup`, input voices 1–4 mapped per staff to stored MusicXML voices (`src/score-input/voice-mapping.ts`, iteration 4: a MuseScore/Finale left hand stored as voice 5 is input voice 1). One voice may go over two staves since 2026-12-26 (`src/score-core/cross-staff.ts`, `moveToStaff`): each staff holds its notes in a voice of the same number, beams and tuplets link them, the file writes one voice | `Shift+A`–`G`, `Alt/Option+1`–`9`, `Cmd/Ctrl+Alt/Option+1`–`4` | pointer entry, voice selector | 1 entry | unverified | MS | chord/voice/staff PASS; cross-staff beams, tuplets and slurs both ways | `score-input-resolvers`, `snap-point-contract`, `e2e/note-entry-quality`, `voice-mapping`, `entry-matrix`, `cross-staff-beams`, `e2e/cross-staff`, `e2e/notation-tools` (voice-5 keyboard and mouse) | PASS | Ties from one staff to the other |
| P6 | Enharmonic respelling; chromatic/diatonic transposition by interval and by key; octave transposition | PARTIAL: `changeNotePitch`, `transposeChromatic`, `transposeRangeChromatic`, `transposeDocumentChromatic`. `transposeByInterval` (`src/score-core/transpose-interval.ts`) spells by interval, to a key or within it, since 2026-12-25 | `J`, ArrowUp/Down, Shift/Cmd+Arrow | PAL ±1/±2/±7/±12; INS range ±2/±12 | 1 entry | rendered `J` in e2e | MS | n/a (pitch data) | `accidentals`, `inverse-commands`, `e2e/notation-tools` | PASS | `transpose-interval`, `e2e/transpose` |
| P7 | Octave lines 8va, 8vb, 15ma, 15mb | `addOttava` 8va/8vb/15ma/15mb; ends movable | `Alt+Shift+O`: `8va`, `15mb`; `Shift+Left/Right` for the end | typed field; line handles | 1 entry | rendered in e2e | notes are stored at sounding pitch | direction, size and stop PASS | `ottava-direction`, `inline-entry`, `e2e/job-piano-study` | PASS | Palette buttons |
| P8 | Tremolo (single and two-note), arpeggio, glissando, portamento | `toggleNoteMark` (one-note tremolo, arpeggio), glissando straight or wavy; `addTremolo` for two notes has no UI; portamento: no evidence found | CC by name | PAL ornaments and playing sections | 1 entry | rendered by OSMD | tremolo, arpeggio and glissando in both paths | both ways | `note-marks`, `midi-ornaments`, `midi-fallback-expression` | PARTIAL | Two-note tremolo in the UI; portamento |
| P9 | Rests of every duration, full-measure rest, invisible rest | `insertRest`, `insertRestAt`, `replaceWithRest`, `setNoteHidden`; `measureRest` in new, emptied and cleared bars | `R`, `0`, `V`, `Cmd/Ctrl+Shift+Delete` | NIT; CC | 1 entry | rendered in e2e | n/a | `print-object="no"` PASS; `measure="yes"` kept | `core-fix-paste-ties-rests`, `hidden-notes`, `doctor-full-measure`, `core-command-executor`, `e2e/hidden-notes` | PASS | None |
| P10 | Beaming control: break, join, feathered | `setBeam` (break, join, off); default groups by meter; cross-staff beams; feathered beams only kept | CC beam commands | PAL beams | 1 entry | rendered in e2e | n/a | `<beam>` both ways, `fan` kept | `beam-edits`, `default-beams`, `kept-notation`, `e2e/entry-popover` | PARTIAL | Set feathered beams |

## Expression and articulation

| # | Capability | Core model | Keyboard path | Mouse path | Undo/Redo | Render | Playback | MusicXML | Automated evidence | Status | Next action |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| E1 | Dynamics ppp–fff, sfz, fp, rf and combinations; hairpins as lines and text | `addDynamic` (`pppp`–`ffff`, sf, sfz, fp, rf …), `addWedge`, `addTextLine` (`cresc.`, `dim.`) | `Alt+Shift+D`; `<`, `>`; `Alt+.`/`Alt+,` | typed field; PAL, NIT, INS | 1 entry | rendered in e2e | dynamics and hairpins in MS + fallback | dynamics and wedges PASS | `direction-part-scope`, `direction-staff-roundtrip`, `midi-fallback-expression`, `e2e/entry-popover` | PASS | Buttons for the dynamics beyond `pp`–`fff` and `sfz` |
| E2 | Articulations: staccato, staccatissimo, tenuto, accent, marcato, combinations | `toggleArticulation`, placement | `Shift+S`, `Shift+V`, `Shift+N`, `Shift+O`; staccatissimo via own key | PAL, NIT, INS | 1 entry | rendered in e2e | MS + fallback | PASS | `keyboard-layout`, `user-visible-note-editor`, `e2e/notation-tools`, `e2e/app` | PASS | Default key for staccatissimo |
| E3 | Fermata, breath mark, caesura | fermata via `toggleArticulation`; breath mark and caesura via `toggleNoteMark` | CC; own keys | PAL, NIT (fermata) | 1 entry | rendered by OSMD | fermata in MS + fallback; breath and caesura: no evidence found | PASS | `note-marks`, `playback-fermata-playhead`, `e2e/notation-tools` | PASS | Breath and caesura in playback |
| E4 | Ornaments: trill with extension line, mordent, inverted mordent, turn | `toggleNoteMark`: trill, mordent, inverted mordent, turn, inverted turn, trill with line over the selection (`until`) | CC by name | PAL ornaments | 1 entry | rendered by OSMD | both paths, as measured in MuseScore 4 | ornaments both ways | `note-marks`, `midi-ornaments`, `e2e/entry-popover`, `e2e/job-piano-study` | PASS | A line that begins or ends on another voice |
| E5 | Slurs within and across systems, nested, direction | `SlurSpan` with numbers (nesting), `setSlurPlacement`, movable ends | `S`; `Shift+Left/Right` for the end | NIT; INS placement; line handles | 1 entry | rendered in e2e; across systems: no evidence found | n/a | PASS | `span-ends`, `import-slur-across-barline`, `e2e/span-handles` | PASS | Rendered test of a slur across systems |
| E6 | Pedal marks with start/stop and retake | `addPedalSpan` start/stop, movable ends; `change` kept from files; no retake command | `Alt+Shift+O`: `ped` | typed field; line handles | 1 entry | rendered in e2e | fallback sustains | start/stop/change PASS | `direction-staff-roundtrip`, `midi-fallback-expression`, `e2e/entry-popover` | PARTIAL | Retake (`change`) entry |
| E7 | Staff text, system text, expression text, playing techniques | `addWords` (staff text, `system` flag), `addExpressionText`, at the onset of the note; playing techniques as note marks | `Cmd/Ctrl+T`, `Cmd/Ctrl+Shift+T`, `Cmd/Ctrl+E` | typed field; INS; PAL playing | 1 entry | rendered in e2e | text has no effect (tempo words excepted) | `<words>` PASS | `inline-entry`, `direction-part-scope`, `e2e/entry-popover` | PASS | none |

## Lead sheet and rhythm section

| # | Capability | Core model | Keyboard path | Mouse path | Undo/Redo | Render | Playback | MusicXML | Automated evidence | Status | Next action |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| L1 | Chord symbols: extensions, alterations, slash chords, polychords, N.C.; transposition with the part | harmony direction, `setHarmonyAt`, `addChords`; `Transpose…` and whole-score transpose move symbols; polychords: no evidence found | `Cmd/Ctrl+K` (`Space`, `Tab`, `Cmd/Ctrl+6`) | NIT chord field; double click | 1 entry | rendered in e2e | chord symbols can sound (`chord-symbol-playback`) | root, kind, bass, `<degree>` and N.C. both ways | `harmony-no-chord`, `chord-symbol-playback`, `transpose-interval`, `e2e/entry-popover` | PARTIAL | Polychords; arrow and palette transposition of notes leaves chord symbols |
| L2 | Slash notation, rhythmic slashes with stems, kicks above the staff | `notehead: 'slash'`, `fillSlashMeasure` (all selected bars and staves), `setNotesSilent` (assistant only); kicks above the staff: no dedicated evidence found | `Cmd/Ctrl+/`, `Shift+X` | NIT slash button | 1 entry | rendered in e2e | slashes sound unless muted by the assistant | `<notehead>slash` and silent notes PASS | `silent-notes`, `e2e/bar-repeat`, `e2e/feedback-assistant` | PARTIAL | Kicks above the staff; mute control outside the assistant |
| L3 | Lyrics: verses, hyphenation, melisma extenders, elisions | `lyrics[]`, `setLyricLine`, verses, hyphens, extenders; elisions only kept | `Cmd/Ctrl+L`: `Space`, `-`, `_`, `Down` next verse | typed field; INS lyrics fields | 1 entry | rendered in e2e | n/a | verse, syllabic, `<extend>`, `<elision>` PASS | `lyric-extend-elision`, `e2e/entry-popover`, `e2e/job-lead-sheet` | PARTIAL | Typing an elision |
| L4 | Cue notes and cue-size staves | `setCueNote` (notes and chords, not rests); no cue-size staves | CC "cue" | CC | 1 entry | cue size: no evidence found | cues are silent, as in MuseScore | `<cue/>` round-trip PASS | `cue-note-command`, `double-dot` | PARTIAL | Cue-size staves |
| L5 | Guitar: TAB, fingering, string numbers, capo, bends, hammer-on, pull-off, slide, vibrato, palm mute, let ring | `NoteEvent.guitar`, linked TAB, techniques (hammer-on to let ring), bend size, `addFingering`, `setCapo` | TAB keys, `Alt/Option+1`–`6`; `Alt+Shift+F`; `Capo 2` as staff text | NIT techniques and tuning; CC bends | 1 entry | rendered TAB in e2e | capo raises the sound; techniques: no evidence found | `<technical>` incl. bend-alter and tap PASS | `guitar-tab-semantics`, `guitar-marks`, `capo`, `e2e/job-guitar` | PASS | Techniques in playback |

## Arranging workflow

| # | Capability | Core model | Keyboard path | Mouse path | Undo/Redo | Render | Playback | MusicXML | Automated evidence | Status | Next action |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| W1 | Copy, cut, paste, paste-with-transposition across parts, staves, voices | `ScoreClipboardPayload` (several parts in `below`, marks, fingerings), `pasteContent` (overwrite and insert), written pitch follows the transposition of the target; linked TAB is filled from the notation (2026-12-26) | `Cmd/Ctrl+C/X/V` | PAL selection actions | 1 entry (cut = copy + delete) | unverified | n/a | n/a | `note-entry-workflows`, `note-entry-advanced`, `note-editor-selection` | PASS | Selection filter for a paste |
| W2 | Explode a chord staff into parts; implode parts into one staff | `spreadStaff` and `joinStaves` (`src/score-core/spread-staves.ts`) write into existing staves; staves are added with `arrangeParts` | CC `staves-*` | CC | 1 entry | rendered by OSMD | n/a | ordinary notes | `spread-staves` | PARTIAL | Add the missing staves in the same step |
| W3 | Fill a range with slashes or rests; duplicate a passage n times | `fillSlashMeasure` over every selected bar and staff; delete leaves rests; repeat selection (`pasteContent`) | `Cmd/Ctrl+/`, `Delete`, `R` (once per press), `Cmd/Ctrl+D` | click a bar; CC; PAL | 1 entry | rendered in e2e | n/a | n/a | `note-entry-repeat-selection`, `note-entry-workflows`, `e2e/bar-repeat` | PASS | Repeat count |
| W4 | Swing playback; playback of repeats, dynamics, hairpins, articulations, tempo changes | `setSwing`; repeats and jumps unrolled, dynamics, hairpins, articulations, tempo changes in playback | CC swing commands | CC | 1 entry | n/a | MS + fallback | `<swing>` both ways | `playback-jumps`, `midi-fallback-expression`, `playback-tempo-changes`, `core-command-executor` | PASS | none |
| W5 | Mixer: instrument sound, volume, mute, solo per part | `lib/playback-mixer.ts` (kept per score on the device), `setPartSound` and `PartNode.soundId` (2026-12-26) | menus and sliders take the arrow keys | `components/PlaybackMixer.tsx`, popover and panel | sound: 1 entry; the rest is view state | n/a | 21 sounds, one for each shipped sample set; volume, mute and solo in playback and audio export | sound: `<instrument-sound>` and `<midi-program>` both ways | `playback-mixer`, `part-sound`, `midi-instruments`, `e2e/mixer-sound` | PASS | Volume and pan in the file |
| W6 | Export PDF of score and every part, MusicXML, MXL, MIDI; reopen in MuseScore CLI | score and all-parts PDF (one file, parts on own pages), parts ZIP, MusicXML, MXL, MIDI, audio | `Cmd/Ctrl+Shift+E` (Electron PDF); CC | File menu, Electron menu | n/a | print PDF tested | n/a | harness `npm run smoke:musescore-roundtrip`, local MuseScore crashes classified | `parts-archive`, `user-visible-exports`, `e2e/part-view`, `e2e/print-output`, `musescore-roundtrip-smoke` | PASS | One PDF file per part |

## Added rows (discovered needs)

| # | Capability | Core model | Keyboard path | Mouse path | Undo/Redo | Render | Playback | MusicXML | Automated evidence | Status | Next action |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| X1 | Keyboard layout independence (US-QWERTY, German/Austrian QWERTZ, UK) for every documented shortcut | PARTIAL: `src/score-input/keyboard-layout.ts` (layout map, US/UK/DE tables, stable codes) and layout-aware resolvers in `keyboard-resolver.ts` for letters, accidentals, articulations, digits, tuplets, history and the positional QWERTY piano. Open: macOS QWERTZ `Option+Shift+0` without a layout map (WebKit) | n/a | n/a | n/a | n/a | n/a | n/a | `keyboard-layout` (91 cases: 3 layouts x macOS/PC x with/without map), `user-visible-note-editor` (Shift+7, Option+digit TAB string), `e2e/notation-tools` (QWERTZ sharp, Undo/Redo) | PARTIAL | Run the scripted keyboard passages on all three layouts (backlog 14); the remaining WebKit gap needs a hardware-keyboard check on iPad |
| X2 | Held keys never repeat entry, edit or transport actions | PASS: `isRepeatableNavigationKey` guard in `useNoteEditor` `handleKeyDown`; Space and workspace keys already ignored `repeat` | n/a | n/a | n/a | n/a | n/a | n/a | `keyboard-layout`, `user-visible-note-editor` (held note/rest/Delete/N), `e2e/notation-tools` (held Space, held QWERTZ note key) | PASS | none |
| X3 | Measure-repeat signs (one-, two- and four-bar) | `MeasureNode.measureRepeat`, `setMeasureRepeat` (2026-12-26) | `%1`, `%2`, `%4` in the repeat field (`Alt+Shift+R`); CC | CC on the selected bars | 1 entry | rendered by OSMD | the repeated bars sound (`withRepeatedBars`) | start and stop with `slashes` both ways | `measure-repeat`, `e2e/bar-repeat` | PASS | A number above longer runs |
| X4 | Barline styles (double, final, dashed) at any barline | `setBarline` regular, double, final, dashed, repeat | `Alt+Shift+R`: `\|\|`, `\|]`; CC | PAL, NIT barlines | 1 entry | dashed and dotted patterns tested | n/a | PASS | `inline-entry-core`, `barline-patches`, `core-command-executor`, `inverse-commands` | PASS | Tick and other styles |
| X5 | Note visibility, color and size (cue size) per note | PARTIAL: `setNoteHidden`, cue size; `setNoteColor` (inspector, since 2026-12-26) | `V` | context menu, CC "note-hidden" | 1 entry | unverified | hidden notes sound | `print-object` PASS | `notation-doctor` | PASS | none |
| X6 | Score title, subtitle, composer, arranger, lyricist credits | `setTitle`, `setSubtitle`, `setComposer`, `setArranger`, `setLyricist` | CC (score setup) | INS, Page Setup, double click on title, subtitle, composer | 1 entry | rendered in e2e | n/a | title, `work-number`, creators | `new-score`, `score-architecture`, `lyricist`, `e2e/feedback-marks` (FB17) | PASS | - |

## Coverage note

Every catalog item from the program prompt has a row. Combined catalog items stay in one row
and are split only when an iteration needs a separate status: concert pitch (S2), staff types
(S3), endings and jumps (T5), breaks and numbering (T8), lyrics (L3), guitar (L5), mixer (W5),
export formats (W6). Recount the summary from the table whenever a status changes.
