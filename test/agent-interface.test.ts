import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { askModel } from '@/integrations/claude-desktop/ask-model';
import { functionTools } from '@/integrations/claude-desktop/command-line';
import { checkCommands } from '@/src/nex-note/agent/check-commands';
import { AGENT_COMMAND_REFERENCE } from '@/src/nex-note/agent/command-reference';
import { changedBars, readMeasures } from '@/src/nex-note/agent/read-measures';
import { otherChanges } from '@/src/nex-note/agent/score-overview';
import { applyDocumentCommands, buildDocumentState } from '@/src/score-core/commands/apply-document-commands';
import type { ScoreDocumentModel } from '@/src/score-core/model/types';

const quarter = (step: string, octave: number, voice = 1, staff = 1) => `<note><pitch><step>${step}</step><octave>${octave}</octave></pitch><duration>2</duration><voice>${voice}</voice><type>quarter</type><staff>${staff}</staff></note>`;
const attributes = (piano: boolean) => `<attributes><divisions>2</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time>${piano ? '<staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef>' : '<clef><sign>G</sign><line>2</line></clef>'}</attributes>`;
const bars = (piano: boolean) => Array.from({ length: 8 }, (_, index) => `<measure number="${index + 1}">${index ? '' : attributes(piano)}${['C', 'D', 'E', 'F'].map((step) => quarter(step, 5)).join('')}${piano ? `<backup><duration>8</duration></backup>${['C', 'D', 'E', 'F'].map((step) => quarter(step, 3, 5, 2)).join('')}` : ''}</measure>`).join('');
const XML = `<?xml version="1.0"?><score-partwise version="3.1"><part-list><score-part id="P1"><part-name>Piano</part-name></score-part><score-part id="P2"><part-name>Violin</part-name></score-part></part-list><part id="P1">${bars(true)}</part><part id="P2">${bars(false)}</part></score-partwise>`;

type Bar = { staves: Array<{ corePartId: string; staffIndex: number; voices: Record<string, string>; signs?: unknown[] }> };
const barOf = (document: ScoreDocumentModel, measureNumber: number) => readMeasures(document, { startMeasureNumber: measureNumber, endMeasureNumber: measureNumber }).measures[0] as unknown as Bar;
const score = () => buildDocumentState(XML);
const violin = { corePartId: 'part:P2', measureNumber: 2, staffIndex: 1, voiceId: 1 };

function write(music: string, place: Record<string, unknown> = {}) {
  const state = score();
  const { commands, problems } = checkCommands(state.coreDocument!, [{ type: 'writeMusic', ...violin, ...place, music }]);
  assert.deepEqual(problems, []);
  return { before: state.coreDocument!, after: applyDocumentCommands(state, commands).coreDocument! };
}
const violinIn = (document: ScoreDocumentModel, measureNumber: number) => barOf(document, measureNumber).staves.find((staff) => staff.corePartId === 'part:P2')!.voices;

test('writeMusic reads back as it was written, and touches nothing else', () => {
  for (const music of [
    '0/4 quarter G5 staccato, 1/4 eighth A5 slur-start, 3/8 eighth B5 slur-stop, 2/4 half F#4+A4+D5',
    '0/4 eighth C5 tuplet 3:2, 1/12 eighth D5 tuplet 3:2, 1/6 eighth E5 tuplet 3:2, 1/4 dotted half rest',
    '0/4 whole-bar rest',
  ]) {
    const { before, after } = write(music.replace('dotted half', 'half.'));
    assert.equal(changedBars(before, after).bars.join(), '2');
    assert.deepEqual([...changedBars(before, after).staves], ['part:P2 1']);
    const again = violinIn(after, 2)[1]!;
    const back = applyDocumentCommands(buildDocumentState(score().xml), checkCommands(after, [{ type: 'writeMusic', ...violin, music: again }]).commands).coreDocument!;
    assert.equal(violinIn(back, 2)[1], again);
  }
  const { after } = write('quarter C5, quarter D5, half E5~ | whole E5');
  assert.equal(violinIn(after, 2)[1], '0/4 quarter C5, 1/4 quarter D5, 2/4 half E5~');
  assert.equal(violinIn(after, 3)[1], '0/4 whole E5');
});

test('a bar that is too short or too long is refused with the difference', () => {
  const said = (music: string) => checkCommands(score().coreDocument!, [{ type: 'writeMusic', ...violin, music }]).problems.map((entry) => entry.problem).join();
  assert.match(said('half C5'), /2\/4 too little/);
  assert.match(said('whole C5, quarter D5'), /too much/);
  assert.match(said('quarter H5, half. rest'), /H5/);
});

test('every bar of the fixtures can be written back without a change', () => {
  const walk = (folder: string): string[] => readdirSync(folder).flatMap((name) => { const path = join(folder, name); return statSync(path).isDirectory() ? walk(path) : /\.(musicxml|xml)$/.test(name) ? [path] : []; });
  let kept = 0;
  const changed: string[] = [];
  for (const file of walk('test/fixtures')) {
    const state = buildDocumentState(readFileSync(file, 'utf8'));
    const document = state.coreDocument;
    if (!document) continue;
    const last = Math.min(document.score.parts[0]?.staves[0]?.measures.length ?? 0, 12);
    for (let measureNumber = 1; measureNumber <= last; measureNumber += 1) {
      for (const staff of barOf(document, measureNumber)?.staves ?? []) {
        for (const [voiceId, music] of Object.entries(staff.voices)) {
          const { commands, problems } = checkCommands(document, [{ type: 'writeMusic', corePartId: staff.corePartId, measureNumber, staffIndex: staff.staffIndex, voiceId: Number(voiceId), music }]);
          // Bars with holes and the tablature, which follows its notation, are refused with a reason.
          if (problems.length) continue;
          if (changedBars(document, applyDocumentCommands(state, commands).coreDocument!).bars.length) changed.push(`${file} ${measureNumber} ${staff.staffIndex} ${voiceId}: ${music}`);
          else kept += 1;
        }
      }
    }
  }
  assert.ok(kept > 200, `only ${kept} bars`);
  // A tie without a second note, which nothing can keep.
  assert.deepEqual(changed.filter((entry) => !entry.includes('guitar-technique-roundtrip')), []);
});

test('the reference names only commands and fields that exist', () => {
  const examples = AGENT_COMMAND_REFERENCE.split('\n').filter((line) => line.startsWith('- {')).map((line) => {
    let depth = 0;
    for (let at = 2; at < line.length; at += 1) {
      if (line[at] === '{') depth += 1;
      if (line[at] === '}' && (depth -= 1) === 0) return line.slice(2, at + 1);
    }
    return line.slice(2);
  });
  assert.ok(examples.length > 80);
  for (const example of examples) {
    const [problem] = checkCommands(score().coreDocument!, [JSON.parse(example)]).problems;
    assert.doesNotMatch(problem?.problem ?? '', /There is no command|has no field|must be a|is not known/, example);
  }
});

test('what an agent gets wrong is answered with what to do', () => {
  const at = { ...violin, timestampNum: 1, timestampDen: 4 };
  const pitch = { step: 'D', octave: 5, alter: 0 };
  for (const [command, answer] of [
    [{ type: 'addNote', ...at }, /no command "addNote".*writeMusic/],
    [{ type: 'setTimeSignature', beats: 3, beatType: 4, measure: 5 }, /no field "measure".*measureNumber/],
    [{ type: 'deleteNote', ...at, corePartId: 'P9' }, /no part "P9".*Violin/],
    [{ type: 'deleteNote', ...at, corePartId: undefined }, /2 parts.*corePartId/],
    [{ type: 'changeNotePitch', ...at, ...pitch, measureNumber: 99 }, /no bar 99.*1 to 8/],
    [{ type: 'changeNotePitch', ...at, ...pitch, timestampDen: 16 }, /Nothing begins at 1\/16.*0\/4, 1\/4/],
    [{ type: 'insertNoteAt', ...at, ...pitch, timestampNum: 5, durationType: 'quarter' }, /nothing can begin at 5\/4/],
    [{ type: 'toggleArticulation', articulation: 'stacato', ...at }, /Meant: "staccato"/],
    [{ type: 'setNoteColor', eventIds: ['nope'], color: '#ff0000' }, /no note with the id nope.*withIds/],
    ['setKey', /object with a "type"/],
  ] as Array<[unknown, RegExp]>) {
    const { problems } = checkCommands(score().coreDocument!, [{ type: 'setTitle', title: 'T' }, command]);
    assert.equal(problems.length, 1, JSON.stringify(command));
    assert.match(JSON.stringify(problems[0]), /2/);
    assert.match(problems[0]!.problem, answer);
  }
});

test('what only follows from an earlier mistake is not told as another one', () => {
  const { problems } = checkCommands(score().coreDocument!, [
    { type: 'arrangeParts', parts: [{ partId: 'P1', instrumentId: 'violin' }, { instrumentId: 'cello' }] },
    { type: 'writeMusic', corePartId: 'part:P3', measureNumber: 1, staffIndex: 1, voiceId: 1, music: 'whole C3' },
    { type: 'setPartName', partId: 'P3', name: 'Cello' },
  ]);
  assert.equal(problems.length, 1);
  assert.match(problems[0]!.problem, /clearMeasureVoice.*2 more of the commands/);
});

test('numbers as text, lower-case steps and the part id of the file are understood', () => {
  const state = score();
  const { commands, problems } = checkCommands(state.coreDocument!, [{ type: 'changeNotePitch', partId: 'P2', measureNumber: '2', staffIndex: '1', voiceId: '1', timestampNum: '0', timestampDen: '4', step: 'g', octave: '5', alter: '0' }]);
  assert.deepEqual(problems, []);
  assert.match(violinIn(applyDocumentCommands(state, commands).coreDocument!, 2)[1]!, /^0\/4 quarter G5/);
});

test('a chord symbol without a part is written and told once', () => {
  const state = score();
  const { commands } = checkCommands(state.coreDocument!, [{ type: 'setHarmonyAt', value: 'G7', measureNumber: 2, timestampNum: 0, timestampDen: 4 }]);
  const after = applyDocumentCommands(state, commands).coreDocument!;
  assert.equal(barOf(after, 2).staves.filter((staff) => staff.signs).length, 1);
});

test('changes outside the bars are named', () => {
  const state = score();
  const after = applyDocumentCommands(state, checkCommands(state.coreDocument!, [{ type: 'setTitle', title: 'Waltz' }, { type: 'deleteMeasure', measureNumber: 8 }]).commands).coreDocument!;
  assert.deepEqual(otherChanges(state.coreDocument!, after), ['number of bars: 8 -> 7', 'title: none -> Waltz']);
});

test('the list of fields is as new as the command type', async () => {
  const { formatCommandFields, readCommandFields } = await import('../scripts/agent-command-fields.mjs');
  assert.equal(readFileSync('src/nex-note/agent/command-fields.json', 'utf8'), formatCommandFields(readCommandFields()), 'run `node scripts/agent-command-fields.mjs`');
});

test('a model over chat/completions works with the tools, sees its mistakes, and its key stays out of the errors', async () => {
  assert.doesNotMatch(JSON.stringify(functionTools()), /\$ref|\$schema/);
  for (const { function: { name, parameters } } of functionTools()) {
    assert.equal(parameters.additionalProperties, false, name);
    assert.doesNotMatch(JSON.stringify(parameters), /9007199254740991/, name);
  }
  const sent: Array<{ messages: Array<Record<string, unknown>>; tools: unknown[] }> = [];
  const turns = [
    { role: 'assistant', content: null, reasoning_content: 'kept', tool_calls: [{ id: 'a', type: 'function', function: { name: 'get_measures', arguments: '{"startMeasureNumber":1}' } }, { id: 'b', type: 'function', function: { name: 'get_measures', arguments: '{broken' } }] },
    { role: 'assistant', content: ' Done. ' },
  ];
  const send = (async (_url: unknown, init: RequestInit) => { sent.push(JSON.parse(String(init.body))); return Response.json({ choices: [{ message: turns[sent.length - 1] }] }); }) as unknown as typeof fetch;
  const about = { model: 'any', wish: 'Read bar 1', tools: functionTools(), instructions: 'Guide.', key: 'the-key', call: async () => ({ measures: [] }) };
  assert.equal(await askModel({ ...about, url: 'https://models.example/v1/', send }), 'Done.');
  const [, , turn, first, second] = sent[1]!.messages;
  assert.equal(turn!.reasoning_content, 'kept');
  assert.deepEqual([first!.tool_call_id, first!.content, second!.tool_call_id], ['a', '{"measures":[]}', 'b']);
  assert.match(String(second!.content), /^Error: .*no JSON/);
  const refuse = (async () => new Response('bad key the-key', { status: 401 })) as unknown as typeof fetch;
  await assert.rejects(askModel({ ...about, url: 'https://models.example/v1', send: refuse }), (error: Error) => /NEX_NOTE_MODEL_KEY/.test(error.message) && !error.message.includes('the-key'));
  await assert.rejects(askModel({ ...about, url: 'http://models.example/v1', send }), /https/);
});
