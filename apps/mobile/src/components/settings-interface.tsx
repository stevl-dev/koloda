import {
  DARK_THEMES,
  ERROR_MESSAGES,
  formatAppError,
  LANGUAGES,
  LIGHT_THEMES,
  MOTION_SETTINGS,
  SCHEMES,
} from "@koloda/app";
import type { DarkTheme, LightTheme, MotionSetting, Scheme } from "@koloda/app";
import { darkThemeAtom, langAtom, lightThemeAtom, motionSettingAtom, schemeAtom } from "@koloda/core-react";
import { useInterfaceSettingWriteError, useInterfaceSettingWriteWith } from "@koloda/settings-react/interface-settings";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useAtomValue } from "jotai";
import { ScrollView, StyleSheet, Text } from "react-native";
import { useAppColors } from "../colors";
import { useMobileQueries } from "../host/queries-context";
import { MenuPicker } from "./menu-picker";
import { SegmentedChoice } from "./segmented-choice";
import { SettingsControl, SettingsRow, SettingsSection } from "./settings-section";
import { TimestampFormatChoices } from "./timestamp-format-choices";
import { useHeaderScroll } from "./use-header-scroll";

export function SettingsInterface() {
  const { _ } = useLingui();
  const colors = useAppColors();
  const onScroll = useHeaderScroll();
  const { patchSettingsMutation } = useMobileQueries();
  const write = useInterfaceSettingWriteWith(patchSettingsMutation);
  const writeError = useInterfaceSettingWriteError();
  const language = useAtomValue(langAtom);
  const scheme = useAtomValue(schemeAtom);
  const lightTheme = useAtomValue(lightThemeAtom);
  const darkTheme = useAtomValue(darkThemeAtom);
  const motion = useAtomValue(motionSettingAtom);

  return (
    <ScrollView contentContainerStyle={styles.screen} onScroll={onScroll}>
      {writeError && (
        <Text accessibilityRole="alert" style={{ color: colors.danger }}>
          {formatAppError(writeError, _, ERROR_MESSAGES["db.update"]).message}
        </Text>
      )}
      <SettingsSection>
        <SettingsRow label={_(msg`mobile.settings.interface.language`)}>
          <MenuPicker
            label={_(msg`mobile.settings.interface.language`)}
            choices={LANGUAGES.map(({ id, value }) => ({ value: id, label: value }))}
            value={language}
            onChange={(value) => write("language", value)}
          />
        </SettingsRow>
      </SettingsSection>
      <SettingsControl title={_(msg`mobile.settings.interface.scheme`)}>
        <SegmentedChoice
          label={_(msg`mobile.settings.interface.scheme`)}
          choices={Object.entries(SCHEMES).map(([value, label]) => ({ value, label: _(label) }))}
          value={scheme}
          onChange={(value) => write("scheme", value as Scheme)}
        />
      </SettingsControl>
      <SettingsSection>
        <SettingsRow label={_(msg`mobile.settings.interface.light-theme`)}>
          <MenuPicker
            label={_(msg`mobile.settings.interface.light-theme`)}
            choices={Object.entries(LIGHT_THEMES).map(([value, label]) => ({ value, label }))}
            value={lightTheme}
            onChange={(value) => write("lightTheme", value as LightTheme)}
          />
        </SettingsRow>
        <SettingsRow label={_(msg`mobile.settings.interface.dark-theme`)}>
          <MenuPicker
            label={_(msg`mobile.settings.interface.dark-theme`)}
            choices={Object.entries(DARK_THEMES).map(([value, label]) => ({ value, label }))}
            value={darkTheme}
            onChange={(value) => write("darkTheme", value as DarkTheme)}
          />
        </SettingsRow>
      </SettingsSection>
      <SettingsControl title={_(msg`mobile.settings.interface.motion`)}>
        <SegmentedChoice
          label={_(msg`mobile.settings.interface.motion`)}
          choices={Object.entries(MOTION_SETTINGS).map(([value, label]) => ({ value, label: _(label) }))}
          value={motion}
          onChange={(value) => write("motion", value as MotionSetting)}
        />
      </SettingsControl>
      <SettingsSection>
        <TimestampFormatChoices kind="date" write={write} />
        <TimestampFormatChoices kind="time" write={write} />
      </SettingsSection>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { padding: 16, gap: 24 },
});
