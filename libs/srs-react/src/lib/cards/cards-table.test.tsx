import { SEED_TEMPLATE_TYPE_BACK_FIELD_ID, SEED_TEMPLATE_TYPE_FRONT_FIELD_ID } from "@koloda/app";
import { langAtom, queriesAtom, queryKeys } from "@koloda/core-react";
import type { Queries } from "@koloda/core-react";
import type {
  Attachment,
  Card,
  CardMediaMime,
  CardReviewTotals,
  SetCardsDueDateData,
  SetCardsSuspendedData,
  Template,
} from "@koloda/srs";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import type { PropsWithChildren } from "react";
import { describe, expect, it, vi } from "vitest";
import { createCard, createDeck, createQueryClient, createTemplate, testId } from "../../test/test-helpers";
import { CardsTable } from "./cards-table";

// WHY: NumberFlow renders its digits inside a custom element that jsdom leaves empty.
vi.mock("@number-flow/react", () => ({
  default: ({ value }: { value: number }) => <span>{value}</span>,
  NumberFlowGroup: ({ children }: PropsWithChildren) => <>{children}</>,
}));

i18n.loadAndActivate({ locale: "en", messages: {} });

type SetupOptions = {
  templates?: Template[];
  deckTemplateId?: Template["id"];
  attachments?: Attachment[];
  reviewTotals?: CardReviewTotals[];
  withSubdecks?: boolean;
};

function setup(
  initialCards: Card[],
  {
    templates = [createTemplate()],
    deckTemplateId,
    attachments = [],
    reviewTotals = [],
    withSubdecks,
  }: SetupOptions = {},
) {
  let cards = initialCards;
  const deleteCards = vi.fn(async (_data: { ids: Card["entryId"][] }) => undefined);
  const resetCards = vi.fn(async (_data: { ids: Card["id"][] }) => undefined);
  const setSuspended = vi.fn(async (_data: SetCardsSuspendedData) => undefined);
  const setDueDates = vi.fn(async (_data: SetCardsDueDateData) => undefined);
  const updateTags = vi.fn(async (_data: { ids: Card["entryId"][]; add: string[]; remove: string[] }) => undefined);
  const readAttachments = vi.fn(async (ids: Attachment["id"][]) => attachments.filter((row) => ids.includes(row.id)));
  const deck = createDeck({ templateId: deckTemplateId ?? templates[0].id });
  const subdeck = createDeck({ id: testId(50), title: "Subdeck", parentId: deck.id, templateId: deck.templateId });
  const queries = {
    getDecksQuery: () => ({ queryKey: queryKeys.decks.all(), queryFn: async () => [deck, subdeck] }),
    getCardsQuery: (params: { deckId: string }) => ({
      queryKey: queryKeys.cards.deck(params),
      queryFn: async () => cards,
    }),
    getDeckQuery: (id: string) => ({ queryKey: queryKeys.decks.detail(id), queryFn: async () => deck }),
    getCardReviewTotalsQuery: (params: { deckId: string }) => ({
      queryKey: queryKeys.reviews.deckTotals(params),
      queryFn: async () => reviewTotals,
    }),
    getTemplateQuery: (id: string) => ({
      queryKey: queryKeys.templates.detail(id),
      // WHY: a repo read parses a new row each time, and its Dates defeat TanStack's structural sharing.
      queryFn: async () => structuredClone(templates.find((template) => template.id === id) ?? null),
    }),
    getSettingsQuery: (name: "hotkeys") => ({ queryKey: queryKeys.settings.detail(name), queryFn: async () => null }),
    deleteEntriesMutation: () => ({ mutationFn: deleteCards }),
    resetCardsProgressMutation: () => ({ mutationFn: resetCards }),
    setCardsDueDateMutation: () => ({ mutationFn: setDueDates }),
    setCardsSuspendedMutation: () => ({ mutationFn: setSuspended }),
    updateEntriesTagsMutation: () => ({ mutationFn: updateTags }),
    getTagsQuery: () => ({ queryKey: queryKeys.tags.all(), queryFn: async () => ["Japanese", "verbs"] }),
    getAttachmentsQuery: (ids: Attachment["id"][]) => ({
      queryKey: queryKeys.attachments.rows(ids),
      queryFn: () => readAttachments(ids),
    }),
  } as unknown as Queries;
  const store = createStore();
  store.set(queriesAtom, queries);
  store.set(langAtom, "en");
  const queryClient = createQueryClient();
  const controls = document.createElement("div");
  document.body.append(controls);

  render(
    <I18nProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <JotaiProvider store={store}>
          <CardsTable deckId={deck.id} withSubdecks={withSubdecks} controlsNode={controls} />
        </JotaiProvider>
      </QueryClientProvider>
    </I18nProvider>,
  );

  const refetchCards = async (next: Card[]) => {
    cards = next;
    await act(() => queryClient.invalidateQueries({ queryKey: queryKeys.cards.deck({ deckId: deck.id }) }));
  };

  const refetchTemplates = () => act(() => queryClient.invalidateQueries({ queryKey: queryKeys.templates.all() }));

  return {
    controls,
    refetchCards,
    refetchTemplates,
    deleteCards,
    resetCards,
    setDueDates,
    setSuspended,
    updateTags,
    readAttachments,
    queryClient,
  };
}

function attachment(id: Attachment["id"], mime: CardMediaMime): Attachment {
  return { id, mime, size: 1, width: null, height: null, createdAt: new Date(0) };
}

function createCards(count: number) {
  return Array.from({ length: count }, (_, i) =>
    createCard({
      id: testId(100 + i),
      content: {
        [SEED_TEMPLATE_TYPE_FRONT_FIELD_ID]: { text: `card ${i + 1}` },
        [SEED_TEMPLATE_TYPE_BACK_FIELD_ID]: { text: "answer" },
      },
      createdAt: new Date(2024, 0, 1, 0, i),
    }),
  );
}

function createQuestionTemplate() {
  return createTemplate({
    id: testId(2),
    title: "Question and answer",
    content: {
      fields: [
        { id: testId(201), title: "Question", type: "text", isRequired: true },
        { id: testId(202), title: "Answer", type: "text", isRequired: true },
      ],
      layouts: [
        {
          id: "01900000-0000-7000-8000-0000000000a1",
          title: "Card 1",
          items: [
            { field: testId(201), operation: "display" },
            { field: testId(202), operation: "reveal" },
          ],
        },
      ],
    },
  });
}

function bodyRowTexts() {
  return [...document.querySelectorAll("tbody tr")].map((row) => row.textContent ?? "");
}

// Footer: "<start> - <end>", the records label, then the filtered count.
function footerRange() {
  const label = screen.getByText("table.pagination.records.label");
  const [start, , end] = [...(label.previousElementSibling?.children ?? [])].map((span) => span.textContent);
  return [start, end, label.nextElementSibling?.textContent];
}

async function goToLastPage() {
  fireEvent.click(await screen.findByRole("button", { name: "table.pagination.buttons.last" }));
}

describe("CardsTable pagination", () => {
  it("moves to the new last page when a refetch drops the current one", async () => {
    const cards = createCards(40);
    const { refetchCards } = setup(cards);
    await waitFor(() => expect(bodyRowTexts()).toHaveLength(15));
    await goToLastPage();
    await waitFor(() => expect(footerRange()).toEqual(["31", "40", "40"]));

    await refetchCards(cards.slice(0, 20));

    await waitFor(() => expect(footerRange()).toEqual(["16", "20", "20"]));
    expect(bodyRowTexts()).toHaveLength(5);
    expect(bodyRowTexts()[0]).toContain("card 16");
  });
});

function selectAll() {
  fireEvent.click(document.querySelector<HTMLInputElement>("thead input[type=checkbox]")!);
}

function rowCheckbox(text: string) {
  const row = [...document.querySelectorAll("tbody tr")].find((tr) => tr.textContent?.includes(text));
  return row!.querySelector<HTMLInputElement>("input[type=checkbox]")!;
}

function selectionCount() {
  return screen.getByText("cards-table.selection.label").previousElementSibling?.textContent;
}

async function bulkDelete() {
  fireEvent.click(screen.getByRole("button", { name: /cards-table.selection.delete.trigger/ }));
  fireEvent.click(await screen.findByRole("button", { name: "cards-table.selection.delete.confirm" }));
}

function resetTrigger() {
  return screen.getByRole("button", { name: /cards-table.selection.reset.trigger/ });
}

function toggleFilter(controls: HTMLElement, title: string) {
  fireEvent.click(within(controls).getByRole("button", { name: "cards-table.filters.trigger" }));
  fireEvent.click(screen.getByRole("checkbox", { name: title }));
  fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
}

describe("CardsTable selection", () => {
  it("bulk deletes only the selected cards that the search shows", async () => {
    const cards = createCards(3);
    const { controls, deleteCards } = setup(cards);
    await waitFor(() => expect(bodyRowTexts()).toHaveLength(3));
    selectAll();

    fireEvent.change(within(controls).getByRole("searchbox"), { target: { value: "card 1" } });
    await waitFor(() => expect(bodyRowTexts()).toHaveLength(1));
    expect(selectionCount()).toBe("1");
    await bulkDelete();

    await waitFor(() => expect(deleteCards).toHaveBeenCalledTimes(1));
    expect(deleteCards.mock.calls[0][0]).toEqual({ ids: [cards[0].entryId] });
  });

  // WHY: a tag no entry carries any more leaves the library (ENTRIES.md §Tags).
  it("refreshes the tag library after a delete", async () => {
    const { deleteCards, queryClient } = setup(createCards(1));
    await waitFor(() => expect(bodyRowTexts()).toHaveLength(1));
    selectAll();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");

    await bulkDelete();

    await waitFor(() => expect(deleteCards).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: queryKeys.tags.all() }));
  });

  it("names the select-all checkbox, and each row's checkbox by the card's first field", async () => {
    const [named, blank] = createCards(2);
    setup([named!, { ...blank!, content: { [SEED_TEMPLATE_TYPE_FRONT_FIELD_ID]: { text: " " } } }]);
    await waitFor(() => expect(bodyRowTexts()).toHaveLength(2));

    expect(screen.getByRole("checkbox", { name: "cards-table.select.page" })).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: "cards-table.select.row card 1" })).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: "cards-table.select.row-untitled" })).toBeTruthy();
  });

  it("puts a long first field on one line and cuts it to 64 characters in its row's checkbox name", async () => {
    const [long] = createCards(1);
    const text = `${"a".repeat(30)}\n\n${"b".repeat(30)} 😀${"c".repeat(40)}`;
    setup([{ ...long!, content: { [SEED_TEMPLATE_TYPE_FRONT_FIELD_ID]: { text } } }]);
    await waitFor(() => expect(bodyRowTexts()).toHaveLength(1));

    const front = `${"a".repeat(30)} ${"b".repeat(30)} 😀…`;
    expect(Array.from(front)).toHaveLength(64);
    expect(screen.getByRole("checkbox", { name: `cards-table.select.row ${front}` })).toBeTruthy();
  });

  it("keeps cards hidden by the template filter selected but out of the bulk delete", async () => {
    const t1 = createTemplate();
    const t2 = createQuestionTemplate();
    const [first, second] = createCards(2);
    const other = createCard({
      id: testId(200),
      templateId: t2.id,
      content: { [testId(201)]: { text: "other question" }, [testId(202)]: { text: "other answer" } },
    });
    const { controls, deleteCards } = setup([first, second, other], { templates: [t1, t2] });
    await waitFor(() => expect(bodyRowTexts()).toHaveLength(3));
    selectAll();

    toggleFilter(controls, t1.title);
    await waitFor(() => expect(bodyRowTexts()).toHaveLength(2));
    expect(selectionCount()).toBe("2");

    toggleFilter(controls, t1.title);
    await waitFor(() => expect(bodyRowTexts()).toHaveLength(3));
    expect(rowCheckbox("other question").checked).toBe(true);

    toggleFilter(controls, t1.title);
    await waitFor(() => expect(bodyRowTexts()).toHaveLength(2));
    await bulkDelete();

    await waitFor(() => expect(deleteCards).toHaveBeenCalledTimes(1));
    expect(deleteCards.mock.calls[0][0]).toEqual({ ids: [first.entryId, second.entryId] });
  });
});

describe("CardsTable selection of one entry's cards", () => {
  it("deletes the entry once when several of its cards are selected", async () => {
    const [first, second] = createCards(2).map((card) => ({ ...card, entryId: testId(300) }));
    const { deleteCards } = setup([first, second]);
    await waitFor(() => expect(bodyRowTexts()).toHaveLength(2));
    selectAll();
    await bulkDelete();

    await waitFor(() => expect(deleteCards).toHaveBeenCalledTimes(1));
    expect(deleteCards.mock.calls[0][0]).toEqual({ ids: [testId(300)] });
  });
});

describe("CardsTable selection reset", () => {
  it("resets the graded cards the search shows, after confirming their count, and clears the selection", async () => {
    const [learning, untouched, review, hidden] = createCards(4).map((card, index) => ({
      ...card,
      state: [1, 0, 2, 2][index]!,
    }));
    hidden.content = { ...hidden.content, [SEED_TEMPLATE_TYPE_FRONT_FIELD_ID]: { text: "other" } };
    const { controls, resetCards } = setup([learning, untouched, review, hidden]);
    await waitFor(() => expect(bodyRowTexts()).toHaveLength(4));
    selectAll();

    fireEvent.change(within(controls).getByRole("searchbox"), { target: { value: "card" } });
    await waitFor(() => expect(bodyRowTexts()).toHaveLength(3));
    fireEvent.click(resetTrigger());
    expect(await screen.findByText("cards-table.selection.reset.message 2")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "cards-table.selection.reset.confirm" }));

    await waitFor(() => expect(resetCards).toHaveBeenCalledTimes(1));
    expect(resetCards.mock.calls[0][0]).toEqual({ ids: [learning.id, review.id] });
    await waitFor(() => expect(screen.queryByText("cards-table.selection.label")).toBeNull());
  });

  it("sets the due date of the selected graded cards, once the days are valid, and clears the selection", async () => {
    const [learning, untouched, review] = createCards(3).map((card, index) => ({ ...card, state: [1, 0, 2][index]! }));
    const { setDueDates } = setup([learning, untouched, review]);
    await waitFor(() => expect(bodyRowTexts()).toHaveLength(3));
    selectAll();

    fireEvent.click(screen.getByRole("button", { name: /set-due-date.trigger/ }));
    expect(await screen.findByText("cards-table.selection.due-date.message 2")).toBeTruthy();
    const days = screen.getByRole("textbox", { name: "set-due-date.days.label" });
    fireEvent.change(days, { target: { value: "10-3" } });
    expect(screen.getByRole("button", { name: "set-due-date.confirm" })).toHaveProperty("disabled", true);
    fireEvent.change(days, { target: { value: "7" } });
    fireEvent.click(screen.getByRole("button", { name: "set-due-date.confirm" }));

    await waitFor(() => expect(setDueDates).toHaveBeenCalledTimes(1));
    const { cards } = setDueDates.mock.calls[0][0];
    expect(cards.map(({ id }) => id)).toEqual([learning.id, review.id]);
    const daysAhead = (cards[0].dueAt.getTime() - Date.now()) / 86_400_000;
    expect(daysAhead).toBeGreaterThan(5.9);
    expect(daysAhead).toBeLessThan(7.1);
    await waitFor(() => expect(screen.queryByText("cards-table.selection.label")).toBeNull());
  });

  it("suspends a mixed selection, unsuspends one that is all suspended, and keeps the selection", async () => {
    const [first, second] = createCards(2);
    const { controls, setSuspended } = setup([{ ...first!, isSuspended: true }, second!]);
    await waitFor(() => expect(bodyRowTexts()).toHaveLength(2));
    selectAll();

    fireEvent.click(screen.getByRole("button", { name: "suspend-cards.suspend" }));
    await waitFor(() => expect(setSuspended).toHaveBeenCalledTimes(1));
    const call = setSuspended.mock.calls[0]![0];
    expect(call.isSuspended).toBe(true);
    expect([...call.ids].sort()).toEqual([first!.id, second!.id]);
    expect(selectionCount()).toBe("2");

    fireEvent.change(within(controls).getByRole("searchbox"), { target: { value: "card 1" } });
    await waitFor(() => expect(bodyRowTexts()).toHaveLength(1));
    fireEvent.click(screen.getByRole("button", { name: "suspend-cards.unsuspend" }));
    await waitFor(() => expect(setSuspended).toHaveBeenCalledTimes(2));
    expect(setSuspended.mock.calls[1]![0]).toEqual({ ids: [first!.id], isSuspended: false });
  });

  it("marks suspended cards, and filters by them", async () => {
    const [first, second] = createCards(2);
    const { controls } = setup([{ ...first!, isSuspended: true }, second!]);
    await waitFor(() => expect(bodyRowTexts()).toHaveLength(2));
    expect(screen.getAllByText("card.suspended")).toHaveLength(1);

    toggleFilter(controls, "cards-table.filters.suspended.values.false");
    await waitFor(() => expect(bodyRowTexts()).toHaveLength(1));
    expect(screen.queryByText("card.suspended")).toBeNull();

    toggleFilter(controls, "cards-table.filters.suspended.values.false");
    toggleFilter(controls, "cards-table.filters.suspended.values.true");
    await waitFor(() => expect(screen.queryByText("card.suspended")).toBeTruthy());
    expect(bodyRowTexts()).toHaveLength(1);
  });

  it("disables the reset and the due date while every selected card is New", async () => {
    setup(createCards(2));
    await waitFor(() => expect(bodyRowTexts()).toHaveLength(2));
    selectAll();

    expect(resetTrigger()).toHaveProperty("disabled", true);
    expect(screen.getByRole("button", { name: /set-due-date.trigger/ })).toHaveProperty("disabled", true);
  });
});

function headerTexts() {
  return [...document.querySelectorAll("thead th")].map((th) => th.textContent?.trim()).filter(Boolean);
}

describe("CardsTable content columns", () => {
  it("names the columns and the template filter after the cards' templates, not the deck's", async () => {
    const t1 = createTemplate();
    const t2 = createQuestionTemplate();
    const { controls } = setup(createCards(2), { templates: [t1, t2], deckTemplateId: t2.id });
    await waitFor(() => expect(bodyRowTexts()).toHaveLength(2));

    expect(headerTexts().slice(0, 2)).toEqual(["Front", "Back"]);
    fireEvent.click(within(controls).getByRole("button", { name: "cards-table.filters.trigger" }));
    await screen.findByRole("dialog");
    expect(screen.queryByText("cards-table.filters.template")).toBeNull();
  });

  // WHY: markdownToPlainText has its own tests in @koloda/srs. These cover what only the table decides:
  // which reading each card's field gets, and that search reads the same value the cell shows.
  it("shows a markdown field as plain text and a text field as written, each by its own card's template", async () => {
    const markdownTemplate = createTemplate();
    markdownTemplate.content.fields[0].type = "markdown";
    const textTemplate = createQuestionTemplate();
    const attachmentId = "0123456789abcdef".repeat(4);
    const markdownCard = createCard({
      id: testId(300),
      content: {
        [SEED_TEMPLATE_TYPE_FRONT_FIELD_ID]: { text: `# Capital\n\n**Paris** ![map](attachment:${attachmentId})` },
      },
    });
    const textCard = createCard({
      id: testId(301),
      templateId: textTemplate.id,
      content: { [testId(201)]: { text: "**not** markdown" }, [testId(202)]: { text: "plain" } },
    });
    const { controls } = setup([markdownCard, textCard], { templates: [markdownTemplate, textTemplate] });
    await waitFor(() => expect(bodyRowTexts()).toHaveLength(2));

    const [markdownRow, textRow] = [...document.querySelectorAll<HTMLElement>("tbody tr")];
    expect(markdownRow.textContent).toContain("Capital Paris");
    expect(markdownRow.textContent).not.toContain(attachmentId);
    expect(within(markdownRow).getByRole("img", { name: "cards-table.content.image" })).toBeTruthy();
    expect(textRow.textContent).toContain("**not** markdown");
    expect(within(textRow).queryByRole("img")).toBeNull();

    const search = within(controls).getByRole("searchbox");
    fireEvent.change(search, { target: { value: "capital paris" } });
    await waitFor(() => expect(bodyRowTexts()).toHaveLength(1));
    expect(bodyRowTexts()[0]).toContain("Capital Paris");

    fireEvent.change(search, { target: { value: "**" } });
    await waitFor(() => expect(bodyRowTexts()).toHaveLength(1));
    expect(bodyRowTexts()[0]).toContain("**not** markdown");

    fireEvent.change(search, { target: { value: attachmentId.slice(0, 8) } });
    await waitFor(() => expect(bodyRowTexts()).toHaveLength(0));
  });

  it("shows each reference's kind icon from one batch per page, and the image icon for one with no row", async () => {
    const template = createTemplate();
    template.content.fields[0].type = "markdown";
    const [audioId, imageId, videoId, missingId] = ["a", "b", "c", "d"].map((digit) => digit.repeat(64));
    const ref = (id: string) => `![](attachment:${id})`;
    const cards = [
      createCard({
        id: testId(300),
        content: { [SEED_TEMPLATE_TYPE_FRONT_FIELD_ID]: { text: `${ref(audioId)} and ${ref(imageId)}` } },
      }),
      createCard({
        id: testId(301),
        content: { [SEED_TEMPLATE_TYPE_FRONT_FIELD_ID]: { text: `${ref(videoId)} or ${ref(missingId)}` } },
      }),
    ];
    const { readAttachments } = setup(cards, {
      templates: [template],
      attachments: [
        attachment(audioId, "audio/ogg"),
        attachment(imageId, "image/png"),
        attachment(videoId, "video/mp4"),
      ],
    });

    const audioRow = (await screen.findByRole("img", { name: "cards-table.content.audio" })).closest(
      "tr",
    ) as HTMLElement;
    const videoRow = screen.getByRole("img", { name: "cards-table.content.video" }).closest("tr") as HTMLElement;

    const labels = (row: HTMLElement) =>
      within(row)
        .getAllByRole("img")
        .map((icon) => icon.getAttribute("aria-label"));
    expect(labels(audioRow)).toEqual(["cards-table.content.audio", "cards-table.content.image"]);
    expect(labels(videoRow)).toEqual(["cards-table.content.video", "cards-table.content.image"]);
    expect(audioRow.textContent).toContain(" and ");
    expect(readAttachments.mock.calls).toEqual([[[audioId, imageId, videoId, missingId]]]);
  });

  it("names the columns after the deck's template while the deck has no cards", async () => {
    const t2 = createQuestionTemplate();
    setup([], { templates: [createTemplate(), t2], deckTemplateId: t2.id });

    await waitFor(() => expect(headerTexts().slice(0, 2)).toEqual(["Question", "Answer"]));
  });
});

function showColumn(controls: HTMLElement, title: string) {
  fireEvent.click(within(controls).getByRole("button", { name: "cards-table.columns-menu.trigger" }));
  fireEvent.click(screen.getByRole("checkbox", { name: title }));
  fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
}

function columnTexts(title: string) {
  const index = [...document.querySelectorAll("thead th")].findIndex((th) => th.textContent?.trim() === title);
  return [...document.querySelectorAll("tbody tr")].map((row) => row.children[index]?.textContent);
}

function sortBy(title: string) {
  fireEvent.click(screen.getByText(title, { selector: "thead th *" }));
}

describe("CardsTable scheduling columns", () => {
  const lastReviewedAt = new Date(2024, 0, 1);

  it("shows a graded card's review totals and interval, and a dash for an untouched card", async () => {
    const reviewed = createCard({
      id: testId(400),
      state: 2,
      dueAt: new Date(2024, 0, 4),
      lastReviewedAt,
    });
    const learning = createCard({
      id: testId(401),
      state: 1,
      dueAt: new Date(2024, 0, 1, 0, 10),
      lastReviewedAt,
    });
    const untouched = createCard({ id: testId(402) });
    const { controls } = setup([reviewed, learning, untouched], {
      reviewTotals: [{ cardId: reviewed.id, count: 4, time: 90_000 }],
    });
    await waitFor(() => expect(bodyRowTexts()).toHaveLength(3));

    for (const title of [
      "cards.table.columns.reviews",
      "cards.table.columns.interval",
      "cards.table.columns.time",
      "cards.table.columns.average-time",
    ]) {
      showColumn(controls, title);
    }

    // WHY: a graded card the read has no row for has reviews that are all ignored: 0, and no average.
    await waitFor(() => expect(columnTexts("cards.table.columns.reviews")).toEqual(["4", "0", "—"]));
    expect(columnTexts("cards.table.columns.interval")).toEqual(["3 days", "10 minutes", "—"]);
    expect(columnTexts("cards.table.columns.time")).toEqual([
      "statistics.time.minutes 1.5",
      "statistics.time.minutes 0.0",
      "—",
    ]);
    expect(columnTexts("cards.table.columns.average-time")).toEqual(["statistics.time.seconds 22.5", "—", "—"]);
  });

  it("shows a due date set before the last grade as a zero interval", async () => {
    const overdue = createCard({
      id: testId(410),
      state: 2,
      dueAt: new Date(2024, 0, 1, 5),
      lastReviewedAt: new Date(2024, 0, 1, 15),
    });
    const { controls } = setup([overdue]);
    await waitFor(() => expect(bodyRowTexts()).toHaveLength(1));

    showColumn(controls, "cards.table.columns.interval");

    expect(columnTexts("cards.table.columns.interval")).toEqual(["0 seconds"]);
  });

  it("sorts an untouched card last in both directions", async () => {
    const cards = [
      createCard({ id: testId(410) }),
      createCard({ id: testId(411), state: 2, lapses: 1, dueAt: lastReviewedAt, lastReviewedAt }),
      createCard({ id: testId(412), state: 2, lapses: 5, dueAt: lastReviewedAt, lastReviewedAt }),
    ];
    const { controls } = setup(cards);
    await waitFor(() => expect(bodyRowTexts()).toHaveLength(3));
    showColumn(controls, "cards.table.columns.lapses");

    sortBy("cards.table.columns.lapses");
    await waitFor(() => expect(columnTexts("cards.table.columns.lapses")).toEqual(["5", "1", "—"]));

    sortBy("cards.table.columns.lapses");
    await waitFor(() => expect(columnTexts("cards.table.columns.lapses")).toEqual(["1", "5", "—"]));
  });
});

describe("CardsTable refetch", () => {
  // WHY: a card save refreshes templates too (cache-refresh), while the editor dialog in the row is open.
  it("keeps a row's open dialog when the cards' template is refetched", async () => {
    const { refetchTemplates } = setup(createCards(1));
    fireEvent.click(await screen.findByRole("button", { name: "delete-card.trigger" }));
    await screen.findByRole("dialog");

    await refetchTemplates();

    expect(screen.queryByRole("dialog")).not.toBeNull();
  });
});

describe("CardsTable with subdecks", () => {
  it("names each card's deck in a column of its own", async () => {
    const [own, below] = createCards(2);
    setup([own!, { ...below!, deckId: testId(50) }], { withSubdecks: true });

    expect(await screen.findByRole("columnheader", { name: /cards.table.columns.deck/ })).toBeTruthy();
    expect(await screen.findByText("Subdeck")).toBeTruthy();
  });

  it("does not match a deck title in search", async () => {
    const [own, below] = createCards(2);
    const { controls } = setup([own!, { ...below!, deckId: testId(50) }], { withSubdecks: true });
    await waitFor(() => expect(bodyRowTexts()).toHaveLength(2));

    fireEvent.change(within(controls).getByRole("searchbox"), { target: { value: "Subdeck" } });

    await waitFor(() => expect(bodyRowTexts()).toHaveLength(0));
  });

  it("has no deck column for the deck's own cards", async () => {
    setup(createCards(1));

    await screen.findByText("card 1");
    expect(screen.queryByRole("columnheader", { name: /cards.table.columns.deck/ })).toBeNull();
  });
});

describe("CardsTable layouts", () => {
  const BACKWARD = "01a08376-dc00-7000-8000-00000000b001";

  function twoLayoutTemplate() {
    const template = createTemplate();
    template.content.layouts[0]!.title = "Forward";
    template.content.layouts.push({ ...template.content.layouts[0]!, id: BACKWARD, title: "Backward" });
    return template;
  }

  it("names each card's layout and filters by it when a template has several layouts", async () => {
    const template = twoLayoutTemplate();
    const [forward, backward] = createCards(2);
    const cards = [forward!, { ...backward!, entryId: forward!.entryId, layoutId: BACKWARD }];
    const { controls } = setup(cards, { templates: [template] });
    await waitFor(() => expect(bodyRowTexts()).toHaveLength(2));

    expect(headerTexts()).toContain("cards.table.columns.layout");
    expect(screen.getAllByRole("cell", { name: "Backward" })).toHaveLength(1);

    toggleFilter(controls, "Backward");
    await waitFor(() => expect(bodyRowTexts()).toHaveLength(1));
    expect(screen.getByRole("cell", { name: "Backward" })).toBeTruthy();
  });

  it("does not match a layout title in search", async () => {
    const template = twoLayoutTemplate();
    const [forward, backward] = createCards(2);
    const { controls } = setup([forward!, { ...backward!, layoutId: BACKWARD }], { templates: [template] });
    await waitFor(() => expect(bodyRowTexts()).toHaveLength(2));

    fireEvent.change(within(controls).getByRole("searchbox"), { target: { value: "Backward" } });

    await waitFor(() => expect(bodyRowTexts()).toHaveLength(0));
  });

  it("shows no layout column or filter when every template has one layout", async () => {
    const { controls } = setup(createCards(2));
    await waitFor(() => expect(bodyRowTexts()).toHaveLength(2));

    expect(headerTexts()).not.toContain("cards.table.columns.layout");
    fireEvent.click(within(controls).getByRole("button", { name: "cards-table.filters.trigger" }));
    await screen.findByRole("dialog");
    expect(screen.queryByText("cards-table.filters.layout")).toBeNull();
  });
});

describe("CardsTable tags", () => {
  function taggedCards() {
    const [grammar, kanji, untagged] = createCards(3);
    return [{ ...grammar!, tags: ["japanese::grammar"] }, { ...kanji!, tags: ["Japanese::kanji", "verbs"] }, untagged!];
  }

  function openFilters(controls: HTMLElement) {
    fireEvent.click(within(controls).getByRole("button", { name: "cards-table.filters.trigger" }));
  }

  it("filters by a parent tag with its children, and by a child alone", async () => {
    const { controls } = setup(taggedCards());
    await waitFor(() => expect(bodyRowTexts()).toHaveLength(3));

    openFilters(controls);
    expect(screen.getAllByRole("checkbox").map((box) => box.getAttribute("aria-label"))).toEqual(
      expect.arrayContaining(["japanese", "japanese::grammar", "Japanese::kanji", "verbs"]),
    );
    fireEvent.click(screen.getByRole("checkbox", { name: "japanese" }));
    await waitFor(() => expect(bodyRowTexts()).toHaveLength(2));

    fireEvent.click(screen.getByRole("checkbox", { name: "japanese" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Japanese::kanji" }));
    await waitFor(() => expect(bodyRowTexts()).toHaveLength(1));
    expect(bodyRowTexts()[0]).toContain("card 2");
  });

  it("shows every card again after a reset", async () => {
    const { controls } = setup(taggedCards());
    await waitFor(() => expect(bodyRowTexts()).toHaveLength(3));
    openFilters(controls);
    fireEvent.click(screen.getByRole("checkbox", { name: "verbs" }));
    await waitFor(() => expect(bodyRowTexts()).toHaveLength(1));

    fireEvent.click(screen.getByRole("button", { name: "cards-table.filters.reset" }));

    await waitFor(() => expect(bodyRowTexts()).toHaveLength(3));
    expect(screen.getByRole("checkbox", { name: "verbs" })).toHaveProperty("checked", false);
  });

  it("offers no tag filter when no card has tags", async () => {
    const { controls } = setup(createCards(2));
    await waitFor(() => expect(bodyRowTexts()).toHaveLength(2));
    openFilters(controls);
    await screen.findByRole("dialog");

    expect(screen.queryByText("cards-table.filters.tags")).toBeNull();
  });

  it("lists a card's tags in a column that starts hidden and that search does not match", async () => {
    const { controls } = setup(taggedCards());
    await waitFor(() => expect(bodyRowTexts()).toHaveLength(3));
    expect(headerTexts()).not.toContain("cards.table.columns.tags");

    showColumn(controls, "cards.table.columns.tags");

    expect(columnTexts("cards.table.columns.tags")).toEqual(["japanese::grammar", "Japanese::kanji verbs", ""]);
    fireEvent.change(within(controls).getByRole("searchbox"), { target: { value: "verbs" } });
    await waitFor(() => expect(bodyRowTexts()).toHaveLength(0));
  });
});

describe("CardsTable filters whose choice is gone", () => {
  it("stops filtering by a template once its cards are gone", async () => {
    const t1 = createTemplate();
    const t2 = createQuestionTemplate();
    const [first, second] = createCards(2);
    const other = createCard({
      id: testId(200),
      templateId: t2.id,
      content: { [testId(201)]: { text: "other question" }, [testId(202)]: { text: "other answer" } },
    });
    const { controls, refetchCards } = setup([first!, second!, other], { templates: [t1, t2] });
    await waitFor(() => expect(bodyRowTexts()).toHaveLength(3));
    toggleFilter(controls, t2.title);
    await waitFor(() => expect(bodyRowTexts()).toHaveLength(1));

    await refetchCards([first!, second!]);

    await waitFor(() => expect(bodyRowTexts()).toHaveLength(2));
  });

  it("stops filtering by a layout once its template has one layout", async () => {
    const template = createTemplate();
    template.content.layouts.push({ ...template.content.layouts[0]!, id: testId(300), title: "Backward" });
    const [forward, backward] = createCards(2);
    const cards = [forward!, { ...backward!, entryId: forward!.entryId, layoutId: testId(300) }];
    const { controls, refetchCards, refetchTemplates } = setup(cards, { templates: [template] });
    await waitFor(() => expect(bodyRowTexts()).toHaveLength(2));
    toggleFilter(controls, "Backward");
    await waitFor(() => expect(bodyRowTexts()).toHaveLength(1));

    template.content.layouts.pop();
    await refetchTemplates();
    await refetchCards([forward!]);

    await waitFor(() => expect(bodyRowTexts()).toHaveLength(1));
    expect(bodyRowTexts()[0]).toContain("card 1");
  });

  it("stops filtering by a tag once no card has it", async () => {
    const [verbs, plain] = createCards(2);
    const { controls, refetchCards } = setup([{ ...verbs!, tags: ["verbs"] }, plain!]);
    await waitFor(() => expect(bodyRowTexts()).toHaveLength(2));
    toggleFilter(controls, "verbs");
    await waitFor(() => expect(bodyRowTexts()).toHaveLength(1));

    await refetchCards([verbs!, plain!]);

    await waitFor(() => expect(bodyRowTexts()).toHaveLength(2));
  });
});

describe("CardsTable selection tags", () => {
  // Two cards of one entry, and a card of another entry left out of the selection.
  function entryCards() {
    const [forward, backward, other] = createCards(3);
    return [
      { ...forward!, entryId: testId(300), tags: ["japanese::grammar"] },
      { ...backward!, entryId: testId(300), tags: ["japanese::grammar"] },
      { ...other!, tags: ["nouns"] },
    ];
  }

  async function selectEntry() {
    await waitFor(() => expect(bodyRowTexts()).toHaveLength(3));
    fireEvent.click(rowCheckbox("card 1"));
    fireEvent.click(rowCheckbox("card 2"));
  }

  it("adds tags to each selected entry once", async () => {
    const { updateTags } = setup(entryCards());
    await selectEntry();

    fireEvent.click(screen.getByRole("button", { name: /cards-table.selection.tags.add.trigger/ }));
    const input = await screen.findByRole("combobox", { name: "cards-table.selection.tags.add.label" });
    fireEvent.change(input, { target: { value: "exam " } });
    fireEvent.click(screen.getByRole("button", { name: "cards-table.selection.tags.add.confirm" }));

    await waitFor(() => expect(updateTags).toHaveBeenCalledTimes(1));
    expect(updateTags.mock.calls[0][0]).toEqual({ ids: [testId(300)], add: ["exam"], remove: [] });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("removes tags from each selected entry once, suggesting only the tags the selection carries", async () => {
    const { updateTags } = setup(entryCards());
    await selectEntry();

    fireEvent.click(screen.getByRole("button", { name: /cards-table.selection.tags.remove.trigger/ }));
    const input = await screen.findByRole("combobox", { name: "cards-table.selection.tags.remove.label" });
    act(() => input.focus());
    fireEvent.change(input, { target: { value: "n" } });
    expect(screen.queryByRole("listbox")).toBeNull();
    fireEvent.change(input, { target: { value: "jap" } });
    fireEvent.click(await screen.findByRole("option", { name: "japanese::grammar" }));
    fireEvent.click(screen.getByRole("button", { name: "cards-table.selection.tags.remove.confirm" }));

    await waitFor(() => expect(updateTags).toHaveBeenCalledTimes(1));
    expect(updateTags.mock.calls[0][0]).toEqual({ ids: [testId(300)], add: [], remove: ["japanese::grammar"] });
  });
});
