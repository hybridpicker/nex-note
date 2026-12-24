import { expect, test } from '@playwright/test';

// The settings with the model panel must fit the window at every breakpoint.
for (const viewport of [{ width: 1440, height: 900 }, { width: 1000, height: 800 }, { width: 390, height: 844 }]) {
  test(`AI settings stay inside a ${viewport.width} px window @smoke`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('/');
    const settings = page.getByRole('button', { name: 'Settings', exact: true });
    await expect(settings).toBeVisible({ timeout: 20_000 });
    await settings.click();
    const dialog = page.getByRole('dialog', { name: 'Settings' });
    await dialog.getByRole('button', { name: 'AI assistant' }).click();
    await expect(dialog.getByTestId('ai-model-settings-panel')).toBeVisible();
    const box = (await dialog.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
    // Nothing sticks out sideways, and the last field can be reached.
    expect(await dialog.evaluate((element) => [element, ...element.querySelectorAll('div')].every((el) => el.scrollWidth <= el.clientWidth + 1 || getComputedStyle(el).overflowX !== 'visible'))).toBe(true);
    await dialog.getByTestId('ai-model-settings-panel').locator('input').last().scrollIntoViewIfNeeded();
    await expect(dialog.getByTestId('ai-model-settings-panel').locator('input').last()).toBeInViewport();
    await dialog.getByRole('button', { name: 'Done' }).click();
    await expect(dialog).toHaveCount(0);
  });
}
