import { seedSettings, starterContent } from "@koloda/native-host";
import type { I18nContext } from "@lingui/react";
import { deviceLanguage } from "../i18n";
import type { KolodaFacade } from "./facade";
import { command } from "./facade";

export async function seedDB(facade: KolodaFacade, t: I18nContext["_"]): Promise<void> {
  const status = await command(facade, "get_db_status", null);
  if (status === "ok") return;

  const data = { ...starterContent(t), settings: seedSettings({ language: deviceLanguage() }) };
  await command(facade, "seed_db", data);
}
