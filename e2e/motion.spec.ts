import { expect, test, type Page } from '@playwright/test';
import { chooseScenario } from './scenario-picker.js';

test('a row that arrives after load animates, and rows present at load do not', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.getByText('Choose a scenario and press Run.', { exact: true })).toBeVisible();
  expect(await idleHintAnimationName(page)).toBe('none');

  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await expect(agentMessageRow(page)).toBeVisible();
  expect(await agentRowAnimationName(page)).not.toBe('none');
});

test('rows present after reloading a finished run do not animate', async ({ page }) => {
  await page.goto('/');
  await chooseScenario(page, 'Outside the 60-day window (no action)');
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await expect(page.getByText('Done', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText('Done', { exact: true })).toBeVisible();
  await expect(agentMessageRow(page)).toBeVisible();
  expect(await agentRowAnimationName(page)).toBe('none');
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('a row that arrives after load does not animate', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Run', exact: true }).click();
    await expect(agentMessageRow(page)).toBeVisible();
    expect(await agentRowAnimationName(page)).toBe('none');
  });
});

function agentMessageRow(page: Page) {
  return page
    .getByLabel('Run log')
    .locator('p')
    .filter({ has: page.getByText('Agent', { exact: true }) })
    .first();
}

async function idleHintAnimationName(page: Page): Promise<unknown> {
  // A string expression, because the e2e tsconfig has no DOM types.
  return page.evaluate(`(() => {
    const paragraphs = document.querySelectorAll('p');
    for (const paragraph of paragraphs) {
      if (paragraph.textContent === 'Choose a scenario and press Run.') {
        return getComputedStyle(paragraph).animationName;
      }
    }
    return null;
  })()`);
}

async function agentRowAnimationName(page: Page): Promise<unknown> {
  // A string expression, because the e2e tsconfig has no DOM types.
  return page.evaluate(`(() => {
    const runLog = document.querySelector('[aria-label="Run log"]');
    if (runLog === null) {
      return null;
    }
    // The Agent label, like agentMessageRow, so the "Agent is working..." row is never read.
    const agentLabel = runLog.querySelector('p > .agent-label');
    if (agentLabel === null || agentLabel.parentElement === null) {
      return null;
    }
    return getComputedStyle(agentLabel.parentElement).animationName;
  })()`);
}
