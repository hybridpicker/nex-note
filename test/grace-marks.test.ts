import assert from 'node:assert/strict';
import test from 'node:test';

import { act } from 'react-test-renderer';

import { importMusicXmlToCore } from '../src/musicxml-adapter/import/import-musicxml.ts';
import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands.ts';
import type { ScoreCommand } from '../src/shared/schemas/score-command.ts';
import { mountApp } from './support/app-harness.ts';
import { scoreXml, TREBLE } from './support/entry-fixtures.ts';
import { selectableNotes } from './support/entry-harness.ts';

/*
 * Ledger MU26: commands that name a note by its time alone found the grace note before it, which starts
 * at the same time. A mark on the main note went to the grace note.
 */
const note = (step: string, grace = false) => `<note>${grace ? '<grace/>' : ''}<pitch><step>${step}</step><octave>4</octave></pitch>${grace ? '' : '<duration>4</duration>'}<voice>1</voice><type>${grace ? 'eighth' : 'quarter'}</type></note>`;
const SCORE = scoreXml({ beats: 4, beatType: 4, measures: 2, parts: [{ ...TREBLE, content: { '1:1': `${note('A', true)}${note('B')}${note('C')}${note('D')}${note('E')}` } }] });
/** The notes of the file that hold a pattern: g for the grace note, 0 for the main note behind it, then 1 to 3. */
const holders = (xml: string, pattern: RegExp) => (xml.match(/<note[\s\S]*?<\/note>/g) ?? []).slice(0, 5).flatMap((entry, index) => (pattern.test(entry) ? [index === 0 ? 'g' : String(index - 1)] : [])).join('');

test('MU26: a mark set in the editor goes to the note that is selected, main note or grace note', () => {
  type App = ReturnType<typeof mountApp>;
  const marks: Array<[string, RegExp, (app: App) => void]> = [
    ['staccato', /<staccato/, (app) => app.press('Shift+S')],
    ['accent', /<accent/, (app) => app.press('Shift+V')],
    ['fermata', /<fermata/, (app) => act(() => { app.editor.toggleArticulation('fermata'); })],
    ['trill', /<trill-mark/, (app) => act(() => { app.editor.toggleNoteMark('trill-mark'); })],
    ['slash head', /<notehead[^>]*>slash/, (app) => app.press('Shift+X')],
    ['stem', /<stem>/, (app) => app.press('X')],
  ];
  const wrong: string[] = [];
  for (const [name, pattern, set] of marks) {
    for (const [index, wanted] of ['g', '0', '1'].entries()) {
      const app = mountApp(SCORE);
      const without = holders(app.xml, pattern);
      app.click(selectableNotes(app.xml)[index]!);
      set(app);
      app.rerender();
      const found = holders(app.xml, pattern);
      if (found !== wanted && !(without && found === without)) wrong.push(`${name} for ${wanted}: on ${found || 'none'}`);
      app.unmount();
    }
  }
  assert.deepEqual(wrong, []);
});

test('MU26: a slur over a range begins at the main note, one from a grace note leads to it', () => {
  for (const [from, to, start, stop] of [[1, 3, '0', '2'], [0, null, 'g', '0'], [1, null, '0', '1']] as const) {
    const app = mountApp(SCORE);
    const notes = selectableNotes(app.xml);
    app.click(notes[from]!);
    if (to != null) app.click(notes[to]!, { range: true });
    act(() => { app.editor.toggleSlur(); });
    app.rerender();
    assert.deepEqual([holders(app.xml, /<slur[^>]*type="start"/), holders(app.xml, /<slur[^>]*type="stop"/)], [start, stop]);
    app.unmount();
  }
});

test('MU26: a command that names no grace note is about the main note', () => {
  const at = { measureNumber: 1, staffIndex: 1, voiceId: 1, timestampNum: 0, timestampDen: 4 };
  const commands: Array<[Record<string, unknown>, RegExp]> = [
    [{ type: 'addLyric', text: 'la', syllabic: 'single' }, /<lyric/],
    [{ type: 'setLyricLine', verseNumber: 1, text: 'la', syllabic: 'single' }, /<lyric/],
    [{ type: 'addFingering', fingering: '3' }, /<fingering/],
    [{ type: 'addOrnament', ornament: 'turn' }, /<turn/],
    [{ type: 'addFermata' }, /<fermata/],
    [{ type: 'addTremolo', lines: 2, tremoloType: 'single' }, /<tremolo/],
    [{ type: 'addArpeggio' }, /<arpeggiate/],
    [{ type: 'toggleArticulation', articulation: 'tenuto' }, /<tenuto/],
  ];
  const wrong = commands.flatMap(([command, pattern]) => {
    const found = holders(applyDocumentCommands(buildDocumentState(SCORE), [{ ...command, ...at } as ScoreCommand]).xml, pattern);
    return found === '0' ? [] : [`${String(command.type)}: on ${found || 'none'}`];
  });
  assert.deepEqual(wrong, []);
  assert.ok(importMusicXmlToCore(SCORE).graceNotes.length === 1);
});

test('MU26: a slur from a chord leads to the next chord, not to its own second note', () => {
  const chord = scoreXml({ beats: 4, beatType: 4, measures: 2, parts: [{ ...TREBLE, content: { '1:1': `${note('C')}${note('E').replace('<note>', '<note><chord/>')}${note('D')}${note('E')}${note('F')}` } }] });
  const app = mountApp(chord);
  app.click(selectableNotes(app.xml)[0]!);
  act(() => { app.editor.toggleSlur(); });
  app.rerender();
  assert.deepEqual([holders(app.xml, /<slur[^>]*type="start"/), holders(app.xml, /<slur[^>]*type="stop"/)], ['g', '1']);
  app.unmount();
});
