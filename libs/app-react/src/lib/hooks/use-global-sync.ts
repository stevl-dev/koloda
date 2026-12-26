import { defaultAlgorithmAtom, defaultTemplateAtom, langAtom, queriesAtom } from "@koloda/core-react";
import { setInterfaceSettingAtoms } from "@koloda/settings-react";
import { useQuery } from "@tanstack/react-query";
import { useAtomValue, useSetAtom, useStore } from "jotai";
import { useEffect } from "react";

export function useGlobalSync() {
  const store = useStore();
  const { getSettingsQuery } = useAtomValue(queriesAtom);
  const { data: learning } = useQuery(getSettingsQuery("learning"));
  const { data } = useQuery(getSettingsQuery("interface"));
  const setDefaultAlgorithm = useSetAtom(defaultAlgorithmAtom);
  const setDefaultTemplate = useSetAtom(defaultTemplateAtom);
  const language = useAtomValue(langAtom);

  useEffect(() => {
    if (learning) {
      setDefaultAlgorithm(learning?.content?.defaults?.algorithm || "");
      setDefaultTemplate(learning?.content?.defaults?.template || "");
    }
  }, [learning, setDefaultAlgorithm, setDefaultTemplate]);

  useEffect(() => {
    if (!data) return;
    // WHY: this device's own language choice wins over the saved one (INTERFACE-SETTINGS.md §Language).
    const { language: _language, ...values } = data.content;
    setInterfaceSettingAtoms(store, values);
  }, [data, store]);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);
}
