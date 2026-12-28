import { describe, expect, it } from "vitest";
import { affectedNames, groupSteps } from "./check-affected.ts";
import type { Project } from "./check-changed.ts";

const srs: Project = { name: "@koloda/srs", root: "libs/srs", tags: ["type:lib"], targets: ["test"] };
const srsReact: Project = {
  name: "@koloda/srs-react",
  root: "libs/srs-react",
  tags: ["type:lib"],
  targets: ["test"],
};
const madeUp: Project = { name: "@koloda/made-up", root: "libs/made-up", tags: ["type:lib"], targets: ["test"] };
const ui: Project = { name: "@koloda/ui", root: "libs/ui", tags: ["type:lib"], targets: ["test"] };
const koloda: Project = { name: "koloda", root: "crates/koloda", tags: ["lang:rust"], targets: ["lint", "test"] };
const server: Project = {
  name: "koloda-server",
  root: "crates/koloda-server",
  tags: ["lang:rust"],
  targets: ["test"],
};
const web: Project = { name: "@koloda/web", root: "apps/web", tags: ["type:app"], targets: ["test", "test-unit"] };
const webE2e: Project = { name: "web-e2e", root: "apps/web-e2e", tags: ["type:e2e"], targets: ["test", "e2e"] };
const mobile: Project = { name: "@koloda/mobile", root: "apps/mobile", tags: ["type:app"], targets: ["test"] };
const electron: Project = { name: "@koloda/electron", root: "apps/electron", tags: ["type:app"], targets: ["test"] };

const all = [srs, srsReact, ui, madeUp, koloda, server, web, webE2e, mobile, electron];

const TS_CHECKS = [
  ["run", "lint"],
  ["run", "check:dead-code"],
  ["run", "typecheck"],
  ["run", "check:workspace-deps"],
  ["run", "check:docs"],
  ["run", "check:i18n"],
];
const RUST_CHECKS = [
  ["run", "check:rust-deps"],
  ["run", "check:host-types"],
  ["run", "check:mobile-bindings"],
  ["run", "check:rust"],
];

describe("groupSteps", () => {
  it("splits the ts tests over the groups, each project in one", () => {
    expect(groupSteps("static", all)).toEqual([
      ...TS_CHECKS,
      ["x", "nx", "run", "@koloda/web:test-unit"],
      ["x", "nx", "run", "@koloda/electron:test:unit"],
    ]);
    expect(groupSteps("components", all)).toEqual([
      ["x", "nx", "run-many", "--targets=test", "--projects=@koloda/srs-react,@koloda/ui"],
    ]);
    expect(groupSteps("libs", all)).toEqual([
      ["x", "nx", "run-many", "--targets=test", "--projects=@koloda/srs,@koloda/made-up"],
    ]);
    expect(groupSteps("phone", all)).toEqual([
      ["x", "nx", "run", "@koloda/mobile:test"],
      ["x", "nx", "run", "@koloda/mobile:bundle-check"],
    ]);
  });

  it("tests every crate and both addons with one cargo command", () => {
    expect(groupSteps("rust", all)).toEqual([
      ...RUST_CHECKS,
      {
        cargo: "test --no-fail-fast -p koloda -p koloda-server -p koloda-mobile -p koloda-electron".split(" "),
      },
    ]);
  });

  it("tests only the affected crates", () => {
    expect(groupSteps("rust", [srs, koloda, web])).toEqual([
      ...RUST_CHECKS,
      { cargo: ["test", "--no-fail-fast", "-p", "koloda"] },
    ]);
  });

  it("runs only the whole-workspace checks when nothing it tests is affected", () => {
    expect(groupSteps("static", [koloda])).toEqual(TS_CHECKS);
    expect(groupSteps("rust", [srs])).toEqual(RUST_CHECKS);
    expect(groupSteps("components", [srs])).toEqual([]);
    expect(groupSteps("libs", [ui])).toEqual([]);
    expect(groupSteps("phone", [srs])).toEqual([]);
  });
});

describe("affectedNames", () => {
  // WHY: only the `inputs` globs of these projects' test targets name the crate, so this pins that Nx still reads them.
  // Without that, a branch that changes the core crate would skip their tests.
  it("finds every project that tests against the core crate", () => {
    const names = affectedNames(["crates/koloda/src/lib.rs"]);
    expect(names).toEqual(
      expect.arrayContaining(["koloda", "koloda-host", "koloda-sync", "@koloda/electron", "@koloda/mobile"]),
    );
    expect(names).not.toContain("@koloda/web");
  });
});
