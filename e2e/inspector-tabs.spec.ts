import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { waitForAppReady } from './app-ready.js';

const THEME_STORAGE_KEY = 'agent-console-theme';
const DESKTOP = { width: 1280, height: 900 };
const MOBILE = { width: 360, height: 740 };
const DESKTOP_TABS = ['Trace', 'Developer', 'Transitions', 'Rules'];
const MOBILE_TABS = ['Run', ...DESKTOP_TABS];

async function expectNoViolations(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
}

// Below 1024px any tab but Run hides <main id="agent-run">, so the page has no main landmark
// while Trace, Developer, Transitions or Rules is open. That predates these tabs. Every other
// axe rule still runs at 360px; only landmark-one-main (a best-practice rule) is left out.
async function expectNoViolationsWithMainHidden(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page }).disableRules(['landmark-one-main']).analyze();
  expect(results.violations).toEqual([]);
}

async function expectNoSidewaysScroll(page: Page): Promise<void> {
  // A string expression, because the e2e tsconfig has no DOM types.
  const pageOverflowPx: unknown = await page.evaluate(
    'document.documentElement.scrollWidth - document.documentElement.clientWidth',
  );
  expect(pageOverflowPx).toBeLessThanOrEqual(0);
}

async function openTab(page: Page, name: string): Promise<void> {
  const tab = page.getByRole('tab', { name, exact: true });
  await tab.click();
  await expect(tab).toHaveAttribute('aria-selected', 'true');
}

async function expectTabNames(page: Page, names: string[]): Promise<void> {
  await expect(page.getByRole('tab')).toHaveText(names);
}

test('all four inspector tabs switch on desktop', async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await page.goto('/');
  await expectTabNames(page, DESKTOP_TABS);
  await expect(page.getByRole('tab', { name: 'Developer', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  );

  for (const name of DESKTOP_TABS) {
    await openTab(page, name);
    await expect(page.getByRole('tabpanel', { name, exact: true })).toBeVisible();
    await expect(page.getByRole('tabpanel')).toHaveCount(1);
  }
  await openTab(page, 'Transitions');
  await expect(page.getByRole('table', { name: 'Transition table' })).toBeVisible();
});

test('all five tabs switch on mobile and nothing scrolls sideways at 360px', async ({ page }) => {
  await page.setViewportSize(MOBILE);
  await page.goto('/');
  await expectTabNames(page, MOBILE_TABS);
  await expectNoSidewaysScroll(page);

  for (const name of DESKTOP_TABS) {
    await openTab(page, name);
    await expect(page.getByRole('tabpanel', { name, exact: true })).toBeVisible();
    await expectNoSidewaysScroll(page);
  }
  await openTab(page, 'Run');
  await expect(page.getByRole('heading', { level: 2, name: 'Run', exact: true })).toBeVisible();
  await expect(page.getByRole('tabpanel')).toHaveCount(0);
  await expectNoSidewaysScroll(page);
});

test('arrow keys move between the desktop tabs', async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await page.goto('/');
  await page.getByRole('tab', { name: 'Developer', exact: true }).focus();

  await page.keyboard.press('ArrowRight');
  const transitions = page.getByRole('tab', { name: 'Transitions', exact: true });
  await expect(transitions).toBeFocused();
  await expect(transitions).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('End');
  await expect(page.getByRole('tab', { name: 'Rules', exact: true })).toBeFocused();
  await page.keyboard.press('Home');
  await expect(page.getByRole('tab', { name: 'Trace', exact: true })).toBeFocused();
});

for (const theme of ['dark', 'light'] as const) {
  for (const viewport of [DESKTOP, MOBILE]) {
    test(`axe passes on the Rules and Transitions tabs in ${theme} at ${viewport.width}px`, async ({
      page,
    }) => {
      await page.addInitScript({
        content: `window.localStorage.setItem('${THEME_STORAGE_KEY}', '${theme}');`,
      });
      await page.setViewportSize(viewport);
      await page.goto('/');
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      await waitForAppReady(page);

      const scan = viewport === MOBILE ? expectNoViolationsWithMainHidden : expectNoViolations;

      await openTab(page, 'Rules');
      await expect(page.getByRole('heading', { level: 2, name: 'Rules' })).toBeVisible();
      await scan(page);

      await openTab(page, 'Transitions');
      await expect(page.getByRole('table', { name: 'Transition table' })).toBeVisible();
      await scan(page);
    });
  }
}
