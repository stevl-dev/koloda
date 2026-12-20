import type { ReducerAction } from "@koloda/core-react";
import { dispatchReducerAction } from "@koloda/core-react";
import type { Card, Template } from "@koloda/srs";
import { convertTemplateToLessonTemplate } from "@koloda/srs";
import { produce } from "immer";
import { createLessonCardForm } from "../lessons/lesson-reducer";
import type { LessonContent } from "../lessons/lesson-reducer";

type CardPreviewReducerState = {
  card?: Card;
  template?: Template;
  content?: LessonContent;
};

export const cardPreviewReducerDefault: CardPreviewReducerState = {};

const actions = {
  cardUpdated,
  templateUpdated,
  opened,
  cardFormUpdated,
  cardSubmitted,
};

type Versioned = { id: string; updatedAt: Date | null };

// WHY: a refetch builds equal rows anew, since dates defeat structural sharing; only a new row or a content change,
// which moves `updatedAt`, restarts the preview, so a refetch keeps what the user typed.
function isSameVersion(current: Versioned | undefined, next: Versioned) {
  return current?.id === next.id && current.updatedAt?.getTime() === next.updatedAt?.getTime();
}

function cardUpdated(draft: CardPreviewReducerState, payload: Card) {
  if (isSameVersion(draft.card, payload)) return;
  draft.card = payload;
  setContent(draft);
}

function templateUpdated(draft: CardPreviewReducerState, payload: Template) {
  if (isSameVersion(draft.template, payload)) return;
  draft.template = payload;
  setContent(draft);
}

// INVARIANT: a preview starts unanswered each time it opens, as a card does in a lesson (CARDS.md §Card Preview).
function opened(draft: CardPreviewReducerState) {
  setContent(draft);
}

function setContent(draft: CardPreviewReducerState) {
  if (draft.template && draft.card) {
    const template = convertTemplateToLessonTemplate(draft.template);

    draft.content = {
      index: 0,
      startedAt: 0,
      form: createLessonCardForm(template, draft.card),
      card: draft.card,
      template,
      grades: [],
    };
  }
}

type CardFormUpdatedPayload = {
  key: string;
  value: string;
};

function cardFormUpdated(draft: CardPreviewReducerState, { key, value }: CardFormUpdatedPayload) {
  if (draft.content) draft.content.form.data[key] = value;
}

function cardSubmitted(draft: CardPreviewReducerState) {
  if (draft.content && !draft.content?.form.isSubmitted) draft.content.form.isSubmitted = true;
}

type CardPreviewReducerAction = ReducerAction<typeof actions, CardPreviewReducerState>;

export function cardPreviewReducer(state: CardPreviewReducerState, action: CardPreviewReducerAction) {
  return produce(state, (draft) => {
    dispatchReducerAction(draft, actions, action);
  });
}
