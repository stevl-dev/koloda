import { AppError } from "@koloda/app";
import type { ErrorCode } from "@koloda/app";
import type { KolodaMobileLike, MobileError } from "@koloda/mobile-native";
import { fromWire, toWire } from "@koloda/native-host";
import type { HostCommandArgs, HostCommandName, HostCommandResult } from "@koloda/native-host";

// WHY: type-only, so the screens and their Jest tests never load the native module; `open-facade.ts` does.
export type KolodaFacade = KolodaMobileLike;

// INVARIANT: read off the generated `MobileError`, so a bindings change to its shape fails `typecheck` here instead of
// turning every façade error into `unknown` on the device. Type-only: the native module never loads under Jest.
type MobileErrorShape = { tag: `${MobileError["tag"]}`; inner: MobileError["inner"] };

function isMobileError(error: unknown): error is MobileErrorShape {
  if (typeof error !== "object" || error === null) return false;
  const { tag, inner } = error as Partial<MobileErrorShape>;
  return tag === "App" && typeof inner?.code === "string";
}

export function toAppError(error: unknown): AppError {
  if (isMobileError(error)) return new AppError(error.inner.code as ErrorCode, error.inner.details);
  return new AppError("unknown", error instanceof Error ? error.message : String(error));
}

export function wireArgs(args: unknown): string {
  return JSON.stringify(toWire(args));
}

export async function call<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    throw toAppError(error);
  }
}

export async function read<T>(run: () => Promise<string>): Promise<T> {
  const json = await call(run);
  return fromWire<T>(JSON.parse(json));
}

// WHY: one typed entry to the façade's `dispatch`, so a command's name, arguments, and result are checked against
// the generated `HostCommands` (`docs/decisions/HOST-COMMANDS.md`).
export function command<C extends HostCommandName>(
  facade: KolodaFacade,
  name: C,
  args: HostCommandArgs<C>,
): Promise<HostCommandResult<C>> {
  return read<HostCommandResult<C>>(() => facade.dispatch(name, wireArgs(args)));
}
