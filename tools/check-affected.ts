/**
 * CI's check: one group of the checks of `bun run check:push`, with tests only for the projects a change affects.
 * Affected is Nx's answer for the files that differ from `<base>`: their projects, the projects that depend on
 * them, and every project whose target inputs name a changed file.
 * Without a base every project counts as affected. `.github/workflows/ci.yml` runs each group as a job, and decides
 * when to pass a base. The nightly run does not use this; it runs the tracks of `bun run check:push`.
 *
 * - rust: the Rust track. It builds the affected crates' tests with one cargo command, so shared crates compile once.
 *   A crate that compiles only because another one enables a feature passes here and fails in the nightly run.
 * - static: the ts track's whole-workspace checks, and every test the other groups do not take.
 * - components: the slowest libs. libs: the other libs.
 * - phone: `@koloda/mobile`, with a light bundle: no bytecode, no minifying.
 *   `bun run check:push` and the nightly run build the full one.
 *
 * Format runs in CI on its own.
 *
 * Usage: bun run check:affected <rust|static|components|libs|phone> [base]
 */
import { spawnSync } from "node:child_process";
import { git, loadProjects, runSteps, testCommands, TRACK_CHECKS } from "./check-changed.ts";
import type { Project, Step } from "./check-changed.ts";

export function affectedNames(files: readonly string[]): string[] {
  if (files.length === 0) return [];
  // WHY: `bun` by name, not `process.execPath`: its test runs under Node.
  const result = spawnSync(
    "bun",
    ["x", "nx", "show", "projects", "--affected", `--files=${files.join(",")}`, "--json"],
    {
      encoding: "utf8",
    },
  );
  if (result.status !== 0) throw new Error(`nx show projects --affected failed: ${result.stderr.trim()}`);
  return JSON.parse(result.stdout) as string[];
}

// WHY: the crates that the apps' `test-rust` targets test (`APP_TESTS` in check-changed.ts) are not projects.
const APP_CRATES: Readonly<Record<string, string>> = {
  "@koloda/electron": "koloda-electron",
  "@koloda/mobile": "koloda-mobile",
};

function crateTests(affected: readonly Project[]): Step[] {
  const crates = affected.flatMap((project) => {
    const isCrate = project.tags.includes("lang:rust") && project.targets.includes("test");
    return isCrate ? [project.name] : (APP_CRATES[project.name] ?? []);
  });
  // INVARIANT: no crates, no command. `cargo test` without `-p` tests the whole workspace.
  if (crates.length === 0) return [];
  // WHY: cargo stops at the first test binary that fails, which would hide the failures of the crates after it.
  return [{ cargo: ["test", "--no-fail-fast", ...crates.flatMap((crate) => ["-p", crate])] }];
}

const GROUPS = ["rust", "static", "components", "libs", "phone"] as const;

export type Group = (typeof GROUPS)[number];

const COMPONENTS: readonly string[] = ["@koloda/srs-react", "@koloda/ui"];

// INVARIANT: every project gets exactly one group, a new one included, so no test can fall between CI's jobs.
function tsGroup(project: Project): Group {
  if (project.name === "@koloda/mobile") return "phone";
  if (!project.tags.includes("type:lib")) return "static";
  return COMPONENTS.includes(project.name) ? "components" : "libs";
}

export function groupSteps(group: Group, affected: readonly Project[]): Step[] {
  if (group === "rust") return [...TRACK_CHECKS.rust.map((script) => ["run", script]), ...crateTests(affected)];
  const projects = affected.filter((project) => tsGroup(project) === group);
  return [
    ...(group === "static" ? TRACK_CHECKS.ts.map((script) => ["run", script]) : []),
    ...testCommands(projects, "ts"),
    ...(group === "phone" && projects.length > 0 ? [["x", "nx", "run", "@koloda/mobile:bundle-check"]] : []),
  ];
}

async function affectedProjects(base: string): Promise<Project[]> {
  // WHY: two-dot, not merge base: CI checks out one commit, so the history a merge base needs is not there.
  // A branch behind `<base>` then also counts the files main changed since, which only tests more.
  const files = git(["diff", "--name-only", "--no-renames", base, "HEAD"]);
  const names = new Set(affectedNames(files));
  return (await loadProjects()).filter((project) => names.has(project.name));
}

if (import.meta.main) {
  const [name, base] = process.argv.slice(2);
  const group = GROUPS.find((item) => item === name);
  if (group == null) {
    console.error(`Usage: bun run check:affected <${GROUPS.join("|")}> [base]`);
    process.exit(2);
  }
  // WHY: CI passes an empty base, not a missing one, when it wants every project.
  const affected = base ? await affectedProjects(base) : await loadProjects();
  const names = affected.map((project) => project.name).join(", ") || "none";
  console.log(`check:affected ${group}: base ${base || "none, so every project"}, affected: ${names}`);
  runSteps(groupSteps(group, affected));
}
