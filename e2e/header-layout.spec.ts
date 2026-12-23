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

async function openConsole(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Agent Console' })).toBeVisible();
  await expect(page.locator('.status-slot .status-pill')).toBeVisible();
}

test('the status pill lines up with the heading when it wraps at 360px', async ({ page }) => {
  await page.setViewportSize(MOBILE);
  await openConsole(page);
  const headingBox = await readBox(page.getByRole('heading', { level: 1, name: 'Agent Console' }));
  const bannerBox = await readBox(page.locator('.demo-banner'));
  const pillBox = await readBox(page.locator('.status-slot .status-pill'));

  const pillIsOnItsOwnRowBelowBanner = pillBox.y >= bannerBox.y + bannerBox.height;
  if (pillIsOnItsOwnRowBelowBanner) {
    expect(Math.abs(pillBox.x - headingBox.x)).toBeLessThanOrEqual(ALLOWED_OFFSET_PX);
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
