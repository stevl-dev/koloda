import { describe, expect, it } from "vitest";
import {
  checkState,
  failedJobs,
  landedMessage,
  landingBranch,
  taskGateProblems,
  taskSlug,
  waitStep,
  workflowRun,
} from "./land.ts";
import type { CheckRun, TaskCommit } from "./land.ts";

const sha = "0123456789abcdef0123456789abcdef01234567";

function checkRun(overrides: Partial<CheckRun>): CheckRun {
  return {
    status: "completed",
    conclusion: "success",
    html_url: "https://github.com/o/r/runs/1",
    app: { slug: "github-actions" },
    ...overrides,
  };
}

const slug = "entity-notes";
const live = `tasks/live/${slug}.md`;
const archived = `tasks/archive/${slug}.md`;

const archiveDone = `# Entity notes

Status: done
Guides: none

## Outcome

Notes shipped.

Spec: none — notes have no user-visible behavior yet
Review: none
Change rounds: 0
`;

function commit(overrides: Partial<TaskCommit>): TaskCommit {
  return { trailers: [slug], changes: ["M src/app.ts"], ...overrides };
}

const draftCommit = commit({ changes: [`A ${live}`] });
const workCommit = commit({});
const archiveCommit = commit({ changes: [`A ${archived}`, `D ${live}`] });
const train = [draftCommit, workCommit, archiveCommit];

describe("landingBranch", () => {
  it("keeps a task branch", () => {
    expect(landingBranch("task/entity-notes", sha)).toBe("task/entity-notes");
  });

  it("uses a land branch from main or a detached HEAD", () => {
    expect(landingBranch("main", sha)).toBe("land/01234567");
    expect(landingBranch(null, sha)).toBe("land/01234567");
  });
});

describe("taskSlug", () => {
  it("reads the slug from a task branch", () => {
    expect(taskSlug("task/entity-notes", [])).toBe("entity-notes");
  });

  it("reads the slug from the trailers when the branch is not a task branch", () => {
    expect(taskSlug("main", [commit({})])).toBe("entity-notes");
    expect(taskSlug(null, [commit({})])).toBe("entity-notes");
  });

  it("is null when nothing names a task", () => {
    expect(taskSlug("main", [commit({ trailers: [] })])).toBeNull();
  });
});

describe("taskGateProblems", () => {
  it("passes a train of Add, work, then Archive", () => {
    expect(taskGateProblems(slug, train, archiveDone)).toEqual([]);
  });

  it("rejects a commit without this task's trailer", () => {
    const problems = taskGateProblems(slug, [draftCommit, commit({ trailers: [] }), archiveCommit], archiveDone);
    expect(problems).toEqual([expect.stringContaining("commit 2 must carry exactly one")]);
  });

  it("rejects a commit that names another task", () => {
    const problems = taskGateProblems(slug, [draftCommit, commit({ trailers: ["other"] }), archiveCommit], archiveDone);
    expect(problems).toEqual([expect.stringContaining("commit 2 must carry exactly one")]);
  });

  it("requires the Draft commit to be the oldest", () => {
    const problems = taskGateProblems(slug, [workCommit, draftCommit, archiveCommit], archiveDone);
    expect(problems).toEqual([expect.stringContaining("the oldest commit must be the Draft commit")]);
  });

  it("requires the Archive commit to be the newest and to move the live file", () => {
    const problems = taskGateProblems(slug, [draftCommit, archiveCommit, workCommit], archiveDone);
    expect(problems).toEqual([expect.stringContaining("the newest commit must be the Archive commit")]);
    const noMove = commit({ changes: [`A ${archived}`] });
    expect(taskGateProblems(slug, [draftCommit, noMove], archiveDone)).toEqual([
      expect.stringContaining("the newest commit must be the Archive commit"),
    ]);
  });

  it("rejects an archive that is not done or has no Outcome", () => {
    const notDone = archiveDone.replace("Status: done", "Status: ready");
    expect(taskGateProblems(slug, train, notDone)).toEqual([expect.stringContaining("Status: done")]);
    const noOutcome = archiveDone.slice(0, archiveDone.indexOf("Notes shipped."));
    expect(taskGateProblems(slug, train, noOutcome)).toEqual([
      expect.stringContaining("fill in Outcome"),
      expect.stringContaining("`Review:`"),
      expect.stringContaining("`Change rounds: <N>`"),
      expect.stringContaining("`Spec:`"),
    ]);
  });

  it("requires a Review line with a value in Outcome", () => {
    const noReview = archiveDone.replace("Review: none\n", "");
    expect(taskGateProblems(slug, train, noReview)).toEqual([`${archived} must have a \`Review:\` line in Outcome`]);
    const emptyReview = archiveDone.replace("Review: none", "Review:");
    expect(taskGateProblems(slug, train, emptyReview)).toEqual([expect.stringContaining("`Review:`")]);
  });

  it("requires a Change rounds line with a whole number in Outcome", () => {
    const noRounds = archiveDone.replace("Change rounds: 0\n", "");
    expect(taskGateProblems(slug, train, noRounds)).toEqual([
      `${archived} must have a \`Change rounds: <N>\` line in Outcome`,
    ]);
    for (const value of ["", "two", "1.5"]) {
      const badRounds = archiveDone.replace("Change rounds: 0", `Change rounds: ${value}`);
      expect(taskGateProblems(slug, train, badRounds)).toEqual([expect.stringContaining("`Change rounds: <N>`")]);
    }
  });

  it("finds the Review and Change rounds lines anywhere in Outcome", () => {
    const linesFirst = archiveDone.replace(
      "Review: none\nChange rounds: 0\n",
      "Review: none\nChange rounds: 2\n\n### Skipped findings\n\n- 3. Risk, Later: kept as is.\n",
    );
    expect(taskGateProblems(slug, train, linesFirst)).toEqual([]);
  });

  it("rejects a tip without the archive file", () => {
    expect(taskGateProblems(slug, train, null)).toEqual([expect.stringContaining("is missing at the tip")]);
  });

  describe("Spec line", () => {
    const spec = "docs/specs/NOTES.md";
    const specCommit = commit({ changes: [`M ${spec}`, "M src/app.ts"] });
    const specTrain = [draftCommit, specCommit, archiveCommit];
    const withSpec = (value: string) =>
      archiveDone.replace("Spec: none — notes have no user-visible behavior yet", `Spec: ${value}`);

    it("passes the specs the task changed", () => {
      const other = "docs/specs/DECKS.md";
      const twoSpecs = [draftCommit, specCommit, commit({ changes: [`M ${other}`] }), archiveCommit];
      expect(taskGateProblems(slug, twoSpecs, withSpec(`${spec}, ${other}`))).toEqual([]);
    });

    it("is required in Outcome", () => {
      const noSpec = archiveDone.replace(/^Spec: .*\n/m, "");
      expect(taskGateProblems(slug, train, noSpec)).toEqual([`${archived} must have a \`Spec:\` line in Outcome`]);
    });

    it("rejects none without a reason", () => {
      for (const value of ["none", "none —", "none, see the diff"]) {
        expect(taskGateProblems(slug, train, withSpec(value))).toEqual([
          expect.stringContaining("must give a reason after `Spec: none —`"),
        ]);
      }
    });

    it("rejects none when a commit changes a spec", () => {
      expect(taskGateProblems(slug, specTrain, archiveDone)).toEqual([
        `${archived} says \`Spec: none\`, but the task changes ${spec}`,
      ]);
    });

    it("rejects a named spec that no commit changes", () => {
      expect(taskGateProblems(slug, specTrain, withSpec(`${spec}, docs/specs/DECKS.md`))).toEqual([
        `${archived} names docs/specs/DECKS.md in \`Spec:\`, but no commit of the task changes it`,
      ]);
    });

    it("rejects a changed spec that the line leaves out", () => {
      const other = "docs/specs/DECKS.md";
      const twoSpecs = [draftCommit, specCommit, commit({ changes: [`M ${other}`] }), archiveCommit];
      expect(taskGateProblems(slug, twoSpecs, withSpec(spec))).toEqual([
        `${archived} leaves ${other} out of \`Spec:\`, but the task changes it`,
      ]);
    });

    it("rejects a named path outside docs/specs/", () => {
      expect(taskGateProblems(slug, specTrain, withSpec(`${spec}, src/app.ts`))).toEqual([
        `${archived} names src/app.ts in \`Spec:\`, which is not under docs/specs/`,
      ]);
    });
  });
});

describe("checkState", () => {
  it("is missing until GitHub Actions reports a run", () => {
    expect(checkState([])).toEqual({ kind: "missing" });
    expect(checkState([checkRun({ app: { slug: "other-app" } })])).toEqual({ kind: "missing" });
  });

  it("is pending while the run is not completed", () => {
    expect(checkState([checkRun({ status: "in_progress", conclusion: null })]).kind).toBe("pending");
  });

  it("passes only on success", () => {
    expect(checkState([checkRun({})]).kind).toBe("success");
    expect(checkState([checkRun({ conclusion: "cancelled" })])).toEqual({
      kind: "failure",
      url: "https://github.com/o/r/runs/1",
      conclusion: "cancelled",
    });
  });
});

describe("workflowRun", () => {
  it("finds the CI run and ignores other workflows", () => {
    const ci = { id: 2, name: "CI", html_url: "https://github.com/o/r/actions/runs/2" };
    const docker = { id: 3, name: "Docker", html_url: "https://github.com/o/r/actions/runs/3" };
    expect(workflowRun([docker, ci])).toBe(ci);
    expect(workflowRun([docker])).toBeNull();
    expect(workflowRun([])).toBeNull();
  });
});

describe("waitStep", () => {
  const minute = 60_000;
  const pending = { kind: "pending", url: "https://github.com/o/r/runs/1" } as const;

  it("keeps waiting through a failed poll after the run appeared", () => {
    expect(waitStep(null, true, 4 * minute, sha, null)).toEqual({ kind: "wait" });
    expect(waitStep({ kind: "missing" }, true, 4 * minute, sha, null)).toEqual({ kind: "wait" });
  });

  it("fails when no CI run appeared within three minutes, failed polls included", () => {
    expect(waitStep(null, false, 3 * minute, sha, null)).toEqual({ kind: "wait" });
    for (const state of [null, { kind: "missing" } as const]) {
      expect(waitStep(state, false, 3 * minute + 1, sha, null)).toEqual({
        kind: "fail",
        message: expect.stringContaining("no CI run appeared for 01234567"),
      });
    }
  });

  it("fails a run still going after thirty minutes", () => {
    expect(waitStep(pending, true, 30 * minute, sha, null)).toEqual({ kind: "wait" });
    expect(waitStep(pending, true, 30 * minute + 1, sha, null)).toEqual({
      kind: "fail",
      message: expect.stringContaining("still running on 01234567"),
    });
  });

  it("ends on success", () => {
    expect(waitStep({ kind: "success", url: pending.url }, true, 0, sha, null)).toEqual({ kind: "done" });
  });

  it("reruns the first failure instead of failing", () => {
    const failed = { kind: "failure", url: pending.url, conclusion: "cancelled" } as const;
    expect(waitStep(failed, true, 0, sha, null)).toEqual({ kind: "rerun", url: pending.url });
  });

  it("keeps waiting while GitHub still reports the failure that was rerun", () => {
    const failed = { kind: "failure", url: pending.url, conclusion: "failure" } as const;
    expect(waitStep(failed, true, 0, sha, pending.url)).toEqual({ kind: "wait" });
  });

  it("fails on the rerun's own failure", () => {
    const rerunUrl = "https://github.com/o/r/runs/2";
    expect(waitStep({ kind: "failure", url: rerunUrl, conclusion: "failure" }, true, 0, sha, pending.url)).toEqual({
      kind: "fail",
      message: `\`checks\` failure on 01234567: ${rerunUrl}`,
    });
  });

  it("passes when the rerun succeeds", () => {
    const rerunUrl = "https://github.com/o/r/runs/2";
    expect(waitStep({ kind: "success", url: rerunUrl }, true, 0, sha, pending.url)).toEqual({ kind: "done" });
  });
});

describe("failedJobs", () => {
  it("names the jobs that did not succeed, without the job that gathers them", () => {
    const jobs = [
      { name: "rust", conclusion: "success" },
      { name: "components", conclusion: "failure" },
      { name: "phone", conclusion: "cancelled" },
      { name: "checks", conclusion: "failure" },
    ];
    expect(failedJobs(jobs)).toEqual(["components", "phone"]);
  });
});

describe("landedMessage", () => {
  it("names each rerun job once, and says nothing of reruns when there were none", () => {
    expect(landedMessage(sha, [])).toBe("main is at 01234567");
    expect(landedMessage(sha, ["components", "phone", "components"])).toBe(
      "main is at 01234567, landed after rerunning components, phone",
    );
  });
});
