import { z } from "zod";
import { timestampsValidation } from "./db";
import type { Timestamps } from "./db";

const conversationIdentitySchema = z.object({
  id: z.string(),
  title: z.string().nullable(),
  ...timestampsValidation.shape,
});

export type ConversationListItem = Timestamps & {
  id: string;
  title: string | null;
  hasTurns: boolean;
  isUnread: boolean;
};

export type Conversation = Timestamps & {
  id: string;
  title: string | null;
  state: unknown;
};

export const conversationListItemSchema = conversationIdentitySchema.extend({
  hasTurns: z.boolean(),
  isUnread: z.boolean(),
});

export const conversationRowSchema = conversationIdentitySchema.extend({
  // WHY: Conversation state is validated at restore (assistant-react), not at the DB boundary.
  state: z.unknown(),
});

export type SetConversationData = {
  id: string;
  state: unknown;
  title?: string | null;
  updatedAt?: Date | null;
  // INVARIANT: the list's summary of `state`, from `conversationHasTurns` and `conversationIsUnread`.
  // The repos store it as given; the list reads it instead of every state.
  hasTurns: boolean;
  isUnread: boolean;
};

export type DeleteConversationData = Pick<Conversation, "id">;

const ACTIVE_CONVERSATION_ID_KEY = "activeConversationId";

export function getActiveConversationId() {
  try {
    return localStorage.getItem(ACTIVE_CONVERSATION_ID_KEY);
  } catch {
    return null;
  }
}

export function setActiveConversationId(id: string) {
  try {
    localStorage.setItem(ACTIVE_CONVERSATION_ID_KEY, id);
  } catch {}
}

export function clearActiveConversationId() {
  try {
    localStorage.removeItem(ACTIVE_CONVERSATION_ID_KEY);
  } catch {}
}

// INVARIANT: Draft = no submitted run. Derive from stored messages (and runs
// when messages are absent). Do not parse conversation `state` in Rust.
export function conversationHasTurns(state: unknown): boolean {
  if (state == null || typeof state !== "object") return false;
  const record = state as Record<string, unknown>;
  if (Array.isArray(record.messages) && record.messages.length > 0) return true;
  const runs = record.runs;
  if (runs != null && typeof runs === "object" && !Array.isArray(runs)) {
    return Object.keys(runs).length > 0;
  }
  return false;
}

// INVARIANT: The latest run is the one that started last, never the last key of `runs`.
// Desktop and mobile save `state` through `serde_json`, which sorts object keys, and run ids are v4 UUIDs,
// so a reloaded conversation's key order is random. A tie goes to the later key.
// `startedAt` is a Date in memory and an ISO string in a saved row; a missing or unparsable one counts as earliest.
// `V21__conversation_unread_by_start.sql` is the SQL twin for saved rows.
export function getLatestRunId(runs: Record<string, unknown>): string | undefined {
  let latestRunId: string | undefined;
  let latestStartedAt = -Infinity;
  for (const [runId, run] of Object.entries(runs)) {
    const startedAt = run != null && typeof run === "object" ? (run as Record<string, unknown>).startedAt : undefined;
    const time =
      startedAt instanceof Date ? startedAt.getTime() : typeof startedAt === "string" ? Date.parse(startedAt) : NaN;
    const startTime = Number.isNaN(time) ? -Infinity : time;
    if (startTime >= latestStartedAt) {
      latestRunId = runId;
      latestStartedAt = startTime;
    }
  }
  return latestRunId;
}

// INVARIANT: The saved-row twin of the assistant's live unread rule
// (`unreadConversationIdsAtom`): the latest run (`getLatestRunId`) is unread until
// `lastReadRunId` names it. A saved streaming run counts as finished, because
// restore turns it into an interrupted run.
export function conversationIsUnread(state: unknown): boolean {
  if (state == null || typeof state !== "object") return false;
  const record = state as Record<string, unknown>;
  const runs = record.runs;
  if (runs == null || typeof runs !== "object" || Array.isArray(runs)) return false;
  const latestRunId = getLatestRunId(runs as Record<string, unknown>);
  return latestRunId !== undefined && latestRunId !== record.lastReadRunId;
}

export function toConversationListItem(row: Conversation): ConversationListItem {
  return {
    id: row.id,
    title: row.title,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    hasTurns: conversationHasTurns(row.state),
    isUnread: conversationIsUnread(row.state),
  };
}
