/**
 * Agent-loop gate: the whole-workspace checks that take seconds, plus the tests of the projects the change touched.
 * A touched project owns a file that differs from the merge base with `origin/main`:
 * committed, staged, unstaged, or untracked.
 * It runs no dependents' tests, no mobile bundle, and no test of a file outside every project.
 * The CI `checks` job (`bun run check:push`) and the nightly run cover those.
 *
 * Usage: bun run check:changed
 */
import { spawnSync } from "node:child_process";
import { createProjectGraphAsync } from "nx/src/devkit-exports";

export type Project = {
  name: string;
  root: string;
  tags: readonly string[];
  targets: readonly string[];
};

// WHY: an app's plain `test` target can run a Playwright suite, which needs the human's approval
// (agents/VERIFY.md §Launches need approval). These are the unit targets `bun run test:app-unit` and
// `check:rust-push` run instead. An app missing here runs no tests.
const APP_TESTS: Readonly<Record<string, readonly string[]>> = {
  "@koloda/web": ["@koloda/web:test-unit"],
  "@koloda/electron": ["@koloda/electron:test:unit", "@koloda/electron:test-rust"],
  "@koloda/electron-react": ["@koloda/electron:test:unit"],
  "@koloda/mobile": ["@koloda/mobile:test", "@koloda/mobile:test-rust"],
};

const TS_CHECKS = [
  "lint",
  "check:dead-code",
  "typecheck",
  "check:format",
  "check:workspace-deps",
  "check:docs",
  "check:i18n",
] as const;

const RUST_CHECKS = ["check:rust-deps", "check:host-types", "check:rust"] as const;

export function touchedProjects(files: readonly string[], projects: readonly Project[]): Project[] {
  const touched = new Set<Project>();
  for (const file of files) {
    let owner: Project | undefined;
    for (const project of projects) {
      const isInside = file.startsWith(`${project.root}/`);
      if (isInside && (owner == null || project.root.length > owner.root.length)) owner = project;
    }
    if (owner != null) touched.add(owner);
  }
  return [...touched];
}

export function testCommands(touched: readonly Project[]): string[][] {
  // INVARIANT: only libs and Rust crates go to `run-many`. An app's `test` target can launch Playwright.
  const plain = touched
    .filter((project) => project.tags.includes("type:lib") || project.tags.includes("lang:rust"))
    .filter((project) => project.targets.includes("test"))
    .map((project) => project.name);
  const app = [...new Set(touched.flatMap((project) => APP_TESTS[project.name] ?? []))];
  const commands: string[][] = [];
  if (plain.length > 0) commands.push(["x", "nx", "run-many", "--targets=test", `--projects=${plain.join(",")}`]);
  for (const target of app) commands.push(["x", "nx", "run", target]);
  return commands;
}

function git(args: readonly string[]): string[] {
  const result = spawnSync("git", args, { encoding: "utf8" });
  if (result.status !== 0) throw new Error(`git ${args.join(" ")} failed: ${result.stderr.trim()}`);
  return result.stdout.split("\n").filter((line) => line.length > 0);
}

function changedFiles(): string[] {
  const [base] = git(["merge-base", "HEAD", "origin/main"]);
  // WHY: --no-renames lists a moved file at both paths, so the project it left counts as touched too.
  const diffed = git(["diff", "--name-only", "--no-renames", base]);
  const untracked = git(["ls-files", "--others", "--exclude-standard"]);
  return [...new Set([...diffed, ...untracked])];
}

async function loadProjects(): Promise<Project[]> {
  const graph = await createProjectGraphAsync({ exitOnError: true });
  return Object.values(graph.nodes).map((node) => ({
    name: node.name,
    root: node.data.root,
    tags: node.data.tags ?? [],
    targets: Object.keys(node.data.targets ?? {}),
  }));
}

if (import.meta.main) {
  const files = changedFiles();
  const touched = touchedProjects(files, await loadProjects());
  const hasRust = files.some((file) => file.endsWith(".rs") || /(^|\/)Cargo\.(toml|lock)$/.test(file));

  const steps: string[][] = [
    ...TS_CHECKS.map((script) => ["run", script]),
    ...(hasRust ? RUST_CHECKS.map((script) => ["run", script]) : []),
    ...testCommands(touched),
  ];

  console.log(
    `check:changed: ${files.length} changed files, projects: ${touched.map((p) => p.name).join(", ") || "none"}`,
  );
  const failed: string[] = [];
  for (const args of steps) {
    const label = `bun ${args.join(" ")}`;
    console.log(`\n> ${label}`);
    const result = spawnSync(process.execPath, args, { stdio: "inherit" });
    if (result.status !== 0) failed.push(label);
  }
  if (failed.length === 0) process.exit(0);
  for (const label of failed) console.error(`failed: ${label}`);
  process.exit(1);
}
