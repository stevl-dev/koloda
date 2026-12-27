import { describe, expect, it, vi } from "vitest";
import { addCardFile, canHoldCardFile, shouldInsertFile } from "./card-files";

const ADDED = { id: "a".repeat(64) } as never;
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const OGG = new Uint8Array([0x4f, 0x67, 0x67, 0x53, 0, 0x02, 0, 0]);
const SVG = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>');

const file = (bytes: Uint8Array<ArrayBuffer>, name: string, type = "") => new File([bytes], name, { type });

describe("addCardFile", () => {
  it("sends every card file to the media path of a host that stores files by path", async () => {
    const addImage = vi.fn(async () => ADDED);
    const addMediaFile = vi.fn(async () => ADDED);
    const image = file(PNG, "a.png", "image/png");
    const audio = file(OGG, "a.ogg", "audio/ogg");
    const svg = file(SVG, "a.svg", "image/svg+xml");

    await addCardFile(image, addImage, addMediaFile);
    await addCardFile(audio, addImage, addMediaFile);
    await addCardFile(svg, addImage, addMediaFile);
    await expect(
      addCardFile(file(new TextEncoder().encode("text"), "a.txt"), addImage, addMediaFile),
    ).rejects.toMatchObject({ code: "validation.attachments.format" });

    expect(addMediaFile.mock.calls).toEqual([[image], [audio], [svg]]);
    expect(addImage).not.toHaveBeenCalled();
  });

  it("sends an image read whole to the image path of a host that stores images alone, and refuses other files", async () => {
    vi.stubGlobal("createImageBitmap", async () => ({ width: 3, height: 2, close() {} }));
    const addImage = vi.fn(async () => ADDED);

    await addCardFile(file(PNG, "a.png", "image/png"), addImage, null);
    await expect(addCardFile(file(new TextEncoder().encode("text"), "a.txt"), addImage, null)).rejects.toMatchObject({
      code: "validation.attachments.format",
    });

    expect(addImage.mock.calls).toEqual([[{ bytes: PNG, width: 3, height: 2 }]]);
  });

  it("refuses audio past its cap before it is sent", async () => {
    const addMediaFile = vi.fn(async () => ADDED);
    const audio = file(OGG, "long.ogg", "audio/ogg");
    Object.defineProperty(audio, "size", { value: 104_857_601 });

    await expect(addCardFile(audio, vi.fn(), addMediaFile)).rejects.toMatchObject({
      code: "validation.attachments.audio-too-large",
    });
    expect(addMediaFile).not.toHaveBeenCalled();
  });

  it("refuses audio and video on a host that stores images alone, whatever their size", async () => {
    const addImage = vi.fn(async () => ADDED);
    const long = file(OGG, "long.ogg");
    Object.defineProperty(long, "size", { value: 104_857_601 });

    for (const audio of [file(OGG, "a.ogg"), long]) {
      await expect(addCardFile(audio, addImage, null)).rejects.toMatchObject({
        code: "validation.attachments.media-desktop-only",
      });
    }
    expect(addImage).not.toHaveBeenCalled();
  });
});

describe("card file types", () => {
  it("takes images, audio, and video, typed or told by their bytes", async () => {
    expect(["image/png", "audio/mpeg", "video/mp4", "", "application/octet-stream"].map(canHoldCardFile)).toEqual([
      true,
      true,
      true,
      true,
      true,
    ]);
    expect(canHoldCardFile("application/pdf")).toBe(false);
    expect(await shouldInsertFile(file(OGG, "voice"))).toBe(true);
    expect(await shouldInsertFile(file(new TextEncoder().encode("notes"), "notes"))).toBe(false);
  });
});
