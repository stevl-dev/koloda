import { expect } from "@playwright/test";
import { test } from "./fixtures";
import type { Page } from "@playwright/test";
import { addCard, createAlgorithm, createDeck, createTemplate, openSection } from "@koloda/e2e";
import { setupApp, setupPageDefaults } from "./helpers";

test.beforeEach(async ({ page }) => {
  await setupPageDefaults(page);
});

const PARENT = "E2E Languages";
const SUBDECK = "E2E Spanish";
const MOVED = "E2E Verbs";

async function openDetails(page: Page, deckTitle: string) {
  await openSection(page, "Decks");
  await page.getByRole("link", { name: deckTitle, exact: true }).click();
  await page.getByRole("tab", { name: "Details", exact: true }).click();
  return page.getByRole("tabpanel", { name: "Details", exact: true });
}

const deckRow = (page: Page, deckTitle: string) =>
  page.getByRole("listitem").filter({ has: page.getByRole("link", { name: deckTitle, exact: true }) });

test("adds a subdeck, moves a deck under a parent, and deletes the parent with its subtree", async ({ page }) => {
  const presetTitle = "E2E Nest Preset";
  const templateTitle = "E2E Nest Template";

  await setupApp(page);
  await createAlgorithm(page, presetTitle);
  await createTemplate(page, templateTitle);
  await createDeck(page, PARENT, { presetTitle, templateTitle });

  // A subdeck takes its parent's preset and template
  await createDeck(page, SUBDECK, { parentTitle: PARENT });
  await page.getByRole("tab", { name: "Cards", exact: true }).click();
  await addCard(page, "hola", "hello");
  const subdeckDetails = await openDetails(page, SUBDECK);
  await expect(subdeckDetails.getByRole("button", { name: /Parent deck$/ })).toContainText(PARENT);
  await expect(subdeckDetails.getByRole("button", { name: /Preset$/ })).toContainText(presetTitle);
  await expect(subdeckDetails.getByRole("button", { name: /Template$/ })).toContainText(templateTitle);

  // A top-level deck moves under the subdeck through its Details parent picker
  await createDeck(page, MOVED);
  const movedDetails = await openDetails(page, MOVED);
  await movedDetails.getByRole("button", { name: /Parent deck$/ }).click();
  await page.getByRole("option", { name: `${PARENT} › ${SUBDECK}`, exact: true }).click();
  const saveButton = page.locator("form").getByRole("button", { name: "Save", exact: true });
  await saveButton.click();
  await expect(saveButton).not.toBeVisible();

  await openSection(page, "Decks");
  await expect(deckRow(page, PARENT)).toHaveAttribute("aria-level", "1");
  await expect(deckRow(page, SUBDECK)).toHaveAttribute("aria-level", "2");
  await expect(deckRow(page, MOVED)).toHaveAttribute("aria-level", "3");

  // Deleting the parent counts its subdecks and their cards, then removes them all
  const parentDetails = await openDetails(page, PARENT);
  await parentDetails.getByRole("button", { name: "Delete deck", exact: true }).click();
  const deleteDialog = page.getByRole("dialog");
  await expect(
    deleteDialog.getByText(
      "Are you sure you want to delete this deck, its 2 subdecks, and their 1 card with its reviews?",
      { exact: true },
    ),
  ).toBeVisible();
  await deleteDialog.getByRole("button", { name: "Delete deck", exact: true }).click();

  await expect(page).toHaveURL(/\/decks$/);
  for (const deckTitle of [PARENT, SUBDECK, MOVED]) {
    await expect(page.getByRole("link", { name: deckTitle, exact: true })).toHaveCount(0);
  }
});
