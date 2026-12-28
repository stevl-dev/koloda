import { expect } from "@playwright/test";
import type { Locator } from "@playwright/test";
import { test } from "./fixtures";
import {
  addCard,
  createDeck,
  createDeckWithCards,
  expectDeckCardCount,
  gradeLessonCards,
  openSection,
  setLearnAheadLimit,
  startDeckLesson,
} from "@koloda/e2e";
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

test("limits the figures to the chosen deck and counts grades and coming cards", async ({ page }) => {
  test.setTimeout(90_000);

  const studiedTitle = "Studied E2E Deck";
  const untouchedTitle = "Untouched E2E Deck";

  await setupApp(page);
  await setLearnAheadLimit(page, 0, 0);
  await createDeckWithCards(page, untouchedTitle, [{ front: "Not studied", back: "a" }]);
  await createDeckWithCards(page, studiedTitle, [
    { front: "First", back: "a" },
    { front: "Second", back: "b" },
  ]);
  const lessonDialog = await startDeckLesson(page, studiedTitle, 2);
  await gradeLessonCards(page, lessonDialog, ["Good", "Easy"]);
  await page.getByRole("button", { name: "Close" }).click();
  await expect(lessonDialog).not.toBeVisible();

  await openSection(page, "Statistics");
  const activity = page.getByRole("region", { name: "Activity", exact: true });
  const retention = page.getByRole("region", { name: "Retention", exact: true });
  const forecast = page.getByRole("region", { name: "Forecast", exact: true });
  const figure = (section: Locator, label: string) =>
    section.locator("span").getByText(label, { exact: true }).locator("..");

  // A deck without reviews leaves the other deck's out
  await page.getByRole("button", { name: /All decks/ }).click();
  await page.getByRole("option", { name: untouchedTitle }).click();
  await expect(activity.getByText("No reviews yet. Study a lesson, and your activity shows here.")).toBeVisible();
  await expect(figure(retention, "Good")).toHaveText("Good0");
  await expect(forecast.getByText("No cards come due over this span.")).toBeVisible();

  // The studied deck shows its grades
  await page.getByRole("button", { name: new RegExp(untouchedTitle) }).click();
  await page.getByRole("option", { name: studiedTitle }).click();
  await expect(activity.getByRole("img", { name: "Reviews per day" })).toBeVisible();
  await expect(figure(retention, "Good")).toHaveText("Good150.0%");
  await expect(figure(retention, "Easy")).toHaveText("Easy150.0%");
  await expect(figure(retention, "Again")).toHaveText("Again00.0%");

  // The card graded Easy comes back after more than a month, so only a longer span counts it
  await expect(figure(forecast, "Due over the span")).toHaveText("Due over the span1");
  await forecast.getByLabel("Forecast span", { exact: true }).getByText("Year", { exact: true }).click();
  await expect(figure(forecast, "Due over the span")).toHaveText("Due over the span2");

  // A longer period still holds today's reviews
  await page.getByLabel("Period", { exact: true }).getByText("Year", { exact: true }).click();
  await expect(activity.getByRole("img", { name: "Reviews per day" })).toBeVisible();
  await expect(figure(retention, "Good")).toHaveText("Good150.0%");
});
