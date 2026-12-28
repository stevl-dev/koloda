import { test } from "@playwright/test";
import { completeLessonIntro, expectNoLessonIntro } from "@koloda/e2e";
import { setupPageDefaults, startFresh } from "./helpers";

test.beforeEach(async ({ page }) => {
  await setupPageDefaults(page);
});

test("takes the intro lesson to its finish screen and does not offer it again", async ({ page }) => {
  test.setTimeout(90_000);

  await startFresh(page);
  await completeLessonIntro(page);
  await expectNoLessonIntro(page);

  await page.reload({ waitUntil: "domcontentloaded" });
  await expectNoLessonIntro(page);
});
