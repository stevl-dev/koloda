import { Tokenizer } from "marked";
import type { MarkedExtension, Tokens } from "marked";
import { CLOZE_MARK_CLOSE, CLOZE_MARK_LINE_BREAK, CLOZE_MARK_OPEN, CLOZE_MARK_SPLIT } from "./cloze";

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
// A deletion around the whole formula puts its marks outside the delimiters.
const BLOCK = new RegExp(`^ {0,3}\uE010?(?:${BRACKET}|${DOLLARS})\uE011?[ \\t]*(?:\\n+|$)`);
const BLOCK_START = /\n {0,3}\uE010?(?:\\\[|\$\$)/;
// A backslash pair is skipped, so an escaped backslash before a parenthesis opens nothing.
const MASKED = new RegExp(String.raw`${PAREN}|${BRACKET}|${DOLLARS}|\\[\s\S]`, "g");

function mathToken(raw: string, text: string, isDisplay: boolean): MathToken | undefined {
  return text.trim() ? { type: "math", raw, text, isDisplay } : undefined;
}

const maskText = (raw: string) => `[${"a".repeat(raw.length - 2)}]`;

// The masked text marked looks for a closing mark in, from where `src` starts, with the formulas masked too.
function maskFormulas({ rules, lexer }: Tokenizer, src: string, maskedSrc: string): string {
  // WHY: marked asks at every token, and looks no further unless a mark is next.
  if (!/^[*_~]/.test(src)) return maskedSrc;
  // WHY: `maskedSrc` is no use here, since it takes the `<` of one formula and the `>` of the next for a tag. So the
  // formulas go first, and then what marked masks: reference links, escapes, links, code, and tags.
  return src
    .replace(MASKED, (raw) => (raw.length === 2 ? raw : maskText(raw)))
    .replace(rules.inline.reflinkSearch, (raw) =>
      raw.slice(raw.lastIndexOf("[") + 1, -1) in lexer.tokens.links ? maskText(raw) : raw,
    )
    .replace(rules.inline.anyPunctuation, "++")
    .replace(rules.inline.blockSkip, maskText);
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
      return Tokenizer.prototype.emStrong.call(this, src, maskFormulas(this, src, maskedSrc), prevChar);
    },
    del(src, maskedSrc, prevChar) {
      return Tokenizer.prototype.del.call(this, src, maskFormulas(this, src, maskedSrc), prevChar);
    },
  },
};

export type MathTex = {
  /** The TeX with the cloze marks taken out. */
  plain: string;
  /** The TeX with its deletions colored where a color changes nothing else; null when no part, or all of it, is one. */
  highlighted: string | null;
  isWholeDeletion: boolean;
  /** Whether a deletion is still open after the formula. */
  isInsideCloze: boolean;
};

const GROUP = String.raw`\{(?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*\}`;
// What TeX raises or lowers without braces: a symbol, or a command with its groups. A hidden deletion's `[…]` goes whole.
const SCRIPT = new RegExp(String.raw`^\s*(?:\[[\s\S]*\]$|\\[a-zA-Z]+(?:\s*${GROUP})*|\\[\s\S]|${GROUP}|[^\\{}\s])`);

// Where each group that the TeX leaves open starts, or null when it closes one it did not open.
function getOpenGroups(tex: string): number[] | null {
  const open: number[] = [];
  for (const { 0: token, index } of tex.matchAll(/\\[\s\S]|[{}]/g)) {
    if (token === "{") open.push(index);
    if (token === "}" && open.pop() === undefined) return null;
  }
  return open;
}

// WHY: `\ce` reads a number, a charge, or a bond by what it touches, and starts anew at a color.
function canSplitChemistry(before: string, after: string): boolean {
  // In an arrow's label, a text, or an index.
  const isInGroup = /(?:(?:>[CMT]?|\])\[[^\]]*|\{[^}]*)$/.test(before);
  // The `n` of `n H2O` and the numbers of `^14_6 C` belong to the element after them.
  const isInPrefix = /(?:(?:^|[^A-Za-z])[a-z]|(?:^|\s)[_^]\S*)\s*$/.test(before) && /^\s*[A-Z]/.test(after);
  if (isInGroup || isInPrefix) return false;
  if (/(?:^|\s)$/.test(before) || /^(?:$|[\s}])/.test(after)) return true;
  const isBetweenElements = /^(?:[\dA-Za-z()[\]][A-Z()\]]|[\dA-Za-z()[]\[)/.test(before.slice(-1) + after);
  return isBetweenElements && !/[_^]\S*$/.test(before);
}

// A deletion in color, or as it is where a color would change the formula.
function colorDeletion(text: string, before: string, after: string, clozeColor: string): string {
  const openCount = getOpenGroups(text)?.length;
  // The groups it leaves open must close right after it, where the group of the color can trade places with them.
  if (openCount === undefined || !after.startsWith("}".repeat(openCount))) return text;
  // A color joins the rows of a table that is not all inside it.
  if (/\\\\(?![\s\S]*\\end\{)/.test(text)) return text;

  const chemistryStart = getOpenGroups(before)?.find((index) => /\\(?:ce|pu)\s*$/.test(before.slice(0, index)));
  if (chemistryStart !== undefined) {
    const core = text.trim();
    const count = (bracket: string) => core.split(bracket).length;
    const isBracketCut = count("(") !== count(")") || count("[") !== count("]");
    if (isBracketCut || /\\pu\s*$/.test(before.slice(0, chemistryStart))) return text;
    const [lead, trail] = text.split(core);
    const start = before.slice(chemistryStart + 1) + lead;
    const rest = trail + after;
    const isBracedNumber = /[_^]\{\s*$/.test(start) && !/[A-Za-z]/.test(core) && /^\s*\}/.test(rest);
    const canColor = isBracedNumber || (canSplitChemistry(start, core) && canSplitChemistry(start + core, rest));
    // WHY: `\ce` reads what `\color` holds as chemistry, and what `\textcolor` holds as plain math.
    return canColor ? String.raw`${lead}\color{${clozeColor}}{${core}}${trail}` : text;
  }

  const colored = (part: string) => (part.trim() ? String.raw`\textcolor{${clozeColor}}{${part}}` : part);
  if (!/[_^]\s*$/.test(before)) return colored(text);
  const script = SCRIPT.exec(text)?.[0];
  // WHY: a color group keeps the spacing of an operator, but only a braced one can be an exponent or an index. The braces
  // hold no more than TeX raises without them, so every card of an entry shows the same formula.
  return script ? `{${colored(script)}}${colored(text.slice(script.length))}` : text;
}

/**
 * The TeX of a formula's source, delimiters included, which may carry `getClozeMarkdown`'s marks; `isInsideCloze` says
 * whether a deletion is open before it. The highlighted TeX may not be valid where the plain one is: a deletion can span
 * cells of a table, for one.
 */
export function getMathTex(source: string, isInsideCloze: boolean, clozeColor: string): MathTex {
  let isInside = isInsideCloze;
  // Both delimiters of every kind are two characters long, and neither ever holds a mark.
  const parts = source
    .trim()
    .replace(CLOZE_MARK_LINE_BREAK, "$1")
    .replace(/^(\uE010?)[\s\S]{2}/, "$1")
    .replace(/[\s\S]{2}(\uE011?)$/, "$1")
    .split(CLOZE_MARK_SPLIT)
    .flatMap((text) => {
      if (text !== CLOZE_MARK_OPEN && text !== CLOZE_MARK_CLOSE) return [{ text, isDeletion: isInside }];
      isInside = text === CLOZE_MARK_OPEN;
      return [];
    });
  const join = (texts: typeof parts) => texts.map(({ text }) => text).join("");
  const hasDeletion = parts.some(({ text, isDeletion }) => isDeletion && text.trim());
  const isWholeDeletion = hasDeletion && parts.every(({ text, isDeletion }) => isDeletion || !text.trim());
  const highlighted = parts.map(({ text, isDeletion }, i) =>
    isDeletion && text.trim()
      ? colorDeletion(text, join(parts.slice(0, i)), join(parts.slice(i + 1)), clozeColor)
      : text,
  );
  return {
    plain: join(parts),
    highlighted: hasDeletion && !isWholeDeletion ? highlighted.join("") : null,
    isWholeDeletion,
    isInsideCloze: isInside,
  };
}
