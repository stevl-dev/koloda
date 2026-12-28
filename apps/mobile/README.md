# @koloda/mobile

The mobile app: React Native on Expo, with the UI drawn by native views, on the stack
`docs/decisions/MOBILE-HOST.md` rules.
It studies decks and joins a sync space; the specs name what it leaves out.
Role: product (see `docs/decisions/APP-ROLES.md`).

## Where it sits

The app runs as an Expo development build on the New Architecture and Hermes, not in Expo Go.
Routes live in `src/app` (Expo Router): a native stack over native tabs.
It shares the TypeScript domain libraries with the other apps; Metro resolves them from source.
Data lives in `koloda`, in-process: `src-rust` (crate `koloda-mobile`) is a thin UniFFI façade over it,
and `native` (`@koloda/mobile-native`) is the React Native module uniffi-bindgen-react-native generates for it.
The façade's data calls are one export, `dispatch`, which runs a data command of `crates/koloda-host`
(`docs/decisions/HOST-COMMANDS.md`); `command` in `src/host/facade.ts` types it over the generated `HostCommands`.
`src/host` turns the façade's JSON payloads into the TS domain types and its errors into `AppError`.
`src/cards` renders card markdown as native views from the `marked` tokens the desktop parses.
Card images, audio, and video load from their stored files beside the database, by the path `get_attachment_file` gives.
`koloda-mobile` also runs the sync host desktop runs (`koloda_host::sync`), with its own event queue;
`src/host/start-sync.ts` starts it once the database is seeded.
The engine reads secrets from a vault the host registers first: `modules/koloda-secrets`, a local Expo module in
Kotlin over the Android Keystore and in Swift over the iOS Keychain.
It calls Rust through the Kotlin or Swift bindings, so sync tokens never reach JS.
AI keys live in the same vault; JS reads them only to send a provider request (`docs/decisions/MOBILE-HOST.md`).
The assistant runs on the shared engine from `@koloda/assistant-react/engine`, mounted above every screen
(`src/components/assistant-hosts.tsx`); going to the background stops and saves its runs.
Its tools run in-process over the façade, bound in `src/host/ai-runtime.ts`.
The vault is a UniFFI component of its own, `src-rust/vault` (crate `koloda-mobile-vault`), linked into the same
library; the JS bindings leave it out, and `src-rust/vault/src/lib.rs` says why.
JS takes the engine's events by calling `syncEvents` again and again, not through a callback;
`src-rust/src/sync.rs` (`EventQueue`) says why.
FSRS optimization runs the optimizer host desktop runs (`koloda_host::optimizer`) on a thread of its own;
JS reads a run's progress every 250 ms (`src/host/optimizer.ts`) for the same reason.
Background sync is a WorkManager task on Android and a BGTaskScheduler processing task on iOS
(`src/host/background-sync.ts`) that runs a bounded `syncTick`.
The `expo-background-task` config plugin declares the iOS task in `Info.plist`; iOS simulators never run it.
The bundle's entry, `index.ts`, defines it before the router loads, since a background run mounts no screen.
It runs on Android and iOS.

### Does NOT own (prevent scope creep)

- Domain rules and validation — `@koloda/srs`, `@koloda/app`, and `crates/koloda`;
  `src/host` only maps payloads and errors.
- Query keys, lesson state, settings, and the assistant engine — `@koloda/core-react`, `@koloda/srs-react`,
  `@koloda/settings-react`, and `@koloda/assistant-react/engine`.
- Data and its persistence — `crates/koloda`, through the data commands of `crates/koloda-host`.
- The sync engine and the optimizer — `koloda_host::sync` and `koloda_host::optimizer`, which `src-rust` runs.
- Secrets at rest — the platform vault in `modules/koloda-secrets`; JS holds an AI key only for one request.

## Platform setup

### Android

An Android build machine installs:

- JDK 17;
- the Android command-line tools, unpacked to `$ANDROID_HOME/cmdline-tools/latest`,
  with `ANDROID_HOME` pointing at the SDK (`~/Android/Sdk` on Linux);
  export it in the shell that runs the Nx targets, or Gradle stops with "SDK location not found";
- the SDK packages, through the tools' `android` command
  (`sdkmanager` is deprecated, and the licenses need no separate step):

  ```sh
  android sdk install platforms/android-37.0 build-tools/37.0.0 ndk/27.1.12297006 \
    platform-tools emulator system-images/android-36/google_apis/x86_64
  ```

- the Rust targets `aarch64-linux-android` (phones) and `x86_64-linux-android` (the emulator on an x86-64 machine),
  through `rustup target add`;
- `cargo-ndk`, through `cargo install cargo-ndk`; it finds the NDK under `ANDROID_HOME`.

The Rust targets stay out of `rust-toolchain.toml`, so machines that build only the desktop app do not download them.

The emulator needs hardware acceleration: `/dev/kvm` must exist and be writable by the user.
Load the `kvm_amd` or `kvm_intel` module and join the `kvm` group if it does not.
Create a device once:

```sh
avdmanager create avd -n koloda -k "system-images;android-36;google_apis;x86_64" -d pixel_7
```

`avdmanager` writes devices under `~/.config/.android/avd`, while the emulator reads `~/.android/avd`,
so set `ANDROID_AVD_HOME=$HOME/.config/.android/avd` before starting it with `emulator -avd koloda`.

The Expo prebuild writes the Gradle project into `android/`, which is generated and not committed.

Android backup is off (`android.allowBackup` in `app.json`).
A restore onto another phone would bring back `koloda.db` with the old phone's device identity, so two phones would sync
as one device, and the vault's encrypted preferences without the Keystore key that decrypts them.
A library moves to a new phone by joining its sync space.
Some phones copy an app's data to a new phone all the same when they set it up from the old one.
The vault then reads each secret as missing (`KeystoreVault.kt`), so the new phone sends nothing under the old one's
identity: sync stops and asks the user to leave the space and join it again, and AI profiles are listed without a key.

Release builds allow plain http (`plugins/with-cleartext-traffic.js`), so an AI server on the local network works.
Android cannot allow it for private addresses only, so the app keeps it there itself.
iOS allows it to IP addresses, unqualified names, `.local`, and `localhost`, and asks the user for local network
access the first time the app reaches a device there, with the reason in `locales/<language>/info-plist.json`.
An AI base URL may use http only to this phone or a private network (`docs/specs/AI-PROVIDERS.md` §Mobile App).
Sync takes http only to this phone (`docs/specs/SYNC.md` §Servers).

### iOS

An iOS build machine is a Mac with:

- Xcode, with an iOS simulator runtime, selected as the developer directory
  (`sudo xcode-select -s /Applications/Xcode.app/Contents/Developer`);
  the Command Line Tools alone have no iOS SDK, and installing Homebrew can switch to them;
- CocoaPods, Node 24, and Bun;
  Node 26's own `localStorage` global hides jsdom's, so the lib tests fail under it;
- the Rust targets `aarch64-apple-ios` (phones) and `aarch64-apple-ios-sim` (the simulator on Apple silicon),
  through `rustup target add`.

To install on an iPhone, sign in to an Apple account in Xcode (Settings → Accounts); a free account can sign builds
for your own phone, and the phone trusts its developer under Settings → General → VPN & Device Management.
Signing needs Apple's WWDR G3 intermediate certificate in the login keychain (`AppleWWDRCAG3.cer` from Apple's
certificate authority page) and a development certificate Xcode's automatic signing creates when the project opens.
If `codesign` fails with "errSecInternalComponent", delete that certificate and its key and let Xcode create another;
if it asks for the password at every framework, run
`security set-key-partition-list -S apple-tool:,apple:,codesign: -s ~/Library/Keychains/login.keychain-db`.
The Expo prebuild writes the Xcode project into `ios/`, which is generated and not committed.

iOS backup leaves the library out, for the same reason as Android's: `modules/koloda-backup` marks the app's Documents
directory, which holds `koloda.db`, its media, and `preferences.json`, as excluded at every launch.
The vault's Keychain items are kept on this device only, so no backup or transfer carries them.
iOS keeps them when the app is deleted, so a start with a blank database empties the vault (`src/host/setup.ts`).

## Running

- `nx run @koloda/mobile:start` — the Metro dev server.
- `nx run @koloda/mobile:android` — builds the debug app and installs it on a running emulator or phone.
- `nx run @koloda/mobile:build-android` — compiles the debug app only; it starts no device or emulator.
  Both first build `koloda-mobile` for each Android target and regenerate its module
  (`nx run @koloda/mobile-native:build-android`).
- `nx run @koloda/mobile:build-android-release` — compiles the release app, with `koloda-mobile` built in Cargo's
  release profile and the JS bundled into the APK, for the cold-start and frame-rate checks.
  It builds only the ABIs `ubrn.config.yaml` lists; the app could not load `koloda-mobile` on any other.
  Gradle signs it with the debug key, so it installs over a debug build and keeps the app's data:
  `adb install -r apps/mobile/android/app/build/outputs/apk/release/app-release.apk`.
- `nx run @koloda/mobile:ios` — builds the debug app and runs it on a simulator or a connected iPhone
  (`-- --device` to pick one).
- `nx run @koloda/mobile:build-ios` — compiles the debug app for the simulator only; it starts no simulator.
  It builds `arm64` alone; Intel simulators are not supported.
- `nx run @koloda/mobile:ios-release` — builds the release app with the JS bundled into it and installs it on a
  connected iPhone, for the cold-start and frame-rate checks.
- `nx run @koloda/mobile-native:build-ios` and `build-ios-release` — build `koloda-mobile` for an iPhone and the
  simulator, pack it into an xcframework, and generate the module's iOS sources.
  The iOS app targets run them first.
  They move the vault's Swift bindings from `native/ios/swift` into `modules/koloda-secrets/ios/generated` and delete
  the rest: Swift in the `MobileNative` pod makes CocoaPods build it as a Clang module, which fails on the C++ JSI
  headers the pod also exports, and JS needs only the C++ bindings.
  The xcframework keeps the bindings' C headers and module maps, which the vault's pod imports.
  They build for iOS 16.4, the oldest Expo's modules support (`ExpoModulesCore.podspec`); Rust's default, 10.0,
  lacks symbols the C dependencies use.
- `nx run @koloda/mobile-native:bindings` — regenerates the TS bindings from a desktop build of `koloda-mobile`;
  run it and commit `native/src` after changing the façade's API.
  `bun run check:mobile-bindings`, in `bun run check:push` and CI, fails until then.
  It generates them for `koloda_mobile` alone and deletes the vault's, so JS never loads the vault component.
  `build-android` runs it first instead of `ubrn`'s `--and-generate`, which would load every component.
- `nx run @koloda/mobile:test-rust` — the façade's Rust tests; `bun run check:push` runs them.
- `nx run @koloda/mobile:prebuild-android` and `prebuild-ios` — regenerate `android/` or `ios/` from the app config.
  `plugins/with-tab-icons.js` copies the drawables for the tab bar and the More list from `assets/tab-icons/` into
  `android/`, and their imagesets from `assets/tab-icons-ios/` into the iOS app's asset catalog.
- `bun run gen:tab-icons` — rewrites `assets/tab-icons/` and `assets/tab-icons-ios/` from desktop's icons in
  `libs/ui/src/lib/icons/`.
  Run it after editing one of those icons; `bun run check:workspace-deps` runs the test that fails until then.
- `nx run @koloda/mobile:test` — Jest unit tests; `bun run test:app-unit` runs them.
- `nx run @koloda/mobile:typecheck`
- `nx run @koloda/mobile:bundle` — bundles the JS for Android and iOS with `expo export`, as a release build does;
  `bun run check:push` and the nightly run run it.
  Debug builds load the JS from Metro, so a module Metro cannot resolve (`node:fs`, once) passes Jest and the type
  check and fails only here and in `bundle-check`.
- `nx run @koloda/mobile:bundle-check` — the same bundle without Hermes bytecode and minifying, which is much faster.
  CI runs it on every push that affects the phone, so a failure in those two steps shows up only in the nightly run.
- The CI workflow `Android` (`.github/workflows/android.yml`) builds the release APK for `arm64-v8a` with R8 on.
  It runs only by hand from GitHub (Actions → Android → Run workflow); pushes do not start it.
  It is not a required check, so `bun run land` does not wait for it.
  Its steps mirror `build-android-release` narrowed to one ABI; change them together.
  It fails when the build leaves tracked files changed.
  A change in `native/src` means the façade's API changed without `bindings` being rerun.
- `nx run @koloda/mobile:lingui-extract` and `nx run @koloda/mobile:lingui-compile` — the English and Russian catalogs.

## Device checks

Run on each platform after a change to the app.

- [ ] The app boots to the Lessons tab.
- [ ] The Lessons, Decks, Assistant, Settings, and More tabs each open, and Settings → Sync opens and returns to Settings.
  Each tab shows desktop's icon for its place (Lessons the Dashboard's), so the unselected tabs are not blank;
  the selected tab's icon and label take the text color, the rest the muted one, in light and dark.
  More lists Presets and Templates; each opens its list, and back returns to More.
- [ ] In a lesson, a revealed card shows four grades, each with an interval.
- [ ] A fresh install opens on the Lessons tab, which says there are no decks yet and points to the Decks tab and sync:
  the starter content has none.
  That answer came back from `koloda` through an async UniFFI call.
- [ ] After joining a space, the Lessons tab shows the desktop library's decks with their due counts.
- [ ] Above the decks, the Lessons tab shows what was learned today against each daily limit, with ∞ for no limit.
  After a lesson, they count its cards.
- [ ] After force-quitting and reopening the app, the joined decks still show.
- [ ] A desktop card that uses every markdown kind, with a stored image, shows each kind in a lesson.
  A remote or embedded image shows its alt text instead.
- [ ] A card with code blocks fenced as `ts`, `python`, `bash`, and `html` shows their tokens in color in a lesson,
  in a light and a dark theme; the `html` block colors its `<script>` too.
  A block with no language shows plain.
  A reply with a fenced `ts` block in an assistant chat colors it the same way.
- [ ] The card reads well with the system in light mode and in dark mode.
- [ ] In Settings → Interface, Dark with the system light turns every screen, the tab bar, the headers, the keyboard,
  and the leave dialog dark; Light with the system dark turns them light.
  The status bar's icons are dark on a light scheme and light on a dark one, in each of these cases.
  With System, switching the device's dark mode switches the app at once.
  After a force-quit, the app opens in the chosen scheme with no flash of the other.
- [ ] On a fresh install on a phone set to Russian, the app opens in Russian.
  In Settings → Interface, English switches the tabs, headers, Lessons tab, and lesson grades to English at once,
  and the choice holds after a force-quit.
- [ ] In Settings → Interface, Motion Off makes a graded card leave and the next appear at once, and a drag that grades
  nothing snaps back; On animates them even with the device's remove-animations setting on.
- [ ] Choosing a date or time format changes its preview and the last-sync time in Settings → Sync.
  An invalid custom date pattern shows an error on return and keeps the previous format.
- [ ] In Settings → Learning, lower New's limit and save; the Lessons tab's today's progress shows the new limit.
  A New limit above Total shows an error under the limits and saves nothing.
  With the screen scrolled to its top, that Save scrolls down until the error shows.
  Save is disabled until something changes.
  Back with an unsaved edit asks first: Keep Editing stays, and Discard Changes returns with nothing saved.
  Day starts at shows AM and PM under a 12-hour time format and a 24-hour clock under a 24-hour one.
  The keyboard does not cover the field being edited.
  A change saved on desktop shows here while the field is untouched.
- [ ] In Settings → Learning, choose another default preset and template and save; "New deck" on the Decks tab starts
  on them, and desktop's new deck dialog does too after a sync.
- [ ] With each light and dark theme chosen and its scheme active, the Lessons tab, a lesson, and Settings read well,
  and the tab bar and headers match the screens.
  Switching the scheme keeps both theme choices.
- [ ] Tapping the card's web link opens the system browser.
- [ ] The Lessons tab lists "All decks" first; each row's New, Learn, Review, and Total start a lesson of that type,
  and a zero does nothing.
  A Review lesson from "All decks" shows review cards from more than one deck.
- [ ] Starting a lesson opens the init screen with the default amounts and today's progress.
  Raising an amount past what is available holds it there, Total follows, and Start is disabled at a Total of zero.
  The keyboard covers neither the amounts nor Start.
- [ ] While studying, Done and Left count the graded and remaining cards, and the bar fills as cards are graded.
- [ ] Tap a deck's Total, then Start; study ten cards with swipes and buttons.
  Left is Again, down is Hard, right is Good, up is Easy.
  A short card that fits the screen grades all four once revealed, up included.
  Each grade button shows its arrow, and a drag shows the grade it would give on the card.
- [ ] Mid-lesson, the back button, the back gesture, and the header's back control each ask before ending it.
  The dialog shows only "Continue studying" and "End session", with no empty space above them.
  "Continue studying" keeps the card as it was, and "End session" returns to the Lessons tab.
  On the init screen and the done screen, back leaves at once.
- [ ] Reveal a card too long for the screen; scrolling it up and down grades nothing.
  At its top a swipe down grades Hard, and at its bottom a swipe up grades Easy.
  Swipes, card transitions, and haptics feel native.
- [ ] On a new card, "Good" shows the same interval as on desktop.
- [ ] On a card whose template types an answer, the keyboard opens on the input and covers neither it nor
  "Continue".
  A tap on the card beside the input closes the keyboard and does not reveal the answer.
  The return key submits; a right answer in another case shows as correct, and a wrong one shows the correct value.
- [ ] After force-quitting and reopening the app, the deck's due count has dropped.
- [ ] The Decks tab lists the decks oldest first; tapping one opens its cards, titled with the deck.
  A deck's title on the Lessons tab opens nothing.
  On a fresh install, the Decks tab says there are no decks yet; pulling it down shows a deck added on desktop.
- [ ] On a fresh install, "New deck" on the Decks tab opens a form whose preset and template are the starter ones.
  Add a deck: its cards open, and back returns to the Decks tab, which lists it; after a sync, desktop has it.
  Adding with a blank title shows an error under it and adds nothing.
  The keyboard covers neither the title nor "Add deck".
- [ ] On a deck's cards, Details opens its title, notes, preset, and template.
  Change all four and save: the cards screen shows the new title, and desktop shows the changes after a sync.
  A blank title shows an error under it and saves nothing.
  Save is disabled until something changes.
  Back with an unsaved edit asks first: Keep Editing stays, and Discard Changes returns with the deck unchanged.
  With the form untouched, a rename made on desktop shows in it once the phone syncs.
  The keyboard does not cover the notes.
- [ ] On a deck's Details, Delete deck asks first and counts the deck's cards; a deck with none asks only about the
  deck.
  Cancel keeps the deck; Delete returns to the Decks tab without it, and the Lessons tab no longer lists it.
  After an unsaved edit, Delete returns without asking about the edit.
  Desktop loses the deck, its cards, and their reviews after it syncs.
  Each card shows its first two fields, a markdown field without its marks, an image as 🖼️, audio as 🔊, and video
  as 🎬, and its state;
  a graded card shows its due time.
  A deck with no cards says so, and pulling the list down shows a card added on desktop.
- [ ] In a deck's cards, searching for a markdown card's words finds it in any case, and its marks find nothing.
  The keyboard covers neither the search nor the first card.
- [ ] In a deck's cards, "Filter and sort" opens a screen of sorts, states, and due status.
  Choosing Review and Learning shows only those cards once back, and the button reads "Filter and sort (2)".
  With a search too, a card must match both.
  "Overdue" shows the cards due by now, and "Not yet due" the rest, new cards among them.
  A deck whose cards use two templates also offers each template; a deck with one does not.
  Reset clears them all; leaving the deck and opening it again starts with no filters.
- [ ] On "Filter and sort", sorting by the first field lists the deck's cards alphabetically, in any case, and
  Descending reverses them; sorting by Due puts new cards first, and Default order restores the added order.
  The sort lasts after going back to the cards and back again, and the button counts it.
- [ ] Tapping a card opens its view: each field under its title, a markdown field rendered with its image,
  the state, and the creation time.
  A graded card also shows its due time, stability, difficulty, lapses, and its reviews oldest first.
  Delete the card on desktop while its view is open; after the phone syncs, the view says the card no longer exists.
- [ ] On a card's view, Preview shows the card as a lesson would: its front, then the rest after Continue or a tap.
  On a template that types an answer, the keyboard opens on the input, return checks it, and a wrong answer shows the
  right one; no grades show, and back returns to the card's view with the card unchanged and no review added.
- [ ] On a template with an optional reveal field and an optional text field set to type, a card with both empty
  shows no gap where the reveal field would be, in a lesson and in Preview.
  The type field still asks for an answer; return with nothing typed reveals the card and shows no correct value.
- [ ] On a card's view, Edit opens its fields; change one and Save: the view shows the change, and desktop does after
  it syncs.
  Clearing a required field and saving shows an error under it; back discards the draft.
  The keyboard covers neither the field being edited nor Save.
  With the form untouched, an edit made on desktop shows in it once the phone syncs.
- [ ] In a deck's cards, "Add a card" opens the deck template's fields; fill them and add: the form clears and counts
  the card, and back shows it in the list and, after a sync, on desktop.
  Adding with a required field empty shows an error under it and keeps the draft.
- [ ] In "Add a card", type half a card, go to the home screen, and end the process with
  `adb shell am kill com.koloda.app`; open the app and "Add a card" for the same deck: the text is there.
  Back and "Add a card" again: the form is empty.
- [ ] On a graded card's view, "Reset progress" asks first; Cancel keeps its progress, and "Reset progress" makes it
  New, without its reviews; an untouched card has no reset.
  Delete asks first; Cancel keeps the card, and "Delete card" returns to the list without it.
  Desktop loses the card after it syncs.
- [ ] In a deck's cards, a long press selects a card and shows the count with Reset progress, Delete, and Cancel; taps
  then select and clear cards.
  Back, the back gesture, and the header's back control end the selection and stay on the deck.
  With two selected, a search that hides one counts 1, and Delete asks, then deletes only the shown one.
  With only New cards selected, Reset progress is disabled.
  With a New card and two graded ones selected, Reset progress asks with a count of 2, then makes both New and ends
  the selection; desktop shows them New after a sync.
- [ ] More → Presets lists the presets oldest first; tapping one opens its editor, titled with the preset.
  Change the title, the notes, retention, fuzz, the weights, a learning step's amount and unit, and the maximum
  interval, and save: desktop shows the changes after a sync, and a lesson on a deck that uses it grades with them.
  "Add a learning step" copies the last step, and on an empty list adds the default first step; a step's remove
  removes it.
  Weights that are not 34 numbers show an error under them and save nothing.
  Back with an unsaved edit asks first: Keep Editing stays, and Discard Changes returns with nothing saved.
  With the form untouched, a rename made on desktop shows in it once the phone syncs.
  The keyboard does not cover the field being edited.
- [ ] On a preset whose decks have reviews on several days, Optimize weights is disabled while the editor has an
  unsaved change, and once saved opens the optimization screen, which starts at once and shows its progress.
  Note how long a run takes and whether the app stays responsive while it trains.
  Cancel during a run returns to the editor; so does back, and starting again runs from the start.
  A finished run shows the reviews used and the two scores; Apply returns to the editor with the new weights, and
  desktop has them after a sync. Discard returns with the weights unchanged.
  On a fresh preset no deck uses, the screen says there are not enough reviews.
- [ ] A finished run with new weights shows "Reschedule due dates", on.
  Apply with it on moves the due dates of the preset's review cards; the Lessons tab counts the cards now due.
  Apply with it off leaves every due date as it was. The option is on again the next time the screen opens.
- [ ] In a preset's editor, a change to retention, the maximum interval, or the weights shows "Reschedule due dates",
  on; a change to any other parameter does not. Saving with it on moves the review cards' due dates, and desktop has them after a
  sync; with it off they stay. After the save the option is gone until the next such change.
- [ ] "New preset" on More → Presets opens a title form; adding opens the new preset's editor with the default
  parameters, and back returns to More → Presets, which lists it; desktop has it after a sync.
  Clone on a preset with notes opens a title form; cloning opens the clone's editor with the source's parameters and
  no notes, and back returns to the source. Clone is disabled while the title is blank.
- [ ] On a preset's editor, Delete preset is disabled and says why on the default preset and on the only one left.
  On a clone no deck uses, it asks first; Delete returns to More → Presets without it.
  On a clone two decks use, the editor counts them and offers the other presets, starting on the first; choose
  another and delete: both decks use the chosen preset, on the phone and on desktop after a sync.
  Cancel keeps the preset and its decks.
- [ ] More → Templates lists the templates oldest first; tapping one opens its editor, titled with the template.
  Change the title, the notes, a field's title, type, and required flag, and a layout operation, and save:
  the header shows the new title, and desktop shows the changes after a sync.
  "Add a field" adds a field and a Display layout row; removing a field removes its layout row too.
  A blank title shows an error under it and saves nothing.
  Back with an unsaved edit asks first: Keep Editing stays, and Discard Changes returns with nothing saved.
  On a template cards use, type and required are disabled and adding and removing fields are hidden.
  With the form untouched, a rename made on desktop shows in it once the phone syncs.
  The keyboard does not cover the field being edited.
- [ ] "New template" on More → Templates opens a title form; adding opens the new template's editor, with Front and
  Back fields named in the app's language, and back returns to More → Templates, which lists it.
  Add is disabled while the title is blank; desktop has the new template after a sync.
- [ ] Clone on a template cards use opens a title form; cloning opens the clone's editor, unlocked, with the source's
  fields and layout and no notes, and back returns to the source.
- [ ] On a template's editor, Delete template is disabled and says why on a template cards use, on the default
  template, and on one a deck uses.
  On a clone no deck uses, it asks first; Cancel keeps it, and Delete returns to More → Templates without it.
  Desktop loses the template after it syncs.
- [ ] On a template's editor, press and hold a field's handle, then drag it below the next field: the other fields make
  room, and the field stays where it is dropped; the layout keeps its order. A layout row drags the same way.
  Right after the editor opens, the first field drags as well as the others.
  A quick drag on a handle scrolls the screen and lifts nothing, and the screen does not scroll while a row is lifted.
  Both work on a template cards use. With TalkBack, a handle's actions move its row up and down.
  With Motion Off, the rows making room jump instead of sliding. Save keeps both orders, and desktop shows them after
  a sync.
- [ ] Settings → AI on a fresh install says there are no profiles.
  "Add a profile" with OpenRouter and a key adds it; the list shows it with its provider, and it is still there after
  a force-quit.
  Adding with no key shows an error under the key and keeps the title.
  An OpenAI-compatible address `http://example.com/v1` shows an error under the base URL and is not added;
  `http://192.168.1.10:8000/v1` is added.
  On a release build, a chat with a profile on `http://` at a local network address gets replies.
- [ ] On an iPhone with an AI profile, and in a space, delete the app and install it again: it opens with no profiles
  and in no space; adding a profile and joining the space work, and both are still there after a force-quit.
- [ ] Opening a profile shows its key only as "Replace the stored key"; a title-only save keeps the key working, and
  Replace with a new key saves it.
  Delete asks first; Cancel keeps the profile, and Delete returns to the list without it.
  Back from a new profile, a profile, or its Models with an unsaved edit asks first: Keep Editing stays, and Discard
  Changes returns with nothing saved.
- [ ] On a profile, Models lists the provider's models; with All, the checkboxes are disabled.
  Choosing Selected, checking two models, and saving keeps only those; reopening shows them checked.
  With the network off, the list says it could not load and Try again loads it once the network is back.
- [ ] On an OpenAI-compatible profile, Models shows "Accepts images" and "Accepts PDF" off under each model; on an
  OpenRouter profile, under none.
  Turning on "Accepts images" for a model and saving lets an assistant chat on it attach an image; reopening Models
  shows the switch on.
- [ ] The first run of the AI packages under Hermes: add a profile for a provider with a key, and for Ollama or
  LM Studio on the network; each one's Models lists its models.
- [ ] The Assistant tab on a fresh install says there are no conversations; "New conversation" with no profile
  says so, and "Open AI settings" opens Settings → AI.
- [ ] With a profile, send a prompt: the reply streams in as rendered markdown, the input clears, and the keyboard
  covers neither the input nor the last message.
  Back lists the conversation by its prompt, newest first.
- [ ] Stop during a reply keeps its text and says Canceled; Retry streams it again.
- [ ] Each prompt shows "Today at" and its time; a prompt sent before today shows its date and time.
  Copy under a prompt copies its text.
  Copy under a finished reply copies its text, with proposed cards first and a link as its text; a reply that is
  still streaming offers no Copy.
- [ ] Revert under an earlier prompt hides it and every later turn, puts its text in the input, and shows Restore.
  Restore brings them back with the text typed before.
  Revert again and send the edited prompt: the hidden turns are gone and the new reply streams.
  Revert during a reply stops it.
- [ ] With the network off, a prompt fails with its error and Failed; Dismiss hides the error, and Retry with the
  network back streams the reply.
- [ ] Send the app to the background during a reply; on return the reply says Interrupted with its text so far,
  and a new prompt streams.
  Force-quit and reopen: the conversation opens with its messages.
- [ ] The model row above the input shows the profile and model; it opens the picker.
  Choosing another profile picks its first allowed model; a profile with an allowlist offers only those models.
  A model with reasoning levels offers them, and the next reply uses the chosen level; a model without them offers
  none.
  Back in the chat, the row shows the choice; "New conversation" starts on it, also after a force-quit.
- [ ] Each conversation in the list shows its age, such as 5m or 2h.
  Send a long prompt and go back to the list: the row shows a running dot, which turns into an unread dot when the
  reply ends; opening the conversation clears it, also after a force-quit.
- [ ] A conversation saved by a newer app shows why it can't be opened.
  Reset conversation asks first, then opens it empty; Delete in the header removes it.
- [ ] Clone in a conversation's header is disabled during its first reply.
  Afterwards it opens a copy with the same turns and an empty input; Back returns to the list, which shows both.
- [ ] Delete in a conversation's header asks first; Cancel keeps it, and Delete returns to the list without it.
  A new conversation with no prompt sent is deleted without asking.
- [ ] The first tool call under Hermes: ask "Which decks do I have?"; a "List decks" row shows the deck count above
  the answer, which names the decks.
  Pressing the row shows the tool, its input, and its output; pressing it again folds it.
- [ ] Ask the assistant to create a deck: a "Create deck" row shows its title, and the Decks tab lists it at once.
- [ ] Ask "Does sync work?": the answer says this is the mobile app and gives the state Settings → Sync shows.
- [ ] With a model that reasons, a Thinking row shows while it thinks and reads Thought after; pressing it shows the
  reasoning.
- [ ] Stop a reply while a tool row is running: the row says Canceled.
- [ ] Ask for three cards in a deck: the reply lists them with their fields, all checked, and Add stays disabled
  until the reply ends.
  Unchecking one makes Select all partly checked; Add then marks the others Added, and the deck's cards list them.
- [ ] Delete that deck and reopen the conversation: its cards show without checkboxes, and a notice says the deck is
  gone.
- [ ] Settings → AI → Assistant shows the built-in prompt under Default, selectable but not editable.
  Custom starts from that prompt; edit it, set the temperature to 0.7, and Save: the next reply follows the prompt,
  and both hold after a force-quit.
  Default again keeps the custom text for the next switch; a temperature of 2.5 says it must be between 0 and 2.
  Back with an unsaved edit asks first: Keep Editing stays, and Discard Changes returns with nothing saved.
- [ ] Ask the assistant to switch to dark mode: the app turns dark at once, and the "Change settings" row offers Undo.
  Undo turns it light again and the row says Undone, also after a force-quit.
- [ ] Ask it to start the day at five: Settings → Learning shows the new day start without a reload.
- [ ] Ask for a link to the learning settings: tapping it opens Settings → Learning over the chat, and Back returns
  to the conversation.
  A link to one deck opens its cards; after that deck is deleted, the same link says the deck no longer exists.
- [ ] Ask the assistant to link to the hotkey settings: the link shows as plain text.
- [ ] Ask "Where do I change the daily limits?": the answer names Settings → Learning on the phone, not a desktop
  screen, and links to it.
  Ask where presets are: the answer names More → Presets.
- [ ] With a model that accepts images and PDF, Attach in an assistant chat opens the system file picker; picking an
  image, a PDF, and a `.md` file shows the image's thumbnail and the two files' names above the prompt.
  Sending with or without text shows them on the message, and the reply reads all three.
- [ ] Attach a file larger than its cap, a `.docx`, and an image with a model that does not accept images; each says
  why, and the others still attach.
  Remove takes a file off the prompt.
- [ ] Revert a prompt that had files; they are back above the prompt.
  Switch to a model that does not accept images in a conversation that has one; Send is disabled and says why.
- [ ] Force-quit and reopen with files attached to an unsent prompt; they are still there.
- [ ] In an assistant chat, typing `@` lists the decks, templates, and presets by title, each naming its kind;
  typing after it filters the list, and `me@` opens none.
  Tapping a deck shows `@` and its title in the link color, and the caret sits after it and a space.
- [ ] Backspace at the end of a mention removes it whole; tapping inside it and typing removes it too.
  Typing right before or after it leaves it.
- [ ] Send a prompt with a mention: the message shows it in the link color, the reply knows the deck, and Copy
  copies `@` and its title; Revert puts the mention back in the prompt, and typing after it still works.
- [ ] Under Findings: the cold start to the Lessons tab in a release build, and a feel verdict for the phone.
- [ ] On Android, under Findings: the swipe frame rate in the performance monitor.
- [ ] After a fresh install, Settings → Sync shows the engine's status (not in a space), not an error.
- [ ] On a fresh install: on desktop, issue a pairing code; on the phone, enter the server address and the code,
  check the preview, and join.
  The desktop library arrives, and a card with an image shows that image in a lesson.
- [ ] Grade a card on the phone; desktop shows its new due time after it syncs.
- [ ] Grade a card on desktop; after the phone returns to the foreground, it shows the change.
- [ ] With the server stopped, the Settings tab shows a dot and Settings' Sync row says sync needs attention;
  once the server is back and sync recovers, the dot goes and the row says up to date.
  On a fresh install, neither shows.
- [ ] Grade a card on desktop, then press "Sync now" in Settings → Sync; the status shows syncing, then up to date,
  and the phone shows the change.
- [ ] Set the space's quota below its size (`koloda-server quota`), then change a card on the phone: the Settings tab
  shows a dot, and Settings → Sync says the space is full.
- [ ] Force-quit and reopen the phone app; it is still in the space, and the status is in sync.
- [ ] Enter a wrong code; the screen says the code is wrong.
- [ ] In Settings → Sync, "Invite a device" shows a code and the server address with a countdown.
  Each copy button puts its value on the clipboard; desktop joins with the pasted code.
  After ten minutes the code says it expired, and "New code" issues another.
  With the server stopped, it says why and offers "New code".
- [ ] Settings → Sync lists the space's devices with their systems and last-seen times, and marks this phone.
  Removing the desktop asks first, offers a device it invited, unchecked, and the desktop then stops syncing.
  With the server stopped, the list says why and "Try again" loads it once the server is back.
- [ ] "Leave the space" asks first; once left, the phone shows the join form, and desktop no longer lists it.
  With the server stopped, leaving says why and the phone stays in the space.
- [ ] Remove the phone from desktop; on its next sync, the phone says it was removed and shows the join form.
- [ ] Leave the space, then join it again with a new code: the phone re-attaches with its data and no choice.
- [ ] Leave the space, join another one: the phone asks to add or replace its data, and leaving is offered too.
  A force-quit before choosing asks again on reopen.
  Replace asks once more, then the phone shows only the new space's decks; Add keeps both libraries on every device.
  With the server stopped, a choice says why and deletes nothing.
- [ ] Restore the server from a backup that replaces every device's data; the phone says so and offers "Continue".
  Continuing asks once more, then the phone holds the backup's data.
- [ ] Change a card on desktop, then send the phone app to the background and force a background run
  (`adb shell cmd jobscheduler run -f com.koloda.app <job id>`, the id from `adb shell dumpsys jobscheduler`).
  Desktop's change is on the phone when the app opens, before any foreground sync; it also arrives after a
  force-quit.
- [ ] Join a space and send the app to the background while the space downloads; a forced background run downloads
  nothing, and the download goes on once the app opens.
- [ ] Settings → Sync shows "Download images" with Always selected.
  An image added to a card on desktop downloads as soon as the card arrives.
- [ ] Choose "Not on mobile data", then turn Wi-Fi off so the phone is on mobile data (on the emulator, or mark the
  Wi-Fi network metered: `adb shell cmd netpolicy set metered-network <ssid> true`).
  A card with a new image arrives, the image shows its alt text, and the status counts it among the files that wait
  without saying sync needs attention.
  Once the phone is on Wi-Fi again, the image downloads and replaces the alt text.
  The choice is still selected after a force-quit.
- [ ] With "Not on mobile data" on mobile data, a forced background run brings desktop's card changes but no image.
- [ ] Choose "When shown"; a card with a new image arrives without its image.
  Opening the card, in its view or a lesson, shows the alt text, then the image once it downloads.
  Images still upload from the phone under each choice.
- [ ] Settings → Sync shows "Download audio and video" below "Download images", with Not on mobile data selected.
  On mobile data, a card with a new video and a new image arrives; the image downloads, and the video waits and
  counts among the downloads that wait.
  Once the phone is on Wi-Fi again, the video downloads.
  Choosing Always for it leaves "Download images" as it was, and both choices are still selected after a
  force-quit.
- [ ] A desktop card with an MP3, an M4A, an AAC, an Ogg, a WAV, a FLAC, and a sound-only WebM file shows a play
  button for each in its view, its preview, and a lesson, with the alt text and 0:00 out of the file's length;
  nothing plays on opening it.
  Play sounds the file and counts up; Pause stops it; once it ends, Play starts it over.
  Leaving the card stops the sound.
- [ ] A desktop card with an MP4, a WebM, and a MOV video shows each as wide as the card and shaped like the video,
  with the phone's own controls; nothing plays on opening it.
  Each plays with sound, seeks, and goes full screen and back.
  A video whose codec the phone cannot decode shows its alt text.
- [ ] Under "When shown" for audio and video, opening a card with a new audio file shows its alt text, then its
  play button once it downloads.
- [ ] Installing this build asks for no new permission, and Android's app info lists no microphone permission.

## Findings

What building and running the app showed:

- 2026-11-13, Android emulator (API 36, x86_64, debug build): the first six device checks pass, from booting to the
  sample deck surviving a relaunch.
  The checks after them have not run.
  The shared libs load under Hermes, async calls cross UniFFI, and the database survives a relaunch.
- Jest runs CommonJS, so ESM-only packages the shared libs import (`uuid`, `marked`, `immer`) go through Babel there
  (`jest.config.js`).
  Metro bundles them as they are.
- `koloda`, `koloda-sync`, and `koloda-mobile` cross-build for `arm64-v8a` and `x86_64` unchanged,
  including the sync crate's networking dependencies.
- uniffi-bindgen-react-native links a static library by default; `native/ubrn.config.yaml` links the shared library
  the crate builds anyway, through its shared-library setting.
- The generated module's `build.gradle` names a ProGuard file the generator writes only for native bindings,
  and AGP 9 fails without it; the native bindings the vault needs write it.
- The bindings generator implements callback interfaces in TypeScript, so a Kotlin vault needs its native Kotlin
  bindings too (`--native-bindings`), which load the library through JNA.
- The engine has no way to stop its runner; Android freezes a backgrounded app, and the host nudges it on return.
- Each Expo prebuild writes `react` and an empty `scripts` into `package.json`; both are kept, so builds leave the
  tree clean.
- Bun installs peer dependencies, so Reanimated and Worklets arrive through `expo-router`'s drawer dependency,
  and autolinking compiles them into the app.
- The debug APK is about 250 MB.
- `@koloda/core-react`'s barrel loads under Hermes, so the lesson reducer imports it as it is;
  no DOM-free subpath was needed there.
- The lesson reducer calls `structuredClone`, which TypeScript declares only in the DOM lib.
  Expo's runtime installs it on the device, so `src/globals.d.ts` declares it for the type check.
- Jest cannot run Reanimated's UI runtime: its JS build needs `react-native-web`.
  The lesson test swaps the swipe layer (`src/lesson/swipeable-card.tsx`) for a pass-through and grades with buttons.
- Expo locks an Android app to light mode unless the app config sets an interface style, which needs
  `expo-system-ui`; the app follows the system scheme with it.
- 2026-11-15, Android emulator (debug build): opening the Sync tab logged React Query's missing-`queryFn` error,
  because `SyncPanel` observed the start query with no `queryFn`.
  It now passes `queryFn: skipToken`, which disables the query without the warning; after a reload the tab shows the join form.
- 2026-11-15, Android emulator (debug build, fresh install): device checks 1–7 and 9 pass.
- 2026-11-15, Android emulator, dark mode: device check 8 fails. The card's text turns light, but the debug screen and its
  header stay light, so the text is nearly unreadable. Light mode is fine. Deferred to a later session (`tasks/DEFERRED.md`).
- 2026-11-15, Android emulator: device check 10 passes except swipe feedback. A swipe triggers its grade, but nothing shows
  which direction gives which grade (`src/lesson/swipeable-card.tsx:11–16`). Deferred as out of the spike's scope
  (`tasks/DEFERRED.md`). The grade buttons, transitions, and haptics work.
- 2026-11-15, Android emulator: device check 12 passes. The deck's counts (2 new, 4 learning, 0 review) are the same after a
  force-quit and relaunch.
- 2026-11-15, Android emulator: device check 20 passes. A wrong pairing code says so.
- 2026-11-15, Android emulator: device checks 16 and 17 pass. The phone reached the host's server through
  `adb reverse tcp:8080 tcp:8080` at `http://localhost:8080`. The desktop library arrived and its image shows in a lesson,
  and a grade on the phone reached desktop.
- 2026-11-15, Android emulator: after joining, the library did not arrive until the app was force-quit and relaunched.
  At that point the server had no open bootstrap lease for the space. Not diagnosed.
- 2026-11-15, Android emulator: the Sync tab's content started under the status bar, which covered the server address
  field. `src/app/(tabs)/sync.tsx` now wraps the tab in `SafeAreaView` with the top edge. The Lessons tab was not checked
  for the same overlap.
- 2026-11-15, Android emulator: device check 18 is not met for a card created on desktop. After the phone synced it
  (its hot cursor reached the server's head) and the app was foregrounded, the Lessons list still did not show the card.
  It showed after a force-quit and relaunch. Not diagnosed: `refreshKinds` maps `cards` to the lessons queries that the
  list reads, so the cause is probably in the event path. A grade made on desktop failed the same way: the phone's Lessons list did not change after the app was foregrounded.
  The server shows the phone's hot cursor at the head (24) and the reviews at 9, so the phone had the change.
- 2026-11-15, Android emulator: device check 19 passes. After a force-quit and relaunch, the phone is still in the space
  and in sync.
- 2026-11-15, Android emulator: device check 11 passes. The Good interval on a new card matches desktop.
- Device checks 13 and 14 (release-build cold start and frame rate on a phone) are untested: no Android phone was
  available. The handoff in `tasks/DEFERRED.md` covers them.
- 2026-11-26: the human gave a go verdict on the emulator results, with the phone's feel, frame rate, and cold start
  untested. `docs/decisions/MOBILE-HOST.md` records the ruling.
- 2026-11-25, Android emulator (debug build): the two sync findings of 2026-11-15 marked "Not diagnosed" had one cause.
  UniFFI keeps one process-wide vtable per callback interface.
  The TS and the Kotlin bindings each register one for every callback interface in the crate.
  The Kotlin bindings load with the vault, after JS, so every sync event went to Kotlin.
  Kotlin dropped each one: logcat showed `UniffiHandleMap.get: Invalid handle`.
  The sync listener callback is gone; JS now asks for events.
- 2026-11-25, Android emulator (debug build): device check 18 passes against a second device on a fresh server.
  A deck pushed while the app was in the background showed when it returned to the foreground, with no relaunch.
  A deck pushed while the app was open showed within seconds.
  After joining, the library showed without a relaunch.
- 2026-11-25, Android emulator (debug build): after a JS reload from the dev menu, sync stopped with an error.
  Changes stopped arriving. The cause is the same clash, on the vault.
  The TS bindings register their `SecretVault` vtable on every JS start (`uniffiEnsureInitialized`).
  The Kotlin bindings register theirs once per process, and Rust keeps the first vault, which holds a Kotlin handle.
  After a reload its calls reach JS, which cannot find the handle. A force-quit recovers.
  The vault is now a component JS never loads.
  Since then, five dev-menu reloads in a row each kept sync idle, and every deck pushed after them showed.
- 2026-11-29, read from the installed packages, not run on a device: the AI request path (`ai`,
  `@ai-sdk/provider-utils`, and the providers) needs `fetch` with a streamed body, `ReadableStream`,
  `TransformStream`, and `TextDecoderStream`.
  Expo 58 installs `expo/fetch` as the global `fetch` and installs `TextDecoderStream`.
  Its `node:` built-ins load only under Node, and `AbortSignal.any` and `AbortSignal.timeout` run only with a
  timeout, which the app never sets.
  `ai-sdk-ollama` calls `crypto.randomUUID()` for every streamed part, and Hermes has no `crypto`, so the AI runtime
  installs one that the façade's `newId` backs (`src/host/ai-runtime.ts`).
  Jest cannot evaluate the providers' dynamic `import()`, so the runtime's test stubs the client.
- 2026-11-25: a device on the current engine joined the 2026-11-15 spike space and held at hot seq 14 with
  `CorruptEnvelope` on its first pull.
  The space predates the V1 baseline reset in `b3a1c98e`, which made `scheduled_days` a float at schema 1.
  Its card payloads hold an integer there, so they do not decode; spaces from before the reset are to be wiped.
- 2026-12-01, Android emulator (API 36, x86_64, debug build at `73f5ff99`), with no desktop, sync server, or AI key:
  the checks a lone phone can run pass, except those below.
  They cover boot, the tabs, Settings → Interface and Learning, lessons with typed answers and markdown, a long card,
  leaving a lesson, the Decks tab, a deck's cards with search, filters, sort, selection, and the card view.
  They also cover the preset and template editors, Settings → AI's profile form and model allowlist, and the
  Assistant tab without a profile.
  OpenRouter's model list loads under Hermes.
  Not run: checks that need desktop, a server, or a working key; feel, haptics, and Motion; and the keyboard checks.
- 2026-12-01, Android emulator: every message with an ICU plural threw "undefined cannot be used as a constructor".
  Lingui builds an `Intl.PluralRules` for each plural, and Hermes has none.
  It crashed deleting a deck with cards and opening a preset that decks use.
  `src/plural-rules.ts` now installs English and Russian rules before anything formats a message;
  both screens then work, and a preset's decks move to the chosen successor.
- 2026-12-01, Android emulator: a swipe up never grades Easy on a revealed card that fits the screen.
  Left, down, and right grade, and so does a swipe up at the bottom of a long card.
  Not diagnosed. Revealing swaps Continue for the taller grade row, which shrinks the card, and `dragOwner` then
  seems to see content taller than the viewport, so the drag scrolls.
- 2026-12-01, Android emulator: the tab bar has labels and no icons, and Android shows only the selected tab's label
  when there are five, so the other four tabs are blank (`src/app/(tabs)/_layout.tsx`).
- 2026-12-01, Android emulator: the status bar's icons stay white, so they are unreadable on light screens.
  Nothing sets a status bar style.
- 2026-12-01, Android emulator: a template field's handle lifts the row and it follows the finger, but the next field
  does not make room and the drop keeps the order.
  The touches came from `adb shell input motionevent`, so a drag by hand is still to be checked.
- 2026-12-01, Android emulator, minor:
  the leave-lesson dialog shows an empty message area, since `Alert.alert` gets `undefined` for it;
  Settings → Learning shows a limits error below the fold, so Save seems to do nothing;
  choosing another provider in a new AI profile resets the typed title;
  Metro warns of a require cycle between `assistant-engine.ts` and `conversation-runtime.ts` in `@koloda/assistant`.
- Text typed through `adb shell input` makes Gboard treat it as a hardware keyboard and float a small toolbar, which
  does not resize the app, so the keyboard checks need typing on the screen's keyboard.
- 2026-12-03, Android emulator (API 36, x86_64, debug build), after the data calls moved onto `dispatch`: decks,
  cards, templates, presets, a lesson, interface settings, an AI profile and its models, and an assistant chat that
  ran a tool all work, and each one's deletion too; the joined decks and the saved conversation survive a relaunch.
  The assistant ran against the e2e suites' mock OpenAI-compatible provider, reached through `adb reverse`.
- An emulator that is killed (here by the kernel when memory ran out) boots from its last snapshot, with the app that
  was installed then: a new build installed before the kill is gone, and the old native module fails on the new JS
  bindings (`uniffiEnsureInitialized`: "undefined is not a function").
  Reinstall after the emulator restarts.
- 2026-12-04, Android emulator (API 36, x86_64, debug build), after `layouts` moved to `modify`: right after the
  Default template's editor opened, the first field dragged below the second, the next field made room, and the drop
  kept the new order; the field dragged back, and the first layout row dragged below the second.
  The touches came from `adb shell input motionevent`.
  Discard after the layout reorder put the rows back but swapped their selected operations on screen; the saved
  template was unchanged on reopening.
  The cause: each row is keyed by its field and its `form.Field`s by index, and a `form.Field` renamed in place keeps
  the value under its old name until the form changes again; field titles and types did the same.
  Each row's form fields are now keyed by position, and the same reorder and Discard then showed each row's saved
  operation.
- 2026-12-12, iOS simulator (iPhone 16 Pro, iOS 27.2, debug build): the app boots to the Lessons tab, a deck and
  its cards are added, and a lesson grades a card, so async calls cross UniFFI on iOS.
  An AI profile's key survives a force-quit and relaunch, so the Keychain vault stores and reads secrets.
  The tab bar shows desktop's icons, and swiping back from a lesson asks with the iOS alert.
  The app's Documents directory carries the backup exclusion after a launch.
  The debug build responds slowly; `koloda-mobile` is unoptimized there.
  While a deck was added and a lesson ran, CoreGraphics logged "passed an invalid numeric value (NaN, or
  not-a-number) to CoreGraphics API" several times; nothing looked wrong. Not diagnosed.
- 2026-12-13, iPhone 12 (iOS 26.7.2, release build at `98ae6d8c`): the app installs and opens; the cold start to the
  Lessons tab is instant.
  Nearly every screen's layout is broken on this phone, so no card could be added and no lesson run. Not diagnosed.
  The other device checks have not run on iOS.
