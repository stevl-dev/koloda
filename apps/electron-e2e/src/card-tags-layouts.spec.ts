import { expect } from "@playwright/test";
import { test } from "./fixtures";
import { addCard, cardRows, createDeck, createTwoLayoutTemplate, typeTags } from "@koloda/e2e";
import { setupApp, setupPageDefaults } from "./helpers";

test.beforeEach(async ({ page }) => {
  await setupPageDefaults(page);
});

test("makes a card per layout, filters them by layout and tag, and changes tags in bulk", async ({ page }) => {
  test.setTimeout(90_000);
  const templateTitle = "E2E Two Layouts";

  await setupApp(page);
  await createTwoLayoutTemplate(page, templateTitle);
  await createDeck(page, "E2E Tags Deck", { templateTitle });
  await page.getByRole("tab", { name: "Cards" }).click();
  await addCard(page, "Tagged entry", "a", { tags: ["verbs"] });
  await addCard(page, "Plain entry", "b");

  // Each entry has a card for each layout, named in the Layout column
  const rows = cardRows(page);
  const tagged = rows.filter({ hasText: "Tagged entry" });
  const plain = rows.filter({ hasText: "Plain entry" });
  await expect(rows).toHaveCount(4);
  await expect(page.getByRole("columnheader", { name: "Layout", exact: true })).toBeVisible();
  await expect(tagged.filter({ hasText: "Card 1" })).toHaveCount(1);
  await expect(tagged.filter({ hasText: "Card 2" })).toHaveCount(1);

  // Show the Tags column
  await page.getByRole("button", { name: "Columns" }).click();
  await page.getByRole("dialog").getByRole("checkbox", { name: "Tags", exact: true }).click({ force: true });
  await page.keyboard.press("Escape");
  await expect(page.getByRole("columnheader", { name: "Tags", exact: true })).toBeVisible();
  await expect(tagged.filter({ hasText: "verbs" })).toHaveCount(2);
  await expect(plain.filter({ hasText: "verbs" })).toHaveCount(0);

  // The layout filter keeps one card of each entry
  await page.getByRole("button", { name: "Filters" }).click();
  const filters = page.getByRole("dialog");
  const secondLayout = filters.getByRole("checkbox", { name: "Card 2", exact: true });
  await secondLayout.click({ force: true });
  await expect(rows).toHaveCount(2);
  await expect(rows.filter({ hasText: "Card 1" })).toHaveCount(0);
  await secondLayout.click({ force: true });

  // The tag filter keeps both cards of the tagged entry
  await filters.getByRole("checkbox", { name: "verbs", exact: true }).click({ force: true });
  await expect(rows).toHaveCount(2);
  await expect(tagged).toHaveCount(2);
  await filters.getByRole("button", { name: "Reset filters" }).click();
  await expect(rows).toHaveCount(4);
  await page.keyboard.press("Escape");
  await expect(filters).not.toBeVisible();

  // Add a tag to every entry, then remove the first one
  await page.getByRole("checkbox", { name: "Select all cards on this page" }).click({ force: true });
  await page.getByRole("button", { name: "Add tags", exact: true }).click();
  const tagsDialog = page.getByRole("dialog");
  await typeTags(tagsDialog, "Tags to add", ["chapter"]);
  await tagsDialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(tagsDialog).not.toBeVisible();
  await expect(rows.filter({ hasText: "chapter" })).toHaveCount(4);
  await expect(rows.filter({ hasText: "verbs" })).toHaveCount(2);

  await page.getByRole("button", { name: "Remove tags", exact: true }).click();
  await typeTags(tagsDialog, "Tags to remove", ["verbs"]);
  await tagsDialog.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(tagsDialog).not.toBeVisible();
  await expect(rows.filter({ hasText: "verbs" })).toHaveCount(0);
  await expect(rows.filter({ hasText: "chapter" })).toHaveCount(4);
});
