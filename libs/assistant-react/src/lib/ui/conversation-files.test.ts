import { describe, expect, it } from "vitest";
import { getConversationFileKind, readConversationFile } from "./conversation-files";

const AVIF = [
  0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66, 0, 0, 0, 0, 0x6d, 0x69, 0x66, 0x31, 0x6d, 0x69, 0x61,
  0x66,
];
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

describe("getConversationFileKind", () => {
  it.each([
    { name: "a typed image", file: new File([""], "a.png", { type: "image/png" }), expected: "image" },
    { name: "a PDF by type", file: new File([""], "a", { type: "application/pdf" }), expected: "pdf" },
    { name: "a PDF by name", file: new File([""], "Chapter.PDF", { type: "" }), expected: "pdf" },
    { name: "text by type", file: new File([""], "a", { type: "text/csv" }), expected: "text" },
    { name: "markdown typed as nothing", file: new File([""], "notes.md", { type: "" }), expected: "text" },
    { name: "an untyped image", file: new File([new Uint8Array(PNG)], "scan", { type: "" }), expected: "image" },
    { name: "an untyped file of no kind", file: new File(["hello"], "scan", { type: "" }), expected: null },
    { name: "a typed file of no kind", file: new File([""], "a.docx", { type: "application/msword" }), expected: null },
  ])("$name is $expected", async ({ file, expected }) => {
    expect(await getConversationFileKind(file)).toBe(expected);
  });
});

describe("readConversationFile", () => {
  it("reads a text file as its bytes", async () => {
    const { bytes } = await readConversationFile(new File(["слово"], "a.txt", { type: "text/plain" }), "text");
    expect(new TextDecoder().decode(bytes)).toBe("слово");
  });

  it.each([
    {
      name: "an AVIF image",
      file: new File([new Uint8Array(AVIF)], "a.avif", { type: "image/avif" }),
      kind: "image" as const,
      code: "validation.conversation-attachments.format",
    },
    {
      name: "a PDF whose bytes are text",
      file: new File(["plain"], "a.pdf", { type: "application/pdf" }),
      kind: "pdf" as const,
      code: "validation.conversation-attachments.format",
    },
    {
      name: "a text file whose bytes are binary",
      file: new File([new Uint8Array([0x61, 0, 0x62])], "a.txt", { type: "text/plain" }),
      kind: "text" as const,
      code: "validation.conversation-attachments.format",
    },
    {
      name: "a text file past its cap",
      file: new File([new Uint8Array(1_048_577).fill(0x61)], "a.txt", { type: "text/plain" }),
      kind: "text" as const,
      code: "validation.conversation-attachments.text-too-large",
    },
  ])("refuses $name", async ({ file, kind, code }) => {
    await expect(readConversationFile(file, kind)).rejects.toMatchObject({ code });
  });
});
