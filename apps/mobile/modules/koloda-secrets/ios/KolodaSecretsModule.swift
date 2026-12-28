import ExpoModulesCore

// INVARIANT: JS only asks for the vault to be registered or emptied; no secret crosses into JS.
public class KolodaSecretsModule: Module {
  public func definition() -> ModuleDefinition {
    Name("KolodaSecrets")

    Function("register") {
      try registerSecretVault(vault: KeychainVault())
    }

    Function("clear") {
      try KeychainVault().clear()
    }
  }
}
