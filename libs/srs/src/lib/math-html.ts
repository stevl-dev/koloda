import katex from "katex";
import "katex/contrib/mhchem";
import { CLOZE_MARK_CLOSE, CLOZE_MARK_OPEN, CLOZE_MARK_SPLIT } from "./cloze";

// Never a real color: it finds the elements KaTeX made of a deletion, and is taken out of them again.
const CLOZE_COLOR = "clozedeletion";
const MAX_SIZE_EM = 50;

function renderTex(tex: string, isDisplay: boolean): string | null {
  try {
    // INVARIANT: `trust` stays off, since this HTML is not sanitized: it lets TeX add links, images, and attributes.
    return katex.renderToString(tex, {
      displayMode: isDisplay,
      trust: false,
      strict: "ignore",
      maxSize: MAX_SIZE_EM,
    });
  } catch {
    // WHY: any formula KaTeX cannot draw shows as its source, and the rest of the text still renders.
    return null;
  }
}

/**
 * Draws the formula an element holds as its source, delimiters included, or leaves the source when it cannot be drawn.
 * The source may carry `getClozeMarkdown`'s marks; `isInsideCloze` says whether a deletion is open before it.
 */
export function renderMathElement(element: HTMLElement, isInsideCloze: boolean) {
  let isInside = isInsideCloze;
  const parts = element.textContent.split(CLOZE_MARK_SPLIT).flatMap((text) => {
    if (text !== CLOZE_MARK_OPEN && text !== CLOZE_MARK_CLOSE) return [{ text, isDeletion: isInside }];
    isInside = text === CLOZE_MARK_OPEN;
    return [];
  });
  // Both delimiters of every kind are two characters long, and neither ever holds a mark.
  parts[0]!.text = parts[0]!.text.slice(2);
  parts.at(-1)!.text = parts.at(-1)!.text.slice(0, -2);
  const isDisplay = element.dataset.math === "display";
  const toTex = (wrap: (text: string) => string) =>
    parts.map(({ text, isDeletion }) => (isDeletion && text.trim() ? wrap(text) : text)).join("");
  const plain = toTex((text) => text);
  const hasDeletion = parts.some(({ text, isDeletion }) => isDeletion && text.trim());
  const isWhole = hasDeletion && parts.every(({ text, isDeletion }) => isDeletion || !text.trim());

  let html: string | null = null;
  if (hasDeletion && !isWhole) {
    // WHY: a color group keeps the spacing of an operator but cannot be a bare exponent; a braced one can.
    // One that cuts through a group or a table cell is not TeX, and the formula then shows with no highlight.
    const color = String.raw`\textcolor{${CLOZE_COLOR}}`;
    html =
      renderTex(
        toTex((text) => `${color}{${text}}`),
        isDisplay,
      ) ??
      renderTex(
        toTex((text) => `{${color}{${text}}}`),
        isDisplay,
      );
  }
  html ??= renderTex(plain, isDisplay);
  if (html === null) return;
  element.innerHTML = html;
  if (isWhole) element.dataset.cloze = "";
  for (const node of element.querySelectorAll<HTMLElement>(`[style*="${CLOZE_COLOR}"]`)) {
    node.setAttribute("style", node.getAttribute("style")!.replace(`color:${CLOZE_COLOR};`, ""));
    node.dataset.cloze = "";
  }
}
