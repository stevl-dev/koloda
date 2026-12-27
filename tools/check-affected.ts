/**
 * CI's check: one track of `bun run check:push`, with tests only for the projects a change affects.
 * Affected is Nx's answer for the files that differ from `<base>`: their projects, the projects that depend on
 * them, and every project whose target inputs name a changed file.
 * The ts track also builds a light mobile bundle when `@koloda/mobile` is affected: no bytecode, no minifying.
 * `bun run check:push` and the nightly run build the full one. Format runs in CI on its own.
 * The rust track builds the affected crates' tests with one cargo command, so shared crates compile once.
 * A crate that compiles only because another one enables a feature passes here and fails in the nightly run.
 * Without a base every project counts as affected. `.github/workflows/ci.yml` decides when to pass one.
 * The nightly run does not use this; it runs the tracks of `bun run check:push`.
 *
 * Usage: bun run check:affected <ts|rust> [base]
 */
import { spawnSync } from "node:child_process";
import { git, loadProjects, runSteps, testCommands, TRACK_CHECKS } from "./check-changed.ts";
import type { Project, Step, Track } from "./check-changed.ts";

function affectedNames(files: readonly string[]): string[] {
  if (files.length === 0) return [];
  const result = spawnSync(
    process.execPath,
    ["x", "nx", "show", "projects", "--affected", `--files=${files.join(",")}`, "--json"],
    { encoding: "utf8" },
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

export function trackSteps(track: Track, affected: readonly Project[]): Step[] {
  const hasMobile = affected.some((project) => project.name === "@koloda/mobile");
  return [
    ...TRACK_CHECKS[track].map((script) => ["run", script]),
    ...(track === "rust" ? crateTests(affected) : testCommands(affected, track)),
    ...(track === "ts" && hasMobile ? [["x", "nx", "run", "@koloda/mobile:bundle-check"]] : []),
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
  const [track, base] = process.argv.slice(2);
  if (track !== "ts" && track !== "rust") {
    console.error("Usage: bun run check:affected <ts|rust> [base]");
    process.exit(2);
  }
  // WHY: CI passes an empty base, not a missing one, when it wants every project.
  const affected = base ? await affectedProjects(base) : await loadProjects();
  const names = affected.map((project) => project.name).join(", ") || "none";
  console.log(`check:affected ${track}: base ${base || "none, so every project"}, affected: ${names}`);
  runSteps(trackSteps(track, affected));
}
