import { cardMediaUrlAtom, queriesAtom, queryKeys } from "@koloda/core-react";
import type { Queries } from "@koloda/core-react";
import type { Template } from "@koloda/srs";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import { describe, expect, it } from "vitest";
import { createCard, createQueryClient, createTemplate, testId } from "../../test/test-helpers";
import { CardPreview } from "./card-preview";

i18n.loadAndActivate({ locale: "en", messages: {} });

function createPreviewTemplate(backOperation: "reveal" | "type", frontType: "text" | "markdown" = "text") {
  return createTemplate({
    content: {
      fields: [
        { id: testId(201), title: "Front", type: frontType, isRequired: true },
        { id: testId(202), title: "Back", type: "text", isRequired: true },
      ],
      layouts: [
        {
          id: "01900000-0000-7000-8000-0000000000a1",
          title: "Card 1",
          items: [
            { field: testId(201), operation: "display" },
            { field: testId(202), operation: backOperation },
          ],
        },
      ],
    },
  });
}

const AUDIO_ID = "a".repeat(64);

function setup(template: Template, front = "question") {
  const card = createCard({
    templateId: template.id,
    content: { [testId(201)]: { text: front }, [testId(202)]: { text: "answer" } },
  });
  const queries = {
    getTemplateQuery: (id: string) => ({ queryKey: queryKeys.templates.detail(id), queryFn: async () => template }),
    getSettingsQuery: (name: "hotkeys") => ({ queryKey: queryKeys.settings.detail(name), queryFn: async () => null }),
    getAttachmentsQuery: (ids: string[]) => ({
      queryKey: queryKeys.attachments.rows(ids),
      queryFn: async () => [
        { id: AUDIO_ID, mime: "audio/ogg", size: 1, width: null, height: null, createdAt: new Date(0) },
      ],
    }),
  } as unknown as Queries;
  const store = createStore();
  store.set(queriesAtom, queries);
  store.set(cardMediaUrlAtom, () => (id: string) => `koloda-media://${id}`);

  const queryClient = createQueryClient();
  const preview = (isOpen: boolean) => (
    <I18nProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <JotaiProvider store={store}>
          <CardPreview isOpen={isOpen} onOpenChange={() => {}} card={card} templateId={template.id} />
        </JotaiProvider>
      </QueryClientProvider>
    </I18nProvider>
  );
  const { rerender } = render(preview(true));
  return { setIsOpen: (isOpen: boolean) => rerender(preview(isOpen)) };
}

function continueButton() {
  return screen.queryByRole("button", { name: "lesson.content.submit" });
}

async function pressSpace(target: Element) {
  await act(async () => {
    fireEvent.keyDown(target, { key: " ", code: "Space" });
  });
}

describe("CardPreview", () => {
  it("focuses Continue and submits on Space when the card has no type field", async () => {
    setup(createPreviewTemplate("reveal"));
    await waitFor(() => expect(document.activeElement).toBe(continueButton()));

    // Space anywhere outside a text field submits, not only on the focused button.
    (document.activeElement as HTMLElement).blur();
    await pressSpace(document.body);

    await waitFor(() => expect(continueButton()).toBeNull());
  });

  it("starts unanswered each time it opens", async () => {
    const { setIsOpen } = setup(createPreviewTemplate("reveal"));
    await waitFor(() => expect(document.activeElement).toBe(continueButton()));
    (document.activeElement as HTMLElement).blur();
    await pressSpace(document.body);
    await waitFor(() => expect(continueButton()).toBeNull());

    setIsOpen(false);
    setIsOpen(true);

    // Continue shows only while the card is unanswered.
    await waitFor(() => expect(continueButton()).not.toBeNull());
  });

  it("submits on Space pressed in a card's audio player, and keeps the key from the player", async () => {
    setup(createPreviewTemplate("reveal", "markdown"), `![voice](attachment:${AUDIO_ID})`);
    const audio = await waitFor(() => {
      const player = document.querySelector("audio");
      expect(player).not.toBeNull();
      return player as HTMLAudioElement;
    });

    let isPlayerAllowed = true;
    await act(async () => {
      isPlayerAllowed = fireEvent.keyDown(audio, { key: " ", code: "Space" });
    });

    // WHY: a prevented keydown skips the player's own Space, which would toggle playback (LESSONS.md §Hotkeys).
    expect(isPlayerAllowed).toBe(false);
    await waitFor(() => expect(continueButton()).toBeNull());
  });

  it("does not submit on Space typed in a type field", async () => {
    setup(createPreviewTemplate("type"));
    const field = await screen.findByRole("textbox", { name: "Back" });

    await pressSpace(field);

    expect(continueButton()).not.toBeNull();
  });

  it("submits a typed answer with the submit hotkey, and leaves the key alone while closed", async () => {
    const { setIsOpen } = setup(createPreviewTemplate("type"));
    const field = await screen.findByRole("textbox", { name: "Back" });
    act(() => field.focus());

    let isKeyLeft = true;
    const pressSubmit = (target: Element) =>
      act(async () => {
        isKeyLeft = fireEvent.keyDown(target, { key: "e", code: "KeyE", ctrlKey: true });
      });
    await pressSubmit(field);

    expect(isKeyLeft).toBe(false);
    await waitFor(() => expect(continueButton()).toBeNull());

    // Every row of the cards table keeps a closed preview mounted.
    setIsOpen(false);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await pressSubmit(document.body);
    expect(isKeyLeft).toBe(true);
  });
});
