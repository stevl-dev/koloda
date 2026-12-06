/**
 * The phone's prompt holds mention markup (`@[Title](deck:id)`) but shows each mention as `@Title`.
 * These map an edit of the shown text back onto the markup, keeping each mention one unit.
 */
import { formatMention, parseMentionText } from "@koloda/ai";
import type { Mention } from "@koloda/ai";

type PromptSegment = { start: number; end: number; markup: string; mention: Mention | null };
export type PromptDisplay = { text: string; segments: PromptSegment[] };
export type PromptSelection = { start: number; end: number };
export type PromptEdit = { markup: string; caret: number };
export type MentionQuery = { start: number; query: string };

export function toPromptDisplay(markup: string): PromptDisplay {
  const segments: PromptSegment[] = [];
  let text = "";
  for (const part of parseMentionText(markup)) {
    const shown = part.type === "text" ? part.text : `@${part.mention.title}`;
    segments.push({
      start: text.length,
      end: text.length + shown.length,
      markup: part.type === "text" ? part.text : formatMention(part.mention),
      mention: part.type === "text" ? null : part.mention,
    });
    text += shown;
  }
  return { text, segments };
}

// INVARIANT: `offset` is never strictly inside a mention, so a text segment's markup slices as its shown text does.
function markupBefore({ segments }: PromptDisplay, offset: number): string {
  return segments
    .filter((segment) => segment.start < offset)
    .map((segment) => (segment.end <= offset ? segment.markup : segment.markup.slice(0, offset - segment.start)))
    .join("");
}

function markupAfter({ segments }: PromptDisplay, offset: number): string {
  return segments
    .filter((segment) => segment.end > offset)
    .map((segment) => (segment.start >= offset ? segment.markup : segment.markup.slice(offset - segment.start)))
    .join("");
}

/**
 * Applies the field's new shown text to the markup.
 * The changed span is placed at the selection the edit replaced, since the texts alone cannot tell which of two
 * equal characters was typed or deleted; an edit that reaches into a mention removes the whole mention.
 */
export function applyPromptEdit(markup: string, nextText: string, selection: PromptSelection): PromptEdit {
  const display = toPromptDisplay(markup);
  const prevText = display.text;
  const selectionStart = Math.min(selection.start, prevText.length);
  const selectionEnd = Math.min(Math.max(selection.end, selectionStart), prevText.length);
  const shorter = Math.min(prevText.length, nextText.length);
  let suffix = 0;
  while (
    suffix < shorter &&
    suffix < prevText.length - selectionEnd &&
    prevText[prevText.length - 1 - suffix] === nextText[nextText.length - 1 - suffix]
  )
    suffix++;
  let prefix = 0;
  while (prefix < shorter - suffix && prefix < selectionStart && prevText[prefix] === nextText[prefix]) prefix++;

  let removeStart = prefix;
  let removeEnd = prevText.length - suffix;
  const inserted = nextText.slice(prefix, nextText.length - suffix);
  for (const { start, end, mention } of display.segments) {
    if (!mention) continue;
    const isReached =
      removeStart === removeEnd ? start < removeStart && removeStart < end : start < removeEnd && removeStart < end;
    if (!isReached) continue;
    removeStart = Math.min(removeStart, start);
    removeEnd = Math.max(removeEnd, end);
  }
  return {
    markup: markupBefore(display, removeStart) + inserted + markupAfter(display, removeEnd),
    caret: removeStart + inserted.length,
  };
}

/** The `@` the caret is typing after, at the start of the prompt or after whitespace, and the text after it. */
export function findMentionQuery(display: PromptDisplay, selection: PromptSelection): MentionQuery | null {
  if (selection.start !== selection.end) return null;
  const caret = selection.start;
  const segment = display.segments.find(({ start, end, mention }) => !mention && start <= caret && caret <= end);
  if (!segment) return null;
  for (let index = caret - 1; index >= segment.start; index--) {
    const char = display.text[index];
    if (char === "\n") return null;
    if (char === "@" && (index === 0 || /\s/.test(display.text[index - 1])))
      return { start: index, query: display.text.slice(index + 1, caret) };
  }
  return null;
}

/** Replaces the `@` and its filter text with the mention and a space, and puts the caret after them. */
export function pickPromptMention(markup: string, query: MentionQuery, caret: number, mention: Mention): PromptEdit {
  const display = toPromptDisplay(markup);
  return {
    markup: `${markupBefore(display, query.start)}${formatMention(mention)} ${markupAfter(display, caret)}`,
    caret: query.start + mention.title.length + 2,
  };
}

export function matchMentions(mentions: Mention[], query: string, locale: string): Mention[] {
  const collator = new Intl.Collator(locale);
  const needle = query.toLocaleLowerCase(locale);
  return mentions
    .filter((mention) => mention.title.toLocaleLowerCase(locale).includes(needle))
    .sort((a, b) => collator.compare(a.title, b.title));
}
