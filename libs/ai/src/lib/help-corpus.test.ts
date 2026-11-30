import { describe, expect, it } from "vitest";
import { readHelpTopic } from "./help-corpus";
import { DESKTOP_HELP_CORPUS } from "./help-corpus-desktop.generated";
import { MOBILE_HELP_CORPUS } from "./help-corpus-mobile.generated";

const corpus = DESKTOP_HELP_CORPUS;

describe("readHelpTopic", () => {
  it.each([
    ["desktop", DESKTOP_HELP_CORPUS],
    ["mobile", MOBILE_HELP_CORPUS],
  ])("returns every %s topic whole, from its title to its last section", (_app, help) => {
    for (const { id } of help) {
      const read = readHelpTopic(help, id);
      expect(read.section).toBeUndefined();
      expect(read.markdown.startsWith(`# ${read.title}\n`)).toBe(true);
      expect(read.markdown.match(/^## /gm)?.length ?? 0).toBeGreaterThan(0);
    }
  });

  it("returns one section up to the next heading of its level", () => {
    const read = readHelpTopic(corpus, "learning-settings", "Daily Limits");

    expect(read).toMatchObject({ title: "Learning Settings", section: "Daily Limits" });
    expect(read.markdown.startsWith("## Daily Limits\n")).toBe(true);
    expect(read.markdown).toContain("On first setup, Total is 200.");
    expect(read.markdown).not.toContain("## Learning Day");
    expect(read.markdown).not.toContain("## Defaults");
  });

  it("includes a section's subsections, and a subsection alone stops at the next section", () => {
    const parent = readHelpTopic(corpus, "learning-settings", "Core model");
    expect(parent.markdown).toContain("### Relationships");
    expect(parent.markdown).not.toContain("## Defaults");

    const child = readHelpTopic(corpus, "learning-settings", "Relationships");
    expect(child.markdown.startsWith("### Relationships\n")).toBe(true);
    expect(child.markdown).not.toContain("## Defaults");
  });

  it("matches a section heading regardless of case and surrounding spaces", () => {
    expect(readHelpTopic(corpus, "learning-settings", "  daily limits ").section).toBe("Daily Limits");
  });

  it("rejects an unknown topic and lists the topics", () => {
    expect(() => readHelpTopic(corpus, "billing")).toThrow(
      /Unknown help topic "billing"\. Topics: .*learning-settings/,
    );
  });

  it("rejects an unknown section and lists that topic's sections", () => {
    expect(() => readHelpTopic(corpus, "learning-settings", "Billing")).toThrow(
      /no section "Billing"\. Sections: Scope, What it is, Core model, Relationships, Defaults, Daily Limits/,
    );
  });
});
