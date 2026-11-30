// INVARIANT: DOM-free entry for hosts that render without a DOM (`apps/mobile`): the text of a run's activity rows,
// so every host labels, summarizes, and times tool calls alike. Add nothing here that imports UI.
export * from "./lib/ai-tool-activity-text";
export { useElapsedSeconds } from "./lib/ai-chat-elapsed-time";
