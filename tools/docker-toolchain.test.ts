import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function firstMatch(path: string, pattern: RegExp): string | undefined {
  return readFileSync(join(root, path), "utf8").match(pattern)?.[1];
}

it("builds the sync server's image with the pinned toolchain", () => {
  const channel = firstMatch("rust-toolchain.toml", /^channel = "([^"]+)"$/m);
  expect(channel).toBeDefined();
  expect(firstMatch("crates/koloda-server/Dockerfile", /^FROM rust:([\d.]+)-/m)).toBe(channel);
});
