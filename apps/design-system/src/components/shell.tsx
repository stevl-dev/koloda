import { subscribeToPageUnload, useAssistantEngineHost, useConversationSaveHost } from "@koloda/assistant-react";
import {
  AiIcon,
  AlgorithmsIcon,
  DecksIcon,
  HomeIcon,
  Layout,
  SettingsIcon,
  StatisticsIcon,
  TemplatesIcon,
} from "@koloda/ui";
import type { IconComponent } from "@koloda/ui";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Outlet } from "@tanstack/react-router";
import { Titlebar } from "./titlebar";

type NavItem = {
  to: string;
  label: MessageDescriptor;
  icon: IconComponent;
};

const appMenu: NavItem[] = [
  { to: "/", label: msg`nav.home`, icon: HomeIcon },
  { to: "/statistics", label: msg`nav.statistics`, icon: StatisticsIcon },
  { to: "/decks", label: msg`nav.decks`, icon: DecksIcon },
  { to: "/algorithms", label: msg`nav.algorithms`, icon: AlgorithmsIcon },
  { to: "/templates", label: msg`nav.templates`, icon: TemplatesIcon },
  { to: "/ai", label: msg`nav.ai`, icon: AiIcon },
];

const secondaryMenu: NavItem[] = [{ to: "/settings", label: msg`nav.settings`, icon: SettingsIcon }];

export function Shell() {
  // WHY: application-shell hosts, as `App` in `@koloda/app-react` mounts them.
  // `AssistantChat` throws without the engine, and saves need the save host.
  useAssistantEngineHost({ subscribeShutdown: subscribeToPageUnload });
  useConversationSaveHost();

  return (
    <Layout titlebar={<Titlebar />}>
      <Layout.Nav>
        {appMenu.map((item) => (
          <Layout.NavLink to={item.to} msg={item.label} icon={item.icon} key={item.to} />
        ))}
        <div className="grow" />
        {secondaryMenu.map((item) => (
          <Layout.NavLink to={item.to} msg={item.label} icon={item.icon} key={item.to} />
        ))}
      </Layout.Nav>
      <Outlet />
    </Layout>
  );
}
