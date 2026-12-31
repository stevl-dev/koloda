import { describe, expect, it } from "vitest";
import { markdownToPlainText, splitAttachmentMarks } from "./markdown-text";

describe("markdownToPlainText", () => {
  const id = "0123456789abcdef".repeat(4);
  const image = `![photo](attachment:${id})`;

  it.each([
    ["empty input", "", ""],
    ["emphasis inside a word", "**bo**ld, *it*alic, ~~gone~~", "bold, italic, gone"],
    ["headings and paragraphs", "# Title\n\nfirst\nsecond", "Title first second"],
    ["a blockquote and a rule", "> quoted\n\n---\n\nafter", "quoted after"],
    ["list items, nested and task", "- [ ] one\n- two\n  1. three", "one two three"],
    ["table cells", "| a | b |\n| --- | --- |\n| c | d |", "a b c d"],
    ["a fenced code block", "before\n\n```js\nrun()\n```\n\nafter", "before run() after"],
    ["inline code", "call `a < b` now", "call a < b now"],
    ["a link", "see [the docs](https://docs.example/guide) here", "see the docs here"],
    ["raw HTML", "<div>block <b>bo</b>ld</div>\n\nin<i>line</i> tag", "block bold inline tag"],
    ["an HTML line break", "one<br>two<br />three", "one two three"],
    ["an escaped mark", "2 \\* 3", "2 * 3"],
    ["a remote image", "![a *remote* logo](https://evil.example/c.png)", "a remote logo"],
    ["math as its TeX", String.raw`the \(a_1*b*c\) root`, "the a_1*b*c root"],
    ["display math", "one\n$$\nx\n$$\ntwo", "one x two"],
    ["a malformed card image", `![label](attachment:${id.slice(1)})`, "label"],
  ])("reads %s", (_, markdown, text) => {
    expect(markdownToPlainText(markdown)).toBe(text);
  });

  it.each([
    ["a card attachment", `front ${image} back`, ["front ", { attachmentId: id }, " back"]],
    ["a card attachment alone", image, [{ attachmentId: id }]],
    ["a card attachment inside a link", `[${image} open](https://docs.example)`, [{ attachmentId: id }, " open"]],
    ["two card attachments", `${image}${image}`, [{ attachmentId: id }, { attachmentId: id }]],
  ])("marks %s with its id", (_, markdown, parts) => {
    expect(splitAttachmentMarks(markdownToPlainText(markdown))).toEqual(parts);
  });

  it("keeps a mark out of reach of a typed search and sorts it after text", () => {
    const text = markdownToPlainText(image);

    expect([...text].every((char) => char.charCodeAt(0) >= 0xe000)).toBe(true);
    expect(text.toLowerCase()).not.toContain(id.slice(0, 2));
    expect(text > "zzz").toBe(true);
  });
});
