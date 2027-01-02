import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { Tabs } from "expo-router/js-tabs";
import { useSyncIndicator } from "../../components/use-sync-indicator";
import { ScreenHeader } from "../../parts/screen-header";
import { TabBar } from "../../parts/tab-bar";
import type { TabItem } from "../../parts/tab-bar";

export default function TabsLayout() {
  const { _ } = useLingui();
  const indicator = useSyncIndicator();
  const tabs: TabItem[] = [
    { name: "index", title: _(msg`mobile.tabs.lessons`), icon: "tab_lessons" },
    { name: "decks", title: _(msg`mobile.tabs.decks`), icon: "tab_decks" },
    { name: "assistant", title: _(msg`mobile.tabs.assistant`), icon: "tab_assistant" },
    {
      name: "settings",
      title: _(msg`mobile.tabs.settings`),
      icon: "tab_settings",
      needsAttention: indicator === "attention",
    },
    { name: "more", title: _(msg`mobile.tabs.more`), icon: "tab_more" },
  ];

  return (
    <Tabs
      // WHY: Back from another tab goes to Lessons before it leaves the app, as it did with the system's tab bar.
      backBehavior="initialRoute"
      // WHY: a tab first mounted by a link to one of its inner screens holds only that screen, with no way to its first
      // one. So every tab mounts at the start, as the system's tabs do.
      screenOptions={{ headerShown: false, lazy: false }}
      tabBar={({ state, emitter, navigateToTab, insets }) => (
        <TabBar state={state} emitter={emitter} navigateToTab={navigateToTab} insets={insets} tabs={tabs} />
      )}
    >
      {tabs.map(({ name, title }) => (
        <Tabs.Screen
          key={name}
          name={name}
          // WHY: the other tabs hold a stack, which draws the header; Lessons is a single screen.
          options={
            name === "index" ? { title, headerShown: true, header: () => <ScreenHeader title={title} /> } : { title }
          }
        />
      ))}
    </Tabs>
  );
}
