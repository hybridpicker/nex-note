import { expect, test } from '@playwright/test';

import { CLARINET_BB, scoreXml, TREBLE } from '../test/support/entry-fixtures';
import { EntrySession } from './support/entry-session';

const NOTE = '<note><pitch><step>C</step><octave>5</octave></pitch><duration>16</duration><voice>1</voice><type>whole</type></note>';
const DUO = scoreXml({ beats: 4, beatType: 4, measures: 1, parts: [{ ...TREBLE, content: { '1:1': NOTE } }, { ...CLARINET_BB, content: { '1:1': NOTE } }] });

test('a part gets another sound in the mixer, and undo gives its own back', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: DUO });
  await page.getByRole('button', { name: 'Playback', exact: true }).click();
  const sound = page.getByTestId('playback-panel').getByLabel('Sound of Clarinet in Bb');
  await expect(sound).toHaveValue('clarinet-bb');
  await sound.selectOption({ label: 'Violin' });
  await expect.poll(async () => (await session.core()).score.parts.map((part) => part.soundId ?? null)).toEqual([null, 'violin']);
  await expect.poll(async () => (await session.xml()).includes('<instrument-sound>strings.violin</instrument-sound>')).toBe(true);
  await session.shot('mixer');
  await page.getByRole('button', { name: /^Undo/ }).first().click();
  await expect(sound).toHaveValue('clarinet-bb');
});

test('a metric modulation is typed as a tempo and stands above the bar', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: DUO });
  await session.clickNotehead(0);
  await session.keys('Alt+Shift+t');
  await page.keyboard.type('Doppio q=e.');
  await session.keys('Enter');
  await expect.poll(async () => (await session.xml()).includes('<beat-unit>eighth</beat-unit><beat-unit-dot/>')).toBe(true);
  await expect(page.locator('svg text', { hasText: 'Doppio ♩ = ♪.' })).toHaveCount(1);
  await session.settle();
  await session.shot('modulation');
});
