import { expect, test } from '@playwright/test';

import { EntrySession } from './support/entry-session';

const note = (pitch: string, duration: number, type: string, staff: number, beam = '') => `<note><pitch><step>${pitch[0]}</step><octave>${pitch[1]}</octave></pitch><duration>${duration}</duration><voice>1</voice><type>${type}</type><staff>${staff}</staff>${beam && `<beam number="1">${beam}</beam>`}</note>`;
/** Both hands are voice 1, as in a piano score made in the app. */
const PIANO = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>4</divisions><time><beats>4</beats><beat-type>4</beat-type></time><staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef></attributes>${note('C5', 2, 'eighth', 1, 'begin')}${note('B4', 2, 'eighth', 1, 'continue')}${note('G4', 2, 'eighth', 1, 'continue')}${note('E4', 2, 'eighth', 1, 'end')}${note('D5', 8, 'half', 1)}<backup><duration>16</duration></backup>${note('C3', 8, 'half', 2)}${note('G3', 8, 'half', 2)}</measure></part></score-partwise>`;

const line = async (session: EntrySession) => {
  const { score, beams } = await session.core();
  const events = score.parts[0]!.staves.flatMap((staff) => staff.measures[0]!.voices.flatMap((voice) => voice.events));
  const name = (id: string) => { const event = events.find((entry) => entry.id === id); return event?.kind === 'note' ? `${event.pitch.step}${event.pitch.octave}/${event.staffIndex}` : '?'; };
  return { beams: beams.map((beam) => beam.eventIds.map(name).join(' ')), below: events.filter((event) => event.kind === 'note' && event.staffIndex === 2).map((event) => name(event.id)) };
};

test('beamed notes go to the staff below under their beam; they are hit, changed and taken back there', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: PIANO });
  await session.clickNotehead(2);
  await session.keys('Shift+ArrowRight');
  const before = await session.noteheadCenter(2);
  await session.keys('Control+Shift+ArrowDown');
  await expect.poll(async () => (await line(session)).beams).toEqual(['C5/1 B4/1 G4/2 E4/2']);
  expect((await line(session)).below).toEqual(['G4/2', 'E4/2', 'C3/2', 'G3/2']);
  const state = await session.state();
  expect([state.selectedNote?.staffIndex, state.selectionCount]).toEqual([2, 2]);
  await session.settle();

  // One beam is drawn for the four; the note stands on the staff below, where the mouse finds it.
  await expect(page.locator('[data-testid="score-canvas"] .vf-beam, [data-testid="score-canvas"] [class*="beams"] > *').first()).toBeAttached();
  const heads = await page.locator('[data-testid="score-canvas"] .vf-notehead').count();
  const centers = await Promise.all(Array.from({ length: heads }, (_, index) => session.noteheadCenter(index)));
  const moved = centers.filter((center) => Math.abs(center.x - before.x) < 12).sort((left, right) => right.y - left.y)[0]!;
  expect(moved.y).toBeGreaterThan(before.y + 20);
  await session.keys('Escape');
  await session.click(moved.x, moved.y);
  await expect.poll(async () => (await session.state()).selectedNote?.staffIndex).toBe(2);
  await session.keys('ArrowUp');
  await expect.poll(async () => (await session.xml()).includes('<alter>1</alter>')).toBe(true);
  expect((await line(session)).beams).toEqual(['C5/1 B4/1 G4/2 E4/2']);

  await session.keys('Control+z');
  await session.keys('Control+z');
  await expect.poll(async () => (await line(session)).beams).toEqual(['C5/1 B4/1 G4/1 E4/1']);
});
