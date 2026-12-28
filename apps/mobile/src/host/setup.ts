import { seedSettings, starterContent } from "@koloda/native-host";
import type { I18nContext } from "@lingui/react";
import { deviceLanguage } from "../i18n";
import type { KolodaFacade } from "./facade";
import { command } from "./facade";

export async function seedDB(facade: KolodaFacade, t: I18nContext["_"], clearSecrets: () => void): Promise<void> {
  const status = await command(facade, "get_db_status", null);
  if (status === "ok") return;

  // INVARIANT: before the seed. Once settings exist, a next start takes the database for a used one and clears nothing.
  // WHY: secrets of a deleted app are no reason to keep the new one from opening.
  try {
    clearSecrets();
  } catch (error) {
    console.error("[secrets] the vault was not cleared", error);
  }

  const data = { ...starterContent(t), settings: seedSettings({ language: deviceLanguage() }) };
  await command(facade, "seed_db", data);
}
