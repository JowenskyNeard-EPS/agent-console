import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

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

test('duplicate_charge waits for a decision and Stop voids it', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await expect(page.getByText('Needs your decision', { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Approve refund?' })).toBeVisible();
  await expect(
    page.getByText('Within 60 days. Refund allowed up to $48.00.', { exact: true }),
  ).toBeVisible();
  await expectNoViolations(page);

  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(page.getByText('Stopped', { exact: true })).toBeVisible();
  await expect(page.getByText('Approval cancelled.', { exact: true })).toBeVisible();
  await expect(page.getByText('No refund was issued in this run.', { exact: true })).toBeVisible();
});

async function expectNoViolations(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
}
