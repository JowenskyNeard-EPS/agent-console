import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

// The e2e server is scripted, so live can never open there and every passcode is wrong. Wrong
// passcodes are limited per visitor and every browser project shares one server, so the answer
// may be the limit instead; both are the error line the control focuses.
const PASSCODE_ERROR =
  /^(Not allowed: that passcode is not right\.|Too many tries\. Try again in \d+ seconds?\.)$/;

test('the live control fits 360px, stays closed on a scripted server, and works by keyboard', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/');
  const liveSummary = page.getByRole('button', { name: 'Live model (needs passcode)' });
  await expect(liveSummary).toBeVisible();
  await expect(liveSummary).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByText('Live model: closed.', { exact: true })).toHaveCount(0);
  await expectNoViolations(page);

  await liveSummary.click();
  await expect(liveSummary).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByText('Live model: closed.', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Live model' })).toBeVisible();
  await expectNoViolations(page);

  await liveSummary.focus();
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('Live passcode')).toBeFocused();
  await page.keyboard.type('not the passcode');
  await page.keyboard.press('Enter');

  await expect(page.getByText(PASSCODE_ERROR)).toBeFocused();
  await expect(page.getByLabel('Live passcode')).toHaveValue('');
  await expect(page.getByText('Live model: closed.', { exact: true })).toBeVisible();
  await expect(
    page.getByText('Demo mode: scripted agent. No AI service is called. No real refunds.', {
      exact: true,
    }),
  ).toBeVisible();

  // A string expression, because the e2e tsconfig has no DOM types.
  const pageOverflowPx: unknown = await page.evaluate(
    'document.documentElement.scrollWidth - document.documentElement.clientWidth',
  );
  expect(pageOverflowPx).toBeLessThanOrEqual(0);
  await expectNoViolations(page);
});

async function expectNoViolations(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
}
