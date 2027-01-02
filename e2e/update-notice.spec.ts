import { expect, test } from '@playwright/test';

/** The desktop app gives the window this bridge; here it is played by the page. */
test('a newer version stays in sight until the user acts', async ({ page }, info) => {
  await page.addInitScript(() => {
    const state = { status: 'available', version: '9.9.9', currentVersion: '0.1.9', percent: 0, mode: 'in-app', run: 1, attention: 0 };
    let tell: (next: typeof state) => void = () => undefined;
    Object.assign(window, { nexNoteReleaseUpdate: {
      get: async () => state,
      onState: (listener: typeof tell) => { tell = listener; return () => undefined; },
      act: async (action: string) => {
        if (action === 'download') { tell({ ...state, status: 'downloading', percent: 40 }); setTimeout(() => tell({ ...state, status: 'ready', percent: 100 }), 600); }
        return { ok: true };
      },
    } });
  });
  await page.goto('/nex-note-app/');
  const notice = page.getByTestId('update-notice');
  await expect(notice).toContainText('9.9.9', { timeout: 30_000 });
  await page.screenshot({ path: info.outputPath('update.png') });
  for (const button of await notice.getByRole('button').all()) expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await notice.getByRole('button').last().click();
  await expect(notice).toHaveAttribute('data-status', 'downloading');
  await expect(notice).toHaveAttribute('data-status', 'ready');
  await notice.getByRole('button', { name: 'Later' }).click();
  await expect(notice).toHaveCount(0);
});
