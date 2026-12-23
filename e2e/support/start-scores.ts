// Three different synthetic etudes, independent of any user files or profile.
export function startScores(count = 3) {
  const now = Date.now();
  return Array.from({ length: count }, (_, index) => {
    const name = ['Morgentau', 'Nocturne', 'Stadtlicht'][index] ?? `Etude ${index + 1}`;
    const measures = Array.from({ length: 10 }, (_, bar) => {
      const melody = Array.from({ length: 8 }, (_, beat) => {
        const pitch = (index + bar + [0, 2, 3, 5, 6, 4, 3, 1][beat]) % 8 + 4;
        const beam = beat % 4 === 0 ? 'begin' : beat % 4 === 3 ? 'end' : 'continue';
        return `<note><pitch><step>${'CDEFGAB'[pitch % 7]}</step><octave>${pitch >= 7 ? 5 : 4}</octave></pitch>
          <duration>1</duration><voice>1</voice><type>eighth</type><staff>1</staff><beam number="1">${beam}</beam>
          ${beat === 0 || beat === 7 ? `<notations><slur number="1" type="${beat ? 'stop' : 'start'}"/></notations>` : ''}</note>`;
      }).join('');
      return `<measure number="${bar + 1}">${bar ? '' : `<attributes><divisions>2</divisions><key><fifths>${[1, -2, 0][index % 3]}</fifths></key>
        <time><beats>4</beats><beat-type>4</beat-type></time><staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef>
        <clef number="2"><sign>F</sign><line>4</line></clef></attributes>
        <direction placement="above"><direction-type><words font-weight="bold">${['Andante', 'Lento', 'Moderato'][index % 3]}</words></direction-type></direction>`}
        ${bar % 2 ? '' : '<direction placement="below"><direction-type><dynamics><mp/></dynamics></direction-type><staff>1</staff></direction>'}
        ${melody}<backup><duration>8</duration></backup>
        ${[0, 3].map((step) => `<note><pitch><step>${'CDEFGAB'[(step + bar + index) % 7]}</step><octave>2</octave></pitch><duration>4</duration><voice>2</voice><type>half</type><staff>2</staff></note>`).join('')}</measure>`;
    }).join('');
    const xml = `<?xml version="1.0"?><score-partwise version="3.1"><work><work-title>${name}</work-title></work>
      <identification><creator type="composer">Studio 0${index + 1}</creator></identification>
      <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list><part id="P1">${measures}</part></score-partwise>`;
    return {
      id: `start-${index}`, name: `${name}.musicxml`, xml, format: 'musicxml', sizeBytes: xml.length, measures: 10,
      parts: 1, favorite: false, createdAt: now, updatedAt: now, lastOpenedAt: now - index * 86400000,
    };
  });
}
