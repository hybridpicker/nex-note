import assert from 'node:assert/strict';
import test from 'node:test';

import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands';
import { validateScoreDocument } from '../src/score-core/validation/validate-score-document';

type State = ReturnType<typeof buildDocumentState>;
const note = (pitch: string, duration: number, type: string, staff: number, voice: number, more = '', notations = '') => `<note><pitch><step>${pitch[0]}</step><octave>${pitch[1]}</octave></pitch><duration>${duration}</duration><voice>${voice}</voice><type>${type}</type>${more.replace('STAFF', `<staff>${staff}</staff>`) || `<staff>${staff}</staff>`}${notations && `<notations>${notations}</notations>`}</note>`;
const beam = (value: string) => `STAFF<beam number="1">${value}</beam>`;
const piano = (...bars: string[]) => `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list><part id="P1">${bars.map((content, index) => `<measure number="${index + 1}">${index ? '' : '<attributes><divisions>6</divisions><time><beats>4</beats><beat-type>4</beat-type></time><staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef></attributes>'}${content}</measure>`).join('')}</part></score-partwise>`;
const back = '<backup><duration>24</duration></backup>';
/** Two eighths below, two above, under one beam and one slur; a bass note in its own voice. */
const RUN = `${note('C3', 3, 'eighth', 2, 1, beam('begin'), '<slur type="start" number="1"/>')}${note('G3', 3, 'eighth', 2, 1, beam('continue'))}${note('E4', 3, 'eighth', 1, 1, beam('continue'))}${note('C5', 3, 'eighth', 1, 1, beam('end'), '<slur type="stop" number="1"/>')}${note('E5', 12, 'half', 1, 1)}${back}${note('C2', 24, 'whole', 2, 5)}`;

const events = (state: State) => state.coreDocument!.score.parts[0]!.staves.flatMap((staff) => staff.measures.flatMap((measure) => measure.voices.flatMap((voice) => voice.events)));
const name = (state: State, id: string | undefined) => { const event = events(state).find((entry) => entry.id === id); return event?.kind === 'note' ? `${event.pitch.step}${event.pitch.octave}/${event.staffIndex}` : '?'; };
const beams = (state: State) => state.coreDocument!.beams.map((group) => `${group.number}: ${group.eventIds.map((id) => name(state, id)).join(' ')}`).sort();
const slurs = (state: State) => state.coreDocument!.slurs.map((slur) => `${name(state, slur.startEventId)}-${name(state, slur.stopEventId)}`);
/** The notes in the order of the file: pitch, staff, voice and beam. */
const file = (xml: string) => [...xml.matchAll(/<note\b[\s\S]*?<\/note>|<backup>|<forward>/g)].map(([entry]) => {
  if (!entry.startsWith('<note')) return entry.slice(1, -1);
  const read = (tag: string) => new RegExp(`<${tag}[^>]*>([^<]*)<`).exec(entry)?.[1] ?? '';
  return `${read('step') ? read('step') + read('octave') : 'rest'} s${read('staff')} v${read('voice')}${read('beam') ? ` ${read('beam')}` : ''}`;
});
const move = (state: State, direction: 1 | -1, ...pitches: string[]) => applyDocumentCommands(state, [{ type: 'moveToStaff', direction, eventIds: pitches.map((pitch) => events(state).find((event) => event.kind === 'note' && `${event.pitch.step}${event.pitch.octave}` === pitch)!.id) }]);
const sound = (state: State) => {
  assert.deepEqual(validateScoreDocument(state.coreDocument!).map((entry) => entry.code), []);
  const again = buildDocumentState(state.xml);
  assert.deepEqual([beams(again), slurs(again)], [beams(state), slurs(state)], 'the file says the same');
  assert.deepEqual(file(again.xml), file(state.xml));
};

test('a beam and a slur from one hand to the other stay whole through reading, editing and writing', () => {
  const state = buildDocumentState(piano(RUN));
  assert.deepEqual(beams(state), ['1: C3/2 G3/2 E4/1 C5/1']);
  assert.deepEqual(slurs(state), ['C3/2-C5/1']);
  sound(state);
  const later = applyDocumentCommands(state, [{ type: 'setTitle', title: 'Run' }]);
  assert.deepEqual(file(later.xml), ['C3 s2 v1 begin', 'G3 s2 v1 continue', 'E4 s1 v1 continue', 'C5 s1 v1 end', 'E5 s1 v1', 'backup', 'C2 s2 v5']);
  // A change of pitch leaves the beam; another rhythm gives each hand its own.
  const third = events(state).find((event) => event.kind === 'note' && event.pitch.step === 'G')!;
  const place = { measureNumber: 1, staffIndex: 2, voiceId: 1, timestampNum: third.timestampNum, timestampDen: third.timestampDen, coreEntityId: third.id };
  const higher = applyDocumentCommands(state, [{ type: 'changeNotePitch', ...place, step: 'A', octave: 3, alter: 0 }]);
  assert.deepEqual(beams(higher), ['1: C3/2 A3/2 E4/1 C5/1']);
  const gone = applyDocumentCommands(state, [{ type: 'deleteNote', ...place }]);
  assert.deepEqual(beams(gone), ['1: E4/1 C5/1']);
  sound(gone);
});

test('notes go to the other staff and back; their beam goes with them', () => {
  const eighths = ['C5', 'B4', 'G4', 'E4'].map((pitch, index) => note(pitch, 3, 'eighth', 1, 1, beam(['begin', 'continue', 'continue', 'end'][index]!))).join('');
  // Both hands are voice 1, as the app writes a new piano score.
  const state = buildDocumentState(piano(`${eighths}${note('C5', 12, 'half', 1, 1).replace('C</step>', 'D</step>')}${back}${note('C3', 12, 'half', 2, 1)}${note('G3', 12, 'half', 2, 1)}`, `${note('F5', 24, 'whole', 1, 1)}${back}${note('F3', 24, 'whole', 2, 1)}`));
  const down = move(state, 1, 'G4', 'E4');
  assert.deepEqual(down.diagnostics.filter((entry) => entry.level !== 'info'), []);
  assert.deepEqual(beams(down), ['1: C5/1 B4/1 G4/2 E4/2']);
  assert.deepEqual(file(down.xml), ['C5 s1 v1 begin', 'B4 s1 v1 continue', 'G4 s2 v1 continue', 'E4 s2 v1 end', 'D5 s1 v1', 'backup', 'C3 s2 v5', 'G3 s2 v5', 'F5 s1 v1', 'backup', 'F3 s2 v5']);
  sound(down);
  const up = move(down, -1, 'G4', 'E4');
  assert.deepEqual(beams(up), ['1: C5/1 B4/1 G4/1 E4/1']);
  assert.deepEqual(file(up.xml).slice(0, 5), file(state.xml).slice(0, 5));
  assert.ok(!file(up.xml).some((entry) => entry.startsWith('rest')));
  sound(up);
});

test('a line goes to an empty staff, which keeps its rest', () => {
  const state = buildDocumentState(piano(`${note('C5', 3, 'eighth', 1, 1, beam('begin'))}${note('E4', 3, 'eighth', 1, 1, beam('end'))}${note('D5', 18, 'half', 1, 1).replace('<type>half</type>', '<type>half</type><dot/>')}${back}<note><rest measure="yes"/><duration>24</duration><voice>1</voice><staff>2</staff></note>`));
  const down = move(state, 1, 'E4');
  // The left hand keeps its rest, in a voice of its own.
  assert.deepEqual(file(down.xml), ['C5 s1 v1 begin', 'E4 s2 v1 end', 'D5 s1 v1', 'backup', 'rest s2 v5']);
  sound(down);
  const up = move(down, -1, 'E4');
  assert.deepEqual(file(up.xml).at(-1), 'rest s2 v5');
  sound(up);
});

test('a triplet goes across the staves as one', () => {
  const triplet = ['G4', 'E4', 'C4'].map((pitch, index) => note(pitch, 2, 'eighth', 1, 1, `<time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>${beam(['begin', 'continue', 'end'][index]!)}`, index === 0 ? '<tuplet type="start"/>' : index === 2 ? '<tuplet type="stop"/>' : '')).join('');
  const state = buildDocumentState(piano(`${triplet}${note('D5', 18, 'half', 1, 1).replace('<type>half</type>', '<type>half</type><dot/>')}${back}${note('C3', 24, 'whole', 2, 5)}`));
  const down = move(state, 1, 'E4', 'C4');
  assert.deepEqual(down.diagnostics.filter((entry) => entry.level !== 'info'), []);
  assert.deepEqual(beams(down), ['1: G4/1 E4/2 C4/2']);
  assert.equal(down.coreDocument!.tuplets.length, 1);
  assert.equal(down.xml.match(/<tuplet /g)?.length, 2);
  sound(down);
  assert.equal(buildDocumentState(down.xml).coreDocument!.tuplets.length, 1);
});

test('what cannot go says why and changes nothing', () => {
  const state = buildDocumentState(piano(`${note('C5', 12, 'half', 1, 1).replace('</note>', '<notations><tied type="start"/></notations></note>').replace('<voice>', '<tie type="start"/><voice>')}${note('C5', 12, 'half', 1, 1)}${back}${note('C3', 24, 'whole', 2, 5)}`));
  const tied = move(state, 1, 'C5');
  assert.match(tied.diagnostics.map((entry) => entry.message).join(), /Take the tie off first/);
  assert.equal(tied.xml, state.xml);
  assert.match(move(state, -1, 'C5').diagnostics.map((entry) => entry.message).join(), /no staff above/);
});
