// Cloze deletions in a field's text, in Anki's syntax: `{{c1::text}}`, `{{c1::text::hint}}`, `{{c1,2::text}}`, and one
// inside another. `getClozeNumbers` mirrors koloda `domain/cloze.rs`; `crates/koloda/tests/cases/cloze.json` holds the
// cases both sides answer.

// INVARIANT: twin of `MAX_CLOZE_NUMBER` in `crates/koloda/src/domain/cloze.rs`.
const MAX_CLOZE_NUMBER = 500;
const CLOZE_TOKEN = /\{\{c(\d+(?:,\d+)*)::|\}\}/g;

// WHY: a deletion is marked inside the markdown source, and the renderer takes the marks out again. Markdown reads a
// Private Use character as a letter, so the emphasis in `**{{c1::geh}}**e` works as in `**geh**e`; beside punctuation
// it would not. U+E000 to U+E00F are the digits of an attachment's mark (`markdown-text.ts`).
export const CLOZE_MARK_OPEN = "\uE010";
export const CLOZE_MARK_CLOSE = "\uE011";
export const CLOZE_MARK_SPLIT = /([\uE010\uE011])/;
// The list, heading, or quote markers a line starts with; a mark before one would turn the line into plain text.
const BLOCK_MARKERS = String.raw`\s*(?:(?:[-*+]|\d+[.)]|#{1,6}|>)\s+)*`;
const BLOCK_PREFIX = new RegExp(`^${BLOCK_MARKERS}`);
/** The marks between two lines of one deletion, around the line break and the markers of the second line. */
export const CLOZE_MARK_LINE_BREAK = new RegExp(`\uE011(\n${BLOCK_MARKERS})\uE010`, "g");

type Deletion = { numbers: number[]; opening: string; children: ClozeNode[]; hint: string | null };
type ClozeNode = string | Deletion;

export type ClozeSegment = { text: string; isDeletion: boolean };
export type ClozeSide = "front" | "back";

// WHY: an opening that never closes, and a closing with nothing open, stay as written.
function parseCloze(source: string): ClozeNode[] {
  const root: ClozeNode[] = [];
  const open: Deletion[] = [];
  const target = () => open.at(-1)?.children ?? root;
  let end = 0;
  for (const match of source.matchAll(CLOZE_TOKEN)) {
    const [token, list] = match;
    if (list === undefined && open.length === 0) continue;
    if (match.index > end) target().push(source.slice(end, match.index));
    end = match.index + token.length;
    if (list === undefined) {
      const deletion = open.pop()!;
      if (deletion.numbers.length > 0) splitHint(deletion);
      target().push(deletion);
    } else {
      const numbers = list
        .split(",")
        .map(Number)
        .filter((number) => number >= 1 && number <= MAX_CLOZE_NUMBER);
      open.push({ numbers, opening: token, children: [], hint: null });
    }
  }
  if (end < source.length) target().push(source.slice(end));
  while (open.length > 0) {
    const { opening, children } = open.pop()!;
    target().push(opening, ...children);
  }
  return root;
}

function splitHint(deletion: Deletion) {
  const index = deletion.children.findIndex((child) => typeof child === "string" && child.includes("::"));
  if (index < 0) return;
  const text = deletion.children[index] as string;
  const at = text.indexOf("::");
  deletion.children[index] = text.slice(0, at);
  deletion.hint = text.slice(at + 2);
}

/** The numbers of the text's deletions, each once, ascending: one card each. */
export function getClozeNumbers(source: string): number[] {
  const numbers = new Set<number>();
  const visit = (nodes: ClozeNode[]) => {
    for (const node of nodes) {
      if (typeof node === "string") continue;
      node.numbers.forEach((number) => numbers.add(number));
      visit(node.children);
    }
  };
  visit(parseCloze(source));
  return [...numbers].sort((a, b) => a - b);
}

/**
 * The text as the card of `number` shows it: on the front its deletions give way to their hint, on the back they show
 * their text. Every other deletion shows its text, so a number the text lost hides nothing.
 */
export function getClozeSegments(source: string, number: number, side: ClozeSide): ClozeSegment[] {
  const segments: ClozeSegment[] = [];
  const add = (text: string, isDeletion: boolean) => {
    if (text === "") return;
    const last = segments.at(-1);
    if (last && last.isDeletion === isDeletion) last.text += text;
    else segments.push({ text, isDeletion });
  };
  const visit = (nodes: ClozeNode[], isDeletion: boolean) => {
    for (const node of nodes) {
      if (typeof node === "string") add(node, isDeletion);
      // WHY: a deletion with no number in range is on no card, so it shows as written (ENTRIES.md §Cloze Deletions).
      else if (node.numbers.length === 0) visit([node.opening, ...node.children, "}}"], isDeletion);
      else if (!node.numbers.includes(number)) visit(node.children, isDeletion);
      else if (side === "front") add(`[${node.hint ?? "..."}]`, true);
      else visit(node.children, true);
    }
  };
  visit(parseCloze(source), false);
  return segments;
}

/** `getClozeSegments` as one markdown string, each line of a deletion between the marks. */
export function getClozeMarkdown(source: string, number: number, side: ClozeSide): string {
  let markdown = "";
  for (const { text, isDeletion } of getClozeSegments(source, number, side)) {
    if (!isDeletion) {
      markdown += text;
      continue;
    }
    const marked = text.split("\n").map((line, index) => {
      const isLineStart = index > 0 || markdown === "" || markdown.endsWith("\n");
      const prefix = isLineStart ? BLOCK_PREFIX.exec(line)![0] : "";
      const rest = line.slice(prefix.length);
      return rest === "" ? line : `${prefix}${CLOZE_MARK_OPEN}${rest}${CLOZE_MARK_CLOSE}`;
    });
    markdown += marked.join("\n");
  }
  return markdown;
}
