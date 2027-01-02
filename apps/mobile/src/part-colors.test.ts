import { DARK_THEMES, LIGHT_THEMES } from "@koloda/app";
import { PART_COLORS } from "./part-colors";

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5]
    .map((start) => Number.parseInt(hex.slice(start, start + 2), 16) / 255)
    .map((channel) => (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrast(one: string, other: string): number {
  const [dark, light] = [luminance(one), luminance(other)].sort((a, b) => a - b);
  return (light! + 0.05) / (dark! + 0.05);
}

it("has the parts' colors for every theme the settings offer", () => {
  expect(Object.keys(PART_COLORS).sort()).toEqual([...Object.keys(LIGHT_THEMES), ...Object.keys(DARK_THEMES)].sort());
});

it.each(Object.entries(PART_COLORS))("keeps the labels of filled buttons readable in %s", (_id, { buttons }) => {
  for (const { top, label } of [buttons.main, buttons.red]) expect(contrast(top, label)).toBeGreaterThanOrEqual(4.5);
});
