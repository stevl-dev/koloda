import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Writes the assistant's help corpus: `docs/decisions/SPECS-AS-ASSISTANT-HELP.md`.

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));

const SHARED_DIRS = ["docs/specs", "docs/help"];

const MOBILE_DIR = "docs/help/mobile";

export type HelpApp = "desktop" | "mobile";

export const HELP_CORPUS_PATHS = {
  desktop: "libs/ai/src/lib/help-corpus-desktop.generated.ts",
  mobile: "libs/ai/src/lib/help-corpus-mobile.generated.ts",
} as const satisfies Record<HelpApp, string>;

const CORPUS_NAMES = {
  desktop: { constant: "DESKTOP_HELP_CORPUS", idType: "DesktopHelpTopicId" },
  mobile: { constant: "MOBILE_HELP_CORPUS", idType: "MobileHelpTopicId" },
} as const satisfies Record<HelpApp, { constant: string; idType: string }>;

const OTHER_APP_SECTIONS = {
  desktop: "Mobile App",
  mobile: "Desktop and Web",
} as const satisfies Record<HelpApp, string>;

type Section = { heading: string; depth: 2 | 3; markdown: string };

export type SourceTopic = {
  id: string;
  path: string;
  title: string;
  summary: string;
  intro: string;
  sections: Section[];
};

function firstSentence(path: string, paragraph: string): string {
  const text = paragraph.split("\n").join(" ").trim();
  const match = /^(.+?\.)(?:\s|$)/.exec(text);
  if (!match) throw new Error(`${path}: no first sentence to use as the topic summary`);
  return match[1];
}

function firstParagraph(lines: string[]): string {
  const start = lines.findIndex((line) => line.trim() !== "");
  if (start === -1) return "";
  const end = lines.findIndex((line, index) => index > start && line.trim() === "");
  return lines.slice(start, end === -1 ? undefined : end).join("\n");
}

export function parseTopic(path: string, markdown: string): SourceTopic {
  // INVARIANT: the chunks join back into the source exactly; `readHelpTopic` rebuilds whole topics from them.
  const chunks = markdown.split(/^(?=#{2,3} )/m);
  const intro = chunks[0];
  const sections = chunks.slice(1).map((chunk): Section => {
    const heading = chunk.split("\n")[0];
    const depth = heading.startsWith("### ") ? 3 : 2;
    return { heading: heading.slice(depth + 1).trim(), depth, markdown: chunk };
  });

  const introLines = intro.split("\n");
  const titleLine = introLines.find((line) => line.startsWith("# "));
  if (!titleLine) throw new Error(`${path}: no "# " title`);
  const isSpec = path.startsWith("docs/specs/");
  const scope = sections.find((section) => section.depth === 2 && section.heading === "Scope");
  if (isSpec && !scope) throw new Error(`${path}: no Scope section`);
  const summarySource = isSpec
    ? firstParagraph(scope?.markdown.split("\n").slice(1) ?? [])
    : firstParagraph(introLines.slice(introLines.indexOf(titleLine) + 1));

  const name = path.split("/").pop() ?? path;
  return {
    id: name.replace(/\.md$/, "").toLowerCase(),
    path,
    title: titleLine.slice(2).trim(),
    summary: firstSentence(path, summarySource),
    intro,
    sections,
  };
}

function listMarkdown(dir: string): string[] {
  return readdirSync(join(root, dir))
    .filter((name) => name.endsWith(".md"))
    .map((name) => `${dir}/${name}`);
}

export function readHelpSources(): SourceTopic[] {
  return [...SHARED_DIRS, MOBILE_DIR]
    .flatMap(listMarkdown)
    .map((path) => parseTopic(path, readFileSync(join(root, path), "utf8")));
}

function assertUniqueIds(topics: SourceTopic[]): SourceTopic[] {
  const sorted = [...topics].sort((a, b) => a.id.localeCompare(b.id));
  const duplicate = sorted.find((topic, index) => sorted[index + 1]?.id === topic.id);
  if (duplicate) throw new Error(`two help sources share the topic id "${duplicate.id}"`);
  return sorted;
}

function withoutOtherAppSections(topics: SourceTopic[], app: HelpApp): SourceTopic[] {
  const dropped = new Set<string>();
  const kept = topics.map((topic) => {
    let isDropping = false;
    const sections = topic.sections.filter((section) => {
      if (section.depth === 2) isDropping = section.heading === OTHER_APP_SECTIONS[app];
      if (isDropping) dropped.add(section.heading);
      return !isDropping;
    });
    return { ...topic, sections };
  });
  for (const topic of kept) {
    const text = topic.intro + topic.sections.map((section) => section.markdown).join("");
    const pointer = [...dropped].find((heading) => text.includes(`§${heading}`));
    if (pointer) throw new Error(`${topic.path}: points at §${pointer}, which the ${app} help leaves out`);
  }
  return kept;
}

// INVARIANT: each app reads the shared sources without the other's section: desktop (and the web demo) without
// Mobile App, mobile without Desktop and Web. Mobile also reads each `docs/help/mobile/` topic in place of the shared
// topic of the same id.
export function buildHelpCorpus(sources: SourceTopic[], app: HelpApp): SourceTopic[] {
  const isMobileSource = (topic: SourceTopic) => topic.path.startsWith(`${MOBILE_DIR}/`);
  const shared = assertUniqueIds(sources.filter((topic) => !isMobileSource(topic)));
  if (app === "desktop") return withoutOtherAppSections(shared, app);
  const variants = assertUniqueIds(sources.filter(isMobileSource));
  const variantIds = new Set(variants.map((topic) => topic.id));
  const replaced = assertUniqueIds([...shared.filter((topic) => !variantIds.has(topic.id)), ...variants]);
  return withoutOtherAppSections(replaced, app);
}

export function renderHelpCorpus(topics: SourceTopic[], app: HelpApp): string {
  const { constant, idType } = CORPUS_NAMES[app];
  const body = topics.map(({ id, title, summary, intro, sections }) => ({ id, title, summary, intro, sections }));
  const ids = topics.map((topic) => JSON.stringify(topic.id)).join(" | ");
  return [
    "// Generated by `bun run gen:help` from `docs/specs/` and `docs/help/`. Do not edit.",
    'import type { HelpCorpus } from "./help-corpus";',
    "",
    `export type ${idType} = ${ids};`,
    "",
    `export const ${constant}: HelpCorpus = ${JSON.stringify(body, null, 2)};`,
    "",
  ].join("\n");
}

if (import.meta.main) {
  const sources = readHelpSources();
  for (const app of ["desktop", "mobile"] as const) {
    writeFileSync(join(root, HELP_CORPUS_PATHS[app]), renderHelpCorpus(buildHelpCorpus(sources, app), app));
  }
}
