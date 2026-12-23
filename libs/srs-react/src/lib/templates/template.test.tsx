import { langAtom, queriesAtom, queryKeys } from "@koloda/core-react";
import type { Queries } from "@koloda/core-react";
import type { Template as TemplateType, UpdateTemplateData } from "@koloda/srs";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import type { PropsWithChildren } from "react";
import { describe, expect, it, vi } from "vitest";
import { createQueryClient, createTemplate } from "../../test/test-helpers";
import { Template } from "./template";

vi.mock("@tanstack/react-router", () => ({
  Link: () => null,
  useNavigate: () => () => {},
}));

// WHY: the form timestamps use the `Trans` macro, which the test config does not compile.
vi.mock("@lingui/react/macro", () => ({ Trans: ({ children }: PropsWithChildren) => <>{children}</> }));

i18n.loadAndActivate({ locale: "en", messages: {} });

function renderTemplate(template: TemplateType, newCards = 0) {
  const save = vi.fn(async ({ values }: UpdateTemplateData) => ({ ...template, ...values }));
  const countNewCards = vi.fn(async () => newCards);
  const idle = () => ({ mutationFn: async () => undefined });
  const queries = {
    getSettingsQuery: (name: "hotkeys") => ({ queryKey: queryKeys.settings.detail(name), queryFn: async () => null }),
    getTemplateQuery: (id: string) => ({ queryKey: queryKeys.templates.detail(id), queryFn: async () => template }),
    getTemplateDecksQuery: (id: string) => ({ queryKey: queryKeys.templates.decks(id), queryFn: async () => [] }),
    countNewCardsQuery: (data: { id: string; layouts: unknown[] }) => ({
      queryKey: ["new_cards", data],
      queryFn: () => countNewCards(),
    }),
    updateTemplateMutation: () => ({ mutationFn: save }),
    deleteTemplateMutation: idle,
    cloneTemplateMutation: idle,
  } as unknown as Queries;
  const store = createStore();
  store.set(queriesAtom, queries);
  store.set(langAtom, "en");
  const queryClient = createQueryClient();
  queryClient.setQueryData(queryKeys.templates.detail(template.id), template);
  const { container } = render(
    <I18nProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <JotaiProvider store={store}>
          <Template id={template.id} />
        </JotaiProvider>
      </QueryClientProvider>
    </I18nProvider>,
  );
  const submit = async () => {
    fireEvent.submit(container.querySelector("form")!);
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    return save.mock.calls[0]![0].values.content.layouts;
  };
  return { queryClient, save, countNewCards, submit };
}

function layoutGroup(number: number) {
  return screen.getByRole("region", { name: `template.layout.group.label.${number}` });
}

const SECOND_LAYOUT_ID = "01900000-0000-7000-8000-0000000000a2";

function twoLayoutTemplate(isLocked: boolean) {
  const template = createTemplate({ isLocked });
  const first = template.content.layouts[0]!;
  template.content.layouts.push({ ...first, id: SECOND_LAYOUT_ID, title: "Card 2" });
  return template;
}

describe("Template fields", () => {
  it("names each row's delete button and drag handle by its place", async () => {
    renderTemplate(twoLayoutTemplate(false));
    await screen.findByRole("region", { name: "template.layout.group.label.2" });

    for (const name of [
      "template.fields.delete-item.label.2",
      "template.fields.drag-handle.label.2",
      "template.layout.drag-handle.label.2.1",
    ]) {
      expect(screen.getByRole("button", { name })).toBeTruthy();
    }
  });
});

describe("Template layouts", () => {
  it("adds a layout with every field, the first displayed and the rest revealed", async () => {
    const template = createTemplate();
    const { submit } = renderTemplate(template);
    await screen.findByRole("region", { name: "template.layout.group.label.1" });

    fireEvent.click(screen.getByRole("button", { name: "template.layout.add" }));

    const layouts = await submit();
    expect(layouts).toHaveLength(2);
    expect(layouts[1].id).not.toBe(template.content.layouts[0]!.id);
    expect(layouts[1].items).toEqual(
      template.content.fields.map((field, i) => ({ field: field.id, operation: i === 0 ? "display" : "reveal" })),
    );
  });

  it("renames and reorders layouts", async () => {
    const template = twoLayoutTemplate(false);
    const { submit } = renderTemplate(template);
    await screen.findByRole("region", { name: "template.layout.group.label.2" });

    fireEvent.change(within(layoutGroup(2)).getByRole("textbox", { name: "template.layout.inputs.title.label.2" }), {
      target: { value: "Backward" },
    });
    fireEvent.click(screen.getByRole("button", { name: "template.layout.move-up.label.2" }));

    const layouts = await submit();
    expect(layouts.map((layout: { id: string; title: string }) => [layout.id, layout.title])).toEqual([
      [SECOND_LAYOUT_ID, "Backward"],
      [template.content.layouts[0]!.id, template.content.layouts[0]!.title],
    ]);
  });

  it("removes a layout while unlocked, but not the last one", async () => {
    const template = twoLayoutTemplate(false);
    const { submit } = renderTemplate(template);
    await screen.findByRole("region", { name: "template.layout.group.label.2" });

    fireEvent.click(screen.getByRole("button", { name: "template.layout.delete.label.2" }));

    expect(screen.getByRole("button", { name: "template.layout.delete.label.1" })).toHaveProperty("disabled", true);
    const layouts = await submit();
    expect(layouts.map((layout: { id: string }) => layout.id)).toEqual([template.content.layouts[0]!.id]);
  });

  it("keeps a locked template's stored layouts, and removes one added since", async () => {
    const template = twoLayoutTemplate(true);
    renderTemplate(template);
    await screen.findByRole("region", { name: "template.layout.group.label.2" });

    expect(screen.getByRole("button", { name: "template.layout.delete.label.1" })).toHaveProperty("disabled", true);
    expect(screen.getByRole("button", { name: "template.layout.delete.label.2" })).toHaveProperty("disabled", true);

    fireEvent.click(screen.getByRole("button", { name: "template.layout.add" }));
    const added = await screen.findByRole("button", { name: "template.layout.delete.label.3" });
    expect(added).toHaveProperty("disabled", false);
  });

  it("removes a field's item from one layout and adds it back", async () => {
    const template = twoLayoutTemplate(false);
    const [front, back] = template.content.fields;
    const { submit } = renderTemplate(template);
    await screen.findByRole("region", { name: "template.layout.group.label.2" });

    fireEvent.click(screen.getByRole("button", { name: "template.layout.delete-item.label.2.1" }));
    expect(
      within(layoutGroup(2)).getByRole("button", { name: "template.layout.delete-item.label.2.1" }),
    ).toHaveProperty("disabled", true);
    fireEvent.click(within(layoutGroup(2)).getByRole("button", { name: `template.layout.add-item ${front!.title}` }));

    const layouts = await submit();
    expect(layouts[0].items).toEqual(template.content.layouts[0]!.items);
    expect(layouts[1].items.map((item: { field: string }) => item.field)).toEqual([back!.id, front!.id]);
  });

  it("says how many cards saving a locked template creates", async () => {
    renderTemplate(createTemplate({ isLocked: true }), 3);

    expect(await screen.findByText(/template\.layout\.new-cards/)).toBeTruthy();
  });

  // WHY: a locked save creates cards, and these screens count them.
  it("refreshes deck, lesson, and statistics counts after a save", async () => {
    const template = createTemplate({ isLocked: true });
    const { queryClient, submit } = renderTemplate(template, 3);
    await screen.findByRole("region", { name: "template.layout.group.label.1" });
    const counts = [
      queryKeys.decks.subtreeTotals(template.id),
      queryKeys.lessons.todayReviewTotals(),
      queryKeys.statistics.detail({}),
    ];
    for (const queryKey of counts) queryClient.setQueryData(queryKey, []);

    await submit();

    await waitFor(() =>
      expect(counts.map((queryKey) => queryClient.getQueryState(queryKey)?.isInvalidated)).toEqual([true, true, true]),
    );
  });

  it("says nothing when the save creates no card", async () => {
    const { countNewCards } = renderTemplate(createTemplate({ isLocked: true }), 0);

    await waitFor(() => expect(countNewCards).toHaveBeenCalled());
    expect(screen.queryByText(/template\.layout\.new-cards/)).toBeNull();
  });
});
