/** A made-up bar for each technique, on a guitar at 120 quarters a minute: every bar lasts two seconds. */
const TYPES: Record<number, string> = { 1: '16th', 2: 'eighth', 4: 'quarter', 8: 'half', 16: 'whole' };
const PITCHES: Record<string, [step: string, octave: number, string: number, fret: number]> = {
  G3: ['G', 3, 3, 0], A3: ['A', 3, 3, 2], B3: ['B', 3, 3, 4], C4: ['C', 4, 3, 5], D4: ['D', 4, 2, 3], E4: ['E', 4, 1, 0],
};

export function guitarNote(name: string, sixteenths: number, technical = '', notations = '', before = '') {
  const [step, octave, string, fret] = PITCHES[name]!;
  const length = sixteenths ? `<duration>${sixteenths}</duration>` : '';
  return `<note>${sixteenths ? '' : '<grace/>'}${before}<pitch><step>${step}</step><octave>${octave}</octave></pitch>${length}${/type="start"/.test(/<tied[^>]*>/.exec(notations)?.[0] ?? '') ? '<tie type="start"/>' : ''}${/<tied type="stop"/.test(notations) ? '<tie type="stop"/>' : ''}<voice>1</voice><type>${TYPES[sixteenths] ?? 'eighth'}</type><notations>${notations}<technical><string>${string}</string><fret>${fret}</fret>${technical}</technical></notations></note>`;
}

export const guitarScore = (...bars: string[]) => `<?xml version="1.0"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Electric Guitar</part-name></score-part></part-list><part id="P1">${bars.map((bar, index) => `<measure number="${index + 1}">${index ? '' : '<attributes><divisions>4</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes><direction><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>120</per-minute></metronome></direction-type><sound tempo="120"/></direction>'}${bar}</measure>`).join('')}</part></score-partwise>`;

const rest = (sixteenths: number) => `<note><rest/><duration>${sixteenths}</duration><voice>1</voice><type>${TYPES[sixteenths]}</type></note>`;

export const TECHNIQUE_BARS = {
  plain: guitarNote('A3', 8) + guitarNote('B3', 8),
  hammer: guitarNote('A3', 8, '<hammer-on type="start">H</hammer-on>') + guitarNote('B3', 8, '<hammer-on type="stop"/>'),
  pull: guitarNote('B3', 8, '<pull-off type="start">P</pull-off>') + guitarNote('A3', 8, '<pull-off type="stop"/>'),
  slide: guitarNote('A3', 8, '', '<slide type="start"/>') + guitarNote('C4', 8, '', '<slide type="stop"/>'),
  bend: guitarNote('A3', 16, '<bend><bend-alter>2</bend-alter></bend>'),
  vibrato: guitarNote('A3', 16, '', '<ornaments><wavy-line type="start"/></ornaments>'),
  palm: guitarNote('A3', 8, '<other-technical>p.m.</other-technical>') + rest(8),
  dead: guitarNote('A3', 8, '<mute/>') + rest(8),
  ring: guitarNote('A3', 4, '<other-technical>let ring</other-technical>') + rest(4) + rest(8),
};
