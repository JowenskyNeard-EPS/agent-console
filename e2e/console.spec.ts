import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { chooseScenario } from './scenario-picker.js';

test('outside_window finishes, survives reload, and has a trace', async ({ page }) => {
  await page.goto('/');
  await expectNoViolations(page);
  await chooseScenario(page, 'Outside the 60-day window (no action)');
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
  await expect(page.getByText('$48.00, 12 days ago, ID ch_1042', { exact: true })).toBeVisible();
  await expect(
    page.getByText('Within 60 days. Refund allowed up to $48.00.', { exact: true }),
  ).toBeVisible();
  await expectNoViolations(page);
  const refundRow = page.getByRole('button', { name: /^Refund proposed/ });
  await expect(refundRow).toContainText('waiting for your decision');

  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(page.getByText('Stopped', { exact: true })).toBeVisible();
  await expect(page.getByText('Approval cancelled.', { exact: true })).toBeVisible();
  await expect(refundRow).toContainText('Not completed');
  await expect(page.getByRole('button', { name: /Issued refund/ })).toHaveCount(0);
  await expect(page.getByText('No refund was issued in this run.', { exact: true })).toBeVisible();
});

test('duplicate_charge shows the approval amounts in the trace', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Approve refund?' })).toBeVisible();

  await page.getByRole('tab', { name: 'Trace' }).click();
  const tracePanel = page.getByRole('tabpanel', { name: 'Trace' });
  await expect(
    tracePanel.getByText('Approval requested: $48.00 proposed, $48.00 maximum', { exact: true }),
  ).toBeVisible();
  await expect(tracePanel.getByText('Model call 1', { exact: true })).toBeVisible();
  await expectNoViolations(page);
});

test('the trace fits 360px and every row opens and closes by keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Approve refund?' })).toBeVisible();

  await page.getByRole('tab', { name: 'Trace' }).click();
  const tracePanel = page.getByRole('tabpanel');
  await expect(
    tracePanel.getByText('Approval requested: $48.00 proposed, $48.00 maximum', { exact: true }),
  ).toBeVisible();

  // A string expression, because the e2e tsconfig has no DOM types.
  const pageOverflowPx: unknown = await page.evaluate(
    'document.documentElement.scrollWidth - document.documentElement.clientWidth',
  );
  expect(pageOverflowPx).toBeLessThanOrEqual(0);

  const rowButtons = tracePanel.getByRole('listitem').getByRole('button');
  const rowCount = await rowButtons.count();
  expect(rowCount).toBeGreaterThan(3);
  await rowButtons.first().focus();
  for (let index = 0; index < rowCount; index += 1) {
    const rowButton = rowButtons.nth(index);
    await expect(rowButton).toBeFocused();
    await expect(rowButton).toHaveAttribute('aria-expanded', 'false');
    await page.keyboard.press('Enter');
    await expect(rowButton).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Space');
    await expect(rowButton).toHaveAttribute('aria-expanded', 'false');
    if (index < rowCount - 1) {
      await page.keyboard.press('Tab');
    }
  }
});

test('duplicate_charge approves the proposed refund', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Approve refund?' })).toBeFocused();

  await page.getByRole('button', { name: 'Approve $48.00', exact: true }).click();
  await expect(page.getByText('You approved a $48.00 refund.', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Approve refund?' })).toHaveCount(0);
  await expect(page.getByText('Done', { exact: true })).toBeVisible();
  await expect(
    page.getByText('Refund of $48.00 issued (mock). No real money moved.', { exact: true }),
  ).toBeVisible();
  await expectNoViolations(page);
});

test('over_limit disables Approve and approves the maximum through Edit amount', async ({
  page,
}) => {
  await page.goto('/');
  await chooseScenario(page, 'Agent proposes more than the policy allows');
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Approve refund?' })).toBeVisible();

  const overLimitText =
    'The agent asked for more than the policy allows. The most you can approve is $30.00.';
  await expect(page.getByText(overLimitText, { exact: true })).toBeVisible();
  const approveButton = page.getByRole('button', { name: 'Approve $48.00', exact: true });
  await expect(approveButton).toBeDisabled();
  await expect(approveButton).toHaveAccessibleDescription(overLimitText);

  const editButton = page.getByRole('button', { name: 'Edit amount', exact: true });
  await editButton.click();
  const amountField = page.getByLabel('Refund amount in dollars');
  await expect(amountField).toBeFocused();
  await expect(amountField).toHaveValue('30.00');
  await expect(page.getByText('Maximum allowed: $30.00', { exact: true })).toBeVisible();
  await expectNoViolations(page);

  await amountField.press('Escape');
  await expect(editButton).toBeFocused();
  await editButton.click();
  await expect(page.getByLabel('Refund amount in dollars')).toHaveValue('30.00');
  await page.getByRole('button', { name: 'Approve edited amount', exact: true }).click();

  await expect(
    page.getByText('You changed the refund from $48.00 to $30.00 and approved it.', {
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByText('Refund of $30.00 issued (mock). No real money moved.', { exact: true }),
  ).toBeVisible();
});

test('duplicate_charge rejects the refund with a reason', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Approve refund?' })).toBeVisible();

  await page.getByRole('button', { name: 'Reject', exact: true }).click();
  await page.getByLabel('Reason (optional)').fill('Separate order.');
  await expectNoViolations(page);
  await page.getByRole('button', { name: 'Confirm reject', exact: true }).click();

  await expect(
    page.getByText('You rejected the refund. Reason: Separate order.', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText('You rejected the refund. No refund was issued.', { exact: true }),
  ).toBeVisible();
});

async function expectNoViolations(page: Page): Promise<void> {
  await expect
    .poll(async () => {
      // A string expression, because the e2e tsconfig has no DOM types.
      return page.evaluate(`(() => {
        const card = document.querySelector('.approval-card');
        if (card === null) {
          return '1';
        }
        return getComputedStyle(card).opacity;
      })()`);
    })
    .toBe('1');
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
}
