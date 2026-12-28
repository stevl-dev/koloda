import type { Card, Deck, Template } from "@koloda/srs";
import type { PreferencesStorage } from "./preferences";

// The text of a new card that the user has not added yet, kept for when the system closes the app in the background
// (`docs/specs/CARDS.md` §Mobile App).
type CardDraft = {
  deckId: Deck["id"];
  templateId: Template["id"];
  content: Card["content"];
};

export type CardDraftStorage = {
  get: (deckId: Deck["id"], template: Template) => Card["content"] | null;
  save: (draft: CardDraft) => void;
  clear: (deckId: Deck["id"]) => void;
};

const DRAFT_KEY = "koloda:add-card-draft";

export function createCardDraftStorage(preferences: () => PreferencesStorage): CardDraftStorage {
  const read = (deckId: Deck["id"]) => {
    const saved = preferences().getItem(DRAFT_KEY);
    const draft = saved === null ? null : (JSON.parse(saved) as CardDraft);
    return draft?.deckId === deckId ? draft : null;
  };
  return {
    get: (deckId, template) => {
      const draft = read(deckId);
      if (draft?.templateId !== template.id) return null;
      // WHY: the template may have lost a field since; its text would go into the new card unseen.
      const fields = template.content.fields.filter(({ id }) => draft.content[id]);
      return Object.fromEntries(fields.map(({ id }) => [id, draft.content[id]]));
    },
    save: (draft) => preferences().setItem(DRAFT_KEY, JSON.stringify(draft)),
    // INVARIANT: leaving one deck's form keeps the draft of another.
    clear: (deckId) => {
      if (read(deckId)) preferences().removeItem(DRAFT_KEY);
    },
  };
}
