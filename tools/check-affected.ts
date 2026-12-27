/**
 * CI's check: one track of `bun run check:push`, with tests only for the projects a change affects.
 * Affected is Nx's answer for the files that differ from `<base>`: their projects, the projects that depend on
 * them, and every project whose target inputs name a changed file.
 * The ts track also builds the mobile bundle when `@koloda/mobile` is affected. Format runs in CI on its own.
 * Without a base every project counts as affected. `.github/workflows/ci.yml` decides when to pass one.
 * The nightly run does not use this; it runs the tracks of `bun run check:push`.
 *
 * Usage: bun run check:affected <ts|rust> [base]
 */
import { spawnSync } from "node:child_process";
import { git, loadProjects, runSteps, testCommands, TRACK_CHECKS } from "./check-changed.ts";
import type { Project, Track } from "./check-changed.ts";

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

export function trackSteps(track: Track, affected: readonly Project[]): string[][] {
  const hasMobile = affected.some((project) => project.name === "@koloda/mobile");
  return [
    ...TRACK_CHECKS[track].map((script) => ["run", script]),
    ...testCommands(affected, track),
    ...(track === "ts" && hasMobile ? [["x", "nx", "run", "@koloda/mobile:bundle"]] : []),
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
