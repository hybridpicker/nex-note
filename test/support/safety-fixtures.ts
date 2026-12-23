/** Synthetic scores of a wanted file size for the safety spec (gate 1). */

const STEPS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];

/** Written as notation programs write a note, with layout attributes: about 330 bytes. */
function note(step: string, octave: number, staff: number, voice: number, index: number) {
  return [
    `      <note default-x="${(81.45 + index * 31.27).toFixed(2)}" default-y="${(-15 - index * 5).toFixed(2)}">`,
    '        <pitch>',
    `          <step>${step}</step>`,
    `          <octave>${octave}</octave>`,
    '          </pitch>',
    '        <duration>1</duration>',
    `        <voice>${voice}</voice>`,
    '        <type>eighth</type>',
    `        <staff>${staff}</staff>`,
    '        </note>',
  ].join('\n');
}

function pianoMeasure(number: number, title: number) {
  const attributes = number === 1
    ? '<attributes><divisions>2</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef></attributes>'
    : '';
  const row = (octave: number, staff: number, voice: number) => Array.from({ length: 8 }, (_, index) => (
    note(STEPS[(number * 3 + index + title) % 7], octave, staff, voice, index)
  )).join('\n');
  return `<measure number="${number}">${attributes}${row(4, 1, 1)}<backup><duration>8</duration></backup>${row(3, 2, 5)}</measure>`;
}

/** A piano score of at least `bytes` bytes. `seed` makes the music of two scores different. */
export function pianoScoreOfSize(bytes: number, seed = 0) {
  const head = '<?xml version="1.0" encoding="UTF-8"?>\n<score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list><part id="P1">';
  const tail = '</part></score-partwise>';
  const measures: string[] = [];
  let size = head.length + tail.length;
  while (size < bytes || measures.length === 0) {
    const measure = pianoMeasure(measures.length + 1, seed);
    measures.push(measure);
    size += measure.length;
  }
  return head + measures.join('') + tail;
}
