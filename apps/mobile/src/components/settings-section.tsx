import { Host, Icon } from "@expo/ui";
import { Children, Fragment } from "react";
import type { ReactNode } from "react";
import { Image, Platform, Pressable, StyleSheet, Switch, Text, View } from "react-native";
import { useAppColors } from "../colors";

export type SettingsSectionProps = {
  title?: string;
  footer?: ReactNode;
  hasRowIcons?: boolean;
  children: ReactNode;
};

export function SettingsSection({ title, footer, hasRowIcons = false, children }: SettingsSectionProps) {
  const colors = useAppColors();
  const rows = Children.toArray(children);

  return (
    <View style={styles.section}>
      {title && <Text style={[styles.title, { color: colors.muted }]}>{title}</Text>}
      <View style={[styles.group, { backgroundColor: colors.surface }]}>
        {rows.map((row, index) => (
          <Fragment key={index}>
            {index > 0 && (
              <View
                style={[styles.separator, hasRowIcons && styles.iconSeparator, { backgroundColor: colors.border }]}
              />
            )}
            {row}
          </Fragment>
        ))}
      </View>
      {footer && <View style={styles.footer}>{footer}</View>}
    </View>
  );
}

export type SettingsControlProps = {
  title?: string;
  children: ReactNode;
};

// WHY: a native segmented control is a capsule whose corners no prop changes, so it sits on the screen, not inside a
// section, where its round ends would clash with the section's smaller corners.
export function SettingsControl({ title, children }: SettingsControlProps) {
  const colors = useAppColors();

  return (
    <View style={styles.section}>
      {title && <Text style={[styles.title, { color: colors.muted }]}>{title}</Text>}
      {children}
    </View>
  );
}

export type SettingsRowProps = {
  label?: string;
  caption?: string;
  detail?: string;
  below?: ReactNode;
  children: ReactNode;
};

export function SettingsRow({ label, caption, detail, below, children }: SettingsRowProps) {
  const colors = useAppColors();

  return (
    <View style={styles.row}>
      <View style={styles.line}>
        {label && <Text style={[styles.label, { color: colors.text }]}>{label}</Text>}
        {children}
      </View>
      {below && <View style={styles.below}>{below}</View>}
      {caption && (
        <View style={[styles.line, styles.captionLine]}>
          <Text style={[styles.caption, { color: colors.muted }]}>{caption}</Text>
          {detail && <Text style={[styles.caption, { color: colors.muted }]}>{detail}</Text>}
        </View>
      )}
    </View>
  );
}

export type SettingsSwitchRowProps = {
  label: string;
  accessibilityLabel?: string;
  value: boolean;
  isDisabled?: boolean;
  onChange: (value: boolean) => void;
};

export function SettingsSwitchRow({
  label,
  accessibilityLabel,
  value,
  isDisabled = false,
  onChange,
}: SettingsSwitchRowProps) {
  const colors = useAppColors();

  return (
    <SettingsRow label={label}>
      <Switch
        accessibilityLabel={accessibilityLabel ?? label}
        value={value}
        disabled={isDisabled}
        accessibilityState={{ disabled: isDisabled }}
        onValueChange={onChange}
        trackColor={{ true: colors.link, false: colors.border }}
        style={styles.switch}
      />
    </SettingsRow>
  );
}

export type SettingsLinkRowProps = {
  label: string;
  // INVARIANT: names a drawable and an imageset `bun run gen:tab-icons` writes (`tools/generate-tab-icons.ts`).
  icon?: string;
  subtitle?: string;
  detail?: string;
  isDetailDanger?: boolean;
  isLabelMuted?: boolean;
  isAction?: boolean;
  isDestructive?: boolean;
  isDisabled?: boolean;
  onPress: () => void;
};

// WHY: a row that opens another screen ends in a chevron, as iOS lists do; one that acts in place (isAction) reads as
// a button in the link color, or the danger color when it destroys, and has none. Android lists draw no chevron.
export function SettingsLinkRow({
  label,
  icon,
  subtitle,
  detail,
  isDetailDanger = false,
  isLabelMuted = false,
  isAction = false,
  isDestructive = false,
  isDisabled = false,
  onPress,
}: SettingsLinkRowProps) {
  const colors = useAppColors();
  const labelColor = isDisabled
    ? colors.muted
    : isDestructive
      ? colors.danger
      : isAction
        ? colors.link
        : isLabelMuted
          ? colors.muted
          : colors.text;

  return (
    <Pressable
      accessibilityRole={isAction ? "button" : "link"}
      accessibilityState={{ disabled: isDisabled }}
      disabled={isDisabled}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.border }]}
    >
      <View style={styles.line}>
        <View style={styles.lead}>
          {icon && <Image source={{ uri: icon }} style={[styles.icon, { tintColor: colors.text }]} />}
          <View style={styles.linkText}>
            <Text style={[styles.label, { color: labelColor }]}>{label}</Text>
            {subtitle && <Text style={[styles.caption, { color: colors.muted }]}>{subtitle}</Text>}
          </View>
        </View>
        <View style={styles.trailing}>
          {detail && (
            <Text style={[styles.detail, { color: isDetailDanger ? colors.danger : colors.muted }]}>{detail}</Text>
          )}
          {!isAction && Platform.OS === "ios" && (
            <Host matchContents>
              <Icon name="chevron.right" size={14} color={colors.muted} />
            </Host>
          )}
        </View>
      </View>
    </Pressable>
  );
}

export type SettingsCheckRowProps = {
  label: string;
  role?: "checkbox" | "radio";
  subtitle?: string;
  isChecked: boolean;
  isDisabled?: boolean;
  onPress: () => void;
};

// WHY: iOS marks the chosen rows of a list with a checkmark at the row's end, both where many can be chosen and where
// one is (role "radio"); Android has no such convention, so it shows a check glyph there.
export function SettingsCheckRow({
  label,
  role = "checkbox",
  subtitle,
  isChecked,
  isDisabled = false,
  onPress,
}: SettingsCheckRowProps) {
  const colors = useAppColors();
  const textColor = isDisabled ? colors.muted : colors.text;
  const checkColor = isDisabled ? colors.muted : colors.link;

  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={label}
      accessibilityState={
        role === "radio" ? { selected: isChecked, disabled: isDisabled } : { checked: isChecked, disabled: isDisabled }
      }
      disabled={isDisabled}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.border }]}
    >
      <View style={styles.line}>
        <View style={styles.linkText}>
          <Text style={[styles.label, { color: textColor }]}>{label}</Text>
          {subtitle && <Text style={[styles.caption, { color: colors.muted }]}>{subtitle}</Text>}
        </View>
        {isChecked &&
          (Platform.OS === "ios" ? (
            <Host matchContents>
              <Icon name="checkmark" size={17} color={checkColor} />
            </Host>
          ) : (
            <Text style={[styles.label, { color: checkColor }]}>✓</Text>
          ))}
      </View>
    </Pressable>
  );
}

export function SettingsSeparator() {
  const colors = useAppColors();
  return <View style={[styles.separator, { backgroundColor: colors.border }]} />;
}

export type SettingsTextRowProps = {
  text: string;
  isMuted?: boolean;
};

export function SettingsTextRow({ text, isMuted = false }: SettingsTextRowProps) {
  const colors = useAppColors();

  return (
    <View style={[styles.row, styles.textRow]}>
      <Text style={[styles.caption, { color: isMuted ? colors.muted : colors.text }]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  textRow: { paddingVertical: 11 },
  section: { gap: 6 },
  title: { fontSize: 13, paddingHorizontal: 16 },
  group: { borderRadius: 12, overflow: "hidden" },
  // WHY: the separator starts at the row's text, as in iOS grouped lists.
  separator: { height: StyleSheet.hairlineWidth, marginLeft: 16 },
  // INVARIANT: the row's padding, the icon, and the gap after it, so the separator still starts at the text.
  iconSeparator: { marginLeft: 16 + 24 + 12 },
  footer: { paddingHorizontal: 16 },
  row: { minHeight: 44, justifyContent: "center", paddingHorizontal: 16, paddingVertical: 6 },
  line: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  label: { fontSize: 17, flexShrink: 1 },
  lead: { flexDirection: "row", alignItems: "center", gap: 12, flexShrink: 1 },
  icon: { width: 24, height: 24 },
  linkText: { flexShrink: 1, gap: 2 },
  trailing: { flexDirection: "row", alignItems: "center", gap: 8 },
  detail: { fontSize: 17 },
  below: { paddingTop: 4, paddingBottom: 8 },
  // WHY: the menu beside the label is taller than the text, which leaves room above the label; the caption line adds
  // the same room below, so a two-line row is not cramped at its bottom edge.
  captionLine: { paddingTop: 2, paddingBottom: 8 },
  caption: { fontSize: 15 },
  // WHY: React Native's iOS switch sets `alignSelf: "flex-start"` on itself, which pins it to the top of the row.
  switch: { alignSelf: "center" },
});
