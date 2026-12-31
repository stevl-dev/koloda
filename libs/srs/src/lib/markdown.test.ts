// @vitest-environment jsdom

import DOMPurify from "dompurify";
import { describe, expect, it } from "vitest";
import { CLOZE_MARK_SPLIT, getClozeMarkdown } from "./cloze";
import type { ClozeSide } from "./cloze";
import { markdownToHtml } from "./markdown";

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

describe("markdownToHtml math", () => {
  const render = (text: string) => {
    const root = document.createElement("div");
    root.innerHTML = markdownToHtml(text);
    return root;
  };
  const sources = (root: HTMLElement) => Array.from(root.querySelectorAll("annotation"), (node) => node.textContent);

  it("draws inline and display formulas with the styles they need", () => {
    const root = render(String.raw`a \(\frac{x_1}{2}\) b $$y$$`);

    expect(sources(root)).toEqual([String.raw`\frac{x_1}{2}`, "y"]);
    expect(root.querySelectorAll('[data-math="inline"] .katex [style]').length).toBeGreaterThan(0);
    expect(root.querySelectorAll('[data-math="display"] .katex-display')).toHaveLength(1);
  });

  it("draws chemistry", () => {
    expect(render(String.raw`\(\ce{H2O}\)`).querySelector(".katex")).not.toBeNull();
  });

  it("shows a formula it cannot draw as its source, and draws the next one", () => {
    const root = render(String.raw`\(\frac{a<b\) and \(x\)`);

    expect(root.querySelector("[data-math]")?.textContent).toBe(String.raw`\(\frac{a<b\)`);
    expect(sources(root)).toEqual(["x"]);
  });

  it("shows a formula in an image's alt text as its TeX", () => {
    const id = "0123456789abcdef".repeat(4);

    expect(markdownToHtml(String.raw`![\(x^2\) plot](https://a.example/b.png)`)).toBe("<p>x^2 plot</p>\n");
    expect(markdownToHtml(String.raw`![\(x^2\) plot](attachment:${id})`)).toBe("<p>x^2 plot</p>\n");
  });

  it("lets TeX add no link, image, or attribute", () => {
    const root = render(
      [
        String.raw`\(\href{https://evil.example}{x}\)`,
        String.raw`\(\includegraphics{https://evil.example/a.png}\)`,
        String.raw`\(\htmlData{app-link=x}{x} \htmlStyle{color:red}{x}\)`,
        String.raw`\(\text{<img src=x onerror=alert(1)>}\)`,
      ].join("\n\n"),
    );

    expect(root.querySelector("a, img, [data-app-link]")).toBeNull();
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

  it.each([
    ["part of a formula", String.raw`\(x={{c1::y}}\)`, ["y"]],
    ["an operator", String.raw`\(a{{c1::+}}b\)`, ["+"]],
    ["a bare exponent", String.raw`\(x^{{c1::2}}\)`, ["2"]],
    ["a symbol and the text after it", String.raw`{{c1::a \(x\) b}} c`, ["a ", null, " b"]],
    ["a deletion that opens in the text", String.raw`{{c1::a \(x}} y\) b`, ["a ", "x"]],
  ])("highlights %s", (_, text, expected) => {
    const root = document.createElement("div");
    root.innerHTML = html(text);
    root.querySelectorAll(".katex-mathml").forEach((node) => node.remove());
    const nodes = Array.from(root.querySelectorAll<HTMLElement>("[data-cloze]"), (node) =>
      node.dataset.math ? null : node.textContent,
    );

    expect(nodes).toEqual(expected);
    expect(root.innerHTML).not.toMatch(CLOZE_MARK_SPLIT);
    expect(root.innerHTML).not.toContain("clozedeletion");
  });

  it("keeps the spacing of a highlighted relation beside a highlighted exponent", () => {
    const root = document.createElement("div");
    root.innerHTML = html(String.raw`\(x^{{c1::2}}{{c1::=}}c\)`);

    expect(root.querySelector(".mrel[data-cloze]")?.textContent).toBe("=");
  });

  // Every text node of the drawn formula, with the small ones of exponents, indexes, and fractions in braces.
  const drawn = (source: string, number: number, side: ClozeSide) => {
    const root = document.createElement("div");
    root.innerHTML = markdownToHtml(getClozeMarkdown(source, number, side), { hasClozeMarks: true });
    const nodes = document.createTreeWalker(root.querySelector(".katex-html")!, NodeFilter.SHOW_TEXT);
    let result = "";
    while (nodes.nextNode()) {
      const { parentElement, textContent } = nodes.currentNode;
      result += parentElement!.closest(".mtight") ? `{${textContent}}` : textContent;
    }
    const text = result.replaceAll("}{", "").replace(/[\u200B\s]/g, "");
    return { text, hasHighlight: !!root.querySelector("[data-cloze]") };
  };

  it.each([
    ["an exponent of two symbols", String.raw`x^{{c1::10}}`, true],
    ["an exponent that is a command", String.raw`x^{{c1::\frac{a}{b} }}`, true],
    ["an index and what follows it", String.raw`x_{{c1::\alpha y}}`, true],
    ["a part of a chemical formula", String.raw`\ce{H2{{c1::SO4}}}`, true],
    ["a group in brackets", String.raw`\ce{Ca({{c1::OH}})2}`, true],
    ["a part of a complex", String.raw`\ce{[Fe({{c1::CN}})6]^4-}`, true],
    ["a state", String.raw`\ce{NaCl{{c1::(s)}}}`, true],
    ["one bracket of two", String.raw`\ce{Ca{{c1::(OH}})2}`, false],
    ["a group beside a bond", String.raw`\ce{CH3-{{c1::CH2}}-OH}`, false],
    ["a compound with a charge", String.raw`\ce{NaCl -> Na+ + {{c1::SO4^2-}} }`, true],
    ["an arrow", String.raw`\ce{A {{c1::->}} B}`, true],
    ["a number of an element", String.raw`\ce {H{{c1::2}}O}`, false],
    ["an element before its number", String.raw`\ce{ {{c1::Fe}}2O3}`, false],
    ["a charge", String.raw`\ce{Na{{c1::+}} + Cl-}`, false],
    ["a label of an arrow", String.raw`\ce{A ->[{{c1::H2O}}] B}`, false],
    ["a unit", String.raw`\pu{5 {{c1::m//s}} }`, false],
    ["a charge in braces", String.raw`\ce{SO4^{ {{c1::2-}} }}`, true],
    ["the element of an isotope", String.raw`\ce{^14{{c1::C}} }`, false],
    ["the amount of a compound", String.raw`\ce{ {{c1::n}} H2O}`, false],
    ["a fraction whose brace closes the deletion", String.raw`{{c1::\frac{a}{b}}}`, true],
    ["a part of a fraction and of its numerator", String.raw`{{c1::\frac{a}}+1}{b}`, false],
    ["the rows of a vector", String.raw`\begin{pmatrix} {{c1::1 \\ 2}} \end{pmatrix}`, false],
    ["a whole vector", String.raw`{{c1::\begin{pmatrix}1 \\ 2\end{pmatrix} }}`, true],
  ])("draws %s the same on the card that asks for it and on another", (_, tex, hasHighlight) => {
    const text = String.raw`\(${tex} {{c2::z}}\)`;

    expect(drawn(text, 1, "back")).toEqual({ text: drawn(text, 2, "back").text, hasHighlight });
  });

  it("raises the whole hint of a bare exponent on the front", () => {
    expect(drawn(String.raw`\(x^{{c1::10::ab}}\)`, 1, "front")).toEqual({ text: "x{[ab]}", hasHighlight: true });
  });

  it("highlights a formula that is all deletion as a whole, over several lines", () => {
    const root = document.createElement("div");
    root.innerHTML = html("so\n{{c1::\\[\na\n- b\n\\]}}");

    expect(root.querySelector<HTMLElement>("[data-math]")?.dataset.cloze).toBe("");
    expect(root.querySelector(".katex")).not.toBeNull();
  });

  it("draws a formula with no highlight when the deletion cuts through a table cell", () => {
    const text = html(String.raw`\(\begin{matrix}a{{c1::b & c}}d\end{matrix}\)`);

    expect(text).toContain("katex");
    expect(text).not.toContain("data-cloze");
  });

  it("hides a deletion inside a formula on the front", () => {
    const text = markdownToHtml(getClozeMarkdown(String.raw`\(x^{{c1::secret}}\)`, 1, "front"), {
      hasClozeMarks: true,
    });

    expect(text).toContain("katex");
    expect(text).not.toContain("secret");
  });

  it("keeps the emphasis around a deletion that touches a letter", () => {
    expect(html("ich **{{c1::geh}}**e")).toContain("<strong>");
    expect(html("は*{{c1::東京}}*です")).toContain("<em>");
  });
});
