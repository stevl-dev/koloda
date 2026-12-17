import { markdownToPlainText } from "@koloda/srs";
import type { Card, Template } from "@koloda/srs";
import { msg } from "@lingui/core/macro";

// INVARIANT: indexed by the card's state number (`Card["state"]`), in the algorithm's order.
export const CARD_STATES = [
  { t: msg`card.state.untouched`, state: "untouched" },
  { t: msg`card.state.learn`, state: "learn" },
  { t: msg`card.state.review`, state: "review" },
  { t: msg`card.state.relearn`, state: "relearn" },
] as const;

// INVARIANT: one path per edited entry sync group (crates/koloda/tests/cases/editor-sync-groups.json). A card's
// editor edits its entry; the card's own groups hold no field the editor shows.
export const ENTRY_SYNC_GROUPS = ["content", "tags"] as const;

// INVARIANT: card lists read a field by its position on the card's own template, since one deck can hold cards of
// several templates. Search reads this text too, so it matches what the list shows.
export function cardFieldText(card: Card, template: Template | undefined, index: number): string {
  const field = template?.content.fields[index];
  if (!field) return "";
  const text = card.content[field.id]?.text ?? "";
  return field.type === "markdown" ? markdownToPlainText(text) : text;
}

/** The title of the layout a card is studied with, on the card's own template; empty when the template lacks it. */
export function cardLayoutTitle(card: Pick<Card, "layoutId">, template: Template | undefined): string {
  return template?.content.layouts.find((layout) => layout.id === card.layoutId)?.title ?? "";
}

/**
 * The layouts a card list shows and filters by: those of the shown cards' templates, once one of them has more than one
 * layout (CARDS.md §Table View); none otherwise. With cards of several templates, each label names its template too.
 */
export function cardLayoutChoices(templates: readonly Template[]): { id: string; label: string }[] {
  if (!templates.some((template) => template.content.layouts.length > 1)) return [];
  const layouts = templates.flatMap((template) => template.content.layouts.map((layout) => ({ template, layout })));
  return layouts.map(({ template, layout }) => ({
    id: layout.id,
    label: templates.length > 1 ? `${template.title} · ${layout.title}` : layout.title,
  }));
}

export type CardDueFilter = {
  isOverdue: boolean;
  isNotDue: boolean;
};

// INVARIANT: an untouched card has no due time and counts as not yet due, never as overdue; a card due exactly now
// is overdue (CARDS.md §Table View). With both choices or neither, every card matches.
export function cardMatchesDueFilter(dueAt: Card["dueAt"], { isOverdue, isNotDue }: CardDueFilter, now: Date): boolean {
  if (isOverdue === isNotDue) return true;
  const isDue = dueAt !== null && new Date(dueAt).getTime() <= now.getTime();
  return isOverdue ? isDue : !isDue;
}
