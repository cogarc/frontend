import { test, expect } from '@playwright/test';

test('homepage loads and displays all features', async ({ page }) => {
  await page.goto('/');

  // Check that the main title is visible
  await expect(page.getByRole('heading', { name: /Welcome to CogArc/i })).toBeVisible();

  // Use card headings, not the identically named sidebar entries.
  const main = page.getByRole('main');
  for (const name of ['Multi-modal Demos', 'Agentic Systems', 'Fine-tuning', 'RAG', 'Explainability', 'Human-AI Collaboration']) {
    await expect(main.getByRole('heading', { name, exact: true })).toBeVisible();
  }
});

test('navigation works correctly', async ({ page }) => {
  await page.goto('/');

  await page.getByRole('button', { name: 'Decline performance tracking' }).click();
  const link = page.getByRole('main').getByRole('link', { name: 'Explore' }).and(page.locator('a[href="/multimodal"]'));
  await link.click();
  await expect(page).toHaveURL(/\/multimodal$/);
  await expect(page.getByRole('main').getByText('Multi-modal Demos', { exact: true })).toBeVisible();
});

for (const width of [1280, 390]) {
  test(`the CogArc logo stays visible across pages at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });

    const logo = page.getByRole('banner').locator('img[src="/brand/cogarc-logo.png"]');
    for (const route of ['/', '/agentic']) {
      await page.goto(route);
      await expect(logo).toBeVisible();
      await expect(logo).toHaveJSProperty('naturalWidth', 192);
      await expect(logo).toHaveJSProperty('naturalHeight', 208);
      await expect(logo).toHaveAttribute('alt', '');
      const bounds = await logo.boundingBox();
      expect(bounds).not.toBeNull();
      expect(bounds!.x).toBeGreaterThanOrEqual(0);
      expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width);
    }

    const menu = page.getByRole('button', { name: 'open drawer' });
    if (width === 390) {
      await page.getByRole('button', { name: 'Decline performance tracking' }).click();
      await expect(menu).toBeVisible();
      await menu.click();
      await expect(page.getByRole('button', { name: 'Dashboard', exact: true })).toBeVisible();
    } else {
      await expect(menu).toBeHidden();
    }
  });
}
