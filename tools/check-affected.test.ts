import { describe, expect, it } from "vitest";
import { trackSteps } from "./check-affected.ts";
import type { Project } from "./check-changed.ts";

const srs: Project = { name: "@koloda/srs", root: "libs/srs", tags: ["type:lib"], targets: ["test"] };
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

const all = [srs, ui, koloda, server, web, webE2e, mobile, electron];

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

describe("trackSteps", () => {
  it("tests and bundles everything in the ts track when every project is affected", () => {
    expect(trackSteps("ts", all)).toEqual([
      ...TS_CHECKS,
      ["x", "nx", "run-many", "--targets=test", "--projects=@koloda/srs,@koloda/ui"],
      ["x", "nx", "run", "@koloda/web:test-unit"],
      ["x", "nx", "run", "@koloda/mobile:test"],
      ["x", "nx", "run", "@koloda/electron:test:unit"],
      ["x", "nx", "run", "@koloda/mobile:bundle-check"],
    ]);
  });

  it("tests every crate and both addons with one cargo command", () => {
    expect(trackSteps("rust", all)).toEqual([
      ...RUST_CHECKS,
      {
        cargo: "test --no-fail-fast -p koloda -p koloda-server -p koloda-mobile -p koloda-electron".split(" "),
      },
    ]);
  });

  it("tests only the affected crates", () => {
    expect(trackSteps("rust", [srs, koloda, web])).toEqual([
      ...RUST_CHECKS,
      { cargo: ["test", "--no-fail-fast", "-p", "koloda"] },
    ]);
  });

  it("keeps the whole-workspace checks when no project is affected", () => {
    expect(trackSteps("ts", [])).toEqual(TS_CHECKS);
    expect(trackSteps("rust", [srs])).toEqual(RUST_CHECKS);
  });
});
