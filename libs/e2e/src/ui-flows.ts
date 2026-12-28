import { expect } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

/**
 * UI flow helpers shared by both e2e suites (apps/web-e2e, apps/electron-e2e).
 * The suites drive the same app UI, so the flows are identical; the platform
 * differences (how defaults are seeded, bootstrap copy, launch/fixtures, AI-mock
 * transport) live in each suite's `helpers.ts` / `mock-openai-compatible.ts` facade.
 */

/**
 * Seed the UI defaults every spec expects (English, light scheme, motion off), once per test.
 * `before-load` installs an init script for a page that has not navigated yet;
 * `after-load` rewrites localStorage on an already-open page and reloads (the
 * Electron fixture hands over an already-loaded first window).
 */
export async function applyPageDefaults(page: Page, when: "before-load" | "after-load") {
  const seed = () => {
    // WHY: an init script runs before every document load, reloads included. `sessionStorage` survives a reload in
    // the same tab, so the marker keeps a reload from wiping the device state a real reload keeps.
    if (window.sessionStorage.getItem("koloda-e2e-seeded")) return;
    window.sessionStorage.setItem("koloda-e2e-seeded", "1");
    window.localStorage.clear();
    window.localStorage.setItem("lang", "en");
    window.localStorage.setItem(
      "koloda-ui-prefs",
      JSON.stringify({ scheme: "light", motion: "off", lightTheme: "github-light", darkTheme: "github-dark" }),
    );
  };
  if (when === "before-load") {
    await page.addInitScript(seed);
  } else {
    // WHY: the desktop's first window can navigate once more after `domcontentloaded`, for a reason not found yet,
    // and that destroys the evaluate's context (about 1 setup in 14 in the e2e sync audit's runs). The reload below
    // replaces the page anyway, so seeding a second time is harmless.
    await page.waitForLoadState("load");
    try {
      await page.evaluate(seed);
    } catch (error) {
      if (!(error instanceof Error && error.message.includes("Execution context was destroyed"))) throw error;
      await page.waitForLoadState("load");
      await page.evaluate(seed);
    }
    await page.reload({ waitUntil: "domcontentloaded" });
  }
}

/** After a first setup that started fresh, the intro opens by itself (ONBOARDING.md); skip it. */
export async function skipLessonIntro(page: Page) {
  const skip = page.locator("[data-lesson-intro-skip]");
  await expect(skip).toBeVisible();
  await skip.click();
  await expect(skip).toBeHidden();
}

const INTRO_FRONTS = [
  "What is spaced repetition?",
  "What happens when you grade a card Again?",
  "When should you choose Hard or Good?",
  "When should you choose Easy?",
  "Why grade honestly?",
];

/**
 * Study one pass of the intro until `ending` shows, and return the fronts in the order they came (ONBOARDING.md).
 * `gradeFor` picks the grade from a card's front and how many times it was shown before in this pass.
 */
async function studyIntroPass(dialog: Locator, ending: Locator, gradeFor: (front: string, seen: number) => string) {
  const shown: string[] = [];
  const question = dialog.getByText(/\?$/);
  for (let step = 0; step < 2 * INTRO_FRONTS.length; step++) {
    await expect(ending.or(question)).toBeVisible();
    if (await ending.isVisible()) return shown;

    const front = await question.innerText();
    const card = await question.elementHandle();
    const seen = shown.filter((item) => item === front).length;
    await dialog.getByRole("button", { name: "Continue", exact: true }).click();
    await dialog.getByRole("button", { name: gradeFor(front, seen), exact: true }).click();
    // WHY: the graded card fades out while the footer may already show the next screen's button, so a card is over
    // only when it has left the page.
    await card?.waitForElementState("hidden");
    shown.push(front);
  }
  throw new Error(`The intro pass did not end after ${shown.length} cards`);
}

/** Take the intro from its invitation to the finish screen, grading its first card Again once. */
export async function completeLessonIntro(page: Page) {
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("How studying works", { exact: true })).toBeVisible();
  await expect(dialog.getByText(/^New to spaced repetition\?/)).toBeVisible();
  await dialog.getByRole("button", { name: "Start", exact: true }).click();

  const later = dialog.getByText("Later…", { exact: true });
  const [again] = INTRO_FRONTS;
  const firstPass = await studyIntroPass(dialog, later, (front, seen) =>
    front === again && seen === 0 ? "Again" : "Good",
  );
  // The card graded Again came back within the pass, and no other did
  expect([...firstPass].sort()).toEqual([...INTRO_FRONTS, again].sort());

  // WHY: this button fades out before the second pass's own Continue takes its place; a click on it then does nothing.
  const continueToSecondPass = await dialog.getByRole("button", { name: "Continue", exact: true }).elementHandle();
  await continueToSecondPass?.click();
  await continueToSecondPass?.waitForElementState("hidden");
  const finish = dialog.getByText(/^That is spaced repetition: the better you remember a card/);
  const secondPass = await studyIntroPass(dialog, finish, () => "Good");
  expect([...secondPass].sort()).toEqual([...INTRO_FRONTS].sort());

  await dialog.getByRole("button", { name: "Close", exact: true }).last().click();
  await expect(dialog).toBeHidden();
}

/** The Dashboard offers no intro: it is usable, so no dialog covers it. */
export async function expectNoLessonIntro(page: Page) {
  await expect(page.getByText("Learned today", { exact: true })).toBeVisible();
  await openSection(page, "Decks");
  await openSection(page, "Dashboard");
  await expect(page.getByText("Learned today", { exact: true })).toBeVisible();
  await expect(page.locator("[data-lesson-intro-skip]")).toHaveCount(0);
}

/** Pick Русский on the first-setup screen while it is still in English. */
export async function pickRussianAtSetup(page: Page) {
  await page.getByRole("button", { name: /Language$/ }).click();
  await page.getByRole("option", { name: "Русский", exact: true }).click();
}

/**
 * After a first setup that picked Русский and Dark (INTERFACE-SETTINGS.md §First Setup): the app opens in Russian and
 * dark, the interface settings hold both, and the starter template has its Russian title, which differs per host.
 */
export async function expectRussianDarkSetupKept(page: Page, starterTemplateTitle: string) {
  await expect(page).toHaveURL(/\/dashboard$/);
  await skipLessonIntro(page);
  await expect(page.locator("html")).toHaveClass(/dark/);

  await openSection(page, "Настройки");
  await page.getByRole("link", { name: "Интерфейс", exact: true }).click();
  await expect(page).toHaveURL(/\/settings\/interface$/);
  await expect(page.getByRole("button", { name: "Русский Язык интерфейса" }).last()).toBeVisible();
  await expect(page.getByRole("radio", { name: "Тёмная" })).toBeChecked();

  await openSection(page, "Шаблоны");
  await expect(page).toHaveURL(/\/templates$/);
  await expect(page.getByText(starterTemplateTitle, { exact: true }).first()).toBeVisible();
}

// WHY: when the focused control unmounts (Save hides after saving, Continue gives way to the answer), React Aria moves
// focus back into the dialog one animation frame later. An Escape pressed before then lands on `<body>`, where no
// dialog handles it, so the dialog stays open.
export async function closeDialogWithEscape(dialog: Locator) {
  await expect.poll(() => dialog.evaluate((element) => element.contains(document.activeElement))).toBe(true);
  await dialog.page().keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
}

export async function openSection(page: Page, name: string) {
  const navigationLink = getNavigation(page, name);
  await expect(navigationLink).toBeVisible();
  await navigationLink.click();
}

function getNavigation(page: Page, name: string): Locator {
  return page.getByRole("link", { name, exact: true }).first();
}

export function cardRows(page: Page): Locator {
  return page.getByRole("row").filter({ has: page.getByRole("button", { name: "Delete card" }) });
}

type AddCardOptions = { tags?: string[] };

export async function addCard(page: Page, front: string, back: string, { tags = [] }: AddCardOptions = {}) {
  await page.getByRole("button", { name: "Add cards" }).click();

  const addCardDialog = page.getByRole("dialog");
  await expect(addCardDialog).toBeVisible();

  await addCardDialog.getByRole("textbox", { name: "Front" }).click();
  await page.keyboard.type(front);
  await addCardDialog.getByRole("textbox", { name: "Back" }).click();
  await page.keyboard.type(back);
  if (tags.length > 0) await typeTags(addCardDialog, "Tags", tags);

  await addCardDialog.getByRole("button", { name: "Create card" }).click();
  await expect(addCardDialog.getByRole("textbox", { name: "Front" })).toHaveValue("");

  await page.keyboard.press("Escape");
  await expect(addCardDialog).not.toBeVisible();
}

/** Type tags into a tags field; the space after each ends it (ENTRIES.md §Tags). */
export async function typeTags(dialog: Locator, label: string, tags: string[]) {
  const input = dialog.getByRole("combobox", { name: label });
  for (const tag of tags) {
    await input.pressSequentially(`${tag} `);
    await expect(dialog.getByRole("row", { name: tag, exact: true })).toBeVisible();
  }
}

type CreateDeckOptions = { parentTitle?: string; presetTitle?: string; templateTitle?: string };

/**
 * Follow a create dialog's link to the new entity, and return once the dialog is gone.
 */
async function followNewEntityLink(dialog: Locator, name: string) {
  const redirectLink = dialog.getByRole("link", { name, exact: true });
  await expect(redirectLink).toBeVisible();
  await redirectLink.click();
  // WHY: the popover fades out even with motion off, and its form, emptied after the create, stays in the DOM
  // until the fade ends. A production build can render the new page first, so a page-wide locator such as
  // the "Title" field would match both inputs.
  await expect(dialog).toBeHidden();
}

export async function createDeck(
  page: Page,
  title: string,
  { parentTitle, presetTitle, templateTitle }: CreateDeckOptions = {},
) {
  const dialog = await openNewDeckDialog(page);
  await dialog.getByLabel("Title", { exact: true }).fill(title);

  // WHY: the parent comes first, since picking it gives the deck the parent's preset and template.
  for (const [picker, option] of [
    [/Parent deck$/, parentTitle],
    [/Preset$/, presetTitle],
    [/Template$/, templateTitle],
  ] as const) {
    if (!option) continue;
    await dialog.getByRole("button", { name: picker }).click();
    const optionItem = page.getByRole("option", { name: option, exact: true });
    await expect(optionItem).toBeVisible();
    await optionItem.click();
  }

  const createButton = dialog.getByRole("button", { name: "Add deck", exact: true });
  await expect(createButton).toBeEnabled();
  await createButton.click();

  await followNewEntityLink(dialog, "Go to the new deck");

  await expect(page).toHaveURL(/\/decks\/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/);
  await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
}

export async function createDeckWithCard(page: Page, deckTitle: string, cardFront: string, cardBack: string) {
  await createDeck(page, deckTitle);
  await page.getByRole("tab", { name: "Cards" }).click();
  await addCard(page, cardFront, cardBack);
}

export async function createDeckWithCards(
  page: Page,
  deckTitle: string,
  cards: Array<{ front: string; back: string }>,
) {
  await createDeck(page, deckTitle);
  await page.getByRole("tab", { name: "Cards" }).click();
  for (const card of cards) {
    await addCard(page, card.front, card.back);
  }
}

export async function createAlgorithm(page: Page, title: string) {
  await openSection(page, "Presets");

  await page.getByRole("button", { name: "New preset", exact: true }).click();

  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Title", { exact: true }).fill(title);

  const createButton = dialog.getByRole("button", { name: "Create", exact: true });
  await expect(createButton).toBeEnabled();
  await createButton.click();

  await followNewEntityLink(dialog, "Go to the new preset");

  await expect(page).toHaveURL(
    /\/algorithms\/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/,
  );
  await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
}

export async function openNewPresetDialog(page: Page) {
  await openSection(page, "Presets");
  await page.getByRole("button", { name: "New preset", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(page.getByRole("heading", { name: "New preset", exact: true })).toBeVisible();

  return dialog;
}

export async function openNewTemplateDialog(page: Page) {
  await openSection(page, "Templates");
  await page.getByRole("button", { name: "New template", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(page.getByRole("heading", { name: "New template", exact: true })).toBeVisible();

  return dialog;
}

export async function openNewDeckDialog(page: Page) {
  await openSection(page, "Decks");
  await page.getByRole("button", { name: "New deck", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(page.getByRole("heading", { name: "New deck", exact: true })).toBeVisible();

  return dialog;
}

export async function createTemplate(page: Page, title: string) {
  await openSection(page, "Templates");
  await page.getByRole("button", { name: "New template", exact: true }).click();

  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Title", { exact: true }).fill(title);

  const createButton = dialog.getByRole("button", { name: "Create", exact: true });
  await expect(createButton).toBeEnabled();
  await createButton.click();

  await followNewEntityLink(dialog, "Go to the new template");

  await expect(page).toHaveURL(
    /\/templates\/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/,
  );
  await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
}

// WHY: images go in markdown fields only, and a new template's fields are text (`docs/specs/MEDIA.md`).
export async function createMarkdownFrontTemplate(page: Page, title: string) {
  await createTemplate(page, title);
  await page.getByRole("button", { name: /Field 1 type$/ }).click();
  await page.getByRole("option", { name: "Markdown", exact: true }).click();
  const saveButton = page.locator("form").getByRole("button", { name: "Save", exact: true });
  await saveButton.scrollIntoViewIfNeeded();
  await saveButton.click();
  await expect(saveButton).not.toBeVisible();
}

// WHY: a new template types its Back field (`docs/specs/TEMPLATES.md`); revealing it leaves a card with no type field.
export async function createRevealTemplate(page: Page, title: string) {
  await createTemplate(page, title);
  await page.getByRole("button", { name: /Action of row 2 of layout 1$/ }).click();
  await page.getByRole("option", { name: "Reveal", exact: true }).click();
  const saveButton = page.locator("form").getByRole("button", { name: "Save", exact: true });
  await saveButton.scrollIntoViewIfNeeded();
  await saveButton.click();
  await expect(saveButton).not.toBeVisible();
}

/** A template whose second layout, "Card 2", shows the same fields as its first, so an entry makes two cards. */
export async function createTwoLayoutTemplate(page: Page, title: string) {
  await createTemplate(page, title);
  await page.getByRole("button", { name: "Add layout", exact: true }).click();
  await expect(page.getByRole("region", { name: "Layout 2", exact: true })).toBeVisible();
  const saveButton = page.locator("form").getByRole("button", { name: "Save", exact: true });
  await saveButton.scrollIntoViewIfNeeded();
  await saveButton.click();
  await expect(saveButton).not.toBeVisible();
}

export async function openInterfaceSettings(page: Page) {
  await openSection(page, "Settings");
  await page.getByRole("link", { name: "Interface", exact: true }).click();
  await expect(page).toHaveURL(/\/settings\/interface$/);
}

const CUSTOM_DATE_PATTERN = "d 'of' MMMM";

/**
 * Picks Atom One Dark, turns animations on, saves a custom date pattern, then tries an invalid one.
 * `expectInterfaceChangesKept` checks the same values after a reload.
 */
export async function changeInterfaceThemeMotionAndDateFormat(page: Page) {
  const root = page.locator("html");

  await page.getByRole("button", { name: /Dark theme$/ }).click();
  await page.getByRole("option", { name: "Atom One Dark", exact: true }).click();
  await expect(root).toHaveAttribute("data-dark-theme", "atom-one-dark");

  await page.getByRole("radio", { name: "Enabled", exact: true }).click();
  await expect(root).toHaveClass(/(^|\s)motion(\s|$)/);

  await page.getByRole("button", { name: /Date format$/ }).click();
  await page.getByRole("option", { name: "Custom pattern", exact: true }).click();
  const patternField = page.getByRole("textbox", { name: "Custom pattern" });
  await patternField.fill(CUSTOM_DATE_PATTERN);
  await patternField.press("Enter");
  await expect(page.getByText(/^Preview: \d{1,2} of \S+$/)).toBeVisible();

  // An invalid pattern shows the error and leaves the saved one in effect
  await patternField.fill("hello");
  await patternField.press("Enter");
  await expect(page.getByText("Invalid date format", { exact: true })).toBeVisible();
  await expect(page.getByText(/^Preview: \d{1,2} of \S+$/)).toBeVisible();
}

export async function expectInterfaceChangesKept(page: Page) {
  const root = page.locator("html");
  await expect(root).toHaveAttribute("data-dark-theme", "atom-one-dark");
  await expect(root).toHaveClass(/(^|\s)motion(\s|$)/);
  await expect(page.getByRole("radio", { name: "Enabled", exact: true })).toBeChecked();
  await expect(page.getByRole("button", { name: /Dark theme$/ })).toContainText("Atom One Dark");
  await expect(page.getByRole("textbox", { name: "Custom pattern" })).toHaveValue(CUSTOM_DATE_PATTERN);
  await expect(page.getByText("Invalid date format", { exact: true })).toBeHidden();
}

export async function openLearningSettings(page: Page) {
  await openSection(page, "Settings");
  await page.getByRole("link", { name: "Learning", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Learning", exact: true })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Minutes" })).toBeVisible();
}

async function saveLearningSettings(page: Page) {
  const saveButton = page.getByRole("button", { name: "Save", exact: true });
  await expect(saveButton).toBeEnabled();
  await saveButton.scrollIntoViewIfNeeded();
  await saveButton.click();
  await expect(page.getByText("Learn ahead limit")).toBeVisible();
}

export async function setLearnAheadLimit(page: Page, hours: number, minutes: number) {
  await openLearningSettings(page);

  const hoursField = page.getByRole("textbox", { name: "Hours" });
  await hoursField.click();
  await hoursField.clear();
  await hoursField.fill(String(hours));
  await hoursField.blur();

  const minutesField = page.getByRole("textbox", { name: "Minutes" });
  await minutesField.click();
  await minutesField.clear();
  await minutesField.fill(String(minutes));
  await minutesField.blur();

  await saveLearningSettings(page);
  await expect(hoursField).toHaveValue(String(hours));
  await expect(minutesField).toHaveValue(String(minutes));
}

export async function expectDeckCardCount(page: Page, count: number) {
  const rows = cardRows(page);
  await expect(rows).toHaveCount(count, { timeout: 15_000 });
}

export async function openLessonDialog(page: Page, deckTitle: string, newCardCount: number) {
  await openSection(page, "Dashboard");

  const deckRow = page.getByRole("row").filter({ has: page.getByText(deckTitle, { exact: true }) });
  await expect(deckRow).toBeVisible({ timeout: 15_000 });

  const lessonBadge = deckRow.getByRole("button", { name: String(newCardCount), exact: true }).first();
  await expect(lessonBadge).toBeEnabled({ timeout: 15_000 });
  await lessonBadge.click();

  const lessonDialog = page.getByRole("dialog");
  await expect(lessonDialog).toBeVisible();
  await expect(lessonDialog.getByRole("heading", { name: "Study cards" })).toBeVisible();

  return lessonDialog;
}

export async function gradeLessonCards(page: Page, lessonDialog: Locator, grades: string[]) {
  const backTextbox = page.getByRole("textbox", { name: "Back" });
  const doneMessage = lessonDialog.getByText("Done");

  for (let i = 0; i < 10; i++) {
    await backTextbox.or(doneMessage).waitFor({ timeout: 15_000 });

    if (await doneMessage.isVisible().catch(() => false)) break;

    const grade = grades[i];
    if (!grade) break;

    await backTextbox.fill("test");
    await page.getByRole("button", { name: "Continue" }).click();

    const gradeButton = page.getByRole("button", { name: grade, exact: true });
    await expect(gradeButton).toBeVisible();
    await gradeButton.click();
  }

  await expect(doneMessage).toBeVisible({ timeout: 15_000 });
}

export async function startDeckLesson(page: Page, deckTitle: string, newCardCount: number) {
  const lessonDialog = await openLessonDialog(page, deckTitle, newCardCount);
  await lessonDialog.getByRole("button", { name: "Start" }).click();

  return lessonDialog;
}

export async function openHotkeysSettings(page: Page) {
  await openSection(page, "Settings");
  await page.getByRole("link", { name: "Hotkeys", exact: true }).click();
  const kbds = page.locator("form kbd");
  await expect(kbds.first()).toBeVisible();
}

export function getHotkeyByLabel(page: Page, label: string) {
  const row = page.getByRole("group", { name: label, exact: true });
  const kbd = row.locator("kbd");
  const container = kbd.locator("xpath=..");
  const editButton = row.getByRole("button", { name: "Change hotkey" });

  return { kbd, container, editButton };
}

export async function editHotkey(page: Page, label: string, newKey: string) {
  const { editButton } = getHotkeyByLabel(page, label);
  await editButton.first().click();

  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();

  await page.keyboard.press(newKey);

  await dialog.getByRole("button", { name: "Accept this hotkey" }).click();
  await expect(dialog).not.toBeVisible();
}

// HOTKEYS.md (§Configuration, §Persistence): a saved binding replaces the old one, and both survive a reload.
export async function rebindDashboardAcrossReload(page: Page) {
  await openHotkeysSettings(page);
  await editHotkey(page, "Dashboard", "y");
  const saveButton = page.locator("form").getByRole("button", { name: "Save", exact: true });
  await saveButton.click();
  await expect(saveButton).toBeHidden();

  await page.reload({ waitUntil: "domcontentloaded" });
  await openHotkeysSettings(page);
  await expect(getHotkeyByLabel(page, "Dashboard").kbd.first()).toHaveText("Y");

  // WHY: the old key and Decks lead to different screens, so one history entry proves the old key did nothing.
  const historyLength = await page.evaluate(() => history.length);
  await page.keyboard.press("h");
  await page.keyboard.press("d");
  await expect(page).toHaveURL(/\/decks$/);
  expect(await page.evaluate(() => history.length)).toBe(historyLength + 1);

  await page.keyboard.press("y");
  await expect(page).toHaveURL(/\/dashboard$/);
}

// WHY: The switch role sits on a 1px input. The visible track covers it, so a click
// on the input never lands. The label around the track and the text toggles it.
export async function clickSwitch(control: Locator) {
  await control.locator("xpath=ancestor::label[1]").click();
}

export async function dragTo(page: Page, source: Locator, target: Locator) {
  await source.scrollIntoViewIfNeeded();
  await target.scrollIntoViewIfNeeded();

  // WHY: dnd-kit binds drag activation to the handle element, so the press must
  // land on it. Right after a section mounts, the renderer can still hit-test
  // the handle's center to the document root, and a press there starts nothing.
  // hover() retries until the handle is the hit target at the point. It can
  // also scroll, so the coordinates are read after it, not before.
  await source.hover();

  const sourceBox = await source.boundingBox();
  const targetBox = await target.boundingBox();
  if (!sourceBox || !targetBox) throw new Error("Could not get bounding box for drag source or target");

  const sourceX = sourceBox.x + sourceBox.width / 2;
  const sourceY = sourceBox.y + sourceBox.height / 2;
  const targetX = targetBox.x + targetBox.width / 2;
  const targetY = targetBox.y + targetBox.height / 2;
  const nudge = Math.sign(targetY - sourceY || 1) * 12;

  await page.mouse.down();
  await page.mouse.move(sourceX, sourceY + nudge, { steps: 3 });
  await page.waitForTimeout(150);
  await page.mouse.move(targetX, targetY, { steps: 15 });
  await page.waitForTimeout(150);
  await page.mouse.up();
}

export async function reorderWithKeyboard(handle: Locator, direction: "up" | "down", steps: number) {
  await handle.scrollIntoViewIfNeeded();
  await handle.focus();
  await handle.press("Enter");
  for (let i = 0; i < steps; i++) {
    await handle.press(direction === "up" ? "ArrowUp" : "ArrowDown");
  }
  await handle.press("Enter");
}

/**
 * Sliders (e.g. Retention) are react-aria components backed by a visually
 * hidden <input type="range">. Pointer clicks on them are intercepted by the
 * track container, so values are changed by focusing the input and stepping
 * with arrow keys (native range inputs step by `step`, which is 1 here).
 */
export async function setSliderValue(page: Page, name: string, target: number) {
  const thumb = page.getByRole("slider", { name });
  await expect(thumb).toBeAttached();
  await thumb.focus();
  const current = Number(await thumb.inputValue());
  if (current === target) return;
  const key = target > current ? "ArrowRight" : "ArrowLeft";
  for (let i = 0; i < Math.abs(target - current); i++) {
    await page.keyboard.press(key);
  }
  await expect(thumb).toHaveValue(String(target));
}

export async function getSliderValue(page: Page, name: string) {
  const thumb = page.getByRole("slider", { name });
  await expect(thumb).toBeAttached();
  return Number(await thumb.inputValue());
}

export async function openAddAIDialog(page: Page) {
  await openSection(page, "Settings");
  await page.getByRole("link", { name: "AI", exact: true }).click();
  await expect(page.getByText("No profiles")).toBeVisible();

  await page.getByRole("button", { name: "Add profile" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Add AI Profile" })).toBeVisible();
}

export async function selectAIProvider(page: Page, provider: string, currentProvider = "OpenRouter") {
  await page.getByRole("button", { name: currentProvider }).click();
  await expect(page.getByRole("listbox")).toBeVisible();
  await page.getByRole("option", { name: provider, exact: true }).click();
}

export async function fillAIProfileTitle(page: Page, title: string) {
  await page.getByRole("textbox", { name: "Title" }).fill(title);
}

export async function submitAddAIDialog(page: Page) {
  await page.getByRole("button", { name: "Add", exact: true }).click();
}

export async function openEditAIDialog(page: Page, profileTitle: string) {
  await page
    .getByRole("group", { name: profileTitle, exact: true })
    .getByRole("button", { name: "Edit profile" })
    .click();
  await expect(page.getByRole("dialog", { name: "Edit AI profile" })).toBeVisible();
}

export async function submitEditAIDialog(page: Page) {
  await page.getByRole("button", { name: "Save", exact: true }).click();
}

export async function deleteAIProfile(page: Page, profileTitle: string) {
  await page
    .getByRole("group", { name: profileTitle, exact: true })
    .getByRole("button", { name: "Delete profile" })
    .click();
  await expect(page.getByText("Are you sure you want to delete this profile?")).toBeVisible();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
}

type AddLmStudioProfileOptions = { baseUrl: string };

export async function addLmStudioProfile(page: Page, options: AddLmStudioProfileOptions) {
  const title = "E2E LM Studio";
  await openAddAIDialog(page);
  await selectAIProvider(page, "LM Studio");
  await fillAIProfileTitle(page, title);
  const baseUrlInput = page.getByRole("textbox", { name: "Base URL" });
  await baseUrlInput.clear();
  await baseUrlInput.fill(options.baseUrl);
  await submitAddAIDialog(page);
  await expect(page.getByText(title)).toBeVisible();
}

/**
 * Open Assistant. Visiting `/ai` with no conversationId stays on that route
 * until the user types a non-whitespace prompt (or a stored active id is
 * restored). Do not require `conversationId` in the URL before the user types.
 */
export function getConversationIdFromUrl(page: Page): string {
  const match = page.url().match(/conversationId=([^&]+)/);
  if (!match?.[1]) throw new Error(`Could not parse conversation id from ${page.url()}`);
  return decodeURIComponent(match[1]);
}

export async function waitForConversationIdFromUrl(page: Page): Promise<string> {
  await expect(page).toHaveURL(/conversationId=/);
  return getConversationIdFromUrl(page);
}

/** The URL of an app route, such as `decks/<id>`. Call it after the app has loaded. */
export async function appUrl(page: Page, route: string): Promise<string> {
  // WHY: a relative `goto` needs a `baseURL`, which the Electron context does not have.
  // `<base href>` holds the web app's base path. It resolves against the origin, not the current URL: desktop's is
  // `./`, which would keep the current route.
  const base = await page.locator("base").getAttribute("href");
  return new URL(route, new URL(base ?? "/", new URL(page.url()).origin)).href;
}

export async function openAssistantWithConversation(page: Page, conversationId: string) {
  await page.goto(await appUrl(page, `ai?conversationId=${encodeURIComponent(conversationId)}`));
  await expect(page).toHaveURL(new RegExp(`/ai\\?conversationId=${encodeURIComponent(conversationId)}`));
  await expect(page.getByRole("textbox", { name: "Prompt input" })).toBeVisible();
}

export async function openAssistantWithDeck(page: Page) {
  await page.goto(await appUrl(page, "ai"));
  await expect(page.getByRole("textbox", { name: "Prompt input" })).toBeVisible();
}

/**
 * Open a new conversation through the assistant's "New conversation" button.
 * Lands on the AI route with no conversationId.
 */
export async function startNewConversation(page: Page): Promise<void> {
  const newConversationButton = page.getByRole("button", { name: "New conversation" });
  await expect(newConversationButton).toBeEnabled();
  await newConversationButton.click();
  await expect(page).not.toHaveURL(/conversationId=/);
  await expect(page.getByRole("textbox", { name: "Prompt input" })).toBeVisible();
}

/** Simulate graceful app shutdown (`pagehide` with `persisted: false`). */
export async function dispatchGracefulShutdown(page: Page) {
  await page.evaluate(() => {
    window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: false }));
  });
}

export async function createDeckAndOpenAssistant(page: Page, deckTitle = "E2E Assistant Deck") {
  await createDeck(page, deckTitle);
  const match = page
    .url()
    .match(/\/decks\/([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})/);
  if (!match?.[1]) throw new Error(`Could not parse deck id from ${page.url()}`);
  const deckId = match[1];
  await openAssistantWithDeck(page);
  return deckId;
}

export async function waitForAssistantReady(page: Page) {
  const sendButton = page.getByRole("button", { name: "Send" });
  const prompt = page.getByRole("textbox", { name: "Prompt input" });

  await prompt.fill("ping");

  // INVARIANT: no manual model pick here. The first available model is picked once the list loads
  // (ASSISTANT-AI-PROFILE-STATE.md §Global AI Profile State); picking one by hand would hide that rule breaking.
  await expect(sendButton).toBeEnabled({ timeout: 15_000 });

  await prompt.clear();
}

export async function sendAssistantMessage(page: Page, text: string) {
  const prompt = page.getByRole("textbox", { name: "Prompt input" });
  await prompt.fill(text);
  await page.getByRole("button", { name: "Send" }).click();
}

export function conversationLog(page: Page) {
  // AIChatMessages uses role="log" (aria-label "Conversation log").
  return page.getByRole("log", { name: "Conversation log" });
}
