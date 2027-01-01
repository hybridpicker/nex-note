/* A recorded melody becomes a score: the list of AmpBench takes, a take that cannot be read, and a WAV file with the tempo by hand. */
import { expect, test } from '@playwright/test';
import { inventMelody, playMelody } from '../test/support/played-melody';
import { wav24 } from '../test/support/wav24';

test('a recording opens as a score, from AmpBench and from a WAV file', async ({ page }) => {
  const asked: unknown[] = [];
  // Never the real recordings of whoever runs this test.
  await page.route('**/api/takes', async (route) => {
    if (route.request().method() === 'GET') {
      await route.fulfill({ json: { takes: [{ id: 'one', createdAt: '2026-01-01T10:00:00Z', duration: 12.4, bpm: 96, beatsPerBar: 3, hand: true }] } });
      return;
    }
    asked.push(route.request().postDataJSON());
    await route.fulfill({ status: 422, json: { error: 'No melody could be read from this recording.' } });
  });
  await page.goto('/');
  await expect(page.locator('input[type="file"]').first()).toBeAttached();
  // Tools for a few: the start screen leaves them out, the command search finds them.
  await expect(page.locator('.start-nav .start-new')).toBeVisible();
  for (const tool of ['Write down a recording', 'Open ABC text']) await expect(page.getByText(tool)).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByPlaceholder('Search commands, exports, notation tools...').fill('Write down a recording');
  await page.keyboard.press('Enter');
  const dialog = page.getByTestId('recording-dialog');
  await expect(dialog.getByRole('combobox')).toContainText('12 s · 96 BPM · 3/4 · hand seen');
  await dialog.getByRole('button', { name: 'Write down' }).click();
  await expect(dialog.getByRole('status')).toHaveText('No melody could be read from this recording.');
  expect(asked).toEqual([{ id: 'one', title: 'Recording', tablature: true }]);

  const sound = playMelody(inventMelody(2, { bars: 4 }), { bpm: 100, offset: 0.5, seed: 2 });
  await dialog.locator('input[type="file"]').setInputFiles({ name: 'evening.wav', mimeType: 'audio/wav', buffer: wav24(sound.samples, sound.sampleRate) });
  await dialog.getByLabel('Tempo (BPM)').fill('');
  await expect(dialog.getByRole('button', { name: 'Write down' })).toBeDisabled();
  await dialog.getByLabel('Tempo (BPM)').fill('100');
  await dialog.getByLabel('First beat (s)').fill('0.5');
  await expect(dialog.getByLabel('With tablature')).not.toBeChecked();
  await dialog.getByLabel('With tablature').check();
  await dialog.getByLabel('Name').fill('Evening Song');
  await dialog.getByRole('button', { name: 'Write down' }).click();
  await expect(dialog).toBeHidden({ timeout: 20_000 });
  const ok = page.getByRole('button', { name: 'OK', exact: true });
  await expect(page.locator('[data-testid="score-viewport"] svg g.vf-stavenote').first()).toBeVisible({ timeout: 30_000 });
  if (await ok.isVisible()) await ok.click();
  await expect(page.getByText('Evening Song').first()).toBeVisible();
  await expect(page.locator('[data-testid="score-viewport"] svg g.vf-tabnote').first()).toBeVisible();
});
