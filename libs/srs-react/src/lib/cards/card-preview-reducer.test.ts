import { SEED_TEMPLATE_TYPE_BACK_FIELD_ID, SEED_TEMPLATE_TYPE_FRONT_FIELD_ID } from "@koloda/app";
import { describe, expect, it } from "vitest";
import { createCard, createTemplate } from "../../test/test-helpers";
import { cardPreviewReducer, cardPreviewReducerDefault } from "./card-preview-reducer";

type CardPreviewAction = Parameters<typeof cardPreviewReducer>[1];

function reducePreview(actions: CardPreviewAction[]) {
  return actions.reduce(
    (state, action) => cardPreviewReducer(state, action),
    structuredClone(cardPreviewReducerDefault),
  );
}

describe("cardPreviewReducer", () => {
  it("builds lesson-style preview content once both card and template are available", () => {
    const card = createCard();
    const template = createTemplate();
    const state = reducePreview([
      ["templateUpdated", template],
      ["cardUpdated", card],
    ]);

    expect(state.content?.card).toEqual(card);
    expect(state.content?.template.layouts[0]?.items[0]?.field?.title).toBe("Front");
    expect(state.content?.form.firstInputFieldId).toBe(SEED_TEMPLATE_TYPE_BACK_FIELD_ID);
    expect(state.content?.form.isSubmitted).toBe(false);
  });

  it("builds the form from the card's own layout", () => {
    const template = createTemplate();
    const backward = {
      id: "01a08376-dc00-7000-8000-00000000b001",
      title: "Backward",
      items: [
        { field: SEED_TEMPLATE_TYPE_BACK_FIELD_ID, operation: "display" as const },
        { field: SEED_TEMPLATE_TYPE_FRONT_FIELD_ID, operation: "type" as const },
      ],
    };
    template.content.layouts.push(backward);
    const state = reducePreview([
      ["templateUpdated", template],
      ["cardUpdated", createCard({ layoutId: backward.id })],
    ]);

    expect(state.content?.form.firstInputFieldId).toBe(SEED_TEMPLATE_TYPE_FRONT_FIELD_ID);
  });

  it("tracks preview form changes and submission", () => {
    let state = reducePreview([
      ["templateUpdated", createTemplate()],
      ["cardUpdated", createCard()],
    ]);

    state = cardPreviewReducer(state, [
      "cardFormUpdated",
      { key: SEED_TEMPLATE_TYPE_BACK_FIELD_ID, value: "typed preview" },
    ]);
    state = cardPreviewReducer(state, ["cardSubmitted"]);

    expect(state.content?.form.data[SEED_TEMPLATE_TYPE_BACK_FIELD_ID]).toBe("typed preview");
    expect(state.content?.form.isSubmitted).toBe(true);
  });

  it("keeps what the user typed when an equal card or template arrives anew, as a refetch builds them", () => {
    const card = createCard({ updatedAt: new Date(1_000) });
    const template = createTemplate({ updatedAt: new Date(2_000) });
    const typed = reducePreview([
      ["templateUpdated", template],
      ["cardUpdated", card],
      ["cardFormUpdated", { key: SEED_TEMPLATE_TYPE_BACK_FIELD_ID, value: "draft" }],
      ["cardSubmitted"],
    ]);

    const refetched = [
      ["cardUpdated", { ...card, updatedAt: new Date(1_000) }],
      ["templateUpdated", { ...template, updatedAt: new Date(2_000) }],
    ] satisfies CardPreviewAction[];
    const state = refetched.reduce((current, action) => cardPreviewReducer(current, action), typed);

    expect(state.content?.form.data[SEED_TEMPLATE_TYPE_BACK_FIELD_ID]).toBe("draft");
    expect(state.content?.form.isSubmitted).toBe(true);
  });

  it("starts over when the card's content changes or the preview opens", () => {
    const card = createCard({ updatedAt: new Date(1_000) });
    const template = createTemplate();
    const fresh = reducePreview([
      ["templateUpdated", template],
      ["cardUpdated", card],
    ]);
    const typed = [
      ["cardFormUpdated", { key: SEED_TEMPLATE_TYPE_BACK_FIELD_ID, value: "draft" }],
      ["cardSubmitted"],
    ].reduce((current, action) => cardPreviewReducer(current, action as CardPreviewAction), fresh);

    for (const action of [
      ["cardUpdated", { ...card, updatedAt: new Date(3_000) }],
      ["opened"],
    ] satisfies CardPreviewAction[]) {
      expect(cardPreviewReducer(typed, action).content?.form).toEqual(fresh.content?.form);
    }
  });
});
