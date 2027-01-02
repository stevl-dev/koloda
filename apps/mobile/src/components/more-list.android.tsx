import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useRouter } from "expo-router";
import { ScrollView } from "react-native";
import { ListRow } from "../parts/list-row";

export function MoreList() {
  const { _ } = useLingui();
  const router = useRouter();

  return (
    <ScrollView>
      <ListRow title={_(msg`mobile.presets.title`)} icon="more_presets" onPress={() => router.push("/more/presets")} />
      <ListRow
        title={_(msg`mobile.templates.title`)}
        icon="more_templates"
        onPress={() => router.push("/more/templates")}
      />
    </ScrollView>
  );
}
