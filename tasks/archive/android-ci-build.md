# Android build job in CI

Status: done
Guides: apps/mobile/README.md, agents/VERIFY.md, agents/MARKDOWN.md
Flow: remote

## Intent

A CI workflow builds the mobile app's Android release APK whenever a push changes what goes into it.
Today nothing cross-builds `koloda-mobile` for Android or runs Gradle in CI.
The push gate and the CI job `checks` stop at the JS bundle (`nx run @koloda/mobile:bundle`),
so a broken cross-build, a Gradle failure, or R8 stripping a class the native module needs
shows up only when someone builds by hand.
`tasks/DEFERRED.md` lists many mobile changes whose native build has not run since they landed.

Source: the `tasks/DEFERRED.md` handoff "an Android build job in CI", from `tasks/archive/mobile-app.md`, question 6.

Done when a push that changes the mobile app's native inputs runs the new workflow,
which builds the release APK for `arm64-v8a`, and fails when the build fails
or when the build leaves the committed bindings changed.

## Scope

In:

- A new workflow, `.github/workflows/android.yml`, apart from `ci.yml`, like `docker.yml`.
  It is not a required check: `bun run land` waits only for `checks`, so a red Android run is a signal, not a block.
- It runs on pushes that touch the app's native inputs, and by `workflow_dispatch`.
- It builds what `nx run @koloda/mobile:build-android-release` builds, narrowed to `arm64-v8a`, the ABI phones run:
  prebuild, the bindings, `koloda-mobile` for `aarch64-linux-android` in Cargo's release profile,
  and `./gradlew assembleRelease` with R8 on.
- After the build, `git diff --exit-code` fails the job when the regenerated bindings
  (`apps/mobile/native/src/generated`) differ from the committed ones, or when the build left the tree dirty.
- Caches for Cargo and Gradle, saved only from `main`.
- `apps/mobile/README.md` says what the job builds and how to run it by hand.

Out:

- Making the job part of `checks`, or a gate in `bun run land` (decided: separate workflow).
- Debug builds, other ABIs, and the iOS build.
- Starting an emulator or running anything on a device in CI.
- Signing with a release key; the release build keeps the debug key, as the Nx target does.
- Changing the Nx targets in `apps/mobile/project.json` or `apps/mobile/native/project.json`.

Decided at scheduling:

- Separate, path-filtered workflow, not part of `checks`.
- Release build for `arm64-v8a` only.
- Flow `remote`, switched at approval: each commit is pushed, so the new workflow runs on this branch as it grows.
  Its first cache save is still on `main`: the push of the landed tip, or a `workflow_dispatch` there.

## Open questions

- [x] Should the bindings-freshness check (regenerate, then `git diff --exit-code`) also run in the required
  `checks`, since it needs only a desktop build of `koloda-mobile`? — no; approved as planned, in the Android job only.
- [ ] The workflow repeats the build steps of `build-android-release` with narrower ABIs instead of calling the Nx
  target, which builds two Rust targets and two React Native ABIs.
  Is that duplication acceptable, or should the targets take the ABI list as an argument? — acceptable;
  approved as planned, with a comment tying the workflow to the targets.

## Plan

- [x] 1. Build the Android release APK in a CI workflow
  Goal: add `.github/workflows/android.yml`, a workflow apart from `ci.yml`, with one job that builds the mobile
  app's release APK for `arm64-v8a` and checks the tree is clean afterwards.
  Triggers: `push` on every branch, `main` included, with a `paths` filter, and `workflow_dispatch`.
  The paths are the app's native inputs: `apps/mobile/**` (the app, its façade crate `src-rust`, its vault, its
  native module, Expo modules and plugins), `crates/koloda/**`, `crates/koloda-host/**`, `crates/koloda-sync/**`,
  `crates/koloda-sync-proto/**`, `Cargo.toml`, `Cargo.lock`, `rust-toolchain.toml`, `package.json`, `bun.lock`,
  and the workflow file.
  Markdown-only changes under those paths need not run it; use `paths-ignore`-style negation (`!**/*.md`)
  if the `paths` filter supports it, and say so in a comment.
  Steps, in order:
  checkout; Bun from `package.json` (`oven-sh/setup-bun@v2`, as `ci.yml`);
  Rust from `rust-toolchain.toml` plus `rustup target add aarch64-linux-android`;
  JDK 17 (`actions/setup-java`, Temurin);
  the Android SDK packages `apps/mobile/README.md` §Platform setup lists, minus the emulator and system image:
  `platforms;android-37.0`, `build-tools;37.0.0`, `ndk;27.1.12297006`, `platform-tools`.
  Read the runner image's preinstalled SDK before choosing how to install them
  (`ANDROID_HOME`, which packages and which `sdkmanager` or `android` tool it has);
  install only what is missing, and accept licenses non-interactively;
  `cargo-ndk` 4.1.2 (the version on the development machine), as a prebuilt binary through
  `taiki-e/install-action@v2` if it offers one, otherwise `cargo install cargo-ndk --version 4.1.2 --locked`;
  `bun install --frozen-lockfile`;
  `bunx nx run @koloda/mobile:prebuild`;
  `bunx nx run @koloda/mobile-native:bindings`;
  in `apps/mobile/native`: `bunx ubrn build android --native-bindings --release --config ubrn.config.yaml
  --targets arm64-v8a`;
  in `apps/mobile/android`: `./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a`;
  then `git status --porcelain` printed and `git diff --exit-code`, with a message naming
  `nx run @koloda/mobile-native:bindings` when `apps/mobile/native/src` differs.
  A header comment says the workflow is not a required check and why (the build's length;
  `land` waits only for `checks`), that its steps mirror `build-android-release` in `apps/mobile/project.json`
  and `apps/mobile/native/project.json` narrowed to one ABI, and that they change together.
  `concurrency` cancels a superseded run on the same ref, as `ci.yml` does; `permissions: contents: read`.
  Document the job in `apps/mobile/README.md` §Running: what it builds, when it runs, that it does not gate landing,
  and that a bindings diff means the façade changed without `bindings` being rerun.
  Constraints: touch only the new workflow and `apps/mobile/README.md`.
  Do not change `ci.yml`, `tools/land.ts`, or the Nx targets.
  No caches in this item.
  Pin every action to a major version, as `ci.yml` does.
  Done when: the workflow file parses; `bun run check:push` passes;
  the workflow's run on the pushed branch passes, and its wall time is recorded in the task file.
  Commit: Build the Android release APK in CI
  Result: run 47502165380 passed with no cache in 20m51s:
  Gradle 12m33s, bindings 4m10s (with `bunx ubrn` compiling itself), the `arm64-v8a` cross-build 2m47s.
  Depends on: none

- [x] 2. Cache Cargo and Gradle in the Android workflow
  Goal: give the job from item 1 caches saved only from `main`, as `ci.yml` does, so branch runs restore them.
  Cargo: `Swatinem/rust-cache@v2` with `save-if` on `main`, a `shared-key` or `key` of its own so it does not
  collide with `ci.yml`'s entries, and `workspaces` set to the target directory the Android build writes
  (read the ubrn and cargo-ndk invocation to find it; `bindings` builds into `target/` at the workspace root).
  Gradle: `gradle/actions/setup-gradle` with writes only from `main`
  (read its installed major version's docs for the option, `cache-read-only` or its successor).
  Keep the two caches under about 2.5 GB together: on 2026-12-05 the repo used 3.1 GB of its 10 GB Actions cache
  quota, and `tasks/archive/ci-audit.md` finding 1 records the cost of going over.
  If a cache is larger, exclude what does not save build time (Gradle's build outputs, the generated `android/`
  project), and say what was excluded in a comment.
  Constraints: touch only `.github/workflows/android.yml`, and `apps/mobile/README.md` if it names the caches.
  Done when: the workflow file parses; `bun run check:push` passes; the workflow's run on the pushed branch passes.
  The first save happens on `main` after landing; the Outcome records that it was not observed before landing.
  Commit: Cache Cargo and Gradle in the Android workflow
  Depends on: 1

## Outcome

The CI workflow `Android` (`.github/workflows/android.yml`) builds the mobile app's release APK for `arm64-v8a`
with R8 on, on every push that changes the app's native inputs, and by hand.
It is not a required check; `bun run land` waits only for `checks`.
It fails when the build leaves tracked files changed, which catches bindings that were not regenerated.
It caches Cargo (two workspaces, the repo's and uniffi-bindgen-react-native's) and the Gradle User Home,
saved only from `main`.
`apps/mobile/README.md` (§Running) describes it.

Every branch run was cold, since only `main` saves caches: 20m51s, 16m48s, and 20m47s, with Gradle 10–12 minutes.
The first cache save and its size, and how much a restore saves, were not observed before landing.

Spec: none — CI only; no user-visible behavior changes.
Review: blocking 1 (CODE-DOCUMENTATION §Strict Commenting Rules)
Change rounds: 0
