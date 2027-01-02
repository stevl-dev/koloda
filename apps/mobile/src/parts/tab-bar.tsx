import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import type { BottomTabBarProps } from "expo-router/js-tabs";
import { useState } from "react";
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useAppColors } from "../colors";
import { usePartColors } from "../part-colors";
import { Icon } from "./icon";
import type { IconName } from "./icon";
import { useKeyboardHeight } from "./keyboard";
import { Layer } from "./layers";

const TAB_GAP = 4;
const BAR_PADDING = 8;
const TAB_EDGE = 2;
const NAME_SIZE = 12;
const NAME_LINE = 16;

export type TabItem = { name: string; title: string; icon: IconName; needsAttention?: boolean };

export type TabBarProps = Pick<BottomTabBarProps, "state" | "emitter" | "navigateToTab" | "insets"> & {
  tabs: readonly TabItem[];
};

export function TabBar({ state, emitter, navigateToTab, insets, tabs }: TabBarProps) {
  const { _ } = useLingui();
  const { danger, muted, text } = useAppColors();
  const { tabBar, tabLine, tabOn, tabOnEdge } = usePartColors();
  const { width, fontScale } = useWindowDimensions();
  const keyboardHeight = useKeyboardHeight();
  const [nameWidths, setNameWidths] = useState<Record<string, number>>({});
  const [held, setHeld] = useState<TabItem | null>(null);

  if (keyboardHeight > 0) return null;

  // INVARIANT: every name grows with the system's text size up to the size at which the longest still fits its tab.
  const room = (width - 2 * BAR_PADDING - (tabs.length - 1) * TAB_GAP) / tabs.length - 2 * TAB_EDGE;
  const longest = Math.max(0, ...tabs.map(({ title }) => nameWidths[title] ?? 0));
  const scale = longest > 0 ? Math.min(fontScale, room / longest) : Math.min(fontScale, 1);
  const nameSize = { fontSize: NAME_SIZE * scale, lineHeight: NAME_LINE * scale };

  return (
    <View
      accessibilityRole="tablist"
      style={[styles.bar, { paddingBottom: insets.bottom, backgroundColor: tabBar, borderColor: tabLine }]}
    >
      {/* WHY: measures the names at the normal text size, one line each, which the tabs' own names cannot tell. */}
      <View importantForAccessibility="no-hide-descendants" pointerEvents="none" style={styles.measure}>
        {tabs.map(({ title }) => (
          <Text
            key={title}
            allowFontScaling={false}
            onLayout={({ nativeEvent }) => {
              const measured = nativeEvent.layout.width;
              setNameWidths((current) => (current[title] === measured ? current : { ...current, [title]: measured }));
            }}
            style={styles.name}
          >
            {title}
          </Text>
        ))}
      </View>
      {state.routes.map((route, index) => {
        const tab = tabs.find(({ name }) => name === route.name);
        if (!tab) return null;
        const isActive = index === state.index;
        const color = isActive ? text : muted;
        return (
          <Pressable
            key={route.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: isActive }}
            accessibilityLabel={
              tab.needsAttention ? `${tab.title}, ${_(msg`mobile.sync.indicator.attention`)}` : tab.title
            }
            onPress={() => {
              // WHY: the tab's stack listens for this event, and returns to its first screen when the tab is active.
              const event = emitter.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
              if (!isActive && !event.defaultPrevented) navigateToTab(route.key);
            }}
            onLongPress={() => setHeld(tab)}
            onPressOut={() => setHeld(null)}
            style={({ pressed }) => [
              styles.tab,
              {
                backgroundColor: isActive || pressed ? tabOn : "transparent",
                borderColor: isActive ? tabOnEdge : "transparent",
              },
            ]}
          >
            <View>
              <Icon name={tab.icon} color={color} />
              {tab.needsAttention && <View style={[styles.dot, { backgroundColor: danger }]} />}
            </View>
            <Text allowFontScaling={false} numberOfLines={1} style={[styles.name, nameSize, { color }]}>
              {tab.title}
            </Text>
          </Pressable>
        );
      })}
      {held && <HeldTab tab={held} />}
    </View>
  );
}

type HeldTabProps = {
  tab: TabItem;
};

// The held tab's name at the full text size, for those who cannot read it in the bar.
function HeldTab({ tab }: HeldTabProps) {
  const { text } = useAppColors();
  const { popover, popoverEdge, shadow } = usePartColors();

  return (
    <Layer isModal={false}>
      <View importantForAccessibility="no-hide-descendants" pointerEvents="none" style={styles.heldPlace}>
        <View
          style={[
            styles.held,
            { backgroundColor: popover, borderColor: popoverEdge, boxShadow: `0 8px 24px ${shadow}` },
          ]}
        >
          <Icon name={tab.icon} size={48} color={text} />
          <Text style={[styles.heldName, { color: text }]}>{tab.title}</Text>
        </View>
      </View>
    </Layer>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    gap: TAB_GAP,
    paddingTop: BAR_PADDING,
    paddingHorizontal: BAR_PADDING,
    borderTopWidth: 2,
  },
  // WHY: a row wider than the screen, so no name wraps or shrinks while it is measured.
  measure: { position: "absolute", top: 0, left: 0, width: 2000, flexDirection: "row", opacity: 0 },
  tab: {
    flex: 1,
    minHeight: 60,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    borderWidth: TAB_EDGE,
    borderRadius: 12,
  },
  name: { fontSize: NAME_SIZE, lineHeight: NAME_LINE, fontWeight: "500" },
  dot: { position: "absolute", top: -2, right: -3, width: 8, height: 8, borderRadius: 4 },
  heldPlace: { flex: 1, alignItems: "center", justifyContent: "center", padding: 16 },
  held: { alignItems: "center", gap: 12, padding: 24, borderWidth: 2, borderRadius: 18 },
  heldName: { fontSize: 22, lineHeight: 30, fontWeight: "600", textAlign: "center" },
});
