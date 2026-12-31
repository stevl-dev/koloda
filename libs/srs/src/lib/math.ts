import type { MarkedExtension, Tokens } from "marked";

// INVARIANT: no KaTeX here, since the phone cannot draw its HTML. Every markdown reader takes its math from these rules; each host draws it in its own way.

export type MathToken = Tokens.Generic & {
  type: "math";
  /** The TeX, without its delimiters. */
  text: string;
  isDisplay: boolean;
};

// A backslash takes the next character with it, so the line break in `\\)` does not close the formula.
// A second opening delimiter rejects the match, so an unclosed `\(` does not reach into the next formula.
const PAREN = String.raw`\\\(((?:[^\\]|\\[^()])+?)\\\)`;
const BRACKET = String.raw`\\\[((?:[^\\]|\\[^[\]])+?)\\\]`;
const DOLLARS = String.raw`\$\$(?!\$)((?:[^\\$]|\\[\s\S]|\$(?!\$))+?)\$\$(?!\$)`;

const INLINE = new RegExp(`^(?:${PAREN}|${BRACKET}|${DOLLARS})`);
const INLINE_START = /\\[([]|\$\$/;
const BLOCK = new RegExp(`^ {0,3}(?:${BRACKET}|${DOLLARS})[ \\t]*(?:\\n+|$)`);
const BLOCK_START = /\n {0,3}(?:\\\[|\$\$)/;
// A backslash pair is skipped, so an escaped backslash before a parenthesis opens nothing.
const MASKED = new RegExp(String.raw`${PAREN}|${BRACKET}|${DOLLARS}|\\[\s\S]`, "g");

function mathToken(raw: string, text: string, isDisplay: boolean): MathToken | undefined {
  return text.trim() ? { type: "math", raw, text, isDisplay } : undefined;
}

/** `\(…\)` inline, `\[…\]` and `$$…$$` on a line of their own, as `MathToken`s. */
export const mathMarkdown: MarkedExtension = {
  extensions: [
    {
      name: "math",
      level: "inline",
      start: (src) => INLINE_START.exec(src)?.index,
      tokenizer(src) {
        const match = INLINE.exec(src);
        if (!match) return undefined;
        const [raw, inline, bracket, dollars] = match;
        return mathToken(raw, inline ?? bracket ?? dollars ?? "", inline === undefined);
      },
    },
    {
      // WHY: a line of a formula can look like a list item, a heading, or a paragraph's end, so a formula that starts
      // a line is read before the blocks are.
      name: "mathBlock",
      level: "block",
      start: (src) => BLOCK_START.exec(src)?.index,
      tokenizer(src) {
        const match = BLOCK.exec(src);
        return match ? mathToken(match[0], match[1] ?? match[2] ?? "", true) : undefined;
      },
    },
  ],
  hooks: {
    // WHY: marked pairs emphasis before it reads a formula, so the `*` and `_` of a formula would pair with those
    // around it.
    emStrongMask: (src) =>
      src.replace(MASKED, (match) => (match.length === 2 ? match : `[${"a".repeat(match.length - 2)}]`)),
  },
};
