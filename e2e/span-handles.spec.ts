import { expect, test, type Page } from '@playwright/test';

import { EntrySession } from './support/entry-session';

/* The ends of hairpins and slurs can be dragged (WF7 in docs/first-class-editor-ledger.md). */

const wedge = (type: string) => `<direction placement="below"><direction-type><wedge type="${type}" number="1"/></direction-type></direction>`;
const quarter = (step: string, notations = '') => `<note><pitch><step>${step}</step><octave>5</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type>${notations && `<notations>${notations}</notations>`}</note>`;
const XML = `<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>A</part-name></score-part></part-list><part id="P1">
<measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>${wedge('crescendo')}${quarter('C')}${quarter('D')}${quarter('E')}${wedge('stop')}${quarter('F')}</measure>
<measure number="2">${quarter('G', '<slur type="start" number="1"/>')}${quarter('A', '<slur type="stop" number="1"/>')}${quarter('G')}${quarter('F')}</measure></part></score-partwise>`;

async function lines(session: EntrySession) {
  const core = await session.core();
  const measures = core.score.parts[0]!.staves[0]!.measures;
  const events = new Map(measures.flatMap((measure) => measure.voices.flatMap((voice) => voice.events)).map((event) => [event.id, event]));
  const at = (entry: { measureNumber: number; timestampNum?: number; timestampDen?: number }) => `m${entry.measureNumber}@${((entry.timestampNum ?? 0) / (entry.timestampDen ?? 1)) * 4}`;
  return [
    ...measures.flatMap((measure) => measure.directions).filter((entry) => entry.kind === 'wedge').map((entry) => `${entry.value} ${at(entry)}`),
    ...core.slurs.map((slur) => `slur ${at(events.get(slur.startEventId!)!)}-${at(events.get(slur.stopEventId!)!)}`),
  ];
}

/** The middle of the drawn line of a kind, in the window. */
const middleOf = (page: Page, selector: string) => page.locator(`[data-testid="score-canvas"] ${selector}`).first().evaluate((element) => {
  const shape = (element instanceof SVGGeometryElement ? element : element.querySelector('path')) as SVGGeometryElement;
  const point = shape.getPointAtLength(shape.getTotalLength() / 4).matrixTransform(shape.getScreenCTM()!);
  return { x: point.x, y: point.y };
});

async function dragHandle(session: EntrySession, end: 'start' | 'stop', x: number) {
  const { page } = session;
  const box = (await page.getByTestId(`span-handle-${end}`).boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(x, box.y + 6, { steps: 6 });
  await expect(page.getByTestId('span-drag-line')).toBeVisible();
  await page.mouse.up();
  await session.settle();
}

test('a slur is selected by a click on its line; its end is dragged, moved by keys, undone and deleted', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: XML });
  const line = await middleOf(page, '.vf-curve, .vf-slur, [id^="slur"]').catch(() => null);
  expect(line, 'the slur is found on the page').not.toBeNull();
  await session.click(line!.x, line!.y);
  await expect(page.getByTestId('span-handle-stop')).toBeVisible();
  await dragHandle(session, 'stop', (await session.noteheadCenter(7)).x);
  expect(await lines(session)).toContain('slur m2@0-m2@3');
  await expect(page.getByTestId('span-handle-stop'), 'the slur stays selected').toBeVisible();
  await session.keys('Shift+ArrowLeft');
  await session.settle();
  expect(await lines(session)).toContain('slur m2@0-m2@2');
  // With the focus on the other handle the key still moves one end, once.
  await session.keys('Control+z');
  await session.settle();
  const again = await middleOf(page, '.vf-curve, .vf-slur, [id^="slur"]');
  await session.click(again.x, again.y);
  await page.getByTestId('span-handle-start').focus();
  await page.keyboard.press('Shift+ArrowLeft');
  await session.settle();
  expect(await lines(session)).toContain('slur m2@0-m2@2');
  await session.keys('Control+z Control+z');
  await session.settle();
  expect(await lines(session)).toContain('slur m2@0-m2@1');
  await session.click(line!.x, line!.y);
  await session.keys('Delete');
  await session.settle();
  expect((await lines(session)).filter((entry) => entry.startsWith('slur'))).toEqual([]);
});

test('both ends of a hairpin are dragged to other beats', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: XML });
  const first = await session.noteheadCenter(0);
  const third = await session.noteheadCenter(2);
  // Find the hairpin below the staff, between the first notes.
  for (let y = first.y + 20; y < first.y + 130; y += 5) {
    await page.mouse.click((first.x + third.x) / 2, y);
    if (await page.getByTestId('span-handle-stop').count()) break;
  }
  await expect(page.getByTestId('span-handle-stop')).toBeVisible();
  await dragHandle(session, 'stop', (await session.noteheadCenter(5)).x);
  expect(await lines(session)).toEqual(['crescendo m1@0', 'stop m2@1', 'slur m2@0-m2@1']);
  await dragHandle(session, 'start', (await session.noteheadCenter(1)).x);
  expect(await lines(session)).toEqual(['crescendo m1@1', 'stop m2@1', 'slur m2@0-m2@1']);
});

test('Escape gives up the drag of an end; the slur stays as it was and selected', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: XML });
  const line = await middleOf(page, '.vf-curve, .vf-slur, [id^="slur"]');
  await session.click(line.x, line.y);
  const box = (await page.getByTestId('span-handle-stop').boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move((await session.noteheadCenter(7)).x, box.y + 6, { steps: 6 });
  await expect(page.getByTestId('span-drag-line')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('span-drag-line')).toHaveCount(0);
  await page.mouse.up();
  await session.settle();
  expect(await lines(session)).toContain('slur m2@0-m2@1');
  await expect(page.getByTestId('span-handle-stop')).toBeVisible();
});
