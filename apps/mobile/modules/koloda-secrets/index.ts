import { requireNativeModule } from "expo";

type KolodaSecrets = { register(): void };

// INVARIANT: call before the sync engine starts or an AI key is read; until then Rust refuses to start sync and
// fails every secret read.
export function registerSecretVault(): void {
  requireNativeModule<KolodaSecrets>("KolodaSecrets").register();
}
