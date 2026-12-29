import assert from 'node:assert/strict';
import test from 'node:test';
import { Midi } from '@tonejs/midi';
import { parsePlaybackMidi, playbackTimelineFor, resolveRenderedMeasureBeatRanges } from '../hooks/usePlayback';
import { buildFallbackMidiFromMusicXml, partLoudness } from '../lib/midi-export';
import { newSlot, type ExpressionMap, type PlayingMark } from '../lib/expression-map';
import { performNote, planNotes, techniqueAfter } from '../lib/playing-marks';
import { importMusicXmlToCore } from '../src/musicxml-adapter/import/import-musicxml';

const head = '<attributes><divisions>4</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes><direction><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>120</per-minute></metronome></direction-type><sound tempo="120"/></direction>';
const note = (step: string, duration = 4, notations = '', extra = '') => `<note>${extra.includes('<chord') ? '<chord/>' : ''}<pitch><step>${step}</step><octave>4</octave></pitch><duration>${duration}</duration>${extra.includes('<tie') ? extra : ''}<voice>1</voice><type>${({ 2: 'eighth', 4: 'quarter', 8: 'half', 16: 'whole' } as Record<number, string>)[duration]}</type>${notations ? `<notations>${notations}</notations>` : ''}</note>`;
const words = (text: string) => `<direction placement="above"><direction-type><words>${text}</words></direction-type></direction>`;
const dynamics = (mark: string) => `<direction placement="below"><direction-type><dynamics><${mark}/></dynamics></direction-type></direction>`;
const score = (...bars: string[]) => `<?xml version="1.0"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Violin</part-name></score-part></part-list><part id="P1">${bars.map((bar, index) => `<measure number="${index + 1}">${index ? '' : head}${bar}</measure>`).join('')}</part></score-partwise>`;

function plansOf(xml: string) {
  const document = importMusicXmlToCore(xml);
  const { parsed } = parsePlaybackMidi(new Midi(buildFallbackMidiFromMusicXml(xml).data), document);
  const timeline = playbackTimelineFor(parsed, resolveRenderedMeasureBeatRanges(document, parsed));
  return { document, timeline, notes: parsed.notes, plans: planNotes(parsed.notes, document, timeline) };
}
/** The marks of each note without the one every note has. */
const marksOf = (xml: string) => plansOf(xml).plans.map((plan) => plan.marks.filter((mark) => mark !== 'long').sort().join('+'));

test('signs at the note, words above the staff and slurs lead to the marks', () => {
  assert.deepEqual(marksOf(score(
    note('C', 4, '<articulations><staccato/></articulations>') + note('D', 4, '<articulations><strong-accent/></articulations>') + words('pizz.') + note('E') + note('F', 4, '<technical><snap-pizzicato/></technical>'),
    note('G') + words('arco') + note('A', 4, '<slur type="start" number="1"/>') + note('B') + note('C', 4, '<slur type="stop" number="1"/>'),
    words('con sord.') + note('D', 8) + words('senza sord.') + note('E', 8),
  )), ['staccato', 'marcato', 'pizzicato', 'pizzicato+snap-pizzicato', 'pizzicato', 'legato', 'legato', 'legato', 'con-sordino', '']);
});

test('a slur holds each of its notes into the next, but not the last', () => {
  const { plans } = plansOf(score(note('A', 4, '<slur type="start" number="1"/>') + note('B') + note('C', 4, '<slur type="stop" number="1"/><slur type="start" number="1"/>') + note('D', 4, '<slur type="stop" number="1"/>')));
  assert.deepEqual(plans.map((plan) => plan.bound), [true, true, true, false]);
  const map: ExpressionMap = { id: 'm', name: 'm', dynamics: null, slots: [newSlot('long', 'Long', ['long']), newSlot('leg', 'Legato', ['legato'])] };
  assert.deepEqual(plans.map((plan) => performNote(plan, map, 0.5)?.seconds), [0.53, 0.53, 0.53, 0.5]);
  assert.deepEqual(performNote(plans[0]!, null, 0.5), { slot: null, seconds: 0.5 });
});

test('a technique stays with the written place: the second time through a repeat starts as the first', () => {
  const repeat = '<barline location="right"><bar-style>light-heavy</bar-style><repeat direction="backward"/></barline>';
  assert.deepEqual(marksOf(score(note('C', 16), words('pizz.') + note('D', 16) + repeat)), ['', 'pizzicato', '', 'pizzicato']);
});

const tremolo = '<ornaments><tremolo type="single">3</tremolo></ornaments>';
const trill = '<ornaments><trill-mark/></ornaments>';

test('a library with a tremolo holds one note where the rendering repeats it', () => {
  const { plans, notes } = plansOf(score(note('C', 16, tremolo), note('C', 16, tremolo)));
  assert.ok(notes.length > 10);
  const map: ExpressionMap = { id: 'm', name: 'm', dynamics: null, slots: [newSlot('long', 'Long', ['long']), newSlot('trem', 'Tremolo', ['tremolo'])] };
  const played = plans.flatMap((plan, index) => { const how = performNote(plan, map, notes[index]!.duration); return how ? [[Number(notes[index]!.time.toFixed(2)), Number(how.seconds.toFixed(2)), how.slot?.id]] : []; });
  assert.deepEqual(played, [[0, 2, 'trem'], [2, 2, 'trem']]);
  const without = { ...map, slots: map.slots.slice(0, 1) };
  assert.equal(plans.filter((plan) => performNote(plan, without, 0.1)).length, notes.length, 'without one it plays them all');
});

test('a tied tremolo is one note, and the same bar played again is another', () => {
  const tied = plansOf(score(note('C', 16, `<tied type="start"/>${tremolo}`, '<tie type="start"/>'), note('C', 16, `<tied type="stop"/>${tremolo}`, '<tie type="stop"/>')));
  // MuseScore writes the notes of both bars out.
  const repeated = Array.from({ length: 32 }, (_, index) => ({ time: index / 8, duration: 1 / 8, midi: 60, partId: tied.document.score.parts[0]!.id }));
  const holders = (plans: ReturnType<typeof planNotes>) => plans.flatMap((plan) => (plan.written && 'seconds' in plan.written ? [plan.written.seconds] : []));
  assert.deepEqual(holders(planNotes(repeated, tied.document, tied.timeline)), [4]);
  const twice = plansOf(score(`${note('C', 16, tremolo)}<barline location="right"><repeat direction="backward"/></barline>`));
  assert.deepEqual(holders(twice.plans), [2, 2]);
});

test('a trill says whether it goes to the half or the whole tone', () => {
  const width = (step: string) => plansOf(score(note(step, 16, trill))).plans[0]!.marks.filter((mark: PlayingMark) => mark.startsWith('trill')).join();
  assert.equal(width('C'), 'trill,trill-whole');
  assert.equal(width('E'), 'trill,trill-half');
});

test('a transposing part is found by its sounding pitch', () => {
  const xml = score(`<attributes><transpose><diatonic>-1</diatonic><chromatic>-2</chromatic></transpose></attributes>${note('D', 16, '<articulations><tenuto/></articulations>')}`);
  const { plans, notes } = plansOf(xml);
  assert.equal(notes[0]?.midi, 60);
  assert.deepEqual(plans[0]?.marks, ['long', 'tenuto']);
});

test('words change the way of playing until others change it back', () => {
  const after = (...texts: string[]) => texts.reduce(techniqueAfter, {});
  assert.deepEqual(after('pizz.', 'arco'), {});
  assert.deepEqual(after('Con sord.', 'sul pont.'), { mute: true, place: 'sul-ponticello' });
  assert.deepEqual(after('con sord.', 'sul pont.', 'ord.'), { mute: true });
  assert.deepEqual(after('mit Dämpfer', 'ohne Dämpfer'), {});
  assert.deepEqual(after('spicc.', 'pizz.', 'arco'), { stroke: 'spiccato' });
  assert.deepEqual(after('Allegro', 'open the case', 'dolce'), {});
});

test('the loudness of a part follows its dynamics and hairpins, without the accents', () => {
  const wedge = (type: string) => `<direction><direction-type><wedge type="${type}"/></direction-type></direction>`;
  const document = importMusicXmlToCore(score(dynamics('p') + note('C', 8) + wedge('crescendo') + note('C', 8), wedge('stop') + dynamics('f') + note('C', 16), dynamics('sfz') + note('C', 16)));
  const loudness = partLoudness(document, 'P1')!;
  assert.equal(loudness(0), 49);
  assert.ok(loudness(3) > 60 && loudness(3) < 85, String(loudness(3)));
  assert.equal(loudness(4), 96);
  assert.ok(loudness(8) <= 96, 'no accent');
  assert.equal(partLoudness(document, 'nobody'), null);
});
