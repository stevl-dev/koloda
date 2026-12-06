// Bytes cross a native host's JSON wire as base64 (`koloda-host` `AddAttachmentArgs`).

// WHY: a payload is up to a 20 MiB conversation PDF; spreading it into String.fromCharCode overflows the
// call stack, so encoding goes through bounded chunks.
const CHUNK_SIZE = 0x8000;

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += CHUNK_SIZE) {
    binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(offset, offset + CHUNK_SIZE)));
  }
  return btoa(binary);
}

export function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
