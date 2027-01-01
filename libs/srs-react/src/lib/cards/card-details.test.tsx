import { AppError, SEED_TEMPLATE_TYPE_BACK_FIELD_ID as BACK } from "@koloda/app";
import { langAtom, queriesAtom, queryKeys } from "@koloda/core-react";
import type { Queries } from "@koloda/core-react";
import type { Card, Review } from "@koloda/srs";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { QueryClientProvider, useQuery } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createStore, Provider as JotaiProvider, useAtomValue } from "jotai";
import type { PropsWithChildren } from "react";
import { describe, expect, it, vi } from "vitest";
import { createCard, createQueryClient, createTemplate } from "../../test/test-helpers";
import { CardDetails } from "./card-details";

// WHY: the form timestamps use the `Trans` macro, which the test config does not compile.
vi.mock("@lingui/react/macro", () => ({ Trans: ({ children }: PropsWithChildren) => <>{children}</> }));

i18n.loadAndActivate({ locale: "en", messages: {} });

const TEMPLATE = createTemplate();
const CARD = createCard({ templateId: TEMPLATE.id });
const LATER = new Date("2030-01-02T00:00:00.000Z");

function withText(card: Card, fieldId: string, text: string): Card {
  return { ...card, updatedAt: LATER, content: { ...card.content, [fieldId]: { text } } };
}

// The editor as its screens mount it: the card comes from the deck's cards list.
function DeckCard() {
  const { getCardsQuery } = useAtomValue(queriesAtom);
  const { data } = useQuery(getCardsQuery({ deckId: CARD.deckId }));
  const card = data?.find((item) => item.id === CARD.id);
  return card ? <CardDetails card={card} /> : null;
}

async function renderDeckCard(libraryTags: string[] = []) {
  let stored = CARD;
  const updateCard = vi.fn(async ({ values }: { values: Pick<Card, "content"> & Partial<Pick<Card, "tags">> }) => {
    stored = { ...stored, content: values.content, tags: values.tags ?? stored.tags, updatedAt: LATER };
    return { ...stored, id: stored.entryId };
  });
  const queries = {
    getCardsQuery: (params: { deckId: string }) => ({
      queryKey: queryKeys.cards.deck(params),
      queryFn: async () => [stored],
    }),
    getTemplateQuery: (id: string) => ({ queryKey: queryKeys.templates.detail(id), queryFn: async () => TEMPLATE }),
    getTagsQuery: () => ({ queryKey: queryKeys.tags.all(), queryFn: async () => libraryTags }),
    getSettingsQuery: (name: "hotkeys") => ({ queryKey: queryKeys.settings.detail(name), queryFn: async () => null }),
    updateEntryMutation: () => ({ mutationFn: updateCard }),
    setCardsDueDateMutation: () => ({ mutationFn: async () => undefined }),
    setCardsSuspendedMutation: () => ({ mutationFn: async () => undefined }),
    resetCardProgressMutation: () => ({ mutationFn: async () => undefined }),
    deleteEntriesMutation: () => ({ mutationFn: async () => undefined }),
    addAttachmentMutation: () => ({ mutationFn: async () => null }),
  } as unknown as Queries;
  const store = createStore();
  store.set(queriesAtom, queries);
  store.set(langAtom, "en");
  const queryClient = createQueryClient();

  render(
    <I18nProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <JotaiProvider store={store}>
          <DeckCard />
        </JotaiProvider>
      </QueryClientProvider>
    </I18nProvider>,
  );
  await screen.findByRole("textbox", { name: "Front" });

  return {
    updateCard,
    // Another device's change to the card, arriving through sync.
    arrive: async (card: Card) => {
      stored = card;
      await act(() => queryClient.invalidateQueries({ queryKey: queryKeys.cards.deck({ deckId: CARD.deckId }) }));
    },
  };
}

function field(name: "Front" | "Back") {
  return screen.getByRole("textbox", { name }) as HTMLTextAreaElement;
}

function type(name: "Front" | "Back", text: string) {
  fireEvent.change(field(name), { target: { value: text } });
}

function save() {
  fireEvent.submit(field("Front").closest("form")!);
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

describe("CardDetails form", () => {
  it("keeps typed text when the card changes underneath (SYNC.md, an open edit form)", async () => {
    const { arrive } = await renderDeckCard();
    type("Front", "Typed here");

    await arrive(withText(CARD, BACK, "From the other device"));

    expect(field("Front").value).toBe("Typed here");
  });

  it("shows a synced change while nothing is typed", async () => {
    const { arrive } = await renderDeckCard();

    await arrive(withText(CARD, BACK, "From the other device"));

    await waitFor(() => expect(field("Back").value).toBe("From the other device"));
  });

  it("settles on the saved text after a save, with nothing left to save", async () => {
    const { updateCard } = await renderDeckCard();
    type("Front", "Saved text");
    expect(screen.getByRole("button", { name: "form.save" })).toBeTruthy();

    save();

    await waitFor(() => expect(screen.queryByRole("button", { name: "form.save" })).toBeNull());
    expect(updateCard).toHaveBeenCalledTimes(1);
    expect(field("Front").value).toBe("Saved text");
  });

  it("still checks a required field against the template after a save reset the form", async () => {
    const { updateCard } = await renderDeckCard();
    type("Front", "Saved text");
    save();
    await waitFor(() => expect(screen.queryByRole("button", { name: "form.save" })).toBeNull());

    type("Front", "");
    save();
    expect((await screen.findAllByText("validation.entries.content.field-empty")).length).toBeGreaterThan(0);

    expect(updateCard).toHaveBeenCalledTimes(1);
  });

  it("saves a change to the tags alone", async () => {
    const { updateCard } = await renderDeckCard();
    const tags = screen.getByRole("combobox", { name: "card.tags.label" });
    fireEvent.change(tags, { target: { value: "verbs" } });
    fireEvent.keyDown(tags, { key: "Enter" });

    save();

    await waitFor(() => expect(updateCard).toHaveBeenCalledTimes(1));
    expect(updateCard.mock.calls[0][0].values).toEqual({ content: CARD.content, tags: ["verbs"] });
    await waitFor(() => expect(screen.queryByRole("button", { name: "form.save" })).toBeNull());
    expect(screen.getByRole("row", { name: "verbs" })).toBeTruthy();
  });

  it("saves a tag still being typed when the save hotkey is pressed", async () => {
    const { updateCard } = await renderDeckCard();
    typeTag("nouns");
    press({ key: "s", code: "KeyS", ctrlKey: true });

    await waitFor(() => expect(updateCard).toHaveBeenCalledTimes(1));
    expect(updateCard.mock.calls[0][0].values.tags).toEqual(["nouns"]);
  });

  it("closes the tag suggestions with Close popover", async () => {
    await renderDeckCard(["verbs"]);
    typeTag("ver");
    expect(screen.getByRole("listbox")).toBeTruthy();

    press({ key: "c", code: "KeyC", altKey: true });

    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
  });

  it("shows synced tags while none are being changed", async () => {
    const { arrive } = await renderDeckCard();

    await arrive({ ...CARD, tags: ["from-the-other-device"] });

    await waitFor(() => expect(screen.getByRole("row", { name: "from-the-other-device" })).toBeTruthy());
  });
});

function renderGradedCard(resetCardProgress: () => Promise<unknown>, reviews: Partial<Review>[] = []) {
  const template = createTemplate();
  const card = createCard({ templateId: template.id, state: 2, dueAt: new Date("2030-01-01T00:00:00.000Z") });
  const queries = {
    getTemplateQuery: (id: string) => ({ queryKey: queryKeys.templates.detail(id), queryFn: async () => template }),
    getTagsQuery: () => ({ queryKey: queryKeys.tags.all(), queryFn: async () => [] }),
    getCardsQuery: (params: { deckId: string }) => ({
      queryKey: queryKeys.cards.deck(params),
      queryFn: async () => [card],
    }),
    getSettingsQuery: (name: "hotkeys") => ({ queryKey: queryKeys.settings.detail(name), queryFn: async () => null }),
    getReviewsQuery: (data: { cardId: string }) => ({
      queryKey: queryKeys.reviews.card(data),
      queryFn: async () => reviews,
    }),
    updateEntryMutation: () => ({ mutationFn: async () => undefined }),
    setCardsDueDateMutation: () => ({ mutationFn: async () => undefined }),
    setCardsSuspendedMutation: () => ({ mutationFn: async () => undefined }),
    resetCardProgressMutation: () => ({ mutationFn: resetCardProgress }),
    deleteEntriesMutation: () => ({ mutationFn: async () => undefined }),
    addAttachmentMutation: () => ({ mutationFn: async () => null }),
  } as unknown as Queries;
  const store = createStore();
  store.set(queriesAtom, queries);
  store.set(langAtom, "en");

  render(
    <I18nProvider i18n={i18n}>
      <QueryClientProvider client={createQueryClient()}>
        <JotaiProvider store={store}>
          <CardDetails card={card} />
        </JotaiProvider>
      </QueryClientProvider>
    </I18nProvider>,
  );
  return card;
}

async function openResetConfirmation() {
  fireEvent.click(await screen.findByRole("button", { name: "card.action.reset-progress" }));
  expect(await screen.findByText("reset-card-progress.message")).toBeTruthy();
}

describe("CardDetails progress reset", () => {
  it("keeps the progress when the confirmation is canceled", async () => {
    const resetCardProgress = vi.fn(async () => undefined);
    renderGradedCard(resetCardProgress);
    await openResetConfirmation();

    fireEvent.click(screen.getByRole("button", { name: "reset-card-progress.cancel" }));

    await waitFor(() => expect(screen.queryByText("reset-card-progress.message")).toBeNull());
    expect(resetCardProgress).not.toHaveBeenCalled();
  });

  it("resets the progress once confirmed", async () => {
    const resetCardProgress = vi.fn(async () => undefined);
    const card = renderGradedCard(resetCardProgress);
    await openResetConfirmation();

    fireEvent.click(screen.getByRole("button", { name: "reset-card-progress.confirm" }));

    await waitFor(() => expect(resetCardProgress).toHaveBeenCalledTimes(1));
    expect(resetCardProgress.mock.calls[0]).toEqual([{ id: card.id }, expect.anything()]);
  });

  it("keeps focus in the details once the reset removes its button", async () => {
    let stored: Card = { ...CARD, state: 2, dueAt: LATER };
    const queries = {
      getCardsQuery: (params: { deckId: string }) => ({
        queryKey: queryKeys.cards.deck(params),
        queryFn: async () => [stored],
      }),
      getTemplateQuery: (id: string) => ({ queryKey: queryKeys.templates.detail(id), queryFn: async () => TEMPLATE }),
      getTagsQuery: () => ({ queryKey: queryKeys.tags.all(), queryFn: async () => [] }),
      getSettingsQuery: (name: "hotkeys") => ({ queryKey: queryKeys.settings.detail(name), queryFn: async () => null }),
      getReviewsQuery: (data: { cardId: string }) => ({
        queryKey: queryKeys.reviews.card(data),
        queryFn: async () => [],
      }),
      updateEntryMutation: () => ({ mutationFn: async () => undefined }),
      setCardsDueDateMutation: () => ({ mutationFn: async () => undefined }),
      setCardsSuspendedMutation: () => ({ mutationFn: async () => undefined }),
      resetCardProgressMutation: () => ({
        mutationFn: async () => {
          stored = { ...stored, state: 0, dueAt: null };
        },
      }),
      deleteEntriesMutation: () => ({ mutationFn: async () => undefined }),
      addAttachmentMutation: () => ({ mutationFn: async () => null }),
    } as unknown as Queries;
    const store = createStore();
    store.set(queriesAtom, queries);
    store.set(langAtom, "en");
    render(
      <I18nProvider i18n={i18n}>
        <QueryClientProvider client={createQueryClient()}>
          <JotaiProvider store={store}>
            <DeckCard />
          </JotaiProvider>
        </QueryClientProvider>
      </I18nProvider>,
    );
    await openResetConfirmation();

    fireEvent.click(screen.getByRole("button", { name: "reset-card-progress.confirm" }));

    await waitFor(() => expect(screen.queryByRole("button", { name: "card.action.reset-progress" })).toBeNull());
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "preview-card.trigger" })),
    );
  });

  it("shows why a progress reset failed", async () => {
    renderGradedCard(async () => {
      throw new AppError("not-found.cards.reset.card");
    });
    await openResetConfirmation();

    fireEvent.click(screen.getByRole("button", { name: "reset-card-progress.confirm" }));

    expect(await screen.findByText("not-found.cards.reset.card")).toBeTruthy();
  });
});

describe("CardDetails layouts", () => {
  const BACKWARD = "01a08376-dc00-7000-8000-00000000b001";

  function renderEntryCard(deckCards: (template: ReturnType<typeof createTemplate>) => Card[]) {
    const template = createTemplate();
    template.content.layouts[0]!.title = "Forward";
    template.content.layouts.push({ ...template.content.layouts[0]!, id: BACKWARD, title: "Backward" });
    const card = createCard({ templateId: template.id, layoutId: BACKWARD });
    const cards = deckCards(template).concat(card);
    const queries = {
      getTemplateQuery: (id: string) => ({ queryKey: queryKeys.templates.detail(id), queryFn: async () => template }),
      getTagsQuery: () => ({ queryKey: queryKeys.tags.all(), queryFn: async () => [] }),
      getCardsQuery: (params: { deckId: string }) => ({
        queryKey: queryKeys.cards.deck(params),
        queryFn: async () => cards,
      }),
      getSettingsQuery: (name: "hotkeys") => ({ queryKey: queryKeys.settings.detail(name), queryFn: async () => null }),
      updateEntryMutation: () => ({ mutationFn: async () => undefined }),
      setCardsSuspendedMutation: () => ({ mutationFn: async () => undefined }),
      deleteEntriesMutation: () => ({ mutationFn: async () => undefined }),
      addAttachmentMutation: () => ({ mutationFn: async () => null }),
    } as unknown as Queries;
    const store = createStore();
    store.set(queriesAtom, queries);
    store.set(langAtom, "en");
    render(
      <I18nProvider i18n={i18n}>
        <QueryClientProvider client={createQueryClient()}>
          <JotaiProvider store={store}>
            <CardDetails card={card} />
          </JotaiProvider>
        </QueryClientProvider>
      </I18nProvider>,
    );
    return card;
  }

  it("names the card's layout and says the edit shows on every card of the entry", async () => {
    // WHY: another card of the same entry; `createCard` gives each card id an entry of its own unless told.
    renderEntryCard(() => [createCard({ id: "01a08376-dc00-7000-8000-00000000c002", entryId: createCard().entryId })]);

    expect(await screen.findByText("Backward")).toBeTruthy();
    expect(screen.getByText("card.labels.layout")).toBeTruthy();
    expect(await screen.findByText(/card\.edit\.entry-cards/)).toBeTruthy();
  });

  it("says nothing of other cards when the entry has one", async () => {
    renderEntryCard(() => []);

    expect(await screen.findByText("Backward")).toBeTruthy();
    expect(screen.queryByText(/card\.edit\.entry-cards/)).toBeNull();
  });
});

describe("CardDetails review history", () => {
  it("names a due date set by hand among the grades", async () => {
    renderGradedCard(
      vi.fn(async () => undefined),
      [
        { id: "r1", rating: 3, isIgnored: false, createdAt: new Date(2030, 0, 1), dueAt: new Date(2030, 0, 1) },
        { id: "r2", rating: 0, isIgnored: true, createdAt: new Date(2030, 0, 2), dueAt: new Date(2031, 4, 6) },
      ],
    );

    expect(await screen.findByText("fsrs.grades.good")).toBeTruthy();
    expect(screen.getByText(/^card\.reviews\.due-date-set .*2031/)).toBeTruthy();
  });
});
