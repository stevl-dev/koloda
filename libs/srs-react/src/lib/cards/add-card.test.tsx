import { queriesAtom, queryKeys } from "@koloda/core-react";
import type { Queries } from "@koloda/core-react";
import type { InsertEntryData } from "@koloda/srs";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDeck, createQueryClient, createTemplate } from "../../test/test-helpers";
import { AddCard } from "./add-card";

i18n.loadAndActivate({ locale: "en", messages: {} });

const ATTACHMENT_ID = "a".repeat(64);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

beforeEach(() => {
  vi.stubGlobal("createImageBitmap", async () => ({ width: 1, height: 1, close() {} }));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function setup(libraryTags: string[] = []) {
  const template = createTemplate({ content: { fields: [{}, { type: "markdown" }] } });
  const deck = createDeck({ templateId: template.id });
  let resolveAdd: () => void = () => {};
  const addCard = vi.fn(
    (_data: InsertEntryData) =>
      new Promise<void>((resolve) => {
        resolveAdd = resolve;
      }),
  );
  let resolveAttachment: () => void = () => {};
  const addAttachment = vi.fn(
    () =>
      new Promise((resolve) => {
        resolveAttachment = () => resolve({ id: ATTACHMENT_ID });
      }),
  );
  const queries = {
    getTemplateQuery: (id: string) => ({ queryKey: queryKeys.templates.detail(id), queryFn: async () => template }),
    getTagsQuery: () => ({ queryKey: queryKeys.tags.all(), queryFn: async () => libraryTags }),
    getSettingsQuery: (name: "hotkeys") => ({ queryKey: queryKeys.settings.detail(name), queryFn: async () => null }),
    addEntryMutation: () => ({ mutationFn: addCard }),
    addAttachmentMutation: () => ({ mutationFn: addAttachment }),
  } as unknown as Queries;
  const store = createStore();
  store.set(queriesAtom, queries);
  const queryClient = createQueryClient();
  const deckCards = queryKeys.cards.deck({ deckId: deck.id });
  queryClient.setQueryData(deckCards, []);

  render(
    <I18nProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <JotaiProvider store={store}>
          <AddCard deckId={deck.id} templateId={template.id} />
        </JotaiProvider>
      </QueryClientProvider>
    </I18nProvider>,
  );

  return {
    deck,
    addCard,
    resolveAdd: () => act(async () => resolveAdd()),
    addAttachment,
    resolveAttachment: () => act(async () => resolveAttachment()),
    isDeckStale: () => queryClient.getQueryState(deckCards)?.isInvalidated,
  };
}

async function openAndFill() {
  fireEvent.click(screen.getByRole("button", { name: "add-cards.trigger" }));
  for (const name of ["Front", "Back"]) {
    fireEvent.change(await screen.findByRole("textbox", { name }), { target: { value: `${name} text` } });
  }
}

function addTag(tag: string) {
  fireEvent.change(screen.getByRole("combobox", { name: "card.tags.label" }), { target: { value: `${tag} ` } });
}

function submit() {
  fireEvent.click(screen.getByRole("button", { name: "add-card.submit" }));
}

// Presses a key where the focus is, on the real hotkey engine.
function press(init: KeyboardEventInit) {
  const target = document.activeElement ?? document.body;
  act(() => {
    target.dispatchEvent(new KeyboardEvent("keydown", { ...init, bubbles: true, cancelable: true }));
    target.dispatchEvent(new KeyboardEvent("keyup", { ...init, bubbles: true, cancelable: true }));
  });
}

function typeTag(text: string) {
  const input = screen.getByRole("combobox", { name: "card.tags.label" });
  act(() => input.focus());
  fireEvent.change(input, { target: { value: text } });
}

describe("AddCard", () => {
  it("refreshes the deck after an add that settles once the dialog is closed", async () => {
    const { addCard, resolveAdd, isDeckStale } = setup();
    await openAndFill();
    submit();
    await waitFor(() => expect(addCard).toHaveBeenCalledTimes(1));

    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await resolveAdd();

    await waitFor(() => expect(isDeckStale()).toBe(true));
  });

  it("does not start a second add while the first is pending", async () => {
    const { addCard, resolveAdd } = setup();
    await openAndFill();
    submit();
    await waitFor(() => expect(addCard).toHaveBeenCalledTimes(1));

    expect(screen.getByRole("button", { name: "add-card.submit" })).toHaveProperty("disabled", true);
    submit();
    await act(() => Promise.resolve());
    await resolveAdd();

    expect(addCard).toHaveBeenCalledTimes(1);
  });

  it("does not add the card while an image is still being stored", async () => {
    const { addCard, addAttachment, resolveAttachment } = setup();
    await openAndFill();
    const back = screen.getByRole("textbox", { name: "Back" });
    const file = new File([PNG], "cat.png", { type: "image/png" });
    fireEvent.drop(back, { dataTransfer: { files: [file], items: [{ kind: "file", type: file.type }] } });
    await waitFor(() => expect(addAttachment).toHaveBeenCalledTimes(1));

    // Both submit doors: the Add button, and the form submit the submit hotkey also runs.
    expect(screen.getByRole("button", { name: "add-card.submit" })).toHaveProperty("disabled", true);
    submit();
    fireEvent.submit(back.closest("form") as HTMLFormElement);
    await act(() => Promise.resolve());
    expect(addCard).not.toHaveBeenCalled();

    await resolveAttachment();
    await waitFor(() => expect(back).toHaveProperty("value", `Back text![cat](attachment:${ATTACHMENT_ID})`));
    submit();

    await waitFor(() => expect(addCard).toHaveBeenCalledTimes(1));
    expect(Object.values(addCard.mock.calls[0][0].content).map((field) => field.text)).toContain(
      `Back text![cat](attachment:${ATTACHMENT_ID})`,
    );
  });

  it("keeps the tags for the next card after an add", async () => {
    const { addCard, resolveAdd } = setup();
    await openAndFill();
    addTag("verbs");
    submit();
    await waitFor(() => expect(addCard).toHaveBeenCalledTimes(1));
    await resolveAdd();
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Front" })).toHaveProperty("value", ""));

    expect(screen.getByRole("row", { name: "verbs" })).toBeTruthy();
    for (const name of ["Front", "Back"]) {
      fireEvent.change(screen.getByRole("textbox", { name }), { target: { value: `${name} next` } });
    }
    submit();

    await waitFor(() => expect(addCard).toHaveBeenCalledTimes(2));
    expect(addCard.mock.calls.map(([data]) => data.tags)).toEqual([["verbs"], ["verbs"]]);
  });

  it("adds the card with the tag still being typed when the submit hotkey is pressed", async () => {
    const { addCard } = setup();
    await openAndFill();
    typeTag("nouns");
    press({ key: "e", code: "KeyE", ctrlKey: true });

    await waitFor(() => expect(addCard).toHaveBeenCalledTimes(1));
    expect(addCard.mock.calls[0][0].tags).toEqual(["nouns"]);
  });

  it("closes the tag suggestions with Close popover first, then the dialog", async () => {
    setup(["verbs"]);
    await openAndFill();
    typeTag("ver");
    expect(screen.getByRole("listbox")).toBeTruthy();

    press({ key: "c", code: "KeyC", altKey: true });
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
    expect(screen.getByRole("combobox", { name: "card.tags.label" })).toHaveProperty("value", "ver");
    expect(screen.getByRole("textbox", { name: "Front" })).toHaveProperty("value", "Front text");

    press({ key: "c", code: "KeyC", altKey: true });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("clears the tags when the dialog closes", async () => {
    setup();
    await openAndFill();
    addTag("verbs");
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    fireEvent.click(screen.getByRole("button", { name: "add-cards.trigger" }));
    await screen.findByRole("textbox", { name: "Front" });

    expect(screen.queryByRole("row", { name: "verbs" })).toBeNull();
  });
});
