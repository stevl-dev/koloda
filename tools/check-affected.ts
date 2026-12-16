/**
 * CI's branch check: one track of `bun run check:push`, with tests only for the projects a change affects.
 * Affected is Nx's answer for the files that differ from `<base>`: their projects, the projects that depend on
 * them, and every project whose target inputs name a changed file.
 * The ts track also builds the mobile bundle when `@koloda/mobile` is affected. Format runs in CI on its own.
 * `.github/workflows/ci.yml` picks this or the full track; the nightly run always runs the full one.
 *
 * Usage: bun run check:affected <ts|rust> <base>
 */
import { spawnSync } from "node:child_process";
import { git, loadProjects, runSteps, testCommands, TRACK_CHECKS } from "./check-changed.ts";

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

if (import.meta.main) {
  const [track, base] = process.argv.slice(2);
  if ((track !== "ts" && track !== "rust") || base == null) {
    console.error("Usage: bun run check:affected <ts|rust> <base>");
    process.exit(2);
  }
  // WHY: two-dot, not merge base: CI checks out one commit, so the history a merge base needs is not there.
  // A branch behind `<base>` then also counts the files main changed since, which only tests more.
  const files = git(["diff", "--name-only", "--no-renames", base, "HEAD"]);
  const names = new Set(affectedNames(files));
  const affected = (await loadProjects()).filter((project) => names.has(project.name));
  const steps: string[][] = [
    ...TRACK_CHECKS[track].map((script) => ["run", script]),
    ...testCommands(affected, track),
    ...(track === "ts" && names.has("@koloda/mobile") ? [["x", "nx", "run", "@koloda/mobile:bundle"]] : []),
  ];
  console.log(`check:affected ${track}: ${files.length} changed files, affected: ${[...names].join(", ") || "none"}`);
  runSteps(steps);
}
