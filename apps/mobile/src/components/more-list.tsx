import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { Link } from "expo-router";
import { Image, Pressable, ScrollView, StyleSheet, Text } from "react-native";
import { useAppColors } from "../colors";

export function MoreList() {
  const { _ } = useLingui();
  const colors = useAppColors();
  const screens = [
    // INVARIANT: each `icon` names a drawable and an imageset `bun run gen:tab-icons` writes
    // (`tools/generate-tab-icons.ts`), which `plugins/with-tab-icons.js` copies into the native projects.
    { href: "/more/presets", title: _(msg`mobile.presets.title`), icon: "more_presets" },
    { href: "/more/templates", title: _(msg`mobile.templates.title`), icon: "more_templates" },
  ] as const;

  return (
    <ScrollView>
      {screens.map(({ href, title, icon }) => (
        <Link key={href} href={href} asChild>
          <Pressable
            style={StyleSheet.flatten([styles.row, { borderColor: colors.border, backgroundColor: colors.surface }])}
          >
            <Image source={{ uri: icon }} style={[styles.icon, { tintColor: colors.text }]} />
            <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
          </Pressable>
        </Link>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  // WHY: the list has only a few rows, so they are taller than the 48 a tap needs, and easier to hit one-handed.
  row: {
    minHeight: 60,
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  icon: { width: 24, height: 24 },
  title: { fontSize: 17 },
});
