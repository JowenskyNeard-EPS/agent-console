import { expect, type Page } from '@playwright/test';

// The inline theme script sets data-theme before React mounts. The console heading is rendered
// by React, so waiting for it means the tabs and buttons have their handlers.
export async function waitForAppReady(page: Page): Promise<void> {
  const heading = page.getByRole('heading', { level: 1, name: 'Agent Console', exact: true });
  await expect(heading).toBeVisible();
  await expect(heading).toBeEnabled();
}
