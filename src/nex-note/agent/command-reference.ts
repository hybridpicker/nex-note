import { INSTRUMENT_DEFINITIONS } from '@/lib/new-score';
import { NOTE_MARKS, PLAYING_MARKS } from '@/lib/note-marks';
import { SCORE_COMMAND_REFERENCE } from '@/lib/score-command-reference';

/**
 * What an agent reads before its first change. The list the assistant's prompt shares comes last; what stands before
 * it is for agents only, which see whole bars and answer in whole bars.
 */
export const AGENT_COMMAND_REFERENCE = `WRITING NOTES: use writeMusic. It writes whole bars of one voice, in the words get_measures answers with:
- {"type":"writeMusic","corePartId":"part:P1","measureNumber":5,"staffIndex":1,"voiceId":1,"music":"quarter C5 staccato, eighth D5, eighth E5, half F#4+A4+D5 | quarter. Bb4, eighth A4~, half A4 | whole-bar rest"}
- "|" goes to the next bar, "," to the next note or rest. Every bar is filled exactly, with rests to its end; the answer says what is missing or too much. Up to 64 bars in one command.
- Length first: breve, whole, half, quarter, eighth, 16th, 32nd, 64th; "." and ".." are dots. Then the pitch (C5 is the C above middle C4; F#4, Bb3, C##5, Ebb4), a chord with "+", or "rest". An accidental is always written, whatever the key: in D major write F#5.
- Behind it, in any order: "~" on a pitch ties it to the next note; tuplet 3:2 on every note and rest of the tuplet ("eighth C5 tuplet 3:2, eighth D5 tuplet 3:2, eighth E5 tuplet 3:2" fills a quarter); slur-start, slur-stop; staccato, staccatissimo, accent, strong-accent (marcato), tenuto; fermata; lyrics in quotation marks: "Ky-" begins a word, "2.Ky-" is verse 2, "Ky- / 2.Glo-" both; "grace eighth B4" before its main note; slash-notehead; string/fret 2/3.
- It takes the place of what this voice has in these bars, with its slurs, articulations and lyrics. Dynamics, chord symbols, texts and the other voices stay. To change one bar: read it with get_measures, and send the line back with your change. Places such as "1/4" may stay in it or go.
- The left hand of a piano is staffIndex 2; use the voiceId that get_measures gives. Another voiceId (2 to 4) adds a voice. With a tablature staff below, write the notation staff: the tablature follows by itself.

CHANGING NOTES: changeNotePitch, deleteNote (leaves a rest), toggleArticulation and the like act on the note that begins at a place. insertNoteAt and insertRestAt are for single notes into rests. Careful: where a note stands already, insertNoteAt pushes it and everything behind it along, over the barlines to the end of the voice. To replace notes use writeMusic, to add a tone to a chord insertNoteAt with "asChord":true.

ANOTHER METER: setTimeSignature pours the music behind it into bars of the new length, so the number of bars changes and notes are tied over the barlines. To keep bar for bar instead, put writeMusic for these bars behind it in the same list, and deleteMeasure for what is left at the end.

HOW COMMANDS ARE CHECKED: every one is tried in order on the score as the ones before leave it. If one is wrong, nothing is previewed, and the answer names each by its number. "commandsWithoutEffect" lists those that changed nothing.

More commands:
- {"type":"clearMeasureVoice","corePartId":"part:P1","measureNumber":3,"staffIndex":1,"voiceId":1} — empties a voice in a bar
- {"type":"deleteRange","range":{"start":{"corePartId":"part:P1","measureNumber":1,"staffIndex":1,"voiceId":1,"timestampNum":0,"timestampDen":4},"end":{"corePartId":"part:P1","measureNumber":2,"staffIndex":1,"voiceId":1,"timestampNum":3,"timestampDen":4}}} — leaves rests
- {"type":"arrangeParts","parts":[{"partId":"P1"},{"instrumentId":"flute"}]} — adds, removes and orders instruments: the whole list from top to bottom. An existing part by partId, a new one by instrumentId. A part that is not named is removed with its music. An existing part with both is handed over to that instrument. instrumentId: ${INSTRUMENT_DEFINITIONS.map((entry) => entry.id).join(', ')}
- {"type":"setBarline","measureNumber":8,"barline":"double"} — regular, double, final, dashed, dotted, heavy, repeat-start, repeat-end, none
- {"type":"addSegno","measureNumber":1}, {"type":"addCoda","measureNumber":16}, {"type":"addToCoda","measureNumber":8}, {"type":"addFine","measureNumber":8}, {"type":"addDacapo","measureNumber":16,"al":"fine"}, {"type":"addDalsegno","measureNumber":16,"al":"coda"}
- {"type":"toggleNoteMark","corePartId":"part:P1","mark":"trill-mark","measureNumber":1,"staffIndex":1,"voiceId":1,"timestampNum":0,"timestampDen":4} — ${[...NOTE_MARKS, ...PLAYING_MARKS].join(', ')}; the same again takes it away
- {"type":"removeFermata","corePartId":"part:P1","measureNumber":8,"staffIndex":1,"voiceId":1,"timestampNum":0,"timestampDen":4}
- {"type":"setBeam","corePartId":"part:P1","mode":"break","measureNumber":1,"staffIndex":1,"voiceId":1,"timestampNum":1,"timestampDen":8} — join to the note before, break before this note, none, or auto for the whole bar
- {"type":"setConcertPitch","enabled":true} — every part as it sounds; false as its player reads it
- {"type":"splitMeasure","measureNumber":4,"timestampNum":2,"timestampDen":4}, {"type":"joinMeasures","measureNumber":4} — one bar into two, and a bar with the next into one

${SCORE_COMMAND_REFERENCE.replace('Every command with a note position works on the first part unless it carries "corePartId" with the id of another part from the score context, for example "corePartId":"P3".', 'In a score with several parts every command with a note position needs "corePartId", also where the examples leave it out. "partId" and "corePartId" take the same ids.')}
An accidental is "alter": 1 is a sharp, -1 a flat, 0 none, whatever the key.`;
