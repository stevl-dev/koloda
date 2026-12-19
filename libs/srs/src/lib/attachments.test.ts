import { describe, expect, it } from "vitest";
import { readRuleCases } from "../test/rule-cases";
import {
  addAttachmentSchema,
  addConversationAttachmentSchema,
  getCardMediaSizeError,
  sniffCardMediaMime,
  sniffConversationAttachmentMime,
  sniffImageMime,
} from "./attachments";
import type { CardMediaMime } from "./attachments";

/** A case's bytes: hex, a list of hex, or `{ hex, length, fill }` for a hex prefix filled out to a length. */
function caseBytes(input: unknown): Uint8Array<ArrayBuffer> {
  const fromHex = (hex: string) =>
    Uint8Array.from(hex.replace(/\s/g, "").match(/../g) ?? [], (pair) => parseInt(pair, 16));
  if (typeof input === "string") return fromHex(input);
  if (Array.isArray(input)) return fromHex(input.join(""));
  const { hex, length, fill } = input as { hex: string; length: number; fill: string };
  const bytes = new Uint8Array(length).fill(parseInt(fill, 16));
  bytes.set(fromHex(hex));
  return bytes;
}

type Schema = typeof addAttachmentSchema;

/** What a store's add schema answers for the bytes: the sniffed mime, or the first error code. */
function observeAdd(schema: Schema, sniff: (bytes: Uint8Array) => string | undefined, bytes: Uint8Array<ArrayBuffer>) {
  const result = schema.safeParse({ bytes });
  return result.success ? { accepted: true, stored: sniff(bytes) } : { code: result.error.issues[0]?.message };
}

// Twin: `test_database_image_cases` in `crates/koloda/tests/domain/attachments_tests.rs`, on the same file.
describe("database image", () => {
  it.each(readRuleCases("attachments.json", "database-image"))("$name", ({ input, expect: outcome }) => {
    expect(observeAdd(addAttachmentSchema, sniffImageMime, caseBytes(input))).toEqual(outcome);
  });
});

// Twin: `test_card_image_svg_cases` in `crates/koloda/tests/domain/attachments_tests.rs`, on the same file.
describe("card image svg", () => {
  it.each(readRuleCases("attachments.json", "card-image-svg"))("$name", ({ input, expect: outcome }) => {
    const text = Array.isArray(input) ? input.join("") : String(input);
    const mime = sniffCardMediaMime(new TextEncoder().encode(text));
    const observed =
      mime === "image/svg+xml" ? { accepted: true } : mime ? { mime } : { code: "validation.attachments.format" };
    expect(observed).toEqual(outcome);
  });
});

// Twin: `test_card_media_cases` in `crates/koloda/tests/domain/attachments_tests.rs`, on the same file.
describe.each(["card-media", "card-media-audio"])("%s", (rule) => {
  it.each(readRuleCases("attachments.json", rule))("$name", ({ input, expect: outcome }) => {
    const mime = sniffCardMediaMime(caseBytes(input));
    expect(mime ? { accepted: true, stored: mime } : { code: "validation.attachments.format" }).toEqual(outcome);
  });
});

// Twin: `test_card_media_size_cases` in `crates/koloda/tests/domain/attachments_tests.rs`, on the same file.
describe("card media size", () => {
  it.each(readRuleCases("attachments.json", "card-media-size"))("$name", ({ input, expect: outcome }) => {
    const { mime, size } = input as { mime: CardMediaMime; size: number };
    const code = getCardMediaSizeError(mime, size);
    expect(code ? { code } : { accepted: true }).toEqual(outcome);
  });
});

// Twin: `test_conversation_attachment_cases` in `crates/koloda/tests/domain/attachments_tests.rs`, on the same file.
describe("conversation attachment", () => {
  it.each(readRuleCases("attachments.json", "conversation-attachment"))("$name", ({ input, expect: outcome }) => {
    const bytes = caseBytes(input);
    expect(observeAdd(addConversationAttachmentSchema, sniffConversationAttachmentMime, bytes)).toEqual(outcome);
  });
});
