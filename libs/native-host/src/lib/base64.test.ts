import { describe, expect, it } from "vitest";
import { base64ToBytes, bytesToBase64 } from "./base64";

describe("base64 codec", () => {
  // WHY: the largest file a host sends, a conversation PDF (`CONVERSATION_PDF_MAX_BYTES` in `@koloda/srs`, whose root
  // loads Lingui macros that do not run here).
  it("round-trips a payload of the largest file with every byte value", () => {
    const bytes = new Uint8Array(20 * 1024 * 1024);
    for (let i = 0; i < bytes.length; i++) bytes[i] = (i * 7) % 256;

    const decoded = base64ToBytes(bytesToBase64(bytes));

    // WHY: toEqual walks 20 MiB element by element (seconds); Buffer.compare is a memcmp.
    expect(Buffer.compare(decoded, bytes)).toBe(0);
    // WHY: encoding 20 MiB takes about 7 s on a CI runner, past the default 5 s.
  }, 30_000);

  it("matches the standard alphabet with padding", () => {
    expect(bytesToBase64(new Uint8Array([0xfb, 0xff, 0x01]))).toBe("+/8B");
    expect(bytesToBase64(new Uint8Array([0x66, 0x6f]))).toBe("Zm8=");
  });
});
