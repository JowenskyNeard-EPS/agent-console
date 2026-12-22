import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const THEME_STORAGE_KEY = 'agent-console-theme';

async function expectNoViolations(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
}

async function expectColorScheme(page: Page, colorScheme: 'light' | 'dark'): Promise<void> {
  await expect(page.locator('html')).toHaveCSS('color-scheme', colorScheme);
}

// Idle, then a run waiting for a decision, which shows the most colors at once. Stop frees it.
async function scanIdleAndApproval(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Agent Console' })).toBeVisible();
  await expectNoViolations(page);
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Approve refund?' })).toBeVisible();
  await expectNoViolations(page);
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(page.getByText('Stopped', { exact: true })).toBeVisible();
}

test.describe('dark system theme', () => {
  test.use({ colorScheme: 'dark' });

  test('follows the system and passes axe at desktop', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await scanIdleAndApproval(page);
    await expectColorScheme(page, 'dark');
    await expect(page.getByRole('button', { name: 'System' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  test('passes axe at 360px', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await scanIdleAndApproval(page);
    await expectColorScheme(page, 'dark');
  });

  test('a stored Light choice overrides the dark system theme from the first paint', async ({
    page,
  }) => {
    await page.addInitScript({
      content: `window.localStorage.setItem('${THEME_STORAGE_KEY}', 'light');`,
    });
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expectColorScheme(page, 'light');
    await expect(page.getByRole('button', { name: 'Light' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expectNoViolations(page);
  });

  test('choosing Light is remembered across a reload, and System goes back to dark', async ({
    page,
  }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Light' }).click();
    await expectColorScheme(page, 'light');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await page.getByRole('button', { name: 'System' }).click();
    await expect(page.locator('html')).not.toHaveAttribute('data-theme');
    await expectColorScheme(page, 'dark');
  });
});
