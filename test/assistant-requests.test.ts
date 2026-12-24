import test from 'node:test';
import assert from 'node:assert/strict';
import { INTENT_SYSTEM_PROMPT } from '../lib/prompts.ts';
import { chordsFromSound } from '../src/nex-note/analysis/chords-from-sound.ts';
import { readLocalAccompanimentIntent } from '../src/nex-note/intent/local-accompaniment-intent.ts';
import { readLocalChordIntent } from '../src/nex-note/intent/local-chord-intent.ts';
import { readLocalScoreQuestion } from '../src/nex-note/intent/local-score-question.ts';
import { readLocalTransposeIntent } from '../src/nex-note/intent/local-transpose-intent.ts';
import { repairCommandBatch } from '../src/nex-note/repair/repair-command-batch.ts';
import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands.ts';
import { summarizeScore } from './support/score-summary.ts';
import { ASSISTANT_REQUESTS, PIECES, runAssistantRequest, type Piece } from './support/assistant-requests.ts';

const core = (piece: Piece) => buildDocumentState(PIECES[piece]).coreDocument!;

for (const request of ASSISTANT_REQUESTS) {
  test(`assistant: ${request.label} – "${request.instruction}"`, async () => {
    const outcome = await runAssistantRequest(request);
    assert.equal(outcome.problem, null);
  });
}

test('every command the prompt shows to the model can be carried out', () => {
  const examples = INTENT_SYSTEM_PROMPT.split('\n').map((line) => line.match(/^- (\{"type":.*\})/)?.[1]).filter((line): line is string => Boolean(line));
  assert.ok(examples.length > 50);
  for (const example of examples) {
    const command = JSON.parse(example.replace(/:N([,}])/g, ':1$1').replace('"bpm":1', '"bpm":100'));
    assert.deepEqual(repairCommandBatch([command]).droppedCommands, [], example);
  }
});

test('only a list of chords that is understood word for word is written', () => {
  const chords = (message: string) => {
    const command = readLocalChordIntent(message, core('trio'))?.commands?.[0] as { chords?: string } | undefined;
    return command?.chords ?? null;
  };
  assert.equal(chords('Akkorde: F Dm Gm C7'), '1:F,2:Dm,3:Gm,4:C7');
  assert.equal(chords('chords F | Dm G7 | C'), '1:F,2:Dm,2:G7,3:C');
  assert.equal(chords('write F in bar 1 and Bbmaj7 in bar 3'), '1:F,3:Bbmaj7');
  assert.equal(chords('Takt 1: F, Takt 2: C7/E'), '1:F,2:C7/E');
  assert.equal(chords('setz in Takt 2 ein H7'), '2:B7');
  // In German B may be B flat or B natural.
  assert.equal(chords('setz in Takt 2 ein B7'), null);
  assert.equal(chords('Akkorde: F Dm Gm C7 aber schöner'), null);
  assert.equal(chords('A bar like bar 2'), null);
  assert.equal(chords('ein G7 in Takt 9'), null);
  assert.equal(chords('passt ein G7 in Takt 2?'), null);
});

test('the score answers questions about itself in the language of the question', () => {
  const answer = (message: string, piece: Piece) => readLocalScoreQuestion(message, core(piece))?.explanation ?? null;
  assert.equal(answer('in welcher Tonart ist das?', 'trio'), 'Das Stück steht in F-Dur.');
  assert.equal(answer('What key is this piece in?', 'piano'), 'The piece is in G major or E minor.');
  assert.equal(answer('quelle est la tonalité ?', 'trio'), 'Le morceau est en F majeur.');
  assert.equal(answer('welche Akkorde sind in Takt 3 bis 4?', 'lead'), 'In Takt 3 steht F; in Takt 4 steht Dm, G7.');
  assert.equal(answer('wie viele Takte hat das Stück?', 'piano'), 'Das Stück hat 8 Takte.');
  assert.equal(answer('what is the range of the cello?', 'trio'), 'Cello: F2 (bar 4) to A3 (bar 2).');
  assert.equal(answer('which key should I use for a singer?', 'trio'), null);
  assert.equal(answer('welcher Akkord würde in Takt 2 besser passen?', 'lead'), null);
});

test('chords are named from everything that sounds, and only then', () => {
  assert.equal(chordsFromSound(core('trio'), -1), '1:F,2:F,3:C7,4:F');
  assert.equal(chordsFromSound(core('lead'), 0), null);
});

test('loose words transpose only when key or interval leaves no doubt', () => {
  const commands = (message: string, piece: Piece = 'lead') => readLocalTransposeIntent(message, core(piece))?.commands?.map((command) => (command as { type: string }).type) ?? null;
  assert.deepEqual(commands('bring das Stück nach F-Dur'), ['setKey', 'transposeDocumentChromatic']);
  assert.deepEqual(commands('alles eine Oktave tiefer'), ['setKey', 'transposeDocumentChromatic']);
  assert.deepEqual(commands('transpose the cello up an octave', 'trio'), ['transposeRangeChromatic']);
  assert.equal(commands('transpose the cello up a third', 'trio'), null);
  assert.equal(commands('mach das leiser'), null);
  assert.equal(commands('put it in a box'), null);
  assert.equal(commands('setz Takt 5 eine Oktave höher'), null);
});

test('a piano accompaniment plays the chord symbols: bass on the beat, chords after it, the end held', () => {
  const state = buildDocumentState(PIECES.lead);
  const intent = readLocalAccompanimentIntent('Schreib bitte eine Klavierbegleitung dazu', state.coreDocument)!;
  const lines = summarizeScore(applyDocumentCommands(state, intent.commands!).xml);
  const piano = lines.filter((line) => line.startsWith('P2')).map((line) => line.slice(3));
  assert.deepEqual(piano.filter((line) => /^s2 m\d v1/.test(line)), [
    's2 m1 v1 @0 C3 whole', 's2 m2 v1 @0 A2 whole', 's2 m3 v1 @0 F2 whole', 's2 m4 v1 @0 D3 half', 's2 m4 v1 @2 G2 half',
    's2 m5 v1 @0 C3 whole', 's2 m6 v1 @0 F2 whole', 's2 m7 v1 @0 G2 whole', 's2 m8 v1 @0 C3 whole',
  ]);
  assert.deepEqual(piano.filter((line) => /^s1 m4 v1/.test(line)), [
    's1 m4 v1 @0 rest quarter', 's1 m4 v1 @1 D4 quarter', 's1 m4 v1 @1 +F4 quarter', 's1 m4 v1 @1 +A4 quarter',
    's1 m4 v1 @2 rest quarter', 's1 m4 v1 @3 D4 quarter', 's1 m4 v1 @3 +F4 quarter', 's1 m4 v1 @3 +B4 quarter',
  ]);
  assert.deepEqual(piano.filter((line) => /^s1 m8 v1/.test(line)), ['s1 m8 v1 @0 E4 whole', 's1 m8 v1 @0 +G4 whole', 's1 m8 v1 @0 +C5 whole']);
  // The melody and its symbols stay as they are.
  const own = (all: string[]) => all.map((line) => line.replace(/P1 /g, '')).filter((line) => !line.startsWith('P2')).sort();
  assert.deepEqual(own(lines), own(summarizeScore(PIECES.lead)));
  // No symbols, a keyboard that is there already, more wishes than that: nothing is guessed.
  assert.equal(readLocalAccompanimentIntent('Schreib bitte eine Klavierbegleitung dazu', core('trio')), null);
  assert.equal(readLocalAccompanimentIntent('Schreib bitte eine Klavierbegleitung dazu', core('piano')), null);
  assert.equal(readLocalAccompanimentIntent('eine Klavierbegleitung im Stil eines Tangos', core('lead')), null);
});

test('a note for a part is written into that part, also when the part is named by its number in the file', () => {
  const state = buildDocumentState(PIECES.trio);
  const at = { measureNumber: 4, staffIndex: 1, voiceId: 2, timestampNum: 0, timestampDen: 4, step: 'A', octave: 3, alter: 0, durationType: 'quarter' };
  const lines = summarizeScore(applyDocumentCommands(state, [{ type: 'insertNoteAt', corePartId: 'P3', ...at }]).xml);
  assert.deepEqual(lines.filter((line) => / v2 .* A3 /.test(line)), ['P3 m4 v2 @0 A3 quarter']);
});
