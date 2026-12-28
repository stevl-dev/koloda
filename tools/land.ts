/**
 * Lands the current branch on main.
 * Rebases onto origin/main, pushes the branch, waits for the CI job `checks`
 * on that exact commit, then fast-forwards main to it.
 * A push that starts no CI run within three minutes fails; `checks` itself starts only once the
 * jobs it gathers end, so its own appearance is not timed.
 * The main ruleset only accepts commits whose `checks` passed, so this is the way onto main.
 * If main moves while checks run, it rebases and checks again. It never force-pushes main.
 *
 * On main or a detached HEAD, the commits are pushed to `land/<short-sha>` for checking.
 * A failed check reruns the failed jobs once (`gh run rerun <id> --failed`), in case it was a flake.
 * A second failure stops the run; fix, commit, and run it again.
 * The last line names the jobs that were rerun, so a flake leaves a trace.
 *
 * A task's commits must pass the task gate before they are pushed (see `taskGateProblems`).
 * The human's ask to land is not checked here.
 *
 * Usage: bun run land
 */
import { spawnSync } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";

const CHECK = "checks";
const WORKFLOW = "CI";
const MAX_ATTEMPTS = 5;
const POLL_MS = 10_000;
const START_TIMEOUT_MS = 3 * 60_000;
const RUN_TIMEOUT_MS = 30 * 60_000;

export type CheckRun = {
  status: string;
  conclusion: string | null;
  html_url: string;
  app: { slug: string } | null;
};

export type WorkflowRun = {
  id: number;
  name: string;
  html_url: string;
};

export type WorkflowJob = {
  name: string;
  conclusion: string | null;
};

type CheckState =
  | { kind: "missing" }
  | { kind: "pending"; url: string }
  | { kind: "success"; url: string }
  | { kind: "failure"; url: string; conclusion: string };

type WaitStep =
  | { kind: "wait" }
  | { kind: "done" }
  | { kind: "rerun"; url: string }
  | { kind: "fail"; message: string };

// changes: one `git show --name-status` line per file, as "A tasks/live/x.md".
export type TaskCommit = {
  trailers: readonly string[];
  changes: readonly string[];
};

type Result = { code: number; stdout: string; stderr: string };

const TASK_BRANCH = /^task\/(.+)$/;

export function landingBranch(current: string | null, sha: string): string {
  if (current == null || current === "main") return `land/${sha.slice(0, 8)}`;
  return current;
}

export function checkState(runs: readonly CheckRun[]): CheckState {
  const checkRun = runs.find((item) => item.app?.slug === "github-actions");
  if (checkRun == null) return { kind: "missing" };
  const url = checkRun.html_url;
  if (checkRun.status !== "completed") return { kind: "pending", url };
  if (checkRun.conclusion === "success") return { kind: "success", url };
  return { kind: "failure", url, conclusion: checkRun.conclusion ?? "unknown" };
}

// WHY: the start timeout waits for the workflow run, not for `checks`: that job starts only after the others end,
// minutes into the run.
export function workflowRun(runs: readonly WorkflowRun[]): WorkflowRun | null {
  return runs.find((item) => item.name === WORKFLOW) ?? null;
}

// WHY: `checks` fails whenever a job it gathers does, so its own name says nothing.
export function failedJobs(jobs: readonly WorkflowJob[]): string[] {
  return jobs.filter((job) => job.conclusion === "failure" && job.name !== CHECK).map((job) => job.name);
}

export function landedMessage(sha: string, reruns: readonly string[]): string {
  const landed = `main is at ${short(sha)}`;
  return reruns.length === 0 ? landed : `${landed}, landed after rerunning ${[...new Set(reruns)].join(", ")}`;
}

// WHY: a null state is a failed poll. It is unknown, not missing: once a run was seen, an API error must not end the
// wait as "no run appeared".
// WHY: `rerunFrom` is the url of the `checks` run that failed before the rerun. Until the rerun's own `checks`
// appears, GitHub still reports that one as the latest, and it must not count as the second failure.
export function waitStep(
  state: CheckState | null,
  hasSeenRun: boolean,
  waited: number,
  sha: string,
  rerunFrom: string | null,
): WaitStep {
  if (state?.kind === "success") return { kind: "done" };
  if (state?.kind === "failure" && state.url !== rerunFrom) {
    if (rerunFrom == null) return { kind: "rerun", url: state.url };
    return { kind: "fail", message: `\`${CHECK}\` ${state.conclusion} on ${short(sha)}: ${state.url}` };
  }
  if (!hasSeenRun && waited > START_TIMEOUT_MS) {
    return { kind: "fail", message: `no ${WORKFLOW} run appeared for ${short(sha)}; check the CI workflow triggers.` };
  }
  if (waited > RUN_TIMEOUT_MS) {
    return { kind: "fail", message: `\`${CHECK}\` still running on ${short(sha)} after 30 minutes.` };
  }
  return { kind: "wait" };
}

export function taskSlug(current: string | null, commits: readonly TaskCommit[]): string | null {
  const branchSlug = current?.match(TASK_BRANCH)?.[1];
  if (branchSlug != null) return branchSlug;
  return commits.flatMap((commit) => commit.trailers)[0] ?? null;
}

export function taskGateProblems(slug: string, commits: readonly TaskCommit[], archive: string | null): string[] {
  const problems: string[] = [];
  commits.forEach((commit, index) => {
    const isTagged = commit.trailers.length === 1 && commit.trailers[0] === slug;
    if (!isTagged) problems.push(`commit ${index + 1} must carry exactly one \`Task: ${slug}\` trailer`);
  });

  const live = `tasks/live/${slug}.md`;
  const archived = `tasks/archive/${slug}.md`;
  if (!commits.at(0)?.changes.includes(`A ${live}`)) {
    problems.push(`the oldest commit must be the Draft commit and add ${live}`);
  }
  const newest = commits.at(-1);
  if (!(newest?.changes.includes(`A ${archived}`) && newest.changes.includes(`D ${live}`))) {
    problems.push(`the newest commit must be the Archive commit and move ${live} to ${archived}`);
  }

  if (archive == null) {
    problems.push(`${archived} is missing at the tip`);
  } else {
    if (!/^Status: done$/m.test(archive)) problems.push(`${archived} must have \`Status: done\``);
    const outcome = archive.split(/^## Outcome$/m)[1]?.trim() ?? "";
    if (outcome === "") problems.push(`${archived} must fill in Outcome`);
    if (!/^Review:[ \t]+\S/m.test(outcome)) problems.push(`${archived} must have a \`Review:\` line in Outcome`);
    if (!/^Change rounds: \d+$/m.test(outcome)) {
      problems.push(`${archived} must have a \`Change rounds: <N>\` line in Outcome`);
    }
    problems.push(...specProblems(archived, outcome, commits));
  }
  return problems;
}

function specProblems(archived: string, outcome: string, commits: readonly TaskCommit[]): string[] {
  const value = outcome.match(/^Spec:[ \t]+(\S.*)$/m)?.[1].trim();
  if (value == null) return [`${archived} must have a \`Spec:\` line in Outcome`];
  const isSpec = (path: string) => path.startsWith("docs/specs/");
  const changedSpecs = [
    ...new Set(commits.flatMap((commit) => commit.changes).map((change) => change.slice(change.indexOf(" ") + 1))),
  ].filter(isSpec);
  if (/^none\b/.test(value)) {
    const problems: string[] = [];
    if (!/^none — \S/.test(value)) problems.push(`${archived} must give a reason after \`Spec: none —\``);
    if (changedSpecs.length > 0) {
      problems.push(`${archived} says \`Spec: none\`, but the task changes ${changedSpecs[0]}`);
    }
    return problems;
  }
  const named = value.split(",").map((path) => path.trim());
  return [
    ...named
      .filter((path) => !isSpec(path))
      .map((path) => `${archived} names ${path} in \`Spec:\`, which is not under docs/specs/`),
    ...named
      .filter((path) => isSpec(path) && !changedSpecs.includes(path))
      .map((path) => `${archived} names ${path} in \`Spec:\`, but no commit of the task changes it`),
    ...changedSpecs
      .filter((path) => !named.includes(path))
      .map((path) => `${archived} leaves ${path} out of \`Spec:\`, but the task changes it`),
  ];
}

function fail(message: string): never {
  console.error(`land: ${message}`);
  process.exit(1);
}

function run(command: string, args: readonly string[]): Result {
  const result = spawnSync(command, args, { encoding: "utf8", windowsHide: true });
  if (result.error != null) fail(`${command} did not start: ${result.error.message}`);
  return { code: result.status ?? 1, stdout: result.stdout.trim(), stderr: result.stderr.trim() };
}

function git(...args: string[]): string {
  const result = run("git", args);
  if (result.code !== 0) fail(`git ${args.join(" ")} failed:\n${result.stderr || result.stdout}`);
  return result.stdout;
}

function isAncestor(ancestor: string, commit: string): boolean {
  return run("git", ["merge-base", "--is-ancestor", ancestor, commit]).code === 0;
}

function short(sha: string): string {
  return sha.slice(0, 8);
}

function currentBranch(): string | null {
  const result = run("git", ["symbolic-ref", "--quiet", "--short", "HEAD"]);
  return result.code === 0 ? result.stdout : null;
}

function rebaseOntoMain(): void {
  if (isAncestor("origin/main", "HEAD")) return;
  console.log("land: rebasing onto origin/main");
  const result = run("git", ["rebase", "origin/main"]);
  if (result.code === 0) return;
  run("git", ["rebase", "--abort"]);
  fail(
    `rebase onto origin/main has conflicts; run \`git rebase origin/main\`, resolve, then land again.\n${result.stdout}`,
  );
}

function fetchCheckRuns(sha: string): CheckRun[] | null {
  const path = `repos/{owner}/{repo}/commits/${sha}/check-runs?check_name=${CHECK}&filter=latest`;
  const result = run("gh", ["api", path, "--jq", ".check_runs"]);
  if (result.code !== 0) {
    console.error(`land: gh api failed, retrying: ${result.stderr}`);
    return null;
  }
  return JSON.parse(result.stdout) as CheckRun[];
}

function fetchWorkflowRuns(sha: string): WorkflowRun[] | null {
  const result = run("gh", ["api", `repos/{owner}/{repo}/actions/runs?head_sha=${sha}`, "--jq", ".workflow_runs"]);
  if (result.code !== 0) {
    console.error(`land: gh api failed, retrying: ${result.stderr}`);
    return null;
  }
  return JSON.parse(result.stdout) as WorkflowRun[];
}

function taskCommits(): TaskCommit[] {
  return git("rev-list", "--reverse", "origin/main..HEAD")
    .split("\n")
    .map((sha) => ({
      trailers: [...git("show", "-s", "--format=%B", sha).matchAll(/^Task: (\S+)$/gm)].map((match) => match[1]),
      changes: git("show", "--no-renames", "--name-status", "--format=", sha)
        .split("\n")
        .map((line) => line.replace("\t", " ")),
    }));
}

function tipArchive(slug: string): string | null {
  const result = run("git", ["show", `HEAD:tasks/archive/${slug}.md`]);
  return result.code === 0 ? result.stdout : null;
}

function checkTaskGate(current: string | null): void {
  const commits = taskCommits();
  const slug = taskSlug(current, commits);
  if (slug == null) return;
  const problems = taskGateProblems(slug, commits, tipArchive(slug));
  if (problems.length > 0) {
    fail(`the task gate for ${slug} failed:\n${problems.map((problem) => `- ${problem}`).join("\n")}`);
  }
}

// WHY: the names are only for the report, so a failed read must not stop the rerun.
function fetchFailedJobs(runId: number): string[] {
  const result = run("gh", ["api", `repos/{owner}/{repo}/actions/runs/${runId}/jobs?per_page=100`, "--jq", ".jobs"]);
  const names = result.code === 0 ? failedJobs(JSON.parse(result.stdout) as WorkflowJob[]) : [];
  return names.length > 0 ? names : ["jobs whose names could not be read"];
}

function rerunFailedJobs(sha: string): string[] {
  const workflowRuns = fetchWorkflowRuns(sha);
  const failed = workflowRuns == null ? null : workflowRun(workflowRuns);
  if (failed == null) fail(`could not find the ${WORKFLOW} run of ${short(sha)} to rerun.`);
  // INVARIANT: read before the rerun, which replaces the failed jobs in GitHub's answer.
  const names = fetchFailedJobs(failed.id);
  const result = run("gh", ["run", "rerun", String(failed.id), "--failed"]);
  if (result.code !== 0) fail(`gh run rerun ${failed.id} --failed failed:\n${result.stderr}`);
  return names;
}

/** Returns the names of the jobs it reran. */
async function waitForChecks(sha: string): Promise<string[]> {
  let started = Date.now();
  let hasSeenRun = false;
  let shown = false;
  let rerunFrom: string | null = null;
  let reruns: string[] = [];
  for (;;) {
    if (!hasSeenRun) {
      const workflowRuns = fetchWorkflowRuns(sha);
      const url = workflowRuns == null ? null : workflowRun(workflowRuns)?.html_url;
      if (url != null) {
        console.log(`land: ${WORKFLOW} is running on ${short(sha)}: ${url}`);
        hasSeenRun = true;
      }
    }
    const runs = fetchCheckRuns(sha);
    const state = runs == null ? null : checkState(runs);
    if (state != null && state.kind !== "missing" && !shown) {
      console.log(`land: waiting for \`${CHECK}\` on ${short(sha)}: ${state.url}`);
      shown = true;
      hasSeenRun = true;
    }
    const step = waitStep(state, hasSeenRun, Date.now() - started, sha, rerunFrom);
    if (step.kind === "done") return reruns;
    if (step.kind === "fail") fail(step.message);
    if (step.kind === "rerun") {
      console.log(`land: \`${CHECK}\` failed on ${short(sha)}; rerunning the failed jobs once: ${step.url}`);
      reruns = rerunFailedJobs(sha);
      rerunFrom = step.url;
      started = Date.now();
    }
    await sleep(POLL_MS);
  }
}

function finish(branch: string, current: string | null, sha: string, reruns: readonly string[]): void {
  run("git", ["push", "--quiet", "origin", "--delete", branch]);
  // WHY: moves a local main that is not checked out anywhere; harmless when it cannot.
  if (current !== "main") run("git", ["fetch", "--quiet", "origin", "main:main"]);
  console.log(`land: ${landedMessage(sha, reruns)}`);
}

async function land(): Promise<void> {
  if (git("status", "--porcelain", "--untracked-files=no") !== "") {
    fail("the working tree has uncommitted changes; commit or stash them first.");
  }
  const current = currentBranch();
  const branch = landingBranch(current, git("rev-parse", "HEAD"));
  const reruns: string[] = [];

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    git("fetch", "--quiet", "origin");
    rebaseOntoMain();
    const sha = git("rev-parse", "HEAD");
    if (git("rev-list", "--count", "origin/main..HEAD") === "0") {
      fail("nothing to land; HEAD is already on origin/main.");
    }
    checkTaskGate(current);

    console.log(`land: pushing ${short(sha)} to ${branch}`);
    git("push", "--quiet", "--force-with-lease", "origin", `HEAD:refs/heads/${branch}`);
    reruns.push(...(await waitForChecks(sha)));

    const pushed = run("git", ["push", "--quiet", "origin", `${sha}:refs/heads/main`]);
    if (pushed.code === 0) {
      finish(branch, current, sha, reruns);
      return;
    }
    git("fetch", "--quiet", "origin");
    if (isAncestor("origin/main", sha)) fail(`main rejected ${short(sha)}:\n${pushed.stderr}`);
    console.log("land: main moved while checks ran; rebasing and checking again");
  }
  fail(`main kept moving; gave up after ${MAX_ATTEMPTS} attempts.`);
}

if (import.meta.main) {
  await land();
}
