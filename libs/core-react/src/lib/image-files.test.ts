import { describe, expect, it, vi } from "vitest";
import { readImageFile } from "./image-files";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const decode = async () => ({ width: 3, height: 2, close() {} });
const failToDecode = async () => {
  throw new Error("InvalidStateError");
};

function imageFile(bytes: Uint8Array<ArrayBuffer>, size = bytes.byteLength) {
  const file = new File([bytes], "a.png", { type: "image/png" });
  Object.defineProperty(file, "size", { value: size });
  return file;
}

describe("readImageFile", () => {
  it("gives the bytes with the size the image decodes to, up to the size cap", async () => {
    vi.stubGlobal("createImageBitmap", decode);

    expect(await readImageFile(imageFile(PNG, 5_242_880))).toEqual({ bytes: PNG, width: 3, height: 2 });
  });

  it("refuses a file over the size cap without reading it", async () => {
    vi.stubGlobal("createImageBitmap", decode);
    const file = imageFile(PNG, 5_242_881);
    const read = vi.spyOn(file, "arrayBuffer");

    await expect(readImageFile(file)).rejects.toMatchObject({ code: "validation.attachments.too-large" });
    expect(read).not.toHaveBeenCalled();
  });

  it.each([
    ["whose bytes are not an image, whatever its type says", new TextEncoder().encode("text"), decode],
    ["that starts like an image but does not decode", PNG, failToDecode],
  ])("refuses a file %s", async (_label, bytes, createImageBitmap) => {
    vi.stubGlobal("createImageBitmap", createImageBitmap);

    await expect(readImageFile(imageFile(bytes))).rejects.toMatchObject({ code: "validation.attachments.format" });
  });
});
