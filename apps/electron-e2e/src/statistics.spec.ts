import { expect } from "@playwright/test";
import { test } from "./fixtures";
import { addCard, createDeck, expectDeckCardCount, gradeLessonCards, openSection, startDeckLesson } from "@koloda/e2e";
import { setupApp, setupPageDefaults } from "./helpers";

test.beforeEach(async ({ page }) => {
  await setupPageDefaults(page);
});

test("shows a graded card as today's activity and a one-day streak", async ({ page }) => {
  test.setTimeout(90_000);

  const deckTitle = "Statistics E2E Deck";

  await setupApp(page);

  // Before any review, the activity section says so.
  await openSection(page, "Statistics");
  await expect(page.getByText("No reviews yet. Study a lesson, and your activity shows here.")).toBeVisible();

  await createDeck(page, deckTitle);
  await page.getByRole("tab", { name: "Cards" }).click();
  await addCard(page, "1+1", "2");
  await expectDeckCardCount(page, 1);

  const lessonDialog = await startDeckLesson(page, deckTitle, 1);
  await gradeLessonCards(page, lessonDialog, ["Good"]);
  await page.getByRole("button", { name: "Close" }).click();
  await expect(lessonDialog).not.toBeVisible();

  await openSection(page, "Statistics");
  await expect(page.getByRole("img", { name: "Reviews per day" })).toBeVisible();
  await expect(page.getByRole("img", { name: "Reviews in the last year" })).toBeVisible();
  const currentStreak = page.getByText("Current streak", { exact: true }).locator("..");
  await expect(currentStreak).toContainText("1");
  await expect(currentStreak).toContainText("day");

  // The deck the review was made in keeps the activity when it is chosen.
  await page.getByRole("button", { name: /All decks/ }).click();
  await page.getByRole("option", { name: deckTitle }).click();
  await expect(page.getByRole("button", { name: new RegExp(deckTitle) })).toBeVisible();
  await expect(page.getByRole("img", { name: "Reviews per day" })).toBeVisible();
});
