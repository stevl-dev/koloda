import { requireNativeModule } from "expo";

type KolodaSecrets = { register(): void; clear(): void };

// INVARIANT: call before the sync engine starts or an AI key is read; until then Rust refuses to start sync and
// fails every secret read.
export function registerSecretVault(): void {
  requireNativeModule<KolodaSecrets>("KolodaSecrets").register();
}

// INVARIANT: call only for a blank database. It removes every secret the app holds, and with no profile and no space
// in the database, nothing can still name one.
export function clearSecretVault(): void {
  requireNativeModule<KolodaSecrets>("KolodaSecrets").clear();
}
