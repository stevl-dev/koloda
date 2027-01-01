import { isClozeLayout, isTagMatch, markdownToPlainText } from "@koloda/srs";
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

/** Whether a template's cards need naming apart: it has several layouts, or a cloze one. */
export function hasNamedCards(template: Template): boolean {
  return template.content.layouts.length > 1 || template.content.layouts.some(isClozeLayout);
}

/**
 * The title of the layout a card is studied with, on the card's own template, with a cloze card's number; empty when
 * the template lacks the layout.
 */
export function cardLayoutTitle(card: Pick<Card, "layoutId" | "clozeNumber">, template: Template | undefined): string {
  const title = template?.content.layouts.find((layout) => layout.id === card.layoutId)?.title ?? "";
  return title && card.clozeNumber > 0 ? `${title} · c${card.clozeNumber}` : title;
}

/**
 * The layouts a card list shows and filters by: those of the shown cards' templates, once one of them has more than one
 * layout or a cloze one (CARDS-TABLE.md §Filters); none otherwise. With cards of several templates, each label names its template too.
 */
export function cardLayoutChoices(templates: readonly Template[]): { id: string; label: string }[] {
  if (!templates.some(hasNamedCards)) return [];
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
// is overdue (CARDS-TABLE.md §Filters). With both choices or neither, every card matches.
export function cardMatchesDueFilter(dueAt: Card["dueAt"], { isOverdue, isNotDue }: CardDueFilter, now: Date): boolean {
  if (isOverdue === isNotDue) return true;
  const isDue = dueAt !== null && new Date(dueAt).getTime() <= now.getTime();
  return isOverdue ? isDue : !isDue;
}

export type CardTagChoice = { tag: string; label: string; depth: number };

const TAG_NESTING = "::";

function compareTagPaths(a: string[], b: string[]): number {
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    if (a[i] !== b[i]) return a[i]! < b[i]! ? -1 : 1;
  }
  return a.length - b.length;
}

/**
 * The tags a card list filters by (CARDS-TABLE.md §Filters): the shown cards' tags as a tree by `::`, each parent before
 * its children and siblings by name. A parent no card carries itself is listed too, so its children can be chosen
 * together. Each tag, and each parent, takes the spelling of the first card tag that names it, as the library does.
 */
export function cardTagChoices(cards: readonly Pick<Card, "tags">[]): CardTagChoice[] {
  const choices = new Map<string, CardTagChoice & { path: string[] }>();
  for (const name of cards.flatMap((card) => card.tags)) {
    const parts = name.split(TAG_NESTING);
    for (let depth = 0; depth < parts.length; depth++) {
      const tag = parts.slice(0, depth + 1).join(TAG_NESTING);
      const key = tag.toLowerCase();
      if (choices.has(key)) continue;
      choices.set(key, { tag, label: parts[depth]!, depth, path: key.split(TAG_NESTING) });
    }
  }
  return [...choices.values()]
    .sort((a, b) => compareTagPaths(a.path, b.path))
    .map(({ tag, label, depth }) => ({ tag, label, depth }));
}

// INVARIANT: a card matches a chosen tag or one of its children; with none chosen, every card matches.
export function cardMatchesTagFilter(tags: readonly string[], chosen: readonly string[]): boolean {
  return chosen.length === 0 || chosen.some((filter) => tags.some((tag) => isTagMatch(tag, filter)));
}
