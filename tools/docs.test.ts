import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { buildHelpCorpus, HELP_CORPUS_PATHS, readHelpSources, renderHelpCorpus } from "./generate-help-corpus.ts";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));

function listMarkdown(dir: string): string[] {
  return readdirSync(join(root, dir))
    .filter((name) => name.endsWith(".md"))
    .map((name) => join(dir, name));
}

function read(relPath: string): string {
  return readFileSync(join(root, relPath), "utf8");
}

// WHY: guides also write shorthand relative to a package (`live/`, `tests/domain/`) and bare package names
// (`@lingui/react`). Only spans that start with a top-level repo entry are repo paths.
const topLevel = new Set(readdirSync(root));

// WHY: build outputs exist only after a build, so a path into them would pass or fail by machine.
const buildOutputs = new Set(["dist", "target"]);

// WHY: placeholders (`<slug>`, `…`), globs (`*`), and ranges (`..`) are not literal paths.
function pathSpans(markdown: string): string[] {
  const spans = [...markdown.matchAll(/`([^`\n]+)`/g)].map((match) => match[1]);
  return spans.filter(
    (span) =>
      span.includes("/") &&
      topLevel.has(span.split("/")[0]) &&
      !buildOutputs.has(span.split("/")[0]) &&
      !/\s/.test(span) &&
      !/[<>*{}§|…]/.test(span) &&
      !span.includes(".."),
  );
}

const skippedDirs = new Set(["node_modules", "target", "dist", "tmp", "tasks"]);

function allFiles(isWanted: (name: string) => boolean, dir = ""): string[] {
  return readdirSync(join(root, dir), { withFileTypes: true }).flatMap((entry) => {
    if (entry.name.startsWith(".") || skippedDirs.has(entry.name)) return [];
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return allFiles(isWanted, path);
    return isWanted(entry.name) ? [path] : [];
  });
}

function allMarkdown(): string[] {
  return allFiles((name) => name.endsWith(".md"));
}

function withoutFences(markdown: string): string {
  return markdown.replace(/^(```|~~~)[\s\S]*?^\1.*$/gm, "");
}

function headingsAndLabels(markdown: string): string[] {
  const text = withoutFences(markdown);
  const headings = [...text.matchAll(/^#{1,6} (.+)$/gm)].map((match) => match[1].trim());
  const labels = [...text.matchAll(/^\*\*([^*]+)\*\*/gm)].map((match) => match[1].replace(/[.:]$/, ""));
  return [...headings, ...labels];
}

// WHY: a pointer names a heading by its text, and a longer heading may continue after a colon or a parenthesis
// (`§Project-specific noise` for "Project-specific noise: do not raise").
function resolvesTo(headings: string[], name: string): boolean {
  return headings.some(
    (heading) => heading === name || heading.startsWith(`${name}:`) || heading.startsWith(`${name} (`),
  );
}

function sectionBody(markdown: string, heading: string): string | null {
  const lines = markdown.split("\n");
  const start = lines.findIndex((line) => line === `## ${heading}`);
  if (start === -1) return null;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => line.startsWith("## "));
  return (end === -1 ? rest : rest.slice(0, end)).join("\n").trim();
}

describe("markdown paths", () => {
  // WHY: specs never name code; the "functional specs" block rejects paths in them.
  const docs = allMarkdown().filter((file) => !file.startsWith("docs/specs/"));

  it.each(docs)("%s names only paths that exist", (doc) => {
    const missing = pathSpans(read(doc)).filter((span) => !existsSync(join(root, span)));
    expect(missing).toEqual([]);
  });
});

describe("functional specs", () => {
  const specs = listMarkdown("docs/specs");

  it.each(specs)("%s opens with Scope, What it is, Core model", (spec) => {
    const headings = read(spec)
      .split("\n")
      .filter((line) => line.startsWith("## "))
      .slice(0, 3);
    expect(headings).toEqual(["## Scope", "## What it is", "## Core model"]);
  });

  // WHY: heading text is the pointer id, so one case convention keeps pointers predictable.
  it.each(specs)("%s uses Title Case headings", (spec) => {
    const lowercase = new Set(["a", "an", "the", "and", "or", "but", "on", "to", "of", "in", "for", "at", "by"]);
    const mandated = new Set(["What it is", "Core model"]);
    const headings = [...withoutFences(read(spec)).matchAll(/^#{2,6} (.+)$/gm)]
      .map((match) => match[1].trim())
      .filter((heading) => !mandated.has(heading));
    const miscased = headings.filter((heading) =>
      heading.split(" ").some((word, index) => {
        if (!/^[a-z]/.test(word)) return false;
        return index === 0 || !lowercase.has(word);
      }),
    );
    expect(miscased).toEqual([]);
  });

  it.each(specs)("%s has a Relationships section inside Core model", (spec) => {
    const markdown = read(spec);
    const core = markdown.indexOf("\n## Core model\n");
    const relationships = markdown.indexOf("\n### Relationships\n");
    const next = markdown.indexOf("\n## ", core + 1);
    expect(relationships).toBeGreaterThan(core);
    expect(next === -1 || relationships < next).toBe(true);
  });

  // WHY: a spec describes behavior and never names code. Source paths and file or symbol syntax are the tell.
  it.each(specs)("%s names no source paths or code symbols", (spec) => {
    const spans = [...withoutFences(read(spec)).matchAll(/`([^`\n]+)`/g)].map((match) => match[1]);
    const code = spans.filter(
      (span) =>
        /\.(ts|tsx|rs|sql|json|toml)$/.test(span) ||
        span.includes("::") ||
        span.endsWith("()") ||
        (span.includes("/") && topLevel.has(span.split("/")[0])),
    );
    expect(code).toEqual([]);
  });
});

describe("routes", () => {
  // INVARIANT: an agent starts with AGENTS.md and opens INDEX.md from there. A guide that only another guide names is
  // never found, so a mention elsewhere is no route.
  const routeFiles = ["AGENTS.md", "agents/INDEX.md"];
  const guideDirs = ["agents", "docs/decisions", "docs/specs"];
  const guides = guideDirs.flatMap(listMarkdown).filter((guide) => guide !== "agents/INDEX.md");

  // `docs/specs/<TOPIC>.md` and `agents/ADD-*.md` are patterns: one covers every file it matches in its folder.
  const routes = routeFiles.flatMap((file) =>
    [...withoutFences(read(file)).matchAll(/`([^`\s]+\.md)`/g)].map((match) => match[1].replace(/<[^>]*>/g, "*")),
  );

  function covers(route: string, guide: string): boolean {
    const parts = route.split("*").map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"));
    return new RegExp(`^${parts.join("[^/]*")}$`).test(guide);
  }

  it.each(guides)("%s has a line in agents/INDEX.md or AGENTS.md that says when to read it", (guide) => {
    expect(routes.some((route) => covers(route, guide))).toBe(true);
  });

  // WHY: "markdown paths" skips patterns, so one left behind by a renamed folder or prefix fails only here.
  it("has no pattern that matches no guide", () => {
    const patterns = routes.filter(
      (route) => route.includes("*") && guideDirs.some((dir) => route.startsWith(`${dir}/`)),
    );
    expect(patterns.filter((pattern) => !guides.some((guide) => covers(pattern, guide)))).toEqual([]);
  });

  // WHY: Claude Code reads a CLAUDE.md instead of AGENTS.md, and only an import loads AGENTS.md from it.
  it("has no CLAUDE.md that hides AGENTS.md", () => {
    const imports = { "CLAUDE.md": "@AGENTS.md", ".claude/CLAUDE.md": "@../AGENTS.md" };
    const hiding = Object.entries(imports).filter(
      ([file, line]) => existsSync(join(root, file)) && !read(file).split("\n").includes(line),
    );
    expect(hiding.map(([file, line]) => `${file} needs the line ${line}`)).toEqual([]);
  });
});

describe("help corpus", () => {
  const sources = readHelpSources();

  it.each(["desktop", "mobile"] as const)(
    "has its %s module regenerated with `bun run gen:help` after a spec or help topic changes",
    (app) => {
      expect(read(HELP_CORPUS_PATHS[app])).toBe(renderHelpCorpus(buildHelpCorpus(sources, app), app));
    },
  );

  it("splits each topic so its parts join back into the source", () => {
    const rejoined = sources.filter(
      ({ path, intro, sections }) => intro + sections.map((section) => section.markdown).join("") !== read(path),
    );
    expect(rejoined.map(({ path }) => path)).toEqual([]);
  });

  // WHY: a source file may be larger, since no assistant reads the other app's section.
  it.each(["desktop", "mobile"] as const)(
    "keeps each %s topic within 16 KB, so one read stays a small part of a run",
    (app) => {
      const tooLarge = buildHelpCorpus(sources, app)
        .map(({ path, intro, sections }) => ({
          path,
          bytes: Buffer.byteLength(intro + sections.map((section) => section.markdown).join("")),
        }))
        .filter(({ bytes }) => bytes > 16 * 1024);
      expect(tooLarge).toEqual([]);
    },
  );
});

describe("archived tasks", () => {
  const archived = readdirSync(join(root, "tasks/archive"))
    .filter((name) => name.endsWith(".md"))
    .map((name) => join("tasks/archive", name));

  it("has at least one archived task", () => {
    expect(archived.length).toBeGreaterThan(0);
  });

  it.each(archived)("%s is Status: done with a non-empty Outcome", (task) => {
    const markdown = read(task);
    expect(markdown.split("\n")).toContain("Status: done");
    expect(sectionBody(markdown, "Outcome")).toBeTruthy();
  });
});

describe("deferred work", () => {
  const markdown = read("tasks/DEFERRED.md");
  const firstHeading = markdown.search(/^## /m);
  // INVARIANT: an entry is a top-level list item under a `##` heading; its field lines are indented under it.
  const entries =
    firstHeading === -1
      ? []
      : markdown
          .slice(firstHeading)
          .split(/^(?=- )/m)
          .filter((entry) => entry.startsWith("- "));

  // WHY: one test over all entries, because the file may hold none and Vitest fails a suite with no tests.
  it("names an archived task file or a commit in every entry's Source line", () => {
    const problems = entries.flatMap((entry) => {
      const title = entry.split("\n")[0];
      if (/^ +Source: commit ".+"$/m.test(entry)) return [];
      const source = entry.match(/^ +Source: `([^`]+)`/m)?.[1];
      if (!source) return [`${title} has no Source line`];
      const isArchived = source.startsWith("tasks/archive/") && existsSync(join(root, source));
      return isArchived ? [] : [`${title} names ${source}, which is not in tasks/archive/`];
    });
    expect(problems).toEqual([]);
  });
});

describe("app checks", () => {
  const markdown = read("tasks/CHECKS.md");
  const firstHeading = markdown.search(/^## /m);
  // INVARIANT: a check is a top-level list item under a `##` heading, up to the first blank line. A heading's setup is
  // prose and fenced commands, never a list.
  const checks =
    firstHeading === -1
      ? []
      : markdown
          .slice(firstHeading)
          .split(/^(?=- )/m)
          .filter((check) => check.startsWith("- "))
          .map((check) => check.split(/\n\s*\n/)[0].trimEnd());

  // WHY: one test over all checks, because the file may hold none and Vitest fails a suite with no tests.
  it("ends every check with a Source line that names an archived task file or a commit", () => {
    const problems = checks.flatMap((check) => {
      const lines = check.split("\n");
      const source = lines.at(-1) ?? "";
      if (/^  Source: commit ".+"$/.test(source)) return [];
      const file = source.match(/^  Source: `(tasks\/archive\/[^`]+)`, at `[0-9a-f]{7,40}`$/)?.[1];
      if (!file) return [`${lines[0]} does not end with a Source line`];
      return existsSync(join(root, file)) ? [] : [`${lines[0]} names ${file}, which does not exist`];
    });
    expect(problems).toEqual([]);
  });
});

describe("backlog", () => {
  const items = read("tasks/BACKLOG.md").split(/^## Items$/m)[1] ?? "";
  // INVARIANT: an entry is a top-level list item under `## Items`; its field lines are indented under it.
  const entries = items.split(/^(?=- )/m).filter((entry) => entry.startsWith("- "));
  const slugs = entries.map((entry) => entry.match(/^- `([a-z0-9]+(?:-[a-z0-9]+)*)`: \S/)?.[1]);
  const briefs = entries.map((entry) => entry.match(/^ +Brief: `([^`]+)`/m)?.[1]);
  // WHY: git keeps no empty directory, so `tasks/backlog` is absent while no item has a brief.
  const briefFiles = existsSync(join(root, "tasks/backlog")) ? readdirSync(join(root, "tasks/backlog")) : [];

  // WHY: one test over all entries, because the file may hold none and Vitest fails a suite with no tests.
  it("holds well-formed entries, each matched to its brief", () => {
    const entryProblems = entries.flatMap((entry, index) => {
      const slug = slugs[index];
      if (!slug) return [`${entry.split("\n")[0]} does not start with a kebab-case slug in backticks and a colon`];
      const problems: string[] = [];
      if (!/^ +Area: \S/m.test(entry)) problems.push(`${slug} has no Area line`);
      if (!/^ +Why: \S/m.test(entry)) problems.push(`${slug} has no Why line`);
      if (slugs.indexOf(slug) !== index) problems.push(`${slug} is listed twice`);
      if (existsSync(join(root, "tasks/archive", `${slug}.md`))) problems.push(`${slug} is already an archived task`);
      if (/^ +Brief:/m.test(entry)) {
        const brief = briefs[index];
        const isOwnPath = brief === `tasks/backlog/${slug}.md` || brief === `tasks/backlog/${slug}/brief.md`;
        if (!brief || !isOwnPath) problems.push(`${slug} has a Brief line that does not name its own brief path`);
        else if (!existsSync(join(root, brief))) problems.push(`${slug} names ${brief}, which does not exist`);
      }
      return problems;
    });
    const named = new Set(briefs.map((brief) => brief?.split("/")[2]));
    const orphans = briefFiles
      .filter((name) => !named.has(name))
      .map((name) => `tasks/backlog/${name} is no entry's brief`);
    expect([...entryProblems, ...orphans]).toEqual([]);
  });
});

describe("section pointers", () => {
  const files = allMarkdown();
  const byName = new Map<string, string[]>();
  for (const file of files) {
    const name = file.split("/").pop() ?? file;
    byName.set(name, [...(byName.get(name) ?? []), file]);
  }

  // WHY: code comments point into the docs too. This file is skipped: its strings show the syntax.
  // The help corpus is skipped too: it copies the docs, whose pointers are checked at the source.
  const sources = allFiles((name) => /\.(ts|tsx|mts|mjs|js|rs|css|yml)$/.test(name)).filter(
    (file) =>
      file !== "tools/docs.test.ts" &&
      !Object.values<string>(HELP_CORPUS_PATHS).includes(file) &&
      read(file).includes("§"),
  );

  // `FILE.md (§Heading)` points into FILE.md; a bare `(§Heading)` points into the file it is written in.
  // WHY: a placeholder such as `FILE.md (§Section)` or `(§…)` documents the syntax and points at nothing.
  const pointer = /(?:([\w./-]+\.md)`?\s*)?\((§[^)\n]*)\)/g;
  // `FILE.md §Heading` or `FILE.md §One, §Two`; the names are read from the rest of the line.
  const barePointer = /([\w./-]+\.md)`?[ \t]+(?=§)/g;

  function targetFile(from: string, named: string | undefined): string | null {
    if (!named) return from;
    if (named.includes("/")) return existsSync(join(root, named)) ? named : null;
    const matches = byName.get(named) ?? [];
    return matches.length === 1 ? matches[0] : null;
  }

  // WHY: a comment wrapped mid-heading leaves only the heading's start on the line (`TEMPLATES.md §Deleting`), so a
  // last name that runs to the end of the line may be a prefix of the heading.
  function bareNames(line: string): { name: string; isCut: boolean }[] {
    const names: { name: string; isCut: boolean }[] = [];
    let rest = line;
    while (rest.startsWith("§")) {
      // A name ends at a closing mark, a sentence end, or a comma; `, §` starts another name in the same file.
      const end = rest.search(/[)(;'"`|]|[.,:](?:\s|$)|\*\/|$/);
      const name = rest.slice(1, end).trim();
      rest = rest.slice(end);
      names.push({ name, isCut: /^\s*(\*\/)?\s*$/.test(rest) });
      if (!/^,\s*§/.test(rest)) break;
      rest = rest.replace(/^,\s*/, "");
    }
    return names;
  }

  function unresolved(file: string): string[] {
    const problems: string[] = [];
    const isMarkdown = file.endsWith(".md");
    const text = isMarkdown ? withoutFences(read(file)) : read(file);
    for (const match of text.matchAll(pointer)) {
      if (match[1] === "FILE.md" || match[2].includes("…") || (!isMarkdown && !match[1])) continue;
      const target = targetFile(file, match[1]);
      if (!target) {
        problems.push(`${match[1]} does not name exactly one file`);
        continue;
      }
      const known = headingsAndLabels(read(target));
      for (const part of match[2].split("§").map((text) => text.trim().replace(/,$/, "").trim())) {
        if (!part) continue;
        // WHY: `(§Field groups and merge, Apply rule)` lists several headings under one pointer.
        const names = resolvesTo(known, part) ? [] : part.split(",").map((name) => name.trim());
        const missing = names.filter((name) => !resolvesTo(known, name));
        if (missing.length > 0) problems.push(`${match[1] ?? "this file"} has no section ${missing.join(", ")}`);
      }
    }
    for (const match of text.matchAll(barePointer)) {
      if (match[1] === "FILE.md") continue;
      const target = targetFile(file, match[1]);
      if (!target) {
        problems.push(`${match[1]} does not name exactly one file`);
        continue;
      }
      const known = headingsAndLabels(read(target));
      const line = text.slice((match.index ?? 0) + match[0].length).split("\n")[0];
      for (const { name, isCut } of bareNames(line)) {
        if (!name || name.includes("…") || resolvesTo(known, name)) continue;
        if (isCut && known.some((heading) => heading.startsWith(name))) continue;
        problems.push(`${match[1]} has no section ${name}`);
      }
    }
    return problems;
  }

  it.each([...files, ...sources])("%s points only at sections that exist", (file) => {
    expect(unresolved(file)).toEqual([]);
  });
});

describe("identifiers in guides", () => {
  const guides = [
    "AGENTS.md",
    ...listMarkdown("agents"),
    ...["libs", "apps", "crates"].flatMap((dir) =>
      readdirSync(join(root, dir))
        .map((name) => join(dir, name, "README.md"))
        .filter((file) => existsSync(join(root, file))),
    ),
  ];

  // WHY: these names are absent on purpose. `agents/ASSISTANT-MAP.md` (§Do not reintroduce) and two package READMEs
  // forbid the first four, and `agents/DEPENDENCIES.md` keeps the `package.json` key `trustedDependencies` out.
  const absentOnPurpose = new Set([
    "getChatStreamGenerator",
    "getStreamGenerator",
    "resolveDataAccess",
    "useAssistantChat",
    "trustedDependencies",
  ]);

  // WHY: these names are real, but they belong to a runtime, a tool, or a file type this test does not read.
  const outsideSource = new Set(["ANDROID_HOME", "client_max_body_size", "kvm_amd", "kvm_intel"]);

  const tracked = spawnSync(
    "git",
    ["ls-files", "libs", "apps", "crates", "tools", ".github", "package.json", "Cargo.toml"],
    {
      cwd: root,
      encoding: "utf8",
    },
  ).stdout.split("\n");
  // WHY: this file is skipped: it holds the allow-list, which would make every allowed name occur.
  const sourceWords = new Set(
    tracked
      .filter((file) => /\.(ts|tsx|rs|json|mjs|css|toml|yml)$/.test(file) && file !== "tools/docs.test.ts")
      .filter((file) => existsSync(join(root, file)))
      .flatMap((file) => read(file).match(/[A-Za-z_$][\w$]*/g) ?? []),
  );

  // INVARIANT: every shape takes two words or more. One word, such as `Flow` or `main`, can be prose or a value.
  const identifierShapes = [
    /^[a-z][a-zA-Z0-9]*[A-Z][a-zA-Z0-9]*$/, // camelCase
    /^(?:[A-Z]+[a-z0-9]+[A-Z]|[A-Z]{2,}[a-z])[a-zA-Z0-9]*$/, // PascalCase, `AIProfile` included
    /^[a-z][a-z0-9]*(_[a-z0-9]+)+$/, // snake_case
    /^[A-Z][A-Z0-9]*(_[A-Z0-9]+)+$/, // CONSTANT_CASE
  ];

  function identifierSpans(markdown: string): string[] {
    const spans = [...withoutFences(markdown).matchAll(/`([^`\n]+)`/g)].map((match) => match[1]);
    return spans.filter((span) => identifierShapes.some((shape) => shape.test(span)));
  }

  it.each(guides)("%s names only identifiers that exist in source", (file) => {
    const isAllowed = (name: string) => absentOnPurpose.has(name) || outsideSource.has(name) || sourceWords.has(name);
    const missing = identifierSpans(read(file)).filter((name) => !isAllowed(name));
    expect([...new Set(missing)]).toEqual([]);
  });

  it("allows only names that are still absent from source", () => {
    expect([...absentOnPurpose, ...outsideSource].filter((name) => sourceWords.has(name))).toEqual([]);
  });
});
