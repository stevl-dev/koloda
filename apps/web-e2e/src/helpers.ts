import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { applyPageDefaults, skipLessonIntro } from "@koloda/e2e";

export async function setupPageDefaults(page: Page) {
  await applyPageDefaults(page, "before-load");
}

/** First setup with the defaults, up to the intro that opens over the Dashboard. */
export async function startFresh(page: Page) {
  // WHY: `./` keeps the base path of `baseURL`; `/` would drop it.
  await page.goto("./");
  await expect(page.locator("[data-setup-screen]")).toBeVisible();

  const startButton = page.locator("[data-setup-submit]");
  await expect(startButton).toBeVisible();
  await startButton.click();

  await expect(page).toHaveURL(/\/dashboard$/);
}

export async function setupWeb(page: Page) {
  await startFresh(page);
  await skipLessonIntro(page);
  await expect(page.getByText("Learned today", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Templates", exact: true })).toBeVisible();
}
