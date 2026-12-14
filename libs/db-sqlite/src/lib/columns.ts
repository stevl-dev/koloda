export const ALGORITHM_SELECT = "id, title, content, notes, created_at AS createdAt, updated_at AS updatedAt";

export const TEMPLATE_SELECT =
  "t.id, t.title, t.content, t.notes, t.created_at AS createdAt, t.updated_at AS updatedAt";

export const DECK_SELECT = `d.id, d.title, d.algorithm_id AS algorithmId, d.template_id AS templateId, d.notes,
  t.parent_id AS parentId, d.created_at AS createdAt, d.updated_at AS updatedAt`;

export const CARD_SELECT = `id, deck_id AS deckId, template_id AS templateId, content, state, due_at AS dueAt,
  stability, stability_fast AS stabilityFast, difficulty, scheduled_days AS scheduledDays,
  learning_steps AS learningSteps, reps, lapses,
  last_reviewed_at AS lastReviewedAt, created_at AS createdAt, updated_at AS updatedAt`;

export const REVIEW_SELECT = `id, card_id AS cardId, rating, state, due_at AS dueAt,
  last_reviewed_at AS lastReviewedAt, reviewed_at AS reviewedAt, stability, stability_fast AS stabilityFast,
  difficulty, scheduled_days AS scheduledDays, learning_steps AS learningSteps, time, is_ignored AS isIgnored,
  created_at AS createdAt`;

export const SETTINGS_SELECT = "id, name, content, created_at AS createdAt, updated_at AS updatedAt";

export const CONVERSATION_SELECT = "id, title, state, created_at AS createdAt, updated_at AS updatedAt";

// INVARIANT: only columns `conversations_list_idx` covers, so the list never reads a row's `state`.
export const CONVERSATION_LIST_SQL = `SELECT id, title, created_at AS createdAt, updated_at AS updatedAt,
  has_turns AS hasTurns, is_unread AS isUnread
  FROM conversations ORDER BY updated_at DESC, created_at DESC`;

export const TEMPLATE_LOCKED_SELECT = `EXISTS(
  SELECT 1 FROM cards c
  WHERE c.template_id = t.id
  LIMIT 1
) AS isLocked`;

export const ATTACHMENT_SELECT = "id, mime, size, width, height, created_at AS createdAt";
