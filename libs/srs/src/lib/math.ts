import { Tokenizer } from "marked";
import type { MarkedExtension, Tokens } from "marked";
import { CLOZE_MARK_CLOSE, CLOZE_MARK_OPEN, CLOZE_MARK_SPLIT } from "./cloze";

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

// The masked text marked looks for a closing mark in, from where `src` starts, with the formulas masked too.
function maskFormulas(src: string, maskedSrc: string): string {
  // WHY: marked asks at every token, and looks no further unless a mark is next.
  if (!/^[*_~]/.test(src)) return maskedSrc;
  const rest = maskedSrc.slice(-src.length);
  let masked = "";
  let end = 0;
  for (const { 0: raw, index } of src.matchAll(MASKED)) {
    if (raw.length === 2) continue;
    masked += `${rest.slice(end, index)}[${"a".repeat(raw.length - 2)}]`;
    end = index + raw.length;
  }
  return masked + rest.slice(end);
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
  // WHY: marked pairs these marks before it reads a formula, so the `*`, `_`, and `~` of a formula would pair with those
  // around it. Its `emStrongMask` hook is too late: the text it gets has lost the backslash of every `\(` and `\[`.
  tokenizer: {
    emStrong(src, maskedSrc, prevChar) {
      return Tokenizer.prototype.emStrong.call(this, src, maskFormulas(src, maskedSrc), prevChar);
    },
    del(src, maskedSrc, prevChar) {
      return Tokenizer.prototype.del.call(this, src, maskFormulas(src, maskedSrc), prevChar);
    },
  },
};

export type MathTex = {
  /** The TeX with the cloze marks taken out. */
  plain: string;
  /** The TeX with its deletions colored, or null when no part, or all of it, is a deletion. */
  highlighted: string | null;
  isWholeDeletion: boolean;
  /** Whether a deletion is still open after the formula. */
  isInsideCloze: boolean;
};

/**
 * The TeX of a formula's source, delimiters included, which may carry `getClozeMarkdown`'s marks; `isInsideCloze` says
 * whether a deletion is open before it. The highlighted TeX may not be valid where the plain one is: a deletion can cut
 * through a group or a table cell.
 */
export function getMathTex(source: string, isInsideCloze: boolean, clozeColor: string): MathTex {
  let isInside = isInsideCloze;
  // Both delimiters of every kind are two characters long, and neither ever holds a mark.
  const parts = source
    .trim()
    .slice(2, -2)
    .split(CLOZE_MARK_SPLIT)
    .flatMap((text) => {
      if (text !== CLOZE_MARK_OPEN && text !== CLOZE_MARK_CLOSE) return [{ text, isDeletion: isInside }];
      isInside = text === CLOZE_MARK_OPEN;
      return [];
    });
  const hasDeletion = parts.some(({ text, isDeletion }) => isDeletion && text.trim());
  const isWholeDeletion = hasDeletion && parts.every(({ text, isDeletion }) => isDeletion || !text.trim());
  const highlighted = parts.reduce((tex, { text, isDeletion }) => {
    if (!isDeletion || !text.trim()) return tex + text;
    const colored = String.raw`\textcolor{${clozeColor}}{${text}}`;
    // WHY: a color group keeps the spacing of an operator, but only a braced one can be an exponent or an index.
    return tex + (/[_^]\s*$/.test(tex) ? `{${colored}}` : colored);
  }, "");
  return {
    plain: parts.map(({ text }) => text).join(""),
    highlighted: hasDeletion && !isWholeDeletion ? highlighted : null,
    isWholeDeletion,
    isInsideCloze: isInside,
  };
}
