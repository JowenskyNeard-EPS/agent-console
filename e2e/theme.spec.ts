import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { waitForAppReady } from './app-ready.js';

const THEME_STORAGE_KEY = 'agent-console-theme';

async function expectNoViolations(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
}

async function expectColorScheme(page: Page, colorScheme: 'light' | 'dark'): Promise<void> {
  await expect(page.locator('html')).toHaveCSS('color-scheme', colorScheme);
}

// The approval card fades in. Axe must scan it after that fade, when contrast is the settled colors.
async function waitForApprovalCardPaint(page: Page): Promise<void> {
  await expect
    .poll(async () => {
      // A string expression, because the e2e tsconfig has no DOM types.
      return page.evaluate(`(() => {
        const card = document.querySelector('.approval-card');
        if (card === null) {
          return null;
        }
        return getComputedStyle(card).opacity;
      })()`);
    })
    .toBe('1');
}

// Idle, then a run waiting for a decision, which shows the most colors at once. Stop frees it.
async function scanIdleAndApproval(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Agent Console' })).toBeVisible();
  await expectNoViolations(page);
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Approve refund?' })).toBeVisible();
  await waitForApprovalCardPaint(page);
  await expectNoViolations(page);
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(page.getByText('Stopped', { exact: true })).toBeVisible();
}

async function expectDarkByDefault(page: Page): Promise<void> {
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expectColorScheme(page, 'dark');
  await expect(page.getByRole('button', { name: 'Dark' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'System' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
}

async function readStoredChoice(page: Page): Promise<unknown> {
  return page.evaluate(`window.localStorage.getItem('${THEME_STORAGE_KEY}')`);
}

async function storeChoiceBeforeLoad(page: Page, choice: string): Promise<void> {
  await page.addInitScript({
    content: `window.localStorage.setItem('${THEME_STORAGE_KEY}', '${choice}');`,
  });
}

// Nothing stored means dark, even when the device prefers light.
test.describe('light system theme', () => {
  test.use({ colorScheme: 'light' });

  test('with nothing stored the page is dark, Dark is pressed, and axe passes at desktop', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await scanIdleAndApproval(page);
    await expectDarkByDefault(page);
    expect(await readStoredChoice(page)).toBeNull();
  });

  test('with nothing stored the page is dark at 360px and axe passes', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await scanIdleAndApproval(page);
    await expectDarkByDefault(page);
  });

  test('choosing System follows the light device, is stored, and lasts across a reload', async ({
    page,
  }) => {
    await page.goto('/');
    await expectDarkByDefault(page);
    await page.getByRole('button', { name: 'System' }).click();
    await expect(page.locator('html')).not.toHaveAttribute('data-theme');
    await expectColorScheme(page, 'light');
    expect(await readStoredChoice(page)).toBe('system');
    await page.reload();
    await expect(page.locator('html')).not.toHaveAttribute('data-theme');
    await expectColorScheme(page, 'light');
    await expect(page.getByRole('button', { name: 'System' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  test('a stored Light choice still wins, and axe passes at desktop', async ({ page }) => {
    await storeChoiceBeforeLoad(page, 'light');
    await page.setViewportSize({ width: 1280, height: 900 });
    await scanIdleAndApproval(page);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expectColorScheme(page, 'light');
    await expect(page.getByRole('button', { name: 'Light' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  test('a stored Light choice passes axe at 360px', async ({ page }) => {
    await storeChoiceBeforeLoad(page, 'light');
    await page.setViewportSize({ width: 360, height: 740 });
    await scanIdleAndApproval(page);
    await expectColorScheme(page, 'light');
  });
});

test.describe('dark system theme', () => {
  test.use({ colorScheme: 'dark' });

  test('with nothing stored the page is dark and Dark is pressed', async ({ page }) => {
    await page.goto('/');
    await expectDarkByDefault(page);
  });

  test('a stored System choice follows the dark device and passes axe at desktop', async ({
    page,
  }) => {
    await storeChoiceBeforeLoad(page, 'system');
    await page.setViewportSize({ width: 1280, height: 900 });
    await scanIdleAndApproval(page);
    await expect(page.locator('html')).not.toHaveAttribute('data-theme');
    await expectColorScheme(page, 'dark');
    await expect(page.getByRole('button', { name: 'System' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  test('a stored System choice on the dark device passes axe at 360px', async ({ page }) => {
    await storeChoiceBeforeLoad(page, 'system');
    await page.setViewportSize({ width: 360, height: 740 });
    await scanIdleAndApproval(page);
    await expectColorScheme(page, 'dark');
  });

  test('a stored Light choice overrides the dark system theme from the first paint', async ({
    page,
  }) => {
    await storeChoiceBeforeLoad(page, 'light');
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
    await waitForAppReady(page);
    await page.getByRole('button', { name: 'System' }).click();
    await expect(page.locator('html')).not.toHaveAttribute('data-theme');
    await expectColorScheme(page, 'dark');
    await expectNoViolations(page);
  });
});
