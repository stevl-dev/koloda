import { Image } from "react-native";

// INVARIANT: each names a drawable that `bun run gen:tab-icons` writes (`tools/generate-tab-icons.ts`).
export type IconName =
  | "more_presets"
  | "more_templates"
  | "part_add"
  | "part_arrow_up"
  | "part_check"
  | "part_chevron"
  | "part_error"
  | "tab_assistant"
  | "tab_decks"
  | "tab_lessons"
  | "tab_more"
  | "tab_settings";

export type IconProps = {
  name: IconName;
  size?: number;
  color: string;
  rotate?: "90deg" | "-90deg";
};

/** A decoration: what it stands for is in the text or the label beside it. */
export function Icon({ name, size = 24, color, rotate = undefined }: IconProps) {
  return (
    <Image
      source={{ uri: name }}
      importantForAccessibility="no"
      style={[{ width: size, height: size, tintColor: color }, rotate && { transform: [{ rotate }] }]}
    />
  );
}
