import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { waitForAppReady } from './app-ready.js';

const THEME_STORAGE_KEY = 'agent-console-theme';
const VIEWPORTS = [
  { width: 360, height: 740 },
  { width: 1280, height: 900 },
];

function scenarioField(page: Page): Locator {
  return page.getByRole('combobox', { name: 'Scenario' });
}

function scenarioList(page: Page): Locator {
  return page.getByRole('listbox');
}

// The popup fades in. Wait for the settled opacity so axe checks contrast on the final colors.
async function openAndWaitForPopup(page: Page): Promise<void> {
  await scenarioField(page).click();
  await expect(scenarioField(page)).toHaveAttribute('aria-expanded', 'true');
  await expect(scenarioList(page)).toBeVisible();
  await expect
    .poll(async () => {
      // A string expression, because the e2e tsconfig has no DOM types.
      return page.evaluate(`(() => {
        const popup = document.querySelector('[role="listbox"]');
        return popup === null ? null : getComputedStyle(popup).opacity;
      })()`);
    })
    .toBe('1');
}

async function activeOptionOutlineWidthPx(page: Page): Promise<number> {
  // A string expression, because the e2e tsconfig has no DOM types.
  const outlineWidth: unknown = await page.evaluate(`(() => {
    const option = document.querySelector('[role="option"][data-active="true"]');
    if (option === null) {
      return '0px';
    }
    // Some engines report a default width even with no outline, so a missing style counts as 0.
    const style = getComputedStyle(option);
    return style.outlineStyle === 'none' ? '0px' : style.outlineWidth;
  })()`);
  return Number.parseFloat(String(outlineWidth));
}

async function expectPopupInsideViewport(page: Page, viewportHeightPx: number): Promise<void> {
  const listBox = await scenarioList(page).boundingBox();
  expect(listBox).not.toBeNull();
  if (listBox === null) {
    return;
  }
  expect(listBox.y).toBeGreaterThanOrEqual(0);
  expect(listBox.y + listBox.height).toBeLessThanOrEqual(viewportHeightPx);
}

async function storeThemeBeforeLoad(page: Page, choice: 'light' | 'dark'): Promise<void> {
  await page.addInitScript({
    content: `window.localStorage.setItem('${THEME_STORAGE_KEY}', '${choice}');`,
  });
}

for (const viewport of VIEWPORTS) {
  test(`the open popup is exactly as wide as the field at ${viewport.width}px`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.goto('/');
    await openAndWaitForPopup(page);
    const fieldBox = await scenarioField(page).boundingBox();
    const listBox = await scenarioList(page).boundingBox();
    expect(fieldBox).not.toBeNull();
    expect(listBox).not.toBeNull();
    if (fieldBox === null || listBox === null) {
      return;
    }
    expect(Math.abs(listBox.width - fieldBox.width)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(listBox.x - fieldBox.x)).toBeLessThanOrEqual(0.5);
    // The list may open below or above the field, depending on room in the viewport. Either way
    // it sits right next to the field, a small gap away, and never overlaps it.
    const fieldBottomPx = fieldBox.y + fieldBox.height;
    const listBottomPx = listBox.y + listBox.height;
    const isDirectlyBelow = listBox.y >= fieldBottomPx && listBox.y - fieldBottomPx <= 6;
    const isDirectlyAbove = listBottomPx <= fieldBox.y && fieldBox.y - listBottomPx <= 6;
    expect(isDirectlyBelow || isDirectlyAbove).toBe(true);
    if (viewport.width === 1280) {
      expect(isDirectlyBelow).toBe(true);
    }
  });

  for (const theme of ['dark', 'light'] as const) {
    test(`axe passes with the popup open in ${theme} at ${viewport.width}px`, async ({ page }) => {
      await storeThemeBeforeLoad(page, theme);
      await page.setViewportSize(viewport);
      await page.goto('/');
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      await waitForAppReady(page);
      await openAndWaitForPopup(page);
      const results = await new AxeBuilder({ page }).analyze();
      expect(results.violations).toEqual([]);
    });
  }
}

test('on a short screen the open popup stays inside the viewport and scrolls inside itself', async ({
  page,
}) => {
  const viewport = { width: 360, height: 420 };
  await page.setViewportSize(viewport);
  await page.goto('/');
  await openAndWaitForPopup(page);
  await expectPopupInsideViewport(page, viewport.height);
  await page.keyboard.press('Escape');
  await expect(scenarioField(page)).toHaveAttribute('aria-expanded', 'false');

  // With the field in the middle of the viewport, neither side has room for the whole list, so
  // the list must scroll inside itself. A string expression, because the e2e tsconfig has no DOM
  // types.
  await page.evaluate(`(() => {
    const field = document.querySelector('[role="combobox"]');
    field?.scrollIntoView({ block: 'center', behavior: 'auto' });
  })()`);
  await openAndWaitForPopup(page);
  await expectPopupInsideViewport(page, viewport.height);
  const scrolling: unknown = await page.evaluate(`(() => {
    const popup = document.querySelector('[role="listbox"]');
    if (popup === null) {
      return null;
    }
    popup.scrollTop = 0;
    const scrollTopBefore = popup.scrollTop;
    popup.scrollTop = popup.scrollHeight;
    return {
      overflows: popup.scrollHeight > popup.clientHeight,
      scrolled: popup.scrollTop > scrollTopBefore,
    };
  })()`);
  expect(scrolling).toEqual({ overflows: true, scrolled: true });
});

test('the keyboard opens, moves, picks with Enter and Space, and Escape keeps focus', async ({
  page,
}) => {
  await page.goto('/');
  const field = scenarioField(page);
  await field.focus();
  await page.keyboard.press('ArrowDown');
  await expect(field).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('option', { name: 'Duplicate charge (refund)' })).toHaveAttribute(
    'data-active',
    'true',
  );
  expect(await activeOptionOutlineWidthPx(page)).toBeGreaterThan(0);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(field).toHaveAttribute('aria-expanded', 'false');
  await expect(field).toHaveText('Outside the 60-day window (no action)');
  await expect(field).toBeFocused();
  await expect(page.getByText('The charge is older than 60 days.', { exact: true })).toBeVisible();

  await page.keyboard.press('ArrowDown');
  await expect(field).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Escape');
  await expect(field).toHaveAttribute('aria-expanded', 'false');
  await expect(field).toBeFocused();
  await expect(field).toHaveText('Outside the 60-day window (no action)');

  await page.keyboard.press('Space');
  await expect(field).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('End');
  await page.keyboard.press('Space');
  await expect(field).toHaveAttribute('aria-expanded', 'false');
  await expect(field).toHaveText('Agent proposes more than the policy allows');
  await expect(field).toBeFocused();
});

test('a click outside closes the popup without changing the scenario', async ({ page }) => {
  await page.goto('/');
  await openAndWaitForPopup(page);
  await page.getByRole('heading', { level: 1, name: 'Agent Console' }).click();
  await expect(scenarioField(page)).toHaveAttribute('aria-expanded', 'false');
  await expect(scenarioField(page)).toHaveText('Duplicate charge (refund)');
});

test('the field cannot open while a run is active', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Approve refund?' })).toBeVisible();
  await expect(scenarioField(page)).toBeDisabled();
  await scenarioField(page).click({ force: true });
  await expect(scenarioField(page)).toHaveAttribute('aria-expanded', 'false');
  await expect(scenarioList(page)).toBeHidden();
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(page.getByText('Stopped', { exact: true })).toBeVisible();
  await expect(scenarioField(page)).toBeEnabled();
});
