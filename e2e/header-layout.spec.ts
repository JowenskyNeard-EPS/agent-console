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

// Tabs whose tops are within this distance share a row.
const SAME_ROW_OFFSET_PX = 2;

// Which tab ends a row depends on the width, so the check covers every row at two phone widths.
const PHONE_VIEWPORTS = [MOBILE, { width: 390, height: 844 }];

type TabEdge = { name: string; box: Box };

// All five tab boxes come from one layout read, so a shift between reads cannot split a row.
async function readMobileTabs(page: Page): Promise<TabEdge[]> {
  // A string expression, because the e2e tsconfig has no DOM types.
  const tabEdges: unknown = await page.evaluate(`Array.from(
    document.querySelectorAll('.mobile-tabs [role="tab"]'),
    (tab) => {
      const rect = tab.getBoundingClientRect();
      return {
        name: tab.textContent ?? '',
        box: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
      };
    },
  )`);
  expect(Array.isArray(tabEdges)).toBe(true);
  const mobileTabs = tabEdges as TabEdge[];
  expect(mobileTabs).toHaveLength(5);
  return mobileTabs;
}

// Groups tabs whose tops are within SAME_ROW_OFFSET_PX; each row keeps the tabs' order.
function groupTabsByRow(tabEdges: TabEdge[]): TabEdge[][] {
  const rows: TabEdge[][] = [];
  for (const tabEdge of tabEdges) {
    const row = rows.find((candidateRow) =>
      candidateRow.some((rowTab) => Math.abs(rowTab.box.y - tabEdge.box.y) <= SAME_ROW_OFFSET_PX),
    );
    if (row === undefined) {
      rows.push([tabEdge]);
    } else {
      row.push(tabEdge);
    }
  }
  return rows;
}

function lastTabInRow(row: TabEdge[]): TabEdge {
  return row.reduce((rightmostTab, tabEdge) =>
    rightEdge(tabEdge.box) > rightEdge(rightmostTab.box) ? tabEdge : rightmostTab,
  );
}

for (const viewport of PHONE_VIEWPORTS) {
  test(`the status pill, Dark and every tab row end at the header content edge at ${String(viewport.width)}px`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await openConsole(page);
    const bannerBox = await readBox(page.locator('.demo-banner'));
    const pillBox = await readBox(page.locator('.status-slot .status-pill'));
    const darkBox = await readBox(page.getByRole('button', { name: 'Dark', exact: true }));
    const headerContentRightEdge = await readHeaderContentRightEdge(page);
    const tabRows = groupTabsByRow(await readMobileTabs(page));

    // Every right edge goes in the failure message and the log, so a run shows where each ended.
    const tabRowEdges = tabRows.map((row, rowIndex) => {
      const lastTab = lastTabInRow(row);
      return `row ${String(rowIndex + 1)} [${row.map((tabEdge) => tabEdge.name).join(' ')}] ends ${lastTab.name} ${String(rightEdge(lastTab.box))}`;
    });
    const measuredEdges = [
      `width ${String(viewport.width)}`,
      `pill ${String(rightEdge(pillBox))}`,
      `Dark ${String(rightEdge(darkBox))}`,
      `header content ${String(headerContentRightEdge)}`,
      ...tabRowEdges,
    ].join(', ');
    console.log(`Header right edges: ${measuredEdges}`);

    expect(pillBox.y).toBeGreaterThanOrEqual(bannerBox.y + bannerBox.height);
    expect(
      Math.abs(rightEdge(pillBox) - rightEdge(darkBox)),
      `pill and Dark right edges (${measuredEdges})`,
    ).toBeLessThanOrEqual(ALLOWED_OFFSET_PX);
    expect(
      Math.abs(rightEdge(pillBox) - headerContentRightEdge),
      `pill and header content right edges (${measuredEdges})`,
    ).toBeLessThanOrEqual(ALLOWED_OFFSET_PX);
    expect(tabRows.length, `tab rows (${measuredEdges})`).toBeGreaterThanOrEqual(2);
    for (const [rowIndex, row] of tabRows.entries()) {
      const lastTab = lastTabInRow(row);
      expect(
        Math.abs(rightEdge(lastTab.box) - headerContentRightEdge),
        `row ${String(rowIndex + 1)} last tab and header content right edges (${measuredEdges})`,
      ).toBeLessThanOrEqual(ALLOWED_OFFSET_PX);
    }
  });
}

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
