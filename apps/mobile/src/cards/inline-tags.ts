import { CLOZE_MARK_CLOSE, CLOZE_MARK_OPEN } from "@koloda/srs";
import type { Token, Tokens } from "marked";

/** An HTML tag that shows on the phone (docs/specs/RENDERED-MARKDOWN.md §Allowed Content), with what is inside it. */
export type InlineTag = {
  type: "tag";
  tag: "ruby" | "rt" | "sub" | "sup" | "u";
  raw: string;
  tokens: Token[];
};

type Frame = { tag: InlineTag["tag"] | "rp" | null; tokens: Token[] };

const TAG = /^<(\/?)(ruby|rt|rp|sub|sup|u)(?:\s[^>]*)?\/?>$/i;

export function isInlineTag(token: Token): token is InlineTag {
  return token.type === "tag";
}

const EDGE = `[\\s${CLOZE_MARK_OPEN}${CLOZE_MARK_CLOSE}]+`;
const EDGES = new RegExp(`^${EDGE}|${EDGE}$`, "g");

// WHY: line breaks written between the tags of a ruby are not a part of its text. A cloze mark beside one stays, since
// the renderer reads it.
function trimBreaks(token: Token): Token[] {
  if (token.type !== "text" || token.tokens) return [token];
  const text = (token as Tokens.Text).text.replace(EDGES, (edge) =>
    edge.includes("\n") ? edge.replace(/\s/g, "") : edge,
  );
  return text ? [{ type: "text", raw: text, text }] : [];
}

// One tag per base with its reading, so that a line can wrap between them. Text without its other half stays plain.
function splitRuby(tokens: Token[]): Token[] {
  const parts: Token[] = [];
  let base: Token[] = [];
  for (const token of tokens) {
    if (!isInlineTag(token) || token.tag !== "rt") {
      base.push(...trimBreaks(token));
      continue;
    }
    const reading = token.tokens.flatMap(trimBreaks);
    if (base.length > 0 && reading.length > 0) {
      parts.push({ type: "tag", tag: "ruby", raw: "", tokens: [...base, { ...token, tokens: reading }] });
    } else {
      parts.push(...base, ...reading);
    }
    base = [];
  }
  return [...parts, ...base];
}

/**
 * Pairs the tags that `marked` gives as flat `html` tokens. A tag left open ends with its parent, as in a browser, and
 * a closing tag without its opening one is dropped; no text is lost either way.
 */
export function nestInlineTags(tokens: Token[]): Token[] {
  const root: Frame = { tag: null, tokens: [] };
  const stack = [root];
  const top = () => stack[stack.length - 1]!;
  const close = (isEnd = false) => {
    const { tag, tokens: children } = stack.pop()!;
    const parent = top().tokens;
    if (tag === "ruby") parent.push(...splitRuby(children));
    // WHY: `rp` holds parentheses for a reader that cannot draw ruby. One left open may hold the rest of the text.
    else if (tag === "rp") parent.push(...(isEnd ? children : []));
    else if (tag) parent.push({ type: "tag", tag, raw: "", tokens: children });
  };
  const closeThrough = (index: number) => {
    while (stack.length > index) close();
  };

  for (const token of tokens) {
    const match = token.type === "html" ? TAG.exec((token as Tokens.HTML).text.trim()) : null;
    if (!match) {
      const isNested = token.type !== "image" && "tokens" in token && token.tokens;
      top().tokens.push(isNested ? ({ ...token, tokens: nestInlineTags(token.tokens!) } as Token) : token);
      continue;
    }
    const tag = match[2]!.toLowerCase() as InlineTag["tag"] | "rp";
    if (match[1]) {
      const index = stack.findLastIndex((frame) => frame.tag === tag);
      if (index > 0) closeThrough(index);
      continue;
    }
    if (tag === "rt" || tag === "rp") {
      const ruby = stack.findLastIndex((frame) => frame.tag === "ruby");
      if (ruby < 0) continue;
      // WHY: HTML lets `</rt>` and `</rp>` be left out before the next one.
      closeThrough(ruby + 1);
    }
    stack.push({ tag, tokens: [] });
  }
  while (stack.length > 1) close(true);
  return root.tokens;
}

/** The inline tokens of a block of raw HTML, whose text `marked` leaves unread. */
export function htmlBlockTokens(html: string): Token[] {
  // WHY: native text shows line breaks, so those between the outer tags would be blank lines around the text.
  return html
    .replace(/^(?:\s|<[^>]*>)+|(?:\s|<[^>]*>)+$/g, (edge) => edge.replace(/(<[^>]*>)|\s/g, "$1"))
    .split(/(<[^>]*>)/)
    .filter((part) => part !== "")
    .map((part) =>
      /^<[^>]*>$/.test(part) ? { type: "html", raw: part, text: part } : { type: "text", raw: part, text: part },
    );
}
