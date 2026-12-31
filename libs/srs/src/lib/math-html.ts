import katex from "katex";
import "katex/contrib/mhchem";
import { getMathTex } from "./math";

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
 * Draws the formula an element holds as its source, or leaves the source when it cannot be drawn.
 * Returns whether a cloze deletion is open after it.
 */
export function renderMathElement(element: HTMLElement, isInsideCloze: boolean): boolean {
  const tex = getMathTex(element.textContent, isInsideCloze, CLOZE_COLOR);
  const isDisplay = element.dataset.math === "display";
  const html = (tex.highlighted && renderTex(tex.highlighted, isDisplay)) ?? renderTex(tex.plain, isDisplay);
  if (html === null) return tex.isInsideCloze;
  element.innerHTML = html;
  if (tex.isWholeDeletion) element.dataset.cloze = "";
  for (const node of element.querySelectorAll<HTMLElement>(`[style*="${CLOZE_COLOR}"]`)) {
    node.setAttribute("style", node.getAttribute("style")!.replace(`color:${CLOZE_COLOR};`, ""));
    node.dataset.cloze = "";
  }
  return tex.isInsideCloze;
}
