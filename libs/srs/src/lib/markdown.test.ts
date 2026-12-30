// @vitest-environment jsdom

import DOMPurify from "dompurify";
import { describe, expect, it } from "vitest";
import { CLOZE_MARK_SPLIT, getClozeMarkdown } from "./cloze";
import { markdownToHtml, markdownToPlainText, splitAttachmentMarks } from "./markdown";

describe("markdownToHtml", () => {
  it("keeps links and drops remote images", () => {
    const html = markdownToHtml(
      [
        "[docs](https://docs.example/guide)",
        "![](https://evil.example/card.png?q=secret)",
        '<img src="//evil.example/a.png" srcset="https://evil.example/b.png 2x">',
        '<video poster="https://evil.example/c.png"></video>',
        '<svg><image href="https://evil.example/d.png"></image></svg>',
        "<style>b{background:url(https://evil.example/e.png)}</style>",
        '<p style="background:url(https://evil.example/f.png)">styled</p>',
      ].join("\n"),
    );

    expect(html).toContain("https://docs.example/guide");
    expect(html).not.toContain("evil.example");
    expect(html).not.toContain("<style");
  });

  it("keeps a code block's token classes through the sanitizer, with its code as text", () => {
    const html = markdownToHtml(["```html", '<script>alert("x")</script>', "```"].join("\n"));
    const code = new DOMParser().parseFromString(html, "text/html").querySelector("pre > code");

    expect(code?.querySelector(".th-keyword, .th-tag")).not.toBeNull();
    expect(code?.querySelector("script")).toBeNull();
    expect(code?.textContent).toBe('<script>alert("x")</script>');
    expect(html).not.toContain("style=");
  });

  it("keeps relative images", () => {
    const html = markdownToHtml("![](/cards/front.png)");

    expect(html).toContain('src="/cards/front.png"');
  });

  it("shows data and remote images as their alt text", () => {
    const html = markdownToHtml(
      [
        "![logo](data:image/gif;base64,R0lGODlhAQABAAAAACw=)",
        '<img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" alt="dot">',
        "![a <b>](https://evil.example/c.png)",
      ].join("\n"),
    );

    expect(html).toBe("<p>logo\ndot\na &lt;b&gt;</p>\n");
  });
});

describe("markdownToHtml app links", () => {
  const resolveAppLink = (target: string) => (target === "settings/learning" ? "#/settings/learning" : null);

  it("gives a resolved app link its href and keeps its target and formatting", () => {
    const html = markdownToHtml("[**Learning** settings](koloda:settings/learning)", { resolveAppLink });

    expect(html).toBe(
      '<p><a data-app-link="settings/learning" href="#/settings/learning"><strong>Learning</strong> settings</a></p>\n',
    );
  });

  it.each([
    ["the resolver returns null", { resolveAppLink: () => null }],
    ["no resolver is given", {}],
    ["the resolved href is a script", { resolveAppLink: () => "javascript:alert(1)" }],
  ])("shows an app link as its text when %s", (_, options) => {
    expect(markdownToHtml("[**Learning**](koloda:settings/learning)", options)).toBe(
      "<p><strong>Learning</strong></p>\n",
    );
  });

  it("leaves other links alone", () => {
    const html = markdownToHtml("[docs](https://docs.example/guide)", { resolveAppLink });

    expect(html).toBe('<p><a href="https://docs.example/guide">docs</a></p>\n');
  });
});

describe("markdownToHtml attachment refs", () => {
  const id = "0123456789abcdef".repeat(4);

  it("renders a ref as an image with its attachment id, its alt text, and no src", () => {
    const template = document.createElement("template");
    template.innerHTML = markdownToHtml(`![a "b" <c>](attachment:${id})`, { shouldKeepAttachmentImages: true });
    const img = template.content.querySelector("img");

    expect(img?.dataset.attachmentId).toBe(id);
    expect(img?.alt).toBe('a "b" <c>');
    expect(img?.hasAttribute("src")).toBe(false);
  });

  it("shows a ref as its alt text when the caller does not resolve attachments", () => {
    expect(markdownToHtml(`![label](attachment:${id})`)).toBe("<p>label</p>\n");
  });

  it.each([
    ["63 hex characters", `attachment:${id.slice(1)}`],
    ["uppercase hex", `attachment:${id.toUpperCase()}`],
  ])("shows a malformed ref (%s) as its alt text", (_, href) => {
    expect(markdownToHtml(`![label](${href})`, { shouldKeepAttachmentImages: true })).toBe("<p>label</p>\n");
  });

  it("refuses to render without a DOM instead of returning unsanitized HTML", () => {
    const isSupported = DOMPurify.isSupported;
    // WHY: this lib shares modules across test files, so the instance must be restored.
    DOMPurify.isSupported = false;
    try {
      expect(() => markdownToHtml('<img src="x" onerror="alert(1)">')).toThrow();
    } finally {
      DOMPurify.isSupported = isSupported;
    }
  });
});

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

describe("markdownToHtml cloze marks", () => {
  const html = (text: string) => markdownToHtml(getClozeMarkdown(text, 1, "back"), { hasClozeMarks: true });
  const marked = (text: string) =>
    Array.from(new DOMParser().parseFromString(html(text), "text/html").querySelectorAll("[data-cloze]")).map(
      (node) => node.textContent,
    );

  it("wraps a deletion through formatting, list items, and table cells, and takes the marks out", () => {
    expect(marked("a {{c1::**b** c}} d")).toEqual(["b", " c"]);
    expect(marked("{{c1::- one\n- two}}")).toEqual(["one", "two"]);
    expect(marked("| x |\n| - |\n| {{c1::y}} |")).toEqual(["y"]);
    expect(html("**{{c1::b.}}** c")).toContain("<strong>");
    expect(html("**{{c1::b.}}** c")).not.toMatch(CLOZE_MARK_SPLIT);
  });

  it("keeps the emphasis around a deletion that touches a letter", () => {
    expect(html("ich **{{c1::geh}}**e")).toContain("<strong>");
    expect(html("は*{{c1::東京}}*です")).toContain("<em>");
  });
});
