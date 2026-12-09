import { describe, expect, it } from "vitest";
import { highlightCodeToHtml, tokenizeCode } from "./code-highlight";

function kinds(code: string, info: string | undefined) {
  return tokenizeCode(code, info).flatMap((token) => (token.className ? [token.className] : []));
}

describe("tokenizeCode", () => {
  it("colors a known language", () => {
    expect(kinds('const a = "x";', "ts")).toEqual(expect.arrayContaining(["keyword", "string"]));
  });

  it("reads the language from the first word of the info string", () => {
    expect(kinds("const a = 1;", 'ts title="a.ts"')).toContain("keyword");
  });

  it("resolves an alias to its language", () => {
    expect(kinds('if true; then echo "hi"; fi', "bash")).toEqual(expect.arrayContaining(["keyword", "string"]));
  });

  it("colors the script embedded in html", () => {
    expect(kinds("<script>let x = 1</script>", "html")).toContain("keyword");
  });

  it.each([
    ["no info string", undefined],
    ["an empty info string", ""],
    ["an unknown language", "klingon"],
  ])("keeps the code as one plain token for %s", (_, info) => {
    expect(tokenizeCode("const a = 1;", info)).toEqual([{ value: "const a = 1;" }]);
  });
});

describe("highlightCodeToHtml", () => {
  it("marks tokens with classes and escapes the code", () => {
    const html = highlightCodeToHtml('const a = "x<y";', "ts");

    expect(html).toContain('class="th-token th-keyword"');
    expect(html).toContain("x&lt;y");
    expect(html).not.toContain("x<y");
    expect(html).not.toContain("style=");
  });
});
