/**
 * Push gate step: the phone's committed TS bindings (`apps/mobile/native/src/generated`) match what
 * `nx run @koloda/mobile-native:bindings` would write from the façade as it is now.
 * A façade change without regenerated bindings type-checks against the old ones and fails only on a device.
 *
 * Usage: bun run check:mobile-bindings
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const COMMITTED_DIR = join(root, "apps/mobile/native/src/generated");
const targetDir = process.env.CARGO_TARGET_DIR ?? join(root, "dist/target/koloda");
const library = join(targetDir, "debug", `libkoloda_mobile.${process.platform === "darwin" ? "dylib" : "so"}`);

function run(command: string, args: string[], env: NodeJS.ProcessEnv) {
  const result = spawnSync(command, args, { cwd: root, stdio: "inherit", env });
  if (result.status !== 0) throw new Error(`${command} ${args.join(" ")} failed with status ${result.status}`);
}

function readDir(dir: string): Map<string, string> {
  return new Map(readdirSync(dir).map((name) => [name, readFileSync(join(dir, name), "utf8")]));
}

// WHY: inside the repository: `ubrn` formats its output with the first `node_modules/.bin/prettier` above it, as it
// does for the committed bindings.
mkdirSync(join(root, "tmp"), { recursive: true });
const scratch = mkdtempSync(join(root, "tmp", "mobile-bindings-"));
let stale: string[] = [];
try {
  run("cargo", ["build", "--quiet", "-p", "koloda-mobile"], { ...process.env, CARGO_TARGET_DIR: targetDir });
  // WHY: `bunx ubrn` builds its own CLI with `cargo run` in its package; a caller's `CARGO_TARGET_DIR` would put that
  // build in this workspace's target directory.
  const { CARGO_TARGET_DIR: _, ...ubrnEnv } = process.env;
  const generated = join(scratch, "ts");
  const args = ["generate", "jsi", "bindings", "--library", library, "--ts-dir", generated];
  args.push("--cpp-dir", join(scratch, "cpp"));
  // WHY: CI names the CLI binary it kept from an earlier run. `cargo run` would rebuild it, since `bun install` gives
  // the package's sources new mtimes. Without the binary, `bunx ubrn` builds it where CI then saves it from.
  const prebuilt = process.env.UBRN_BINARY ? resolve(root, process.env.UBRN_BINARY) : null;
  if (prebuilt != null && existsSync(prebuilt)) run(prebuilt, args, ubrnEnv);
  else run("bunx", ["ubrn", ...args], ubrnEnv);
  // WHY: the `bindings` target deletes the vault's TS bindings, so JS never loads that component.
  for (const name of ["koloda_mobile_vault.ts", "koloda_mobile_vault-ffi.ts"]) rmSync(join(generated, name));

  const expected = readDir(generated);
  const committed = readDir(COMMITTED_DIR);
  stale = [...new Set([...expected.keys(), ...committed.keys()])].filter(
    (name) => expected.get(name) !== committed.get(name),
  );
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
if (stale.length > 0) {
  console.error(`The phone's bindings are stale: ${stale.sort().join(", ")}.`);
  console.error("Run nx run @koloda/mobile-native:bindings and commit apps/mobile/native/src.");
  process.exit(1);
}
