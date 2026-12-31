import { Marked } from "marked";
import type { MarkedToken, Token } from "marked";
import { ATTACHMENT_REF_PATTERN } from "./attachments";
import { mathMarkdown } from "./math";
import type { MathToken } from "./math";

// INVARIANT: reads the same tokens as `markdownToHtml`; only that one's renderers differ.
const cardMarkdown = new Marked(mathMarkdown);

// WHY: the cards table shows, searches, and sorts one string per field, so a card attachment has to be characters
// in that string. Its mark starts with U+FFFC, which cannot be typed into a search and sorts after text. The id follows
// as one Private Use Area character per hex digit, so the table can tell the file's kind while a search for hex text
// never matches it.
const ATTACHMENT_MARK = "\uFFFC";
const ID_DIGIT_BASE = 0xe000;
const ATTACHMENT_MARK_SPLIT = /\uFFFC([\uE000-\uE00F]{64})/;

function attachmentMark(id: string) {
  return (
    ATTACHMENT_MARK +
    Array.from(id, (digit) => String.fromCharCode(ID_DIGIT_BASE + Number.parseInt(digit, 16))).join("")
  );
}

type PlainTextPart = string | { attachmentId: string };

export function splitAttachmentMarks(text: string): PlainTextPart[] {
  return text.split(ATTACHMENT_MARK_SPLIT).flatMap((part, i): PlainTextPart[] => {
    if (i % 2 === 0) return part ? [part] : [];
    const attachmentId = Array.from(part, (digit) => (digit.charCodeAt(0) - ID_DIGIT_BASE).toString(16)).join("");
    return [{ attachmentId }];
  });
}

// WHY: reads lexer tokens instead of the sanitized HTML. The cards table calls this for every card in a
// deck, and DOMPurify per value is too slow for that. The result is shown as text, never as HTML.
export function markdownToPlainText(markdown: string): string {
  return tokensToPlainText(cardMarkdown.lexer(markdown)).replace(/\s+/g, " ").trim();
}

function tokensToPlainText(tokens: Token[]): string {
  return tokens.map(tokenToPlainText).join("");
}

// WHY: block-level text is padded with spaces so neighbouring blocks do not run together. Inline text is
// not, so a word with formatting inside it stays one word. The caller collapses the extra spaces.
function tokenToPlainText(generic: Token): string {
  if (generic.type === "math") {
    const { text, isDisplay } = generic as MathToken;
    return isDisplay ? ` ${text} ` : text;
  }
  const token = generic as MarkedToken;
  switch (token.type) {
    case "image": {
      const id = ATTACHMENT_REF_PATTERN.exec(token.href)?.[1];
      return id ? attachmentMark(id) : tokensToPlainText(token.tokens);
    }
    case "html": {
      const text = token.text.replace(/<br\s*\/?>/gi, " ").replace(/<[^>]*>/g, "");
      return token.block ? ` ${text} ` : text;
    }
    case "code":
      return ` ${token.text} `;
    case "codespan":
    case "escape":
      return token.text;
    case "text":
      return token.tokens ? tokensToPlainText(token.tokens) : token.text;
    case "list":
      return tokensToPlainText(token.items);
    case "table":
      return [...token.header, ...token.rows.flat()].map((cell) => ` ${tokensToPlainText(cell.tokens)} `).join("");
    case "paragraph":
    case "heading":
    case "blockquote":
    case "list_item":
      return ` ${tokensToPlainText(token.tokens)} `;
    case "strong":
    case "em":
    case "del":
    case "link":
      return tokensToPlainText(token.tokens);
    case "br":
    case "space":
      return " ";
    default:
      return "";
  }
}
