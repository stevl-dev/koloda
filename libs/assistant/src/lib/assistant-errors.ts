// WHY: the engine and the conversation runtime both throw these; kept apart from both so neither imports the other
// for them, which made a require cycle Metro warns about.

export type AssistantEngineLifecycle = "running" | "closing" | "closed";

export class AssistantEngineClosedError extends Error {
  readonly lifecycle: AssistantEngineLifecycle;

  constructor(lifecycle: AssistantEngineLifecycle) {
    super(`AssistantEngine is ${lifecycle}`);
    this.name = "AssistantEngineClosedError";
    this.lifecycle = lifecycle;
  }
}

/**
 * Rejected when a conversation already has an active run.
 * UI disable-submit is not sufficient for same-tick or programmatic duplicates.
 */
export class AssistantDuplicateRunError extends Error {
  readonly conversationId: string;
  readonly rejectedRunId: string;
  readonly activeRunId: string | null;

  constructor(conversationId: string, rejectedRunId: string, activeRunId: string | null = null) {
    super(
      activeRunId
        ? `Conversation ${conversationId} already has an active run (${activeRunId})`
        : `Conversation ${conversationId} already has an active run`,
    );
    this.name = "AssistantDuplicateRunError";
    this.conversationId = conversationId;
    this.rejectedRunId = rejectedRunId;
    this.activeRunId = activeRunId;
  }
}
