import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

// Writes the Android vector drawables and iOS asset-catalog imagesets for the mobile tab bar and the More list, and the
// drawables of the parts only Android draws, from desktop's icons, so desktop's icons stay the source.
// `apps/mobile/plugins/with-tab-icons.js` copies them into the native projects on prebuild.

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));

const ICONS_DIR = "libs/ui/src/lib/icons";

const TAB_ICONS_DIR = "apps/mobile/assets/tab-icons";

const TAB_ICONS_IOS_DIR = "apps/mobile/assets/tab-icons-ios";

// INVARIANT: the keys are the names iPhone's `apps/mobile/src/app/(tabs)/_layout.tsx` and
// `apps/mobile/src/components/more-list.tsx` ask for, and Android's `apps/mobile/src/parts/icon.tsx` lists.
const TAB_ICONS = {
  tab_lessons: "home-icon.tsx",
  tab_decks: "decks-icon.tsx",
  tab_assistant: "ai-icon.tsx",
  tab_more: "more-icon.tsx",
  tab_settings: "settings-icon.tsx",
  more_presets: "algorithms-icon.tsx",
  more_templates: "templates-icon.tsx",
} as const;

// INVARIANT: the keys are the drawable names `apps/mobile/src/parts/icon.tsx` lists beside those of `TAB_ICONS`.
const ANDROID_ICONS = {
  part_add: "add-icon.tsx",
  part_arrow_up: "arrow-up-icon.tsx",
  part_check: "check-icon.tsx",
  part_chevron: "chevron-icon.tsx",
  part_error: "error-icon.tsx",
} as const;

// WHY: as in desktop's navigation (`libs/ui/src/lib/layout/nav.tsx`), whose look Android's tab bar takes; iPhone's tabs
// keep the icons' own stroke.
const ANDROID_TAB_STROKE = 1.75;

export type IconShell = { viewBox: [number, number]; strokeWidth: number };

type IconPath = { d: string; strokeLinecap?: string; strokeLinejoin?: string };

const PATH_ATTRIBUTES = new Set(["d", "strokeLinecap", "strokeLinejoin"]);

const CIRCLE_ATTRIBUTES = new Set(["cx", "cy", "r", "strokeLinecap", "strokeLinejoin"]);

function parseTsx(path: string, source: string): ts.SourceFile {
  return ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
}

function findAll<T extends ts.Node>(node: ts.Node, isMatch: (node: ts.Node) => node is T): T[] {
  const found: T[] = [];
  const visit = (child: ts.Node) => {
    if (isMatch(child)) found.push(child);
    ts.forEachChild(child, visit);
  };
  visit(node);
  return found;
}

function jsxTag(node: ts.JsxElement | ts.JsxSelfClosingElement): ts.JsxOpeningLikeElement {
  return ts.isJsxElement(node) ? node.openingElement : node;
}

function stringAttribute(path: string, attribute: ts.JsxAttribute): string {
  const name = attribute.name.getText();
  if (!attribute.initializer || !ts.isStringLiteral(attribute.initializer)) {
    throw new Error(`${path}: \`${name}\` must be a string literal to become a drawable attribute`);
  }
  return attribute.initializer.text;
}

export function parseIconShell(path: string, source: string): IconShell {
  const file = parseTsx(path, source);
  const svg = findAll(file, ts.isJsxOpeningElement).find((element) => element.tagName.getText() === "svg");
  const viewBoxAttribute = svg?.attributes.properties.find(
    (property): property is ts.JsxAttribute => ts.isJsxAttribute(property) && property.name.getText() === "viewBox",
  );
  if (!viewBoxAttribute) throw new Error(`${path}: no \`svg\` with a \`viewBox\``);
  const [minX, minY, width, height] = stringAttribute(path, viewBoxAttribute).split(/\s+/).map(Number);
  if (minX !== 0 || minY !== 0) throw new Error(`${path}: a drawable's viewport starts at 0 0`);

  const strokeWidth = findAll(file, ts.isBindingElement).find((element) => element.name.getText() === "strokeWidth");
  if (!strokeWidth?.initializer || !ts.isNumericLiteral(strokeWidth.initializer)) {
    throw new Error(`${path}: no numeric default for \`strokeWidth\``);
  }
  return { viewBox: [width!, height!], strokeWidth: Number(strokeWidth.initializer.text) };
}

// WHY: a drawable has no circle, so one becomes two half-circle arcs.
function parseCircle(path: string, attributes: ts.JsxAttribute[]): IconPath {
  const values: Record<string, string> = {};
  for (const attribute of attributes) {
    const name = attribute.name.getText();
    if (!CIRCLE_ATTRIBUTES.has(name)) throw new Error(`${path}: \`${name}\` on \`<circle>\` is not converted`);
    values[name] = stringAttribute(path, attribute);
  }
  const { cx, cy, r, ...stroke } = values;
  const [x, y, radius] = [cx, cy, r].map(Number);
  if (![x, y, radius].every(Number.isFinite))
    throw new Error(`${path}: a \`<circle>\` needs \`cx\`, \`cy\`, and \`r\``);
  const arc = `A${radius} ${radius} 0 1 0`;
  return { d: `M${x! - radius!} ${y}${arc} ${x! + radius!} ${y}${arc} ${x! - radius!} ${y}Z`, ...stroke };
}

// INVARIANT: anything a drawable cannot draw the same way fails here, so a desktop icon never converts lossily.
export function parseIcon(path: string, source: string): { strokeWidth?: number; paths: IconPath[] } {
  const file = parseTsx(path, source);
  const elements = findAll(
    file,
    (node): node is ts.JsxElement | ts.JsxSelfClosingElement =>
      ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node),
  );
  let strokeWidth: number | undefined;
  const paths: IconPath[] = [];
  for (const element of elements) {
    const tag = jsxTag(element);
    const tagName = tag.tagName.getText();
    const attributes = tag.attributes.properties.filter(ts.isJsxAttribute);
    if (tagName === "Icon") {
      const width = attributes.find((attribute) => attribute.name.getText() === "strokeWidth");
      const value = width?.initializer && ts.isJsxExpression(width.initializer) ? width.initializer.expression : null;
      if (width && !(value && ts.isNumericLiteral(value))) {
        throw new Error(`${path}: \`strokeWidth\` on \`Icon\` must be a number literal`);
      }
      if (value && ts.isNumericLiteral(value)) strokeWidth = Number(value.text);
      continue;
    }
    if (tagName === "circle") {
      paths.push(parseCircle(path, attributes));
      continue;
    }
    if (tagName !== "path")
      throw new Error(`${path}: \`<${tagName}>\` has no drawable equivalent here; use \`<path>\``);
    const iconPath: Record<string, string> = {};
    for (const attribute of attributes) {
      const name = attribute.name.getText();
      if (!PATH_ATTRIBUTES.has(name)) throw new Error(`${path}: \`${name}\` on \`<path>\` is not converted`);
      iconPath[name] = stringAttribute(path, attribute);
    }
    if (!iconPath.d) throw new Error(`${path}: a \`<path>\` has no \`d\``);
    paths.push(iconPath as IconPath);
  }
  if (paths.length === 0) throw new Error(`${path}: no \`<path>\``);
  return { strokeWidth, paths };
}

export function renderVectorDrawable(shell: IconShell, icon: ReturnType<typeof parseIcon>): string {
  const [width, height] = shell.viewBox;
  const strokeWidth = icon.strokeWidth ?? shell.strokeWidth;
  // INVARIANT: the layout is the one `dprint fmt` gives, so `bun run check:format` and the drift test agree.
  const lines = [
    '<?xml version="1.0" encoding="utf-8"?>',
    "<!-- Generated by tools/generate-tab-icons.ts from libs/ui/src/lib/icons; run `bun run gen:tab-icons`. -->",
    "<vector",
    '  xmlns:android="http://schemas.android.com/apk/res/android"',
    `  android:width="${width}dp"`,
    `  android:height="${height}dp"`,
    `  android:viewportWidth="${width}"`,
    `  android:viewportHeight="${height}"`,
    ">",
  ];
  for (const path of icon.paths) {
    lines.push(
      "  <path",
      `    android:pathData="${path.d}"`,
      // WHY: the tab bar tints the whole drawable with its icon colors, so the stroke color only needs to be opaque.
      '    android:strokeColor="#FF000000"',
      `    android:strokeWidth="${strokeWidth}"`,
    );
    if (path.strokeLinecap) lines.push(`    android:strokeLineCap="${path.strokeLinecap}"`);
    if (path.strokeLinejoin) lines.push(`    android:strokeLineJoin="${path.strokeLinejoin}"`);
    lines.push("  />");
  }
  lines.push("</vector>", "");
  return lines.join("\n");
}

export function renderSvg(shell: IconShell, icon: ReturnType<typeof parseIcon>): string {
  const [width, height] = shell.viewBox;
  const strokeWidth = icon.strokeWidth ?? shell.strokeWidth;
  // INVARIANT: the layout is the one `dprint fmt` gives, so `bun run check:format` and the drift test agree.
  const lines = [
    "<!-- Generated by tools/generate-tab-icons.ts from libs/ui/src/lib/icons; run `bun run gen:tab-icons`. -->",
    "<svg",
    '  xmlns="http://www.w3.org/2000/svg"',
    `  width="${width}"`,
    `  height="${height}"`,
    `  viewBox="0 0 ${width} ${height}"`,
    '  fill="none"',
    // WHY: the asset is a template image, so the tab bar tints it and the stroke color only needs to be opaque.
    '  stroke="#000000"',
    `  stroke-width="${strokeWidth}"`,
    ">",
  ];
  for (const path of icon.paths) {
    if (!path.strokeLinecap && !path.strokeLinejoin) {
      lines.push(`  <path d="${path.d}" />`);
      continue;
    }
    lines.push("  <path", `    d="${path.d}"`);
    if (path.strokeLinecap) lines.push(`    stroke-linecap="${path.strokeLinecap}"`);
    if (path.strokeLinejoin) lines.push(`    stroke-linejoin="${path.strokeLinejoin}"`);
    lines.push("  />");
  }
  lines.push("</svg>", "");
  return lines.join("\n");
}

// WHY: vector data is preserved so iOS draws the SVG sharp at every scale, and the template intent lets the tab bar
// tint it with its icon colors, as Android tints the drawables.
export function renderImagesetContents(name: string): string {
  const contents = {
    images: [{ filename: `${name}.svg`, idiom: "universal" }],
    info: { author: "xcode", version: 1 },
    properties: { "preserves-vector-representation": true, "template-rendering-intent": "template" },
  };
  return `${JSON.stringify(contents, null, 2)}\n`;
}

// Each generated file's content, keyed by its path from the repository root.
export function buildTabIcons(): Record<string, string> {
  const read = (file: string) => readFileSync(join(root, ICONS_DIR, file), "utf8");
  const shell = parseIconShell(join(ICONS_DIR, "icon.tsx"), read("icon.tsx"));
  const android = Object.entries(ANDROID_ICONS).map(([name, file]) => [
    join(TAB_ICONS_DIR, `${name}.xml`),
    renderVectorDrawable(shell, parseIcon(join(ICONS_DIR, file), read(file))),
  ]);
  const shared = Object.entries(TAB_ICONS).flatMap(([name, file]) => {
    const icon = parseIcon(join(ICONS_DIR, file), read(file));
    const imageset = join(TAB_ICONS_IOS_DIR, `${name}.imageset`);
    const drawable = name.startsWith("tab_") ? { ...icon, strokeWidth: ANDROID_TAB_STROKE } : icon;
    return [
      [join(TAB_ICONS_DIR, `${name}.xml`), renderVectorDrawable(shell, drawable)],
      [join(imageset, `${name}.svg`), renderSvg(shell, icon)],
      [join(imageset, "Contents.json"), renderImagesetContents(name)],
    ];
  });
  return Object.fromEntries([...android, ...shared]);
}

export function tabIconPath(file: string): string {
  return join(root, file);
}

if (import.meta.main) {
  for (const [file, content] of Object.entries(buildTabIcons())) {
    mkdirSync(dirname(tabIconPath(file)), { recursive: true });
    writeFileSync(tabIconPath(file), content);
  }
}
