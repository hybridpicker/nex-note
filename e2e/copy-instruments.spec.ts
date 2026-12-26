import { expect, test } from '@playwright/test';

import { CLARINET_BB, scoreXml, TREBLE } from '../test/support/entry-fixtures';
import { EntrySession } from './support/entry-session';

const quarters = (steps: string, octave: number) => [...steps].map((step) => `<note><pitch><step>${step}</step><octave>${octave}</octave></pitch><duration>4</duration><voice>1</voice><type>quarter</type></note>`).join('');
const DUO = scoreXml({ beats: 4, beatType: 4, measures: 3, parts: [
  { ...TREBLE, content: { '1:1': `<harmony><root><root-step>D</root-step></root><kind>minor-seventh</kind></harmony>${quarters('CDEF', 5)}` } },
  { ...CLARINET_BB, content: { '1:1': quarters('ABAG', 4) } },
] });

test('a bar of two instruments is selected, copied and pasted into both', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: DUO });
  const first = await session.noteheadCenter(0);
  await session.click(first.x, first.y);
  // The two empty bars of the flute stand between. A chord symbol under the drag was marked as text
  // and copied in place of the notes.
  const last = await session.noteheadCenter(9);
  await session.click(last.x, last.y, { modifiers: ['Shift'] });
  await expect.poll(() => page.evaluate(() => window.getSelection()?.toString() ?? '')).toBe('');
  await session.keys('Control+c');
  const target = await session.noteheadCenter(4);
  await session.click(target.x, target.y);
  await session.keys('Control+v');
  const steps = async () => (await session.core()).score.parts.map((part) => part.staves[0]!.measures[1]!.voices[0]?.events.map((event) => (event.kind === 'note' ? event.pitch.step : '-')).join(''));
  await expect.poll(steps).toEqual(['CDEF', 'ABAG']);
  await expect.poll(async () => (await session.xml()).match(/<harmony/g)?.length).toBe(2);
  await session.shot('pasted');
  await session.keys('Control+z');
  await expect.poll(steps).toEqual(['-', '-']);
});
