import type { HostCommandName } from "@koloda/native-host";
import type { KolodaFacade } from "../host/facade";

type CamelCase<S extends string> = S extends `${infer Head}_${infer Tail}`
  ? `${Head}${Capitalize<CamelCase<Tail>>}`
  : S;

// A data command's stub, keyed by the command's name in camelCase (`getCards` for `get_cards`): it takes the
// arguments as the façade's `dispatch` receives them, a JSON string, and answers JSON.
type CommandStubs = { [C in HostCommandName as CamelCase<C>]?: (args: string) => Promise<string | void> | void };

export type FakeFacadeOverrides = Partial<Omit<KolodaFacade, "dispatch">> & CommandStubs;

function camelCase(name: string): string {
  return name.replace(/_([a-z])/g, (_, char: string) => char.toUpperCase());
}

// A façade whose every call rejects unless the test stubs it.
export function fakeFacade(overrides: FakeFacadeOverrides = {}): KolodaFacade {
  const unexpected = () => Promise.reject(new Error("not stubbed"));
  const stubs = overrides as Record<string, ((args: string) => Promise<string | void> | void) | undefined>;
  return {
    algorithmOptimizationProgress: () => undefined,
    attachmentFile: unexpected,
    cancelAlgorithmOptimization: () => {},
    newId: () => {
      throw new Error("not stubbed");
    },
    optimizeAlgorithm: unexpected,
    registerAlgorithmOptimization: () => {},
    syncAcceptRestore: unexpected,
    syncDetach: unexpected,
    syncDevices: unexpected,
    syncEvents: () => new Promise(() => {}),
    syncImport: unexpected,
    syncIssuePairing: unexpected,
    syncJoin: unexpected,
    syncNudge: () => {},
    syncPreview: unexpected,
    syncRequestImages: () => {},
    syncRevokeDevice: unexpected,
    syncSetImageDownloads: () => {},
    syncStart: unexpected,
    syncStatus: unexpected,
    syncTick: unexpected,
    ...overrides,
    // WHY: a stub that answers nothing stands for a command with no result, which answers `null`.
    dispatch: async (name, args) => {
      const stub = stubs[camelCase(name)];
      if (!stub) throw new Error(`${name} not stubbed`);
      return (await stub(args)) ?? "null";
    },
  };
}
