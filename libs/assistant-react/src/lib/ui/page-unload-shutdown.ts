import type { HostSignalSubscription } from "../runs/use-assistant-engine-host";

export const subscribeToPageUnload: HostSignalSubscription = (onShutdown) => {
  // WORKAROUND: Browser `pagehide`/`beforeunload` are best-effort — the
  // platform does not await flush promises. Electron hosts also install a
  // main-process close handshake (`installElectronCloseCoordination`) that
  // awaits this same `shutdownAssistantGracefully` (engine single-flight) so
  // IPC acknowledgement joins an unload-started flush instead of acking early.
  const onUnload = (event: Event) => {
    // WHY: bfcache freezes the page with the React tree and singleton engine
    // intact (`pagehide` with `persisted === true`). Terminal shutdown would
    // leave a closed engine that cannot accept new runs after `pageshow`.
    // Real unload still uses plain Event / `persisted === false`.
    if (event instanceof PageTransitionEvent && event.persisted) return;
    onShutdown();
  };
  window.addEventListener("pagehide", onUnload);
  window.addEventListener("beforeunload", onUnload);
  return () => {
    window.removeEventListener("pagehide", onUnload);
    window.removeEventListener("beforeunload", onUnload);
  };
};
