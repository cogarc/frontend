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
