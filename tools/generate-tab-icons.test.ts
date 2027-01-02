import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  buildTabIcons,
  parseIcon,
  parseIconShell,
  renderSvg,
  renderVectorDrawable,
  tabIconPath,
} from "./generate-tab-icons.ts";

const shellSource = `
export function Icon({ strokeWidth = 1.5, children, ...props }: IconProps) {
  return <svg width={24} height={24} viewBox="0 0 24 24" strokeWidth={strokeWidth} {...props}>{children}</svg>;
}`;

const icon = (body: string, iconProps = "{...props}") => `
export function TestIcon(props: IconProps) {
  return <Icon ${iconProps}>${body}</Icon>;
}`;

describe("generate-tab-icons", () => {
  const shell = parseIconShell("icon.tsx", shellSource);

  it("draws each path with the shell's stroke, keeping caps and joins only where the icon sets them", () => {
    const xml = renderVectorDrawable(
      shell,
      parseIcon(
        "test-icon.tsx",
        icon('<path d="M1 2L3 4" strokeLinecap="round" strokeLinejoin="round" /><path d="M5 6Z" />'),
      ),
    );

    expect(xml).toContain('android:viewportWidth="24"');
    expect(xml).toContain('android:width="24dp"');
    const paths = xml.split("<path").slice(1);
    expect(paths).toHaveLength(2);
    expect(paths[0]).toContain('android:pathData="M1 2L3 4"');
    expect(paths[0]).toContain('android:strokeWidth="1.5"');
    expect(paths[0]).toContain('android:strokeLineCap="round"');
    expect(paths[0]).toContain('android:strokeLineJoin="round"');
    expect(paths[1]).toContain('android:pathData="M5 6Z"');
    expect(paths[1]).not.toContain("strokeLineCap");
    expect(paths[1]).not.toContain("fillColor");
  });

  it("draws the same paths as an SVG for iOS, with the shell's stroke and the icon's caps and joins", () => {
    const svg = renderSvg(
      shell,
      parseIcon(
        "test-icon.tsx",
        icon('<path d="M1 2L3 4" strokeLinecap="round" /><path d="M5 6Z" />', "strokeWidth={2}"),
      ),
    );

    expect(svg).toContain('viewBox="0 0 24 24"');
    expect(svg).toContain('stroke-width="2"');
    const paths = svg.split("<path").slice(1);
    expect(paths).toHaveLength(2);
    expect(paths[0]).toContain('d="M1 2L3 4"');
    expect(paths[0]).toContain('stroke-linecap="round"');
    expect(paths[0]).not.toContain("stroke-linejoin");
    expect(paths[1]).toBe(' d="M5 6Z" />\n</svg>\n');
  });

  it("draws a circle as two half-circle arcs", () => {
    const { paths } = parseIcon("test-icon.tsx", icon('<circle cx="12" cy="12" r="10" strokeLinecap="round" />'));

    expect(paths).toEqual([{ d: "M2 12A10 10 0 1 0 22 12A10 10 0 1 0 2 12Z", strokeLinecap: "round" }]);
  });

  it("uses a stroke width the icon passes to the shell over the shell's default", () => {
    const xml = renderVectorDrawable(shell, parseIcon("test-icon.tsx", icon('<path d="M1 2" />', "strokeWidth={2}")));

    expect(xml).toContain('android:strokeWidth="2"');
  });

  it.each([
    ["a shape other than a path or a circle", '<rect width="4" height="4" />', "<rect>"],
    ["a circle without its radius", '<circle cx="12" cy="12" />', "`r`"],
    ["a path attribute it does not convert", '<path d="M1 2" fill="red" />', "`fill`"],
    ["a computed path", "<path d={shape} />", "string literal"],
  ])("fails on %s instead of converting lossily", (_case, body, message) => {
    expect(() => parseIcon("test-icon.tsx", icon(body))).toThrow(message);
  });

  it("matches the committed drawables and imagesets, so a desktop icon edit regenerates them", () => {
    for (const [file, content] of Object.entries(buildTabIcons())) {
      const path = tabIconPath(file);
      expect(existsSync(path), `${path} is missing; run \`bun run gen:tab-icons\``).toBe(true);
      expect(readFileSync(path, "utf8"), `${path} is stale; run \`bun run gen:tab-icons\``).toBe(content);
    }
  });
});
