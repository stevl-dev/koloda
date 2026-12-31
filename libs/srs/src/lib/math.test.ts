import { Marked } from "marked";
import type { Token } from "marked";
import { describe, expect, it } from "vitest";
import { mathMarkdown } from "./math";

const parser = new Marked(mathMarkdown);

function formulas(markdown: string): string[] {
  const found: string[] = [];
  parser.walkTokens(parser.lexer(markdown), (token: Token) => {
    if (token.type === "math") found.push(`${"isDisplay" in token && token.isDisplay ? "D" : "I"} ${token.raw.trim()}`);
  });
  return found;
}

describe("mathMarkdown", () => {
  it.each([
    [
      "inline and display delimiters",
      String.raw`\(a\) \[b\] $$c$$`,
      [String.raw`I \(a\)`, String.raw`D \[b\]`, "D $$c$$"],
    ],
    ["emphasis marks", String.raw`**\(a*b\)** _x \(a_1\)_`, [String.raw`I \(a*b\)`, String.raw`I \(a_1\)`]],
    ["lines that look like blocks", "text\n\\[\na\n- b\n\n# c\n\\]\nafter", ["D \\[\na\n- b\n\n# c\n\\]"]],
    ["a line break before a parenthesis", String.raw`\(a\\(b)\)`, [String.raw`I \(a\\(b)\)`]],
    ["the formula after an unclosed one", String.raw`\(a \(b\)`, [String.raw`I \(b\)`]],
    ["a list item", "- one\n  $$\n  x\n  $$\n- two", ["D $$\nx\n$$"]],
    ["a table cell", "| a |\n|---|\n| \\(x_1\\) |", [String.raw`I \(x_1\)`]],
  ])("reads %s", (_, markdown, expected) => {
    expect(formulas(markdown)).toEqual(expected);
  });

  it.each([
    ["prices", "costs $5 and $10, or $$ and $$$"],
    ["an escaped delimiter", String.raw`\\(x\\)`],
    ["code", "`\\(x\\)`\n\n```\n$$x$$\n```"],
    ["an empty formula", String.raw`\( \)`],
    ["an unclosed formula", String.raw`\[x`],
  ])("leaves %s as text", (_, markdown) => {
    expect(formulas(markdown)).toEqual([]);
  });
});
