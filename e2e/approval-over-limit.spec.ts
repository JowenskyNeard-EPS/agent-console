import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { chooseScenario } from './scenario-picker.js';

const MOBILE = { width: 360, height: 740 };
const THEME_STORAGE_KEY = 'agent-console-theme';
const OVER_LIMIT_TEXT =
  'The agent asked for more than the policy allows. The most you can approve is $30.00.';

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

async function openOverLimitApproval(page: Page): Promise<void> {
  await page.setViewportSize(MOBILE);
  await page.goto('/');
  await chooseScenario(page, 'Agent proposes more than the policy allows');
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Approve refund?' })).toBeVisible();
  await expect(page.getByText(OVER_LIMIT_TEXT, { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Approve $48.00', exact: true })).toBeDisabled();
  await waitForApprovalCardPaint(page);
}

async function expectCardHasNoViolations(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page }).include('.approval-card').analyze();
  expect(results.violations).toEqual([]);
}

async function stopRun(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(page.getByText('Stopped', { exact: true })).toBeVisible();
}

test('the over-limit approval card passes axe in the dark theme at 360px', async ({ page }) => {
  await openOverLimitApproval(page);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expectCardHasNoViolations(page);
  await stopRun(page);
});

test('the over-limit approval card passes axe in the light theme at 360px', async ({ page }) => {
  await page.addInitScript({
    content: `window.localStorage.setItem('${THEME_STORAGE_KEY}', 'light');`,
  });
  await openOverLimitApproval(page);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expectCardHasNoViolations(page);
  await stopRun(page);
});
