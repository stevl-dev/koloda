import { expect } from "@playwright/test";
import type { Locator } from "@playwright/test";
import { writeFile } from "node:fs/promises";
import { createDeck, createMarkdownFrontTemplate, startDeckLesson } from "@koloda/e2e";
import { test } from "./fixtures";
import { setupApp, setupPageDefaults } from "./helpers";

const SAMPLE_RATE = 8_000;

/** Two seconds of a quiet tone, as an 8-bit mono WAV. */
function toneWav(): Buffer {
  const samples = Buffer.alloc(2 * SAMPLE_RATE, 0);
  for (let i = 0; i < samples.length; i++)
    samples[i] = 128 + Math.round(8 * Math.sin((2 * Math.PI * 440 * i) / SAMPLE_RATE));
  const header = Buffer.alloc(44);
  header.write("RIFF", 0, "ascii");
  header.writeUInt32LE(36 + samples.length, 4);
  header.write("WAVEfmt ", 8, "ascii");
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(SAMPLE_RATE, 24);
  header.writeUInt32LE(SAMPLE_RATE, 28);
  header.writeUInt16LE(1, 32);
  header.writeUInt16LE(8, 34);
  header.write("data", 36, "ascii");
  header.writeUInt32LE(samples.length, 40);
  return Buffer.concat([header, samples]);
}

// The media protocol served the file, and the app decodes it: nothing plays before play, and then its time moves.
async function expectAudioPlays(player: Locator) {
  await expect(player).toHaveAttribute("src", /^koloda-media:\/\/[0-9a-f]{64}$/);
  await expect.poll(() => player.evaluate((element: HTMLAudioElement) => element.duration)).toBeCloseTo(2, 1);
  expect(await player.evaluate((element: HTMLAudioElement) => element.paused)).toBe(true);
  // WHY: the browser draws the controls in a closed shadow tree, where no locator can reach the play button.
  await player.evaluate((element: HTMLAudioElement) => element.play());
  await expect.poll(() => player.evaluate((element: HTMLAudioElement) => element.currentTime)).toBeGreaterThan(0);
}

test.beforeEach(async ({ page }) => {
  await setupPageDefaults(page);
});

test("inserts a picked audio file and plays it in preview and a lesson", async ({ page }, testInfo) => {
  const deckTitle = "E2E Audio Deck";
  const audioPath = testInfo.outputPath("tone.wav");
  await writeFile(audioPath, toneWav());

  await setupApp(page);
  await createMarkdownFrontTemplate(page, "E2E Audio Template");
  await createDeck(page, deckTitle, { templateTitle: "E2E Audio Template" });
  await page.getByRole("tab", { name: "Cards" }).click();
  await page.getByRole("button", { name: "Add cards" }).click();
  const dialog = page.getByRole("dialog");
  const front = dialog.getByRole("textbox", { name: "Front" });

  // WHY: a file on disk, not a buffer: the desktop copies audio by its path (MEDIA.md §Audio and Video).
  await dialog.locator('input[type="file"]').setInputFiles(audioPath);
  await expect(front).toHaveValue(/^!\[tone\]\(attachment:[0-9a-f]{64}\)$/);
  await dialog.getByRole("textbox", { name: "Back" }).fill("A tone");
  await dialog.getByRole("button", { name: "Create card" }).click();
  await expect(front).toHaveValue("");
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();

  // Preview
  await page.getByRole("button", { name: "Preview Card" }).click();
  const previewDialog = page.getByRole("dialog");
  await expectAudioPlays(previewDialog.locator('audio[aria-label="tone"]'));
  await page.keyboard.press("Escape");
  await expect(previewDialog).not.toBeVisible();

  // Lesson
  const lessonDialog = await startDeckLesson(page, deckTitle, 1);
  await expectAudioPlays(lessonDialog.locator('audio[aria-label="tone"]'));
});
