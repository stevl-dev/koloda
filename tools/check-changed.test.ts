import { describe, expect, it } from "vitest";
import { testCommands, touchedProjects } from "./check-changed.ts";
import type { Project } from "./check-changed.ts";

const app: Project = { name: "@koloda/app", root: "libs/app", tags: ["type:lib"], targets: ["test"] };
const appReact: Project = { name: "@koloda/app-react", root: "libs/app-react", tags: ["type:lib"], targets: ["test"] };
const settings: Project = { name: "@koloda/settings", root: "libs/settings", tags: ["type:lib"], targets: [] };
const koloda: Project = { name: "koloda", root: "crates/koloda", tags: ["lang:rust"], targets: ["lint", "test"] };
const web: Project = { name: "@koloda/web", root: "apps/web", tags: ["type:app"], targets: ["test", "test-unit"] };
const webE2e: Project = { name: "web-e2e", root: "apps/web-e2e", tags: ["type:e2e"], targets: ["test", "e2e"] };
const mobile: Project = { name: "@koloda/mobile", root: "apps/mobile", tags: ["type:app"], targets: ["test"] };
const mobileNative: Project = { name: "@koloda/mobile-native", root: "apps/mobile/native", tags: [], targets: [] };
const electron: Project = { name: "@koloda/electron", root: "apps/electron", tags: ["type:app"], targets: ["test"] };
const electronReact: Project = {
  name: "@koloda/electron-react",
  root: "apps/electron-react",
  tags: ["type:app"],
  targets: ["test"],
};

const all = [app, appReact, settings, koloda, web, webE2e, mobile, mobileNative, electron, electronReact];

function names(projects: readonly Project[]): string[] {
  return projects.map((project) => project.name).sort();
}

describe("touchedProjects", () => {
  it("does not take a sibling whose root shares a prefix", () => {
    expect(names(touchedProjects(["libs/app-react/src/index.ts"], all))).toEqual(["@koloda/app-react"]);
  });

  it("gives a file in a nested project to the nested project alone", () => {
    expect(names(touchedProjects(["apps/mobile/native/src/index.ts"], all))).toEqual(["@koloda/mobile-native"]);
  });

  it("skips files outside every project", () => {
    expect(touchedProjects(["package.json", "agents/TESTING.md", "tools/land.ts"], all)).toEqual([]);
  });
});

describe("testCommands", () => {
  it("runs a track's libs or crates through one run-many", () => {
    expect(testCommands([app, koloda], "ts")).toEqual([
      ["x", "nx", "run-many", "--targets=test", "--projects=@koloda/app"],
    ]);
    expect(testCommands([app, koloda], "rust")).toEqual([
      ["x", "nx", "run-many", "--targets=test", "--projects=koloda"],
    ]);
  });

  it("runs an app's unit targets, never its plain test target", () => {
    expect(testCommands([web, webE2e, mobile], "ts")).toEqual([
      ["x", "nx", "run", "@koloda/web:test-unit"],
      ["x", "nx", "run", "@koloda/mobile:test"],
    ]);
    expect(testCommands([web, webE2e, mobile], "rust")).toEqual([["x", "nx", "run", "@koloda/mobile:test-rust"]]);
  });

  it("runs the desktop unit target once for both desktop projects", () => {
    expect(testCommands([electron, electronReact], "ts")).toEqual([["x", "nx", "run", "@koloda/electron:test:unit"]]);
    expect(testCommands([electron, electronReact], "rust")).toEqual([["x", "nx", "run", "@koloda/electron:test-rust"]]);
  });

  it("skips a lib without a test target", () => {
    expect(testCommands([settings], "ts")).toEqual([]);
  });
});
