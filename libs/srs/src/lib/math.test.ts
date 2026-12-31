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
    ["marks that open before it", String.raw`2*3 \(a*b\), ~5 \(1~m\)`, [String.raw`I \(a*b\)`, String.raw`I \(1~m\)`]],
    ["lines that look like blocks", "text\n\\[\na\n- b\n\n# c\n\\]\nafter", ["D \\[\na\n- b\n\n# c\n\\]"]],
    ["a line break before a parenthesis", String.raw`\(a\\(b)\)`, [String.raw`I \(a\\(b)\)`]],
    ["the formula after an unclosed one", String.raw`\(a \(b\)`, [String.raw`I \(b\)`]],
    ["a list item", "- one\n  $$\n  x\n  $$\n- two", ["D $$\nx\n$$"]],
    ["a table cell", "| a |\n|---|\n| \\(x_1\\) |", [String.raw`I \(x_1\)`]],
  ])("reads %s", (_, markdown, expected) => {
    expect(formulas(markdown)).toEqual(expected);
  });

  it.each([
    ["em", String.raw`*V \(V^*\)*`],
    ["em", String.raw`_\(a_\text{max}\)_`],
    ["strong", String.raw`**V \[V^{**}\]**`],
    ["strong", "**a $$x**y$$ b**"],
    ["del", String.raw`~~a \(b~~c\)~~`],
  ])("reads %s around a formula that holds its marks", (type, markdown) => {
    const [paragraph] = parser.lexer(markdown);

    expect(paragraph).toMatchObject({ tokens: [{ type, raw: markdown }] });
    expect(formulas(markdown)).toHaveLength(1);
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
