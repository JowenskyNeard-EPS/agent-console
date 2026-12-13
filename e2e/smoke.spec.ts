import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('page loads and the heading is visible', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Agent Console' })).toBeVisible();
});

test('GET /api/health through the preview proxy returns ok', async ({ page }) => {
  const response = await page.request.get('/api/health');

  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual({ status: 'ok' });
});

test('axe scan reports zero violations', async ({ page }) => {
  await page.goto('/');

  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
});
