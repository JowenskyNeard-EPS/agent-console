import { expect, test, type Locator, type Page } from '@playwright/test';

const DESKTOP = { width: 1280, height: 900 };
const MOBILE = { width: 360, height: 740 };
const ALLOWED_OFFSET_PX = 1;

type Box = { x: number; y: number; width: number; height: number };

async function readBox(locator: Locator): Promise<Box> {
  const box = await locator.boundingBox();
  if (box === null) {
    throw new Error('Element has no box.');
  }
  return box;
}

function rightEdge(box: Box): number {
  return box.x + box.width;
}

async function openConsole(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Agent Console' })).toBeVisible();
  await expect(page.locator('.status-slot .status-pill')).toBeVisible();
}

// The header's right edge inside its padding, where the header content ends.
async function readHeaderContentRightEdge(page: Page): Promise<number> {
  const headerBox = await readBox(page.locator('.header-bar'));
  // A string expression, because the e2e tsconfig has no DOM types.
  const headerPaddingRightPx: unknown = await page.evaluate(
    `parseFloat(getComputedStyle(document.querySelector('.header-bar')).paddingRight)`,
  );
  expect(Number.isFinite(headerPaddingRightPx)).toBe(true);
  return rightEdge(headerBox) - Number(headerPaddingRightPx);
}

test('the status pill, Dark and Transitions end at the header content edge at 360px', async ({
  page,
}) => {
  await page.setViewportSize(MOBILE);
  await openConsole(page);
  const bannerBox = await readBox(page.locator('.demo-banner'));
  const pillBox = await readBox(page.locator('.status-slot .status-pill'));
  const darkBox = await readBox(page.getByRole('button', { name: 'Dark', exact: true }));
  const transitionsBox = await readBox(page.getByRole('tab', { name: 'Transitions', exact: true }));
  const headerContentRightEdge = await readHeaderContentRightEdge(page);

  // Every right edge goes in the failure message, so a failed run shows where each one ended.
  const measuredEdges = [
    `pill ${String(rightEdge(pillBox))}`,
    `Dark ${String(rightEdge(darkBox))}`,
    `Transitions ${String(rightEdge(transitionsBox))}`,
    `header content ${String(headerContentRightEdge)}`,
  ].join(', ');

  expect(pillBox.y).toBeGreaterThanOrEqual(bannerBox.y + bannerBox.height);
  expect(
    Math.abs(rightEdge(pillBox) - rightEdge(darkBox)),
    `pill and Dark right edges (${measuredEdges})`,
  ).toBeLessThanOrEqual(ALLOWED_OFFSET_PX);
  expect(
    Math.abs(rightEdge(pillBox) - rightEdge(transitionsBox)),
    `pill and Transitions right edges (${measuredEdges})`,
  ).toBeLessThanOrEqual(ALLOWED_OFFSET_PX);
  expect(
    Math.abs(rightEdge(pillBox) - headerContentRightEdge),
    `pill and header content right edges (${measuredEdges})`,
  ).toBeLessThanOrEqual(ALLOWED_OFFSET_PX);
});

test('the stretched theme buttons and tabs keep one line at 360px', async ({ page }) => {
  await page.setViewportSize(MOBILE);
  await openConsole(page);
  // A string expression, because the e2e tsconfig has no DOM types.
  const controlHeightPx: unknown = await page.evaluate(
    `parseFloat(getComputedStyle(document.querySelector('.theme-option')).minHeight)`,
  );
  expect(Number.isFinite(controlHeightPx)).toBe(true);
  const stretchedButtons = page.locator('.theme-option, .mobile-tabs .tab-button');
  const buttonCount = await stretchedButtons.count();
  expect(buttonCount).toBe(8);
  for (let index = 0; index < buttonCount; index += 1) {
    const buttonBox = await readBox(stretchedButtons.nth(index));
    expect(Math.abs(buttonBox.height - Number(controlHeightPx))).toBeLessThanOrEqual(
      ALLOWED_OFFSET_PX,
    );
  }
});

test('the status pill stays at the right edge of the header at 1280px', async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await openConsole(page);
  const headerBox = await readBox(page.locator('.header-bar'));
  const pillBox = await readBox(page.locator('.status-slot .status-pill'));
  // A string expression, because the e2e tsconfig has no DOM types.
  const headerPaddingRightPx: unknown = await page.evaluate(
    `parseFloat(getComputedStyle(document.querySelector('.header-bar')).paddingRight)`,
  );
  expect(typeof headerPaddingRightPx).toBe('number');

  const headerContentRightEdge = headerBox.x + headerBox.width - Number(headerPaddingRightPx);
  const pillRightEdge = pillBox.x + pillBox.width;
  expect(Math.abs(pillRightEdge - headerContentRightEdge)).toBeLessThanOrEqual(ALLOWED_OFFSET_PX);
});
