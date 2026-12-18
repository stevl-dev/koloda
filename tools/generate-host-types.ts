/**
 * Writes the TS types of the native hosts' data commands, generated from Rust by `crates/koloda-host/examples/export_ts.rs`,
 * into `libs/native-host/src/generated/`. With `--check` it writes nothing and fails when the committed files differ.
 *
 * Usage: bun run gen:host-types | bun run check:host-types
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));

const HOST_TYPES_DIR = join(root, "libs/native-host/src/generated");

function exportTypes(dir: string) {
  const args = ["run", "--quiet", "-p", "koloda-host", "--features", "ts", "--example", "export_ts", "--", dir];
  // WHY: the target directory every Nx Rust target uses, and the only one CI caches; `target/` would rebuild from
  // scratch.
  const env = { ...process.env, CARGO_TARGET_DIR: process.env.CARGO_TARGET_DIR ?? join(root, "dist/target/koloda") };
  const result = spawnSync("cargo", args, { cwd: root, stdio: "inherit", env });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

function listFiles(dir: string): string[] {
  return readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter((path) => statSync(join(dir, path)).isFile())
    .sort();
}

if (!process.argv.includes("--check")) {
  // WHY: a type Rust no longer exports must not linger as a stale file.
  rmSync(HOST_TYPES_DIR, { recursive: true, force: true });
  exportTypes(HOST_TYPES_DIR);
  process.exit(0);
}

const fresh = mkdtempSync(join(tmpdir(), "koloda-host-types-"));
try {
  exportTypes(fresh);
  const committed = listFiles(HOST_TYPES_DIR);
  const generated = listFiles(fresh);
  const stale = [...new Set([...committed, ...generated])].filter(
    (path) =>
      !committed.includes(path) ||
      !generated.includes(path) ||
      readFileSync(join(HOST_TYPES_DIR, path), "utf8") !== readFileSync(join(fresh, path), "utf8"),
  );
  if (stale.length > 0) {
    console.error(`The generated host types are out of date: ${stale.join(", ")}`);
    console.error("Regenerate them with: bun run gen:host-types");
    process.exit(1);
  }
} finally {
  rmSync(fresh, { recursive: true, force: true });
}
