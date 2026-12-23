import { expect, type Page } from '@playwright/test';

// Opens the scenario combobox and clicks an option by its title.
export async function chooseScenario(page: Page, name: string): Promise<void> {
  const scenarioField = page.getByRole('combobox', { name: 'Scenario' });
  await scenarioField.click();
  await page.getByRole('option', { name, exact: true }).click();
  await expect(scenarioField).toHaveText(name);
  await expect(scenarioField).toHaveAttribute('aria-expanded', 'false');
}
