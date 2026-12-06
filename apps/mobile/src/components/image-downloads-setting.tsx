import { msg } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";
import { useLingui } from "@lingui/react";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useAppColors } from "../colors";
import { IMAGE_POLICIES } from "../host/image-downloads";
import type { ImagePolicy } from "../host/image-downloads";
import { useMobileQueries } from "../host/queries-context";
import { ChoiceGroup } from "./choice-group";

const LABELS: Record<ImagePolicy, MessageDescriptor> = {
  always: msg`mobile.sync.images.always`,
  unmetered: msg`mobile.sync.images.unmetered`,
  whenShown: msg`mobile.sync.images.when-shown`,
};

const HINTS: Record<ImagePolicy, MessageDescriptor> = {
  always: msg`mobile.sync.images.always.hint`,
  unmetered: msg`mobile.sync.images.unmetered.hint`,
  whenShown: msg`mobile.sync.images.when-shown.hint`,
};

function isImagePolicy(value: string): value is ImagePolicy {
  return IMAGE_POLICIES.some((policy) => policy === value);
}

export function ImageDownloadsSetting() {
  const { _ } = useLingui();
  const colors = useAppColors();
  const { imagePolicy } = useMobileQueries();
  const [policy, setPolicy] = useState(imagePolicy.get);

  return (
    <View style={styles.setting}>
      <ChoiceGroup
        label={_(msg`mobile.sync.images`)}
        choices={IMAGE_POLICIES.map((value) => ({ value, label: _(LABELS[value]) }))}
        value={policy}
        onChange={(value) => {
          if (!isImagePolicy(value)) return;
          setPolicy(value);
          // WHY: the choice is saved before it is reported; a report that fails reaches the engine with the next
          // network change or start.
          imagePolicy.save(value).catch(() => {});
        }}
      />
      <Text style={{ color: colors.muted }}>{_(HINTS[policy])}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  setting: { gap: 8 },
});
