/**
 * Push gate step: the Lingui catalogs and compiled catalogs must match the source.
 * Runs extract (`--clean`) and compile (`--strict`) for web, desktop, and mobile, then fails if any catalog file changed.
 * A message added without extract would ship its id; a `.po` edited without compile would ship old text.
 * The regenerated files stay in place, ready to commit.
 * It also fails on:
 * - a positional placeholder (`{0}`) in a msgid: interpolate a plain identifier so Lingui names it;
 * - a Russian translation that loses or invents an argument, or a Russian plural without all four forms;
 * - a message id in the design system that no lib catalog has: that app extracts nothing of its own;
 * - an `info-plist.json` key of the phone that not every locale has.
 *
 * Usage: bun run check:i18n
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const APPS = ["apps/web", "apps/electron-react", "apps/mobile"];

export type Snapshot = Map<string, string>;

function readDir(root: string, dir: string): string[] {
  const path = join(root, dir);
  return existsSync(path) ? readdirSync(path) : [];
}

function catalogPaths(root: string): string[] {
  const paths: string[] = [];
  for (const group of ["libs", "apps"]) {
    for (const pkg of readDir(root, group)) {
      for (const locale of readDir(root, `${group}/${pkg}/locales`)) {
        const po = `${group}/${pkg}/locales/${locale}/messages.po`;
        if (existsSync(join(root, po))) paths.push(po);
      }
    }
  }
  for (const app of readDir(root, "apps")) {
    // WHY: Expo Router treats every file under `src/app` as a route, so the mobile app compiles to `src/locales`.
    for (const dir of [`apps/${app}/src/app/locales`, `apps/${app}/src/locales`]) {
      for (const file of readDir(root, dir)) {
        if (file.endsWith(".ts")) paths.push(`${dir}/${file}`);
      }
    }
  }
  return paths;
}

export function snapshotCatalogs(root: string): Snapshot {
  return new Map(catalogPaths(root).map((path) => [path, readFileSync(join(root, path), "utf8")]));
}

export function changedCatalogs(before: Snapshot, after: Snapshot): string[] {
  const paths = new Set([...before.keys(), ...after.keys()]);
  return [...paths].filter((path) => before.get(path) !== after.get(path)).sort();
}

// WHY: one line per msgid is enough; Lingui's PO output does not wrap ids.
export function positionalPlaceholders(snapshot: Snapshot): string[] {
  const found: string[] = [];
  for (const [path, content] of snapshot) {
    if (!path.endsWith(".po")) continue;
    for (const [, id] of content.matchAll(/^msgid "(.*)"$/gm)) {
      if (/\{\d+[,}]/.test(id)) found.push(`${path}: ${id}`);
    }
  }
  return found;
}

type CompiledToken = string | [string] | [string, string, Record<string, CompiledMessage | number>];
type CompiledMessage = string | CompiledToken[];
export type CompiledCatalog = Record<string, CompiledMessage>;

type MessageArguments = {
  plain: Set<string>;
  // The forms of each plural argument.
  plurals: Map<string, string[]>;
  all: Set<string>;
};

export function parseCompiledCatalog(content: string): CompiledCatalog {
  const literal = content.match(/JSON\.parse\((".*")\)/s)?.[1];
  if (literal == null) throw new Error("not a compiled Lingui catalog");
  return JSON.parse(JSON.parse(literal) as string) as CompiledCatalog;
}

function messageArguments(message: CompiledMessage): MessageArguments {
  const found: MessageArguments = { plain: new Set(), plurals: new Map(), all: new Set() };
  const visit = (part: CompiledMessage) => {
    if (typeof part === "string") return;
    for (const token of part) {
      if (typeof token === "string") continue;
      const [name, format, forms] = token;
      found.all.add(name);
      if (forms == null) {
        if (format == null) found.plain.add(name);
        continue;
      }
      if (format === "plural") found.plurals.set(name, Object.keys(forms));
      for (const form of Object.values(forms)) if (typeof form !== "number") visit(form);
    }
  };
  visit(message);
  return found;
}

const RUSSIAN_PLURAL_FORMS = ["one", "few", "many", "other"];

export function translationProblems(en: CompiledCatalog, ru: CompiledCatalog): string[] {
  const problems: string[] = [];
  for (const [id, russian] of Object.entries(ru)) {
    const english = en[id];
    if (english == null) continue;
    const source = messageArguments(english);
    const target = messageArguments(russian);
    const label = JSON.stringify(russian);
    for (const name of source.all) if (!target.all.has(name)) problems.push(`{${name}} is lost in ${label}`);
    // WHY: only a plain argument is unknown. Russian may count where English does not: "selected" has one form there.
    for (const name of target.plain) if (!source.all.has(name)) problems.push(`{${name}} is unknown in ${label}`);
    for (const [name, forms] of target.plurals) {
      const missing = RUSSIAN_PLURAL_FORMS.filter((form) => !forms.includes(form));
      if (missing.length > 0) problems.push(`the plural of {${name}} lacks ${missing.join(", ")} in ${label}`);
    }
  }
  return problems;
}

function compiledTranslationProblems(snapshot: Snapshot): string[] {
  const problems = [...snapshot.keys()]
    .filter((path) => path.endsWith("/en.ts"))
    .flatMap((path) => {
      const russian = snapshot.get(path.replace(/en\.ts$/, "ru.ts"));
      if (russian == null) return [];
      return translationProblems(parseCompiledCatalog(snapshot.get(path) ?? ""), parseCompiledCatalog(russian));
    });
  // WHY: every app compiles the lib catalogs, so one bad lib message shows up once per app.
  return [...new Set(problems)];
}

export function unknownDesignSystemIds(root: string, snapshot: Snapshot): string[] {
  const known = new Set<string>();
  for (const [path, content] of snapshot) {
    if (!/^libs\/[^/]+\/locales\/en\/messages\.po$/.test(path)) continue;
    for (const [, id] of content.matchAll(/^msgid "(.*)"$/gm)) known.add(id);
  }
  const source = "apps/design-system/src";
  const files = existsSync(join(root, source))
    ? readdirSync(join(root, source), { recursive: true, encoding: "utf8" }).filter((file) => /\.tsx?$/.test(file))
    : [];
  return files.flatMap((file) =>
    [...readFileSync(join(root, source, file), "utf8").matchAll(/\bmsg`([^`]*)`/g)]
      .filter(([, id]) => !known.has(id))
      .map(([, id]) => `${source}/${file}: ${id}`),
  );
}

function keyPaths(value: unknown, prefix = ""): string[] {
  if (typeof value !== "object" || value == null) return [prefix];
  return Object.entries(value).flatMap(([key, child]) => keyPaths(child, prefix === "" ? key : `${prefix}.${key}`));
}

export function infoPlistProblems(root: string): string[] {
  const locales = readDir(root, "apps/mobile/locales").filter((locale) =>
    existsSync(join(root, `apps/mobile/locales/${locale}/info-plist.json`)),
  );
  const keys = new Map(
    locales.map((locale) => {
      const content = readFileSync(join(root, `apps/mobile/locales/${locale}/info-plist.json`), "utf8");
      return [locale, new Set(keyPaths(JSON.parse(content)))];
    }),
  );
  const all = new Set([...keys.values()].flatMap((paths) => [...paths]));
  return [...keys].flatMap(([locale, paths]) =>
    [...all].filter((key) => !paths.has(key)).map((key) => `apps/mobile/locales/${locale}/info-plist.json: ${key}`),
  );
}

function lingui(root: string, app: string, args: string[]): boolean {
  const proc = Bun.spawnSync(["bunx", "lingui", ...args], { cwd: join(root, app), stdout: "pipe", stderr: "pipe" });
  if (proc.exitCode === 0) return true;
  console.error(`lingui ${args.join(" ")} failed in ${app}:`);
  console.error(proc.stdout.toString() + proc.stderr.toString());
  return false;
}

if (import.meta.main) {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const before = snapshotCatalogs(root);
  // WHY: a new message fails `compile --strict` (no translation yet); list the changed catalogs anyway,
  // since they name the lib that needs extract and translation.
  let isPassing = true;
  for (const app of APPS) {
    isPassing = lingui(root, app, ["extract", "--clean"]) && lingui(root, app, ["compile", "--strict"]) && isPassing;
  }
  const after = snapshotCatalogs(root);
  const failures: [string, string[]][] = [
    [
      "Lingui extract or compile changed these files; translate and commit them (agents/I18N.md):",
      changedCatalogs(before, after),
    ],
    [
      "These messages have a positional placeholder; interpolate a named local instead (agents/I18N.md):",
      positionalPlaceholders(after),
    ],
    [
      "These Russian translations do not match the arguments or plural forms they need (agents/I18N.md):",
      compiledTranslationProblems(after),
    ],
    ["These design system message ids are in no lib catalog:", unknownDesignSystemIds(root, after)],
    ["These keys are missing from one locale of the phone's Info.plist texts:", infoPlistProblems(root)],
  ];
  if (isPassing && failures.every(([, entries]) => entries.length === 0)) {
    console.log("Lingui catalogs and compiled catalogs match the source.");
    process.exit(0);
  }
  for (const [title, entries] of failures) {
    if (entries.length === 0) continue;
    console.error(title);
    for (const entry of entries) console.error(`  ${entry}`);
  }
  process.exit(1);
}
