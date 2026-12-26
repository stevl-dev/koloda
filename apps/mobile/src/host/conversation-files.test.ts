import { ATTACHMENT_MAX_BYTES } from "@koloda/srs";
import * as DocumentPicker from "expo-document-picker";
import { Image } from "expo-image";
import { pickConversationFiles, toAttachableFile } from "./conversation-files";

// WHY: the native file system, image decoder, and picker are missing under Jest; these keep each file's bytes in a
// map by URI, as the picker's cache copies would.
jest.mock("expo-file-system", () => {
  const disk = new Map<string, Uint8Array>();
  class File {
    readonly uri: string;
    constructor(fileUri: string) {
      this.uri = fileUri;
    }
    get size() {
      return disk.get(this.uri)?.length ?? null;
    }
    bytes() {
      return Promise.resolve(disk.get(this.uri) ?? new Uint8Array());
    }
    open() {
      const bytes = disk.get(this.uri) ?? new Uint8Array();
      return { readBytesSync: (length: number) => bytes.slice(0, length), close: () => {} };
    }
  }
  return { File, FileMode: { ReadOnly: "r" }, disk };
});
jest.mock("expo-image", () => ({ Image: { loadAsync: jest.fn() } }));
jest.mock("expo-document-picker", () => ({ getDocumentAsync: jest.fn() }));

const { disk } = jest.requireMock<{ disk: Map<string, Uint8Array> }>("expo-file-system");

// WHY: React Native's types have no `TextEncoder`; these files hold ASCII only.
function ascii(text: string): Uint8Array {
  return Uint8Array.from(text, (char) => char.charCodeAt(0));
}

const AVIF = new Uint8Array([
  0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66, 0, 0, 0, 0, 0x6d, 0x69, 0x66, 0x31, 0x6d, 0x69, 0x61,
  0x66,
]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

function picked(name: string, bytes: Uint8Array, mimeType?: string, size?: number): DocumentPicker.DocumentPickerAsset {
  const uri = `file:///cache/${name}`;
  disk.set(uri, bytes);
  return { uri, name, lastModified: 0, ...(mimeType ? { mimeType } : {}), ...(size ? { size } : {}) };
}

describe("pickConversationFiles", () => {
  it("offers every file, several at once, and attaches none of a canceled pick", async () => {
    jest.mocked(DocumentPicker.getDocumentAsync).mockResolvedValue({ canceled: true, assets: null });

    expect(await pickConversationFiles()).toEqual([]);
    expect(DocumentPicker.getDocumentAsync).toHaveBeenCalledWith(
      expect.objectContaining({ type: "*/*", multiple: true }),
    );
  });
});

describe("toAttachableFile", () => {
  it("types a file by its type, then its name, then its first bytes for an image only", async () => {
    expect(await toAttachableFile(picked("a.pdf", new Uint8Array(), "application/pdf")).getKind()).toBe("pdf");
    expect(await toAttachableFile(picked("notes.md", new Uint8Array(), "application/octet-stream")).getKind()).toBe(
      "text",
    );
    expect(await toAttachableFile(picked("scan", PNG)).getKind()).toBe("image");
    const untyped = toAttachableFile(picked("scan", ascii("hello")));
    expect(await untyped.getKind()).toBeNull();
    expect(untyped.isUntyped).toBe(true);
    expect(toAttachableFile(picked("a.docx", new Uint8Array(), "application/msword")).isUntyped).toBe(false);
  });

  it("reads an image with its size in pixels, decoded natively", async () => {
    const release = jest.fn();
    jest.mocked(Image.loadAsync).mockResolvedValue({ width: 100, height: 50, scale: 2, release } as never);

    const data = await toAttachableFile(picked("a.png", PNG, "image/png")).read("image");

    expect(data).toEqual({ bytes: PNG, width: 200, height: 100 });
    expect(release).toHaveBeenCalled();
  });

  it("refuses an image over the cap before reading it, and one that does not decode", async () => {
    const tooLarge = toAttachableFile(picked("big.png", PNG, "image/png", ATTACHMENT_MAX_BYTES + 1));
    jest.mocked(Image.loadAsync).mockRejectedValue(new Error("cannot decode"));

    await expect(tooLarge.read("image")).rejects.toMatchObject({ code: "validation.attachments.too-large" });
    await expect(toAttachableFile(picked("a.png", PNG, "image/png")).read("image")).rejects.toMatchObject({
      code: "validation.attachments.format",
    });
  });

  it("refuses an AVIF image, which a card takes", async () => {
    await expect(toAttachableFile(picked("a.avif", AVIF, "image/avif")).read("image")).rejects.toMatchObject({
      code: "validation.conversation-attachments.format",
    });
  });

  it("names the format of an AVIF image that is also over the cap, so the user does not shrink it in vain", async () => {
    const file = toAttachableFile(picked("big.avif", AVIF, "image/avif", ATTACHMENT_MAX_BYTES + 1));

    await expect(file.read("image")).rejects.toMatchObject({ code: "validation.conversation-attachments.format" });
  });

  it("refuses a PDF whose bytes are not a PDF, and reads a text file as its bytes", async () => {
    const text = ascii("words");

    await expect(
      toAttachableFile(picked("a.pdf", ascii("plain"), "application/pdf")).read("pdf"),
    ).rejects.toMatchObject({ code: "validation.conversation-attachments.format" });
    expect(await toAttachableFile(picked("a.txt", text, "text/plain")).read("text")).toEqual({ bytes: text });
  });
});
