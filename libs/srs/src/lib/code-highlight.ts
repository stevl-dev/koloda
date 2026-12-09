import { renderNodesToHtml, renderTokens, tokenize } from "@tanstack/highlight";
import type { HighlightToken, HighlightTokenClass } from "@tanstack/highlight";

export type CodeToken = HighlightToken;
export type CodeTokenKind = HighlightTokenClass;

// WHY: `marked` gives a fence's whole info string, such as `ts title="a.ts"`; the language is its first word,
// as `marked`'s own renderer reads it. An unknown or missing language falls back to the library's `plaintext`.
function fenceLanguage(info: string | undefined): string {
  return info?.match(/^\S*/)?.[0] ?? "";
}

export function tokenizeCode(code: string, info: string | undefined): CodeToken[] {
  return tokenize(code, { lang: fenceLanguage(info) }).tokens;
}

export function highlightCodeToHtml(code: string, info: string | undefined): string {
  return renderNodesToHtml(renderTokens(tokenizeCode(code, info)));
}
