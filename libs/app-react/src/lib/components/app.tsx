import { useHotkeyScope } from "@koloda/core-react";
import {
  subscribeToPageUnload,
  useAssistantEngineHost,
  useConversationSaveHost,
  useSettingsChangeHandler,
} from "@koloda/assistant-react";
import { showSavedSettings } from "@koloda/settings-react";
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
import type { LinkProps } from "@tanstack/react-router";
import type { PropsWithChildren } from "react";
import { useAppHotkeys } from "../hooks/use-app-hotkeys";
import { useAttachmentSweep } from "../hooks/use-attachment-sweep";
import { useGlobalSync } from "../hooks/use-global-sync";

export const LANDING_ROUTE = "/dashboard";

type MenuItem = { to: LinkProps["to"]; t: MessageDescriptor; icon: IconComponent };

const appMenu = [
  { to: LANDING_ROUTE, t: msg`nav.home`, icon: HomeIcon },
  { to: "/statistics", t: msg`nav.statistics`, icon: StatisticsIcon },
  { to: "/decks", t: msg`nav.decks`, icon: DecksIcon },
  { to: "/algorithms", t: msg`nav.algorithms`, icon: AlgorithmsIcon },
  { to: "/templates", t: msg`nav.templates`, icon: TemplatesIcon },
  { to: "/ai", t: msg`nav.ai`, icon: AiIcon },
] satisfies MenuItem[];

const secondaryMenu = [{ to: "/settings", t: msg`nav.settings`, icon: SettingsIcon }] satisfies MenuItem[];

export function App({ children }: PropsWithChildren) {
  useGlobalSync();
  useAppHotkeys();
  useAttachmentSweep();
  // WHY: Engine + persistence + shutdown listeners must outlive the AI route so
  // closing the app from another route still records `app_shutdown` / flush.
  useConversationSaveHost();
  useAssistantEngineHost({ subscribeShutdown: subscribeToPageUnload });
  useSettingsChangeHandler(showSavedSettings);
  useHotkeyScope("navigation", "enable", true);

  return (
    <>
      <Layout.Nav>
        {appMenu.map(({ to, t, icon }) => (
          <Layout.NavLink to={to} msg={t} icon={icon} key={to} />
        ))}
        <div className="grow" />
        {secondaryMenu.map(({ to, t, icon }) => (
          <Layout.NavLink to={to} msg={t} icon={icon} key={to} />
        ))}
      </Layout.Nav>
      {children}
    </>
  );
}
