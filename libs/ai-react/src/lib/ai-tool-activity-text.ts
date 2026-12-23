import type { I18n } from "@lingui/core";
import { msg, plural } from "@lingui/core/macro";

/**
 * Activity row for the compact widget.
 * Shape matches the run-record toolCalls entries; this primitive must not
 * import conversation store types (layer map: ai-react owns UI only).
 */
export type AIToolCallRecord = {
  id: string;
  name: string;
  input: unknown;
  status: "running" | "success" | "error" | "canceled";
  output?: unknown;
  error?: unknown;
  startedAt?: Date;
  elapsedSeconds?: number | null;
};

export type AIToolCallDetail = { label: string; text: string };

export function reasoningLabel(isRunning: boolean, translate: I18n["_"]): string {
  return isRunning ? translate(msg`ai.chat.tool-activity.thinking`) : translate(msg`ai.chat.tool-activity.thought`);
}

export function toolCallLabel(name: string, translate: I18n["_"]): string {
  // WHY: labels exist only for the shipped tools; unknown names stay the protocol id
  // so a new tool still renders instead of a missing catalog string.
  if (name === "list_decks") return translate(msg`ai.chat.tool-activity.list-decks`);
  if (name === "list_templates") return translate(msg`ai.chat.tool-activity.list-templates`);
  if (name === "list_algorithms") return translate(msg`ai.chat.tool-activity.list-algorithms`);
  if (name === "get_deck") return translate(msg`ai.chat.tool-activity.get-deck`);
  if (name === "get_template") return translate(msg`ai.chat.tool-activity.get-template`);
  if (name === "get_deck_cards") return translate(msg`ai.chat.tool-activity.get-deck-cards`);
  if (name === "add_deck") return translate(msg`ai.chat.tool-activity.add-deck`);
  if (name === "propose_cards") return translate(msg`ai.chat.tool-activity.propose-cards`);
  if (name === "read_help_topic") return translate(msg`ai.chat.tool-activity.read-help-topic`);
  if (name === "get_settings") return translate(msg`ai.chat.tool-activity.get-settings`);
  if (name === "change_settings") return translate(msg`ai.chat.tool-activity.change-settings`);
  if (name === "get_lessons_today") return translate(msg`ai.chat.tool-activity.get-lessons-today`);
  if (name === "get_statistics") return translate(msg`ai.chat.tool-activity.get-statistics`);
  if (name === "get_app_info") return translate(msg`ai.chat.tool-activity.get-app-info`);
  return name;
}

export function toolCallSummaries(call: AIToolCallRecord, translate: I18n["_"]): string[] {
  // WHY: the translator param must not be named `_`. Lingui treats `_()` as the
  // t-macro and extracts nested `plural()` as `{0}`, which does not match the SWC runtime id.
  if (call.status === "error") return [translate(msg`ai.chat.tool-activity.failed`)];
  if (call.status === "canceled") return [translate(msg`ai.chat.tool-activity.canceled`)];
  if (call.status !== "success") return [];
  // WHY: compact counts exist only for these output shapes; any other tool
  // shows its label alone, never a guessed summary (spec Visibility).
  if (call.name === "list_decks") {
    const deckCount = namedArrayLength(call.output, "decks") ?? namedInteger(call.output, "itemCount");
    if (deckCount !== null) return [translate(msg`${plural(deckCount, { other: "ai.chat.tool-activity.decks" })}`)];
  }
  if (call.name === "list_templates") {
    const templateCount = namedArrayLength(call.output, "templates") ?? namedInteger(call.output, "itemCount");
    if (templateCount !== null) {
      return [translate(msg`${plural(templateCount, { other: "ai.chat.tool-activity.templates" })}`)];
    }
  }
  if (call.name === "list_algorithms") {
    const algorithmCount = namedArrayLength(call.output, "algorithms") ?? namedInteger(call.output, "itemCount");
    if (algorithmCount !== null) {
      return [translate(msg`${plural(algorithmCount, { other: "ai.chat.tool-activity.algorithms" })}`)];
    }
  }
  if (call.name === "get_deck") {
    const title = namedString(call.output, "title");
    if (title !== null) return [title];
  }
  if (call.name === "get_template") {
    const title = namedString(call.output, "title");
    if (title !== null) return [title];
  }
  if (call.name === "read_help_topic") {
    const title = namedString(call.output, "title");
    if (title !== null) return [title];
  }
  if (call.name === "get_settings") {
    const section = settingsSectionLabel(namedString(call.input, "section"), translate);
    return section === null ? [] : [section];
  }
  if (call.name === "change_settings") {
    const settingCount = namedArrayLength(call.output, "changes");
    if (settingCount !== null) {
      return [translate(msg`${plural(settingCount, { other: "ai.chat.tool-activity.settings" })}`)];
    }
  }
  if (call.name === "get_lessons_today" || call.name === "get_statistics") {
    const deck = (call.output as { deck?: unknown } | null | undefined)?.deck;
    // WHY: a shortened output keeps the deck's title at its top level.
    const title = namedString(deck, "title") ?? namedString(call.output, "title");
    return title === null ? [] : [title];
  }
  if (call.name === "add_deck") {
    const title = namedString(call.output, "title");
    if (title !== null) return [title];
  }
  if (call.name === "get_deck_cards") {
    const entryCount = namedArrayLength(call.output, "cards") ?? namedInteger(call.output, "acceptedCount");
    if (entryCount !== null) return [translate(msg`${plural(entryCount, { other: "ai.chat.tool-activity.entries" })}`)];
  }
  if (call.name === "propose_cards") {
    const summaries: string[] = [];
    const entryCount = namedArrayLength(call.output, "cards") ?? namedInteger(call.output, "acceptedCount");
    if (entryCount !== null) {
      summaries.push(translate(msg`${plural(entryCount, { other: "ai.chat.tool-activity.entries" })}`));
    }
    const rejectedCount = namedInteger(call.output, "rejectedCount");
    if (rejectedCount !== null && rejectedCount > 0) {
      summaries.push(translate(msg`${plural(rejectedCount, { other: "ai.chat.tool-activity.skipped" })}`));
    }
    return summaries;
  }
  return [];
}

export function toolCallDetails(call: AIToolCallRecord, translate: I18n["_"]): AIToolCallDetail[] {
  const inputBounded = boundedToolPayload(call.input);
  const inputText = inputBounded ? inputBounded.preview : formatToolPayload(call.input);
  const outputBounded = call.status === "success" ? boundedToolPayload(call.output) : null;
  const outputText =
    call.status === "success" ? (outputBounded ? outputBounded.preview : formatToolPayload(call.output)) : "";
  const errorText = call.status === "error" ? formatToolPayload(call.error) : "";

  return [
    { label: translate(msg`ai.chat.tool-activity.tool`), text: call.name },
    ...(inputText
      ? [
          {
            label: inputBounded
              ? translate(msg`ai.chat.tool-activity.input-truncated`)
              : translate(msg`ai.chat.tool-activity.input`),
            text: inputText,
          },
        ]
      : []),
    ...(outputText
      ? [
          {
            label: outputBounded
              ? translate(msg`ai.chat.tool-activity.output-truncated`)
              : translate(msg`ai.chat.tool-activity.output`),
            text: outputText,
          },
        ]
      : []),
    ...(errorText ? [{ label: translate(msg`ai.chat.tool-activity.failed`), text: errorText }] : []),
  ];
}

function settingsSectionLabel(section: string | null, translate: I18n["_"]): string | null {
  if (section === "learning") return translate(msg`ai.chat.tool-activity.settings-section.learning`);
  if (section === "interface") return translate(msg`ai.chat.tool-activity.settings-section.interface`);
  if (section === "hotkeys") return translate(msg`ai.chat.tool-activity.settings-section.hotkeys`);
  if (section === "ai") return translate(msg`ai.chat.tool-activity.settings-section.ai`);
  return null;
}

function namedString(value: unknown, key: string): string | null {
  if (!value || typeof value !== "object") return null;
  const field = (value as Record<string, unknown>)[key];
  return typeof field === "string" && field.length > 0 ? field : null;
}

function namedArrayLength(value: unknown, key: string): number | null {
  if (!value || typeof value !== "object") return null;
  const field = (value as Record<string, unknown>)[key];
  return Array.isArray(field) ? field.length : null;
}

function namedNumber(value: unknown, key: string): number | null {
  if (!value || typeof value !== "object") return null;
  const field = (value as Record<string, unknown>)[key];
  return typeof field === "number" && Number.isFinite(field) ? field : null;
}

function namedInteger(value: unknown, key: string): number | null {
  const field = namedNumber(value, key);
  return field !== null && Number.isInteger(field) ? field : null;
}

/**
 * Detects the bounded summary the conversation reducer persists for oversized
 * tool payloads: the live full value never reaches the run record, only
 * `{ isTruncated: true, itemCount, title?, totalCards?, acceptedCount?, rejectedCount?, preview }` does.
 * `itemCount` is a list tool's list length, else the payload's key count.
 */
function boundedToolPayload(value: unknown): { itemCount: number; preview: string } | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (record.isTruncated !== true) return null;
  const itemCount = typeof record.itemCount === "number" && Number.isFinite(record.itemCount) ? record.itemCount : null;
  const preview = typeof record.preview === "string" ? record.preview : null;
  if (itemCount === null || preview === null) return null;
  return { itemCount, preview };
}

function formatToolPayload(value: unknown): string {
  if (value === undefined) return "";
  if (typeof value === "string") return value;
  try {
    const json = JSON.stringify(value, null, 2);
    return json === undefined ? "" : json;
  } catch {
    // WHY: tool payloads are JSON-shaped in practice; stringify can still throw
    // on cyclic host objects, and inspection must not crash the chat row.
    return String(value);
  }
}
