import { expect, test } from '@playwright/test';

// The same model panel must fit inside the start screen settings at every breakpoint.
for (const viewport of [{ width: 1440, height: 900 }, { width: 1000, height: 800 }, { width: 390, height: 844 }]) {
  test(`AI settings popover stays inside a ${viewport.width} px window @smoke`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('/');
    const settings = page.getByRole('button', { name: 'Settings', exact: true });
    await expect(settings).toBeVisible({ timeout: 20_000 });
    await settings.click();
    const trigger = page.getByRole('button', { name: 'AI model settings' });
    await expect(trigger).toBeVisible({ timeout: 20_000 });
    await trigger.click();
    const panel = page.getByTestId('ai-model-settings-panel');
    await expect(panel).toBeVisible();
    const box = await panel.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width);
    expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height);
    const scrolls = await panel.evaluate((el) => el.scrollHeight <= el.clientHeight || getComputedStyle(el).overflowY === 'auto');
    expect(scrolls).toBe(true);
  });
}
