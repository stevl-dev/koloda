// INVARIANT: DOM-free entry for hosts that render without a DOM (`apps/mobile`): reading profiles' models through the
// host's AI runtime. Add nothing here that imports UI.
export * from "./lib/use-ai-profiles-models";
