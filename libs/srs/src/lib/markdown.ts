import type { UponSanitizeAttributeHookEvent } from "dompurify";
import DOMPurify from "dompurify";
import { Marked } from "marked";
import { ATTACHMENT_REF_PATTERN } from "./attachments";
import { CLOZE_MARK_CLOSE, CLOZE_MARK_OPEN, CLOZE_MARK_SPLIT } from "./cloze";
import { highlightCodeToHtml } from "./code-highlight";
import { mathMarkdown } from "./math";
import type { MathToken } from "./math";
import { renderMathElement } from "./math-html";

// WHY: A remote image URL is fetched as soon as the markdown is shown, so a
// prompt injection can carry card text out in the query string. Links stay;
// they wait for a click. Only relative URLs stay: data: URLs go too, because
// inline image bytes bloat the text that every card read loads.
const RELATIVE_IMAGE_BASE = "https://koloda.invalid";

const AUTO_LOAD_ATTRS = new Set(["src", "poster", "background"]);
const SVG_IMAGE_TAGS = new Set(["image", "feimage"]);

// WHY: a dedicated instance keeps the attachment renderer out of the global `marked` defaults.
// An attachment image has no src: the card renderer resolves `data-attachment-id` from the database.
const cardMarkdown = new Marked(mathMarkdown, {
  extensions: [
    {
      // WHY: the sanitizer drops the inline styles KaTeX's output needs, so the source goes through it
      // and markdownToHtml draws the formula after.
      name: "math",
      renderer(token) {
        const { raw, isDisplay } = token as MathToken;
        return `<span data-math="${isDisplay ? "display" : "inline"}">${escapeAttribute(raw.trim())}</span>`;
      },
    },
  ],
  renderer: {
    code({ text, lang }) {
      return `<pre><code>${highlightCodeToHtml(text, lang)}</code></pre>\n`;
    },
    image(token) {
      // WHY: marked builds the alt text with the math renderer above, whose HTML would show as text.
      token.tokens = token.tokens.map((child) =>
        child.type === "math" ? { type: "text", raw: child.raw, text: (child as MathToken).text.trim() } : child,
      );
      const match = ATTACHMENT_REF_PATTERN.exec(token.href);
      if (!match) return false;
      const alt = this.parser.parseInline(token.tokens, this.parser.textRenderer);
      return `<img data-attachment-id="${match[1]}" alt="${escapeAttribute(alt)}">`;
    },
    // WHY: DOMPurify drops a `koloda:` href, so the target rides in a data attribute
    // and markdownToHtml gives the link its href after sanitizing.
    link({ href, tokens }) {
      if (!href.startsWith(APP_LINK_PREFIX)) return false;
      const target = href.slice(APP_LINK_PREFIX.length);
      return `<a data-app-link="${escapeAttribute(target)}">${this.parser.parseInline(tokens)}</a>`;
    },
  },
});

const APP_LINK_PREFIX = "koloda:";

export type MarkdownToHtmlOptions = {
  shouldKeepAttachmentImages?: boolean;
  /** Wraps the text between `getClozeMarkdown`'s marks in `span[data-cloze]`. */
  hasClozeMarks?: boolean;
  resolveAppLink?: (target: string) => string | null;
};

export function markdownToHtml(
  markdown: string,
  { shouldKeepAttachmentImages = false, hasClozeMarks = false, resolveAppLink }: MarkdownToHtmlOptions = {},
): string {
  const html = cardMarkdown.parse(markdown, { async: false }) as string;
  // WHY: CSS can load a remote image via url(), from a <style> tag or a style attribute.
  const config = { FORBID_TAGS: ["style"], FORBID_ATTR: ["style"] };
  // WHY: without a DOM, DOMPurify returns its input unchanged. Every caller renders in the browser,
  // so a missing DOM is a wiring bug; returning the HTML would show it unsanitized.
  if (!DOMPurify.isSupported) throw new Error("markdownToHtml needs a DOM to sanitize");
  const fragment = DOMPurify.sanitize(html, { ...config, RETURN_DOM_FRAGMENT: true });
  // WHY: browsers draw a broken-image icon for an image without a source, so its alt text
  // takes its place. Attachment images stay only for a caller that resolves them.
  const sourceless = shouldKeepAttachmentImages ? "img:not([src]):not([data-attachment-id])" : "img:not([src])";
  for (const img of fragment.querySelectorAll<HTMLImageElement>(sourceless)) img.replaceWith(img.alt);
  for (const link of fragment.querySelectorAll<HTMLAnchorElement>("a[data-app-link]")) {
    const href = resolveAppLink?.(link.dataset.appLink ?? "") ?? null;
    // WHY: the href is set after sanitizing, so it gets the same URI check DOMPurify gives every other href.
    if (href !== null && DOMPurify.isValidAttribute("a", "href", href)) link.setAttribute("href", href);
    else link.replaceWith(...link.childNodes);
  }
  const container = document.createElement("div");
  container.append(fragment);
  drawMathAndCloze(container, hasClozeMarks);
  return container.innerHTML;
}

// WHY: a deletion may span formatting, list items, or table cells, so each text node inside it is wrapped on its own.
// Text order also says whether a deletion is open where a formula starts.
function drawMathAndCloze(container: HTMLElement, hasClozeMarks: boolean) {
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  const texts: Text[] = [];
  while (walker.nextNode()) texts.push(walker.currentNode as Text);
  let isInside = false;
  for (const node of texts) {
    const math = node.parentElement?.closest<HTMLElement>("[data-math]");
    if (math) {
      const isInsideAfter = renderMathElement(math, isInside);
      if (!math.contains(node)) {
        isInside = isInsideAfter;
        continue;
      }
    }
    if (!hasClozeMarks) continue;
    const parts = node.data.split(CLOZE_MARK_SPLIT).flatMap((part): (string | Node)[] => {
      if (part === CLOZE_MARK_OPEN || part === CLOZE_MARK_CLOSE) {
        isInside = part === CLOZE_MARK_OPEN;
        return [];
      }
      // WHY: the line breaks between list items and cells are not the deletion's text.
      if (!isInside || part.trim() === "") return [part];
      const span = document.createElement("span");
      span.dataset.cloze = "";
      span.textContent = part;
      return [span];
    });
    node.replaceWith(...parts);
  }
}

function escapeAttribute(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function isSafeImageUrl(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value.trim(), RELATIVE_IMAGE_BASE);
  } catch {
    return false;
  }
  return url.origin === RELATIVE_IMAGE_BASE;
}

function dropRemoteImageUrl(node: Element, data: UponSanitizeAttributeHookEvent): void {
  const attr = data.attrName.toLowerCase();
  // WHY: srcset candidates are comma-separated and data URLs contain commas.
  if (attr === "srcset") {
    data.keepAttr = false;
    return;
  }
  const tag = node.tagName.toLowerCase();
  const svgImageLink = (attr === "href" || attr === "xlink:href") && SVG_IMAGE_TAGS.has(tag);
  if (!AUTO_LOAD_ATTRS.has(attr) && !svgImageLink) return;
  if (!isSafeImageUrl(data.attrValue)) data.keepAttr = false;
}

// WHY: Without a DOM (node-environment tests import this module), DOMPurify
// returns early and never defines addHook.
if (DOMPurify.isSupported) {
  DOMPurify.addHook("uponSanitizeAttribute", dropRemoteImageUrl);
}
