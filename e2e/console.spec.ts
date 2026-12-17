import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const TOOL_NOT_AVAILABLE = 'The refund tool is not available yet, so no refund was sent.';

test('outside_window finishes, survives reload, and has a trace', async ({ page }) => {
  await page.goto('/');
  await expectNoViolations(page);
  await page.getByLabel('Scenario').selectOption('outside_window');
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await expect(page.getByText('Done', { exact: true })).toBeVisible();
  await expect(page.getByRole('main').getByText('No action taken.', { exact: true })).toBeVisible();

  await page.getByRole('tab', { name: 'Trace' }).click();
  const tracePanel = page.getByRole('tabpanel', { name: 'Trace' });
  await expect(tracePanel.getByText('run_started')).toBeVisible();
  await tracePanel.getByRole('button').first().click();
  await page.getByLabel('Run log').getByRole('button').first().click();
  await expectNoViolations(page);

  await expect(page).toHaveURL(/[?&]run=/);
  await page.reload();
  await expect(page.getByText('Done', { exact: true })).toBeVisible();
  await expect(page.getByRole('main').getByText('No action taken.', { exact: true })).toBeVisible();
});

test('an unknown run shows Run not found', async ({ page }) => {
  await page.goto('/?run=missing-run');
  await expect(page.getByText('Run not found')).toBeVisible();
  await expectNoViolations(page);
});

test('duplicate_charge fails with a plain cause', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await expect(page.getByText('Failed', { exact: true })).toBeVisible();
  await expect(page.getByRole('main').getByText(TOOL_NOT_AVAILABLE)).toBeVisible();
});

async function expectNoViolations(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
}
