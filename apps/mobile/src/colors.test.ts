import { DARK_THEMES, LIGHT_THEMES } from "@koloda/app";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DARK_PALETTES, LIGHT_PALETTES } from "./colors";

// WHY: the theme files sit outside `apps/mobile`, so they are listed as inputs of its `test` target (project.json);
// without that, Nx replays a cached pass after they change.
const THEMES_DIR = resolve(__dirname, "../../../libs/ui/src/lib/styles/themes");

function themeTokens(id: string) {
  const css = readFileSync(resolve(THEMES_DIR, `${id}.css`), "utf8");
  const tokens = new Map([...css.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((match) => [match[1]!, match[2]!.trim()]));
  return (name: string): string => {
    const value = tokens.get(name);
    if (value === undefined) throw new Error(`${name} not found in ${id}.css`);
    const alias = value.match(/^var\((--[\w-]+)\)$/);
    return alias ? tokens.get(alias[1]!)! : value;
  };
}

it("has a palette for every theme the settings offer", () => {
  expect(Object.keys(LIGHT_PALETTES).sort()).toEqual(Object.keys(LIGHT_THEMES).sort());
  expect(Object.keys(DARK_PALETTES).sort()).toEqual(Object.keys(DARK_THEMES).sort());
});

it.each([
  ...Object.entries(LIGHT_PALETTES).map(([id, palette]) => ({ id, palette, danger: "--color-red-2" })),
  ...Object.entries(DARK_PALETTES).map(([id, palette]) => ({ id, palette, danger: "--color-red" })),
])("takes the colors of $id from its theme file", ({ id, palette, danger }) => {
  const token = themeTokens(id);
  const { background: _background, codeBackground: _codeBackground, border: _border, ...taken } = palette;

  expect(taken).toEqual({
    // WHY: GitHub Dark's surface is lighter than its theme's on purpose (colors.ts).
    surface: id === "github-dark" ? "#151b23" : token("--color-bg"),
    text: token("--color-mono-1"),
    muted: token("--color-mono-2"),
    link: token("--color-blue"),
    danger: token(danger),
    success: token("--color-green"),
    syntax: Object.fromEntries(Object.keys(palette.syntax).map((kind) => [kind, token(`--fg-syntax-${kind}`)])),
  });
});
