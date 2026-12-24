import test from 'node:test';
import assert from 'node:assert/strict';
import { INTENT_SYSTEM_PROMPT } from '../lib/prompts.ts';
import { chordsFromSound } from '../src/nex-note/analysis/chords-from-sound.ts';
import { readLocalAccompanimentIntent } from '../src/nex-note/intent/local-accompaniment-intent.ts';
import { readLocalChordIntent } from '../src/nex-note/intent/local-chord-intent.ts';
import { readLocalPlainOrders } from '../src/nex-note/intent/local-plain-orders.ts';
import { readLocalScoreQuestion } from '../src/nex-note/intent/local-score-question.ts';
import { readLocalSelectionOrder } from '../src/nex-note/intent/local-selection-orders.ts';
import { readLocalTransposeIntent } from '../src/nex-note/intent/local-transpose-intent.ts';
import { runAiCommandPipeline } from '../src/nex-note/pipeline/run-ai-command-pipeline.ts';
import { pitchNameIn } from '../src/nex-note/intent/request-words.ts';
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
  assert.equal(answer('quelle est la tonalité ?', 'trio'), 'Le morceau est en fa majeur.');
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

const plain = (message: string, piece: Piece = 'lead') => {
  const order = readLocalPlainOrders(message, core(piece), 'de');
  return order ? `${[...new Set(order.commands!.map((command) => (command as { type: string }).type))].join(' ')} | ${order.explanation}` : null;
};

test('plain orders are carried out and answered in the language of the order', () => {
  assert.equal(plain('kannst du das Tempo auf 90 setzen?'), 'setTempo | Tempo 90.');
  assert.equal(plain('Titel: Nacht und Nebel'), 'setTitle | Titel „Nacht und Nebel“.');
  assert.equal(plain('Titel Sturm, Komponist: D. Muster, Tempo 60'), 'setTitle setComposer setTempo | Titel „Sturm“; Komponist „D. Muster“; Tempo 60.');
  assert.equal(plain('pianissimo at the beginning'), 'addDynamic | pp from bar 1.');
  assert.equal(plain('forte dans la mesure 3'), 'addDynamic | f à partir de la mesure 3.');
  assert.equal(plain('staccato en los compases 1 a 2'), 'toggleArticulation | Staccato en los compases 1 a 2.');
  assert.equal(plain('速度改为 96'), 'setTempo | 速度 96。');
  assert.equal(plain('insert 2 empty bars before bar 5'), 'insertMeasureBefore | Inserted 2 bars before bar 5.');
  assert.equal(plain('Lösche alle Akkorde und setz das Tempo auf 90'), 'removeDirections setTempo | 9 Akkordsymbole gelöscht; Tempo 90.');
  // A bar or a player that is not there is named, nothing is written.
  assert.equal(plain('forte in Takt 40'), ' | Takt 40 gibt es nicht, die Partitur hat 8 Takte.');
  assert.equal(plain('forte für die Trompete in Takt 2', 'trio'), ' | „Trompete“ kommt in dieser Partitur nicht vor. Es spielen: Flute, Violin, Cello.');
});

test('what is not said plainly is left to the assistant', () => {
  const requests = [
    'Titel größer', 'Titel weg', 'title in bold', 'Tempo 90?', 'Tempo 1',
    'Tempo 90 oder 100', 'nicht forte in Takt 3', 'kein forte in Takt 3', 'forte in Takt 3 löschen', 'das forte in Takt 3 ist zu laut',
    'etwas mehr forte in Takt 3', 'das Klavier in Takt 3', 'piano', 'forte', 'the piano part in bar 3',
    'Takt 3', 'Takt 3 lauter', 'lösch die Noten in Takt 3', 'delete the notes in bar 3', 'delete all bars',
    'lösch Takt 1 bis 8', 'Takt 5 kopieren', 'wiederhole das', 'repeat', 'repeat bar 3 twice',
    'spiel Takt 1 bis 4', 'play bars 1 to 4', 'Fermate', 'Fermate in Takt 3', 'letzte Note löschen',
    'Takt 3 eine Terz höher', '4 Takte Intro am Anfang', 'schreib 4 Takte am Ende dazu mit einer Kadenz', 'füge 4 Takte Melodie am Ende hinzu', 'schreib 8 Takte',
    'insert a melody after bar 4', 'Komponist unbekannt', 'wer ist der Komponist?', 'title', 'Titel vorschlagen',
    'nenn das Stück anders', 'call it a day', 'name the chords', 'nenn mir die Akkorde', 'das Tempo von 90 auf 100 steigern',
    'accelerando von 90 auf 120', 'staccato', 'staccato in Takt 3 weg', 'crescendo', 'crescendo zu forte in Takt 5 bis 6',
    'crescendo in Takt 5 und 6 und dann subito piano', 'Takt 7 oder 8 löschen', 'erster Takt weg', 'mach Takt 5 wie Takt 1', 'forte in Takt 3 und dann leiser',
    'swing in Takt 3', 'set the composer', 'Titel und Komponist weg',
  ];
  for (const request of requests) assert.equal(plain(request), null, request);
});

test('an order for the selection acts on the selected notes only, once for a chord', () => {
  const document = core('piano');
  const left = document.score.parts[0]!.staves[1]!.measures[0]!.voices.flatMap((voice) => voice.events);
  const chord = left.filter((event) => event.timestampNum / event.timestampDen === 0.25).map((event) => event.id);
  assert.equal(chord.length, 2);
  const order = (message: string, ids: string[]) => {
    const result = readLocalSelectionOrder(message, document, ids, 'de');
    return result ? { types: result.commands!.map((command) => (command as { type: string }).type), says: result.explanation } : null;
  };
  assert.deepEqual(order('accent', chord), { types: ['toggleArticulation'], says: 'Akzente auf der markierten Note.' });
  assert.deepEqual(order('lösch das', chord), { types: ['deleteNote', 'deleteNote'], says: '2 markierte Noten gelöscht.' });
  assert.deepEqual(order('delete the selected notes', []), { types: [], says: 'Nothing is selected. Select the notes first, then say it again.' });
  // The notes have the dot already; a second one would take it away.
  assert.equal(order('staccato', chord), null);
  assert.equal(order('forte', []), null);
  for (const message of ['mach das hier spannender', 'lösch alles', 'hier forte oder piano', 'ist das staccato?', 'das hier ist zu forte', 'eine Terz höher', 'nicht staccato', 'staccato in Takt 3', 'crescendo']) {
    assert.equal(order(message, chord), null, message);
  }
});

/** The whole way of a request; `asked` tells whether it went to the assistant. */
const send = async (message: string, piece: Piece = 'lead') => {
  let asked = false;
  const result = await runAiCommandPipeline({
    message, xml: PIECES[piece], provider: 'ollama', sessionContext: { appLocale: 'de' },
    ask: async () => { asked = true; return { provider: 'ollama', model: 'invented', latencyMs: 0, text: '{"commands":[],"explanation":"-","confidence":"high","ambiguities":[],"plan":[]}' }; },
  });
  assert.ok(!('error' in result), message);
  return { asked, types: [...new Set(result.commands.map((command) => (command as { type: string }).type))].join(' '), says: result.explanation, commands: result.commands };
};

test('orders in everyday words are carried out as they are meant', async () => {
  const rows: Array<[string, Piece, string, string]> = [
    ['decresc in den letzten zwei takten', 'piano', 'addWedge', 'Diminuendo in Takt 7 bis 8.'],
    ['bars 5 to the end one octave up', 'piano', 'transposeRangeChromatic', 'One octave higher in bars 5 to 8.'],
    ['lösch den dritten Takt', 'lead', 'deleteMeasure', 'Takt 3 gelöscht.'],
    ['把第三小节删掉', 'lead', 'deleteMeasure', '已删除第 3 小节。'],
    ['linke Hand Takt 1-2 Oktave runter', 'piano', 'transposeRangeChromatic', 'Eine Oktave tiefer in Takt 1 bis 2.'],
    ['Staccato in der linken Hand weg', 'piano', 'toggleArticulation', 'Staccato entfernt in der linken Hand.'],
    ['ritardando ab Takt 7', 'lead', 'addWords', 'rit. ab Takt 7.'],
    ['add arco for the cello in bar 3', 'trio', 'addWords', 'arco from bar 3 (Cello).'],
    ['Tempo Viertel = 76, Andante drüber', 'trio', 'setTempo addWords', 'Tempo 76; Andante ab Takt 1.'],
    ['Studierzeichen A bei Takt 1 und B bei Takt 5', 'lead', 'addRehearsalMark', 'Studierzeichen A (Takt 1), B (Takt 5).'],
    ['Komponist: N. N. eintragen', 'trio', 'setComposer', 'Komponist „N. N.“.'],
    ['Komponist: N. N.', 'trio', 'setComposer', 'Komponist „N. N.“.'],
    ['Titel: Der letzte Takt', 'lead', 'setTitle', 'Titel „Der letzte Takt“.'],
    ['transpose tout d’une quarte vers le bas', 'lead', 'setKey transposeDocumentChromatic', 'Partition transposée de do majeur en sol majeur : 5 demi-tons vers le bas.'],
    ['整首降低一个大二度', 'trio', 'setKey transposeDocumentChromatic', '已将整首乐曲降低大二度。'],
    ['über Takt 3 gehört ein G7 hin', 'lead', 'addChords', 'Akkorde geschrieben – Takt 3: G7.'],
    ['eine zweite Stimme in Terzen drunter, Takt 1 bis 4', 'lead', 'insertNoteAt', 'Zweite Stimme geschrieben: 12 Töne, jeweils eine Terz unter der Melodie, in der Tonart.'],
  ];
  for (const [message, piece, types, says] of rows) {
    const result = await send(message, piece);
    assert.deepEqual([result.asked, result.types, result.says], [false, types, says], message);
  }
});

test('a hand, a player or everybody: marks stand only in the staves that were named', async () => {
  const staves = async (message: string, piece: Piece) => (await send(message, piece)).commands.map((command) => { const at = command as { corePartId?: string; staffIndex?: number }; return `${at.corePartId!.replace('part:', '')}/${at.staffIndex}`; });
  assert.deepEqual(await staves('rechte Hand pp in Takt 8', 'piano'), ['P1/1']);
  assert.deepEqual(await staves('linke Hand mf ab Takt 2', 'piano'), ['P1/2']);
  assert.deepEqual(await staves('alle Stimmen ff in Takt 4', 'trio'), ['P1/1', 'P2/1', 'P3/1']);
  assert.deepEqual(await staves('crescendo Takt 1 bis 2 für das Cello', 'trio'), ['P3/1']);
});

test('a hairpin over the last bars ends with the last bar, also when one long note fills it', async () => {
  const wedge = (await send('decresc in den letzten zwei takten', 'piano')).commands[0] as unknown as Record<string, number>;
  assert.deepEqual([wedge.stopMeasureNumber, wedge.stopTimestampNum! / wedge.stopTimestampDen!], [8, 0.75]);
});

test('broken chords stay inside the bar and leave the bass alone', async () => {
  const lines = summarizeScore((await runAiCommandPipeline({ message: 'mach eine Klavierbegleitung mit gebrochenen Akkorden', xml: PIECES.lead, provider: 'ollama', sessionContext: { appLocale: 'de' }, ask: async () => { throw new Error('not asked'); } }) as { xml: string }).xml);
  // The clefs of the new piano: treble above, bass below.
  assert.deepEqual(lines.filter((line) => /^P2 .* clef /.test(line)), ['P2 s1 m1 clef G2', 'P2 s2 m1 clef F4']);
  const right = lines.filter((line) => /^P2 s1 m1 v1 /.test(line) && !/rest/.test(line));
  assert.ok(right.length >= 6, right.join('\n'));
  assert.ok(right.every((line) => /eighth/.test(line)), right.join('\n'));
});

test('questions about notes, length and marks are answered from the score', async () => {
  const rows: Array<[string, Piece, string]> = [
    ['was spielt die Violine in Takt 1, welche Noten?', 'trio', 'Takt 1 – Violin: A4 (Halbe), C5 (Halbe).'],
    ['what does the left hand play in bar 1?', 'piano', 'Bar 1 – left hand: G2 (quarter), B3+D4 (quarter), B3+D4 (quarter).'],
    ['tiefster Ton in der linken Hand?', 'piano', 'Der tiefste Ton ist G2, zuerst in Takt 1.'],
    ['welche Akkorde kommen in Takt 3 und 4 vor?', 'lead', 'In Takt 3 steht F; in Takt 4 steht Dm, G7.'],
    ['is there a tempo marking anywhere', 'trio', 'Tempo: 80 beats a minute.'],
    ['wo steht die erste Dynamik?', 'lead', 'Die erste Dynamik ist p in Takt 1.'],
    ['Höchster Ton in der Melodie?', 'lead', 'Der höchste Ton ist A5, zuerst in Takt 2.'],
    ['wie tief geht das Cello?', 'trio', 'Der tiefste Ton (Cello) ist F2, zuerst in Takt 4.'],
    ['Steht in Takt 5 schon eine Dynamik?', 'lead', 'In Takt 5 steht f.'],
    ['Gibt es in dem Stück eine Wiederholung?', 'piano', 'Nein, in der Partitur steht kein Wiederholungszeichen.'],
    ['how long does the piece take?', 'piano', 'The piece takes about 12 seconds.'],
    ['这首曲子是几拍子的？', 'piano', '乐曲为 3/4 拍。'],
  ];
  for (const [message, piece, says] of rows) {
    const result = await send(message, piece);
    assert.deepEqual([result.asked, result.types, result.says], [false, '', says], message);
  }
});

test('complaints, doubts and conditions change nothing and get no ready-made analysis', async () => {
  for (const [message, piece] of [
    ['du hast schon wieder den falschen Takt gelöscht!!', 'lead'], ['my singers keep running out of breath', 'lead'], ['das ist viel zu schwer für meine Schüler', 'piano'],
    ['Druck das für die Probe morgen', 'trio'], ['how do I play bar 3?', 'piano'], ['wie spielt man Takt 3 am besten?', 'piano'], ['what does the left hand do wrong in bar 1?', 'piano'], ['wenn ich Takt 5 lösche, stimmt dann der Text noch?', 'lead'], ['transponier nach D... ah nein, vergiss es', 'lead'],
    ['die Noten sollen NICHT gebunden werden', 'trio'], ['ohne crescendo wäre das besser gewesen', 'trio'], ['pon forte en el 5... digo, en el 6', 'lead'], ['mach alles forte außer den letzten zwei Takten', 'lead'],
    ['ich überleg grad, ob ich die Akkorde rausnehm', 'lead'], ['wie mach ich selber eine Fermate?', 'piano'], ['if there’s no tempo yet, make it 100', 'trio'], ['add a p at bar 3, sorry, pp', 'trio'],
    ['nur die Geige, nicht die Flöte: piano ab Takt 3', 'trio'], ['如果删掉最后两小节，结尾还完整吗', 'piano'], ['I’m not sure repeating bars 1-4 is a good idea', 'lead'],
  ] as Array<[string, Piece]>) assert.equal((await send(message, piece)).asked, true, message);
});

test('a pitch is called as players of the language call it: B natural is H in German', () => {
  const names = (language: 'de' | 'en' | 'fr' | 'es') => ([['B', 0], ['B', -1], ['E', -1], ['A', -1], ['D', -1], ['F', 1], ['D', 0]] as const).map(([step, alter]) => pitchNameIn(language, { step, alter, octave: 4 })).join(' ');
  assert.equal(names('de'), 'H4 B4 Es4 As4 Des4 Fis4 D4');
  assert.equal(names('en'), 'B4 B♭4 E♭4 A♭4 D♭4 F♯4 D4');
  assert.equal(names('fr'), 'si4 si♭4 mi♭4 la♭4 ré♭4 fa♯4 ré4');
  assert.equal(names('es'), 'si4 si♭4 mi♭4 la♭4 re♭4 fa♯4 re4');
});

test('the notes of a bar are named with triplets and grace notes, and not at all where the words would be wrong', () => {
  const note = (step: string, duration: number, type: string, more = '', grace = false) => `<note>${grace ? '<grace/>' : ''}<pitch><step>${step}</step><octave>5</octave></pitch>${grace ? '' : `<duration>${duration}</duration>`}<voice>1</voice><type>${type}</type>${more}</note>`;
  const group = (actual: number, normal: number, steps: string[]) => steps.map((step, index) => note(step, (30 * normal) / actual, 'eighth',
    `<time-modification><actual-notes>${actual}</actual-notes><normal-notes>${normal}</normal-notes></time-modification>${index === 0 ? '<notations><tuplet type="start" number="1"/></notations>' : index === steps.length - 1 ? '<notations><tuplet type="stop" number="1"/></notations>' : ''}`)).join('');
  const { coreDocument } = buildDocumentState(`<score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Invented</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>60</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>${group(3, 2, ['C', 'D', 'E'])}${note('G', 0, 'eighth', '', true)}${note('F', 180, 'half', '<dot/>')}</measure><measure number="2">${group(5, 4, ['C', 'D', 'E', 'F', 'G'])}${note('F', 120, 'half')}</measure></part></score-partwise>`);
  assert.equal(readLocalScoreQuestion('what notes are in bar 1?', coreDocument!)?.explanation, 'Bar 1 – C5 (eighth, triplet), D5 (eighth, triplet), E5 (eighth, triplet), G5 (grace note), F5 (dotted half).');
  assert.equal(readLocalScoreQuestion('what notes are in bar 2?', coreDocument!), null);
});
