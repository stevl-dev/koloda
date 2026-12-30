import { queryKeys } from "@koloda/core-react";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react-native";
import { BACK, DECK, FRONT, renderWithQueries, returning, template, TEMPLATE_ID } from "../test/cards";
import type { Template } from "@koloda/srs";
import { TemplateEditor } from "./template-editor";

// WHY: the drag runs on Reanimated's UI runtime, which Jest lacks; these tests reorder through the handles'
// accessibility actions.
jest.mock("./draggable-row", () => {
  return {
    useDragState: () => null,
    DraggableRow: ({ handle, children }: { handle: unknown; children: (handle: unknown) => unknown }) =>
      children(handle),
  };
});

const ADDED = "01900000-0000-7000-8000-000000000213";

type RenderOptions = {
  saved?: ReturnType<typeof template> | null;
  rejection?: unknown;
  newCards?: number;
};

async function renderEditor({ saved = template({ isLocked: false }), rejection, newCards = 0 }: RenderOptions = {}) {
  // WHY: the template refetch after a save reads what the save wrote, as the database would.
  let stored = saved;
  const updateTemplate = jest.fn((data: string) => {
    if (rejection) return Promise.reject(rejection);
    const { id, values } = JSON.parse(data);
    stored = { ...stored!, ...values, id };
    return Promise.resolve(JSON.stringify(stored));
  });
  const { client } = await renderWithQueries(
    <TemplateEditor templateId={TEMPLATE_ID} onClone={jest.fn()} onDeleted={jest.fn()} />,
    {
      getTemplate: () => Promise.resolve(JSON.stringify(stored)),
      updateTemplate,
      newId: () => ADDED,
      getTemplateDecks: returning([]),
      getSettings: returning(null),
      countNewCards: returning(newCards),
    },
  );
  return { client, updateTemplate };
}

// WHY: by label, not role: a View is no accessibility element unless it is `accessible`, so the role query skips it.
function choice(group: string, label: string) {
  return within(screen.getByLabelText(group)).getByRole("radio", { name: label });
}

async function save(updateTemplate: jest.Mock) {
  await fireEvent.press(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(updateTemplate).toHaveBeenCalled());
  return JSON.parse(updateTemplate.mock.calls[0][0]);
}

describe("TemplateEditor", () => {
  it("saves the title, notes, a field's type and required flag, and a layout operation together", async () => {
    const { updateTemplate } = await renderEditor();

    await fireEvent.changeText(await screen.findByLabelText("Title"), "Words");
    await fireEvent.changeText(screen.getByLabelText("Notes"), "Nouns first");
    await fireEvent.changeText(screen.getByLabelText("Field 2 title"), "Answer");
    await fireEvent.press(choice("Field 2 type", "Markdown"));
    await fireEvent(screen.getByLabelText("Field 2 required"), "valueChange", true);
    await fireEvent.press(choice("Layout 1, row 2: Answer", "Type"));

    expect(await save(updateTemplate)).toEqual({
      id: TEMPLATE_ID,
      values: {
        title: "Words",
        notes: "Nouns first",
        content: {
          fields: [
            { id: FRONT, title: "Front", type: "markdown", isRequired: true },
            { id: BACK, title: "Answer", type: "markdown", isRequired: true },
          ],
          layouts: [
            {
              id: "01900000-0000-7000-8000-0000000000a1",
              title: "Card 1",
              items: [
                { field: FRONT, operation: "display" },
                { field: BACK, operation: "type" },
              ],
            },
          ],
        },
      },
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "Save" })).toBeDisabled());
    expect(screen.getByDisplayValue("Words")).toBeTruthy();
  });

  it("adds a field with its displayed layout item, and removing a field removes its layout item", async () => {
    const { updateTemplate } = await renderEditor();

    await fireEvent.press(await screen.findByRole("button", { name: "Add a field" }));
    await fireEvent.changeText(screen.getByLabelText("Field 3 title"), "Example");
    await fireEvent.press(screen.getByRole("button", { name: "Remove field 1" }));

    expect(screen.queryByLabelText("Layout 1, row 1: Front")).toBeNull();
    expect(screen.getByLabelText("Layout 1, row 2: Example")).toBeTruthy();
    const { values } = await save(updateTemplate);
    expect(values.content).toEqual({
      fields: [
        { id: BACK, title: "Back", type: "text", isRequired: false },
        { id: ADDED, title: "Example", type: "text", isRequired: true },
      ],
      layouts: [
        {
          id: "01900000-0000-7000-8000-0000000000a1",
          title: "Card 1",
          items: [
            { field: BACK, operation: "reveal" },
            { field: ADDED, operation: "display" },
          ],
        },
      ],
    });
  });

  it("on a locked template, disables type and required and hides adding and removing fields", async () => {
    await renderEditor({ saved: template({ isLocked: true }) });

    expect(await screen.findByText(/^Locked/)).toBeTruthy();
    expect(choice("Field 1 type", "Text")).toBeDisabled();
    expect(screen.getByLabelText("Field 1 required")).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Add a field" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Remove field/ })).toBeNull();
    expect(screen.getByLabelText("Field 1 title")).toBeEnabled();
    expect(choice("Layout 1, row 1: Front", "Reveal")).toBeEnabled();
  });

  it("hides removing the last field", async () => {
    await renderEditor({
      saved: template({
        isLocked: false,
        content: {
          fields: [{ id: FRONT, title: "Front", type: "text", isRequired: true }],
          layouts: [
            {
              id: "01900000-0000-7000-8000-0000000000a1",
              title: "Card 1",
              items: [{ field: FRONT, operation: "display" }],
            },
          ],
        },
      }),
    });

    await screen.findByLabelText("Field 1 title");
    expect(screen.queryByRole("button", { name: "Remove field 1" })).toBeNull();
  });

  it("shows a blank title's error and saves nothing", async () => {
    const { updateTemplate } = await renderEditor();

    await fireEvent.changeText(await screen.findByLabelText("Title"), " ");
    await fireEvent.press(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("Title can't be empty")).toBeTruthy();
    expect(updateTemplate).not.toHaveBeenCalled();
  });

  it("shows a rejected save's error and keeps the edit", async () => {
    await renderEditor({ rejection: { tag: "App", inner: { code: "validation.templates.update-locked" } } });

    await fireEvent.press(await screen.findByRole("button", { name: "Remove field 2" }));
    await fireEvent.press(screen.getByRole("button", { name: "Save" }));

    expect(
      await screen.findByText(
        "Cards use this template, so its fields and layouts can't be removed, its fields can't change type or required, and its layouts can't become cloze or stop being cloze",
      ),
    ).toBeTruthy();
    expect(screen.queryByLabelText("Field 2 title")).toBeNull();
  });

  it("keeps Save off until something changes", async () => {
    await renderEditor();

    expect(await screen.findByRole("button", { name: "Save" })).toBeDisabled();
    await fireEvent.press(screen.getByRole("button", { name: "Remove field 2" }));

    expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
  });

  it("takes a change synced from desktop into an untouched part and keeps the user's edit", async () => {
    const { client } = await renderEditor();

    await fireEvent.changeText(await screen.findByLabelText("Title"), "Words");
    const synced = template({ isLocked: false, title: "Vocab", notes: "Synced" });
    synced.content.fields[0].title = "Question";
    await act(async () => {
      client.setQueryData(queryKeys.templates.detail(TEMPLATE_ID), {
        ...synced,
        createdAt: new Date(synced.createdAt),
      });
    });

    expect(await screen.findByDisplayValue("Synced")).toBeTruthy();
    expect(screen.getByDisplayValue("Question")).toBeTruthy();
    expect(screen.getByDisplayValue("Words")).toBeTruthy();
  });

  describe("reorder", () => {
    function move(handle: string, actionName: "moveUp" | "moveDown") {
      return fireEvent(screen.getByLabelText(handle), "accessibilityAction", { nativeEvent: { actionName } });
    }

    it.each([
      ["an unlocked", false],
      ["a locked", true],
    ])("on %s template, moves fields and layout rows apart and saves both orders", async (_case, isLocked) => {
      const { updateTemplate } = await renderEditor({ saved: template({ isLocked }) });

      await screen.findByLabelText("Reorder field 1");
      await move("Reorder field 1", "moveDown");
      expect(screen.getByLabelText("Field 1 title").props.value).toBe("Back");
      expect(screen.getByLabelText("Layout 1, row 1: Front")).toBeTruthy();
      await move("Reorder row 2 of layout 1", "moveUp");

      const { values } = await save(updateTemplate);
      expect(values.content.fields.map(({ id }: { id: string }) => id)).toEqual([BACK, FRONT]);
      expect(values.content.layouts[0].items.map(({ field }: { field: string }) => field)).toEqual([BACK, FRONT]);
    });

    it("moves a layout row without reordering the fields", async () => {
      const { updateTemplate } = await renderEditor();

      await screen.findByLabelText("Reorder row 1 of layout 1");
      await move("Reorder row 1 of layout 1", "moveDown");

      const { values } = await save(updateTemplate);
      expect(values.content.fields.map(({ id }: { id: string }) => id)).toEqual([FRONT, BACK]);
      expect(values.content.layouts[0].items.map(({ field }: { field: string }) => field)).toEqual([BACK, FRONT]);
    });

    it("shows each row's own values after a reorder is saved", async () => {
      const { updateTemplate } = await renderEditor();

      await screen.findByLabelText("Reorder field 1");
      await move("Reorder field 1", "moveDown");
      await move("Reorder row 1 of layout 1", "moveDown");
      await save(updateTemplate);
      await waitFor(() => expect(screen.getByRole("button", { name: "Save" })).toBeDisabled());

      expect(screen.getByLabelText("Field 1 title").props.value).toBe("Back");
      expect(choice("Field 1 type", "Text")).toBeSelected();
      expect(choice("Field 2 type", "Markdown")).toBeSelected();
      expect(choice("Layout 1, row 1: Back", "Reveal")).toBeSelected();
      expect(choice("Layout 1, row 2: Front", "Display")).toBeSelected();
    });

    it("offers no move up on the first row and no move down on the last", async () => {
      await renderEditor();

      const names = (handle: string) =>
        screen.getByLabelText(handle).props.accessibilityActions.map(({ name }: { name: string }) => name);
      await screen.findByLabelText("Reorder field 1");
      expect(names("Reorder field 1")).toEqual(["moveDown"]);
      expect(names("Reorder field 2")).toEqual(["moveUp"]);
    });
  });

  describe("layouts", () => {
    const SECOND = "01900000-0000-7000-8000-0000000000a2";
    function twoLayouts(isLocked: boolean) {
      const saved = template({ isLocked });
      const first = saved.content.layouts[0]!;
      return template({
        isLocked,
        content: {
          ...saved.content,
          layouts: [first, { ...first, id: SECOND, title: "Card 2" }],
        } as Template["content"],
      });
    }

    it("adds a layout with every field, the first displayed and the rest revealed", async () => {
      const { updateTemplate } = await renderEditor();

      await fireEvent.press(await screen.findByRole("button", { name: "Add a layout" }));

      expect(screen.getByLabelText("Title of layout 2").props.value).toBe("Card 2");
      const { values } = await save(updateTemplate);
      expect(values.content.layouts[1]).toEqual({
        id: ADDED,
        title: "Card 2",
        items: [
          { field: FRONT, operation: "display" },
          { field: BACK, operation: "reveal" },
        ],
      });
    });

    it("renames, reorders, and removes layouts while unlocked", async () => {
      const { updateTemplate } = await renderEditor({ saved: twoLayouts(false) });

      await fireEvent.changeText(await screen.findByLabelText("Title of layout 2"), "Backward");
      await fireEvent.press(screen.getByRole("button", { name: "Move layout 2 up" }));
      expect(screen.getByRole("button", { name: "Move layout 1 up" })).toBeDisabled();
      await fireEvent.press(screen.getByRole("button", { name: "Remove layout 2" }));

      expect(screen.queryByRole("button", { name: /^Remove layout/ })).toBeNull();
      const { values } = await save(updateTemplate);
      expect(values.content.layouts.map(({ id, title }: { id: string; title: string }) => [id, title])).toEqual([
        [SECOND, "Backward"],
      ]);
    });

    it("on a locked template, keeps the stored layouts and removes one added since", async () => {
      await renderEditor({ saved: twoLayouts(true) });

      await fireEvent.press(await screen.findByRole("button", { name: "Add a layout" }));

      expect(screen.queryByRole("button", { name: "Remove layout 1" })).toBeNull();
      expect(screen.queryByRole("button", { name: "Remove layout 2" })).toBeNull();
      expect(screen.getByRole("button", { name: "Remove layout 3" })).toBeTruthy();
    });

    it("removes a field's row from one layout and adds it back at the end", async () => {
      const { updateTemplate } = await renderEditor({ saved: twoLayouts(false) });

      await fireEvent.press(await screen.findByRole("button", { name: "Remove row 1 of layout 2" }));
      expect(screen.queryByRole("button", { name: "Remove row 1 of layout 2" })).toBeNull();
      await fireEvent.press(screen.getByRole("button", { name: "Add Front" }));

      const { values } = await save(updateTemplate);
      expect(values.content.layouts[0].items.map(({ field }: { field: string }) => field)).toEqual([FRONT, BACK]);
      expect(values.content.layouts[1].items).toEqual([
        { field: BACK, operation: "reveal" },
        { field: FRONT, operation: "display" },
      ]);
    });

    it("on a locked template, says how many cards the save creates", async () => {
      await renderEditor({ saved: template({ isLocked: true }), newCards: 2 });

      expect(await screen.findByText("Saving creates 2 cards for the entries this template already has.")).toBeTruthy();
    });
  });

  // WHY: a locked save creates cards, and these screens count them.
  it("refreshes deck, lesson, and statistics counts after a save", async () => {
    const { client, updateTemplate } = await renderEditor({ saved: template({ isLocked: true }), newCards: 3 });
    const counts = [
      queryKeys.decks.subtreeTotals(DECK.id),
      queryKeys.lessons.todayReviewTotals(),
      queryKeys.statistics.all(),
    ];
    for (const queryKey of counts) client.setQueryData(queryKey, []);

    await fireEvent.changeText(await screen.findByLabelText("Title"), "Words");
    await save(updateTemplate);

    await waitFor(() =>
      expect(counts.map((queryKey) => client.getQueryState(queryKey)?.isInvalidated)).toEqual([true, true, true]),
    );
  });

  it("says a template deleted elsewhere no longer exists", async () => {
    await renderEditor({ saved: null });

    expect(await screen.findByText("This template no longer exists.")).toBeTruthy();
  });
});
