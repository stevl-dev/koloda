import { Children, Fragment } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useAppColors } from "../colors";
import { usePartColors } from "../part-colors";
import { Checkbox } from "../parts/checkbox";
import { Icon } from "../parts/icon";
import type { IconName } from "../parts/icon";
import { rememberPress } from "../parts/opener";
import { Switch } from "../parts/switch";
import type {
  SettingsCheckRowProps,
  SettingsControlProps,
  SettingsLinkRowProps,
  SettingsRowProps,
  SettingsSectionProps,
  SettingsSwitchRowProps,
  SettingsTextRowProps,
} from "./settings-section";

export function SettingsSection({ title, footer, hasRowIcons = false, children }: SettingsSectionProps) {
  const { surface } = useAppColors();
  const { hairline } = usePartColors();

  return (
    <View style={styles.section}>
      {title && <SectionTitle title={title} />}
      <View style={[styles.group, { backgroundColor: surface }]}>
        {Children.toArray(children).map((row, index) => (
          <Fragment key={index}>
            {index > 0 && (
              <View style={[styles.separator, hasRowIcons && styles.iconSeparator, { backgroundColor: hairline }]} />
            )}
            {row}
          </Fragment>
        ))}
      </View>
      {footer && <View>{footer}</View>}
    </View>
  );
}

export function SettingsControl({ title, children }: SettingsControlProps) {
  return (
    <View style={styles.section}>
      {title && <SectionTitle title={title} />}
      {children}
    </View>
  );
}

type SectionTitleProps = {
  title: string;
};

function SectionTitle({ title }: SectionTitleProps) {
  const { muted } = useAppColors();
  return <Text style={[styles.sectionTitle, { color: muted }]}>{title}</Text>;
}

export function SettingsRow({ label, caption, detail, below, children }: SettingsRowProps) {
  const { muted, text } = useAppColors();

  return (
    <View style={styles.block}>
      <View style={styles.line}>
        {(label || caption) && (
          <View style={styles.rowWords}>
            {label && <Text style={[styles.label, { color: text }]}>{label}</Text>}
            {caption && (
              <Text style={[styles.caption, { color: muted }]}>{detail ? `${caption} ${detail}` : caption}</Text>
            )}
          </View>
        )}
        {children}
      </View>
      {below && <View style={styles.below}>{below}</View>}
    </View>
  );
}

// WHY: the whole row takes the tap, so the area is as high as the row and not the switch's 28.
export function SettingsSwitchRow({
  label,
  accessibilityLabel,
  value,
  isDisabled = false,
  onChange,
}: SettingsSwitchRowProps) {
  const { muted, text } = useAppColors();
  const { popoverOn } = usePartColors();

  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ checked: value, disabled: isDisabled }}
      disabled={isDisabled}
      onPress={() => onChange(!value)}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: popoverOn }]}
    >
      <Text style={[styles.label, styles.words, { color: isDisabled ? muted : text }]}>{label}</Text>
      <Switch isOn={value} isDisabled={isDisabled} />
    </Pressable>
  );
}

// WHY: no arrow on a row that opens a screen; one that acts in place (isAction) reads as a button in the link color.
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
  const { danger, link, muted, text } = useAppColors();
  const { popoverOn } = usePartColors();
  const labelColor =
    isDisabled || (isLabelMuted && !isDestructive && !isAction)
      ? muted
      : isDestructive
        ? danger
        : isAction
          ? link
          : text;

  return (
    <Pressable
      accessibilityRole={isAction ? "button" : "link"}
      accessibilityState={{ disabled: isDisabled }}
      disabled={isDisabled}
      onPress={(event) => {
        rememberPress(event);
        onPress();
      }}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: popoverOn }]}
    >
      {/* INVARIANT: `icon` names a drawable, so it is one of `IconName`; the prop is iPhone's too, which has no list. */}
      {icon && <Icon name={icon as IconName} color={isAction ? labelColor : muted} />}
      <View style={styles.words}>
        <Text style={[styles.label, { color: labelColor }]}>{label}</Text>
        {subtitle && <Text style={[styles.caption, { color: muted }]}>{subtitle}</Text>}
      </View>
      {detail && <Text style={[styles.detail, { color: isDetailDanger ? danger : muted }]}>{detail}</Text>}
    </Pressable>
  );
}

// WHY: a box at the row's start where many can be chosen, and a check at its end where one is (role "radio"), as in an
// open select.
export function SettingsCheckRow({
  label,
  role = "checkbox",
  subtitle,
  isChecked,
  isDisabled = false,
  onPress,
}: SettingsCheckRowProps) {
  const { muted, text } = useAppColors();
  const { popoverOn } = usePartColors();
  const color = isDisabled ? muted : text;

  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={label}
      accessibilityState={{ checked: isChecked, disabled: isDisabled }}
      disabled={isDisabled}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: popoverOn }]}
    >
      {role === "checkbox" && <Checkbox isChecked={isChecked} isDisabled={isDisabled} />}
      <View style={styles.words}>
        <Text style={[styles.label, { color }]}>{label}</Text>
        {subtitle && <Text style={[styles.caption, { color: muted }]}>{subtitle}</Text>}
      </View>
      {role === "radio" && isChecked && <Icon name="part_check" size={20} color={color} />}
    </Pressable>
  );
}

export function SettingsSeparator() {
  const { hairline } = usePartColors();
  return <View style={[styles.separator, { backgroundColor: hairline }]} />;
}

export function SettingsTextRow({ text, isMuted = false }: SettingsTextRowProps) {
  const colors = useAppColors();

  return (
    <View style={styles.row}>
      <Text style={[styles.caption, styles.words, { color: isMuted ? colors.muted : colors.text }]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 8 },
  sectionTitle: { fontSize: 14, lineHeight: 20, fontWeight: "600" },
  group: { borderRadius: 12, overflow: "hidden" },
  separator: { height: 1, marginLeft: 16 },
  // INVARIANT: the row's padding, the icon, and the gap after it, so the separator still starts at the text.
  iconSeparator: { marginLeft: 16 + 24 + 12 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 56,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  block: { minHeight: 56, justifyContent: "center", paddingHorizontal: 16, paddingVertical: 6 },
  line: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  words: { flexGrow: 1, flexShrink: 1 },
  // WHY: they do not grow, so a text field beside them takes all the room they leave.
  rowWords: { flexShrink: 1 },
  label: { fontSize: 16, lineHeight: 24, fontWeight: "500" },
  detail: { flexShrink: 1, fontSize: 16, lineHeight: 24, textAlign: "right" },
  caption: { fontSize: 14, lineHeight: 20 },
  below: { paddingTop: 4, paddingBottom: 8 },
});
