import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  changedCatalogs,
  infoPlistProblems,
  parseCompiledCatalog,
  positionalPlaceholders,
  snapshotCatalogs,
  translationProblems,
  unknownDesignSystemIds,
} from "./check-i18n.ts";

let root: string | null = null;

function write(path: string, content: string) {
  if (root == null) throw new Error("no fixture root");
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), content);
}

afterEach(() => {
  if (root != null) rmSync(root, { recursive: true, force: true });
  root = null;
});

describe("changedCatalogs", () => {
  it("names catalogs and compiled files that changed, appeared, or went away, and nothing else", () => {
    root = mkdtempSync(join(tmpdir(), "check-i18n-"));
    write("libs/ui/locales/en/messages.po", "ui en");
    write("libs/ui/locales/ru/messages.po", "ui ru");
    write("libs/ui/src/form.tsx", "source");
    write("apps/web/locales/en/messages.po", "web en");
    write("apps/web/src/app/locales/en.ts", "compiled en");
    write("apps/web/src/app/locales/ru.ts", "compiled ru");
    write("apps/mobile/src/locales/en.ts", "compiled mobile en");
    const before = snapshotCatalogs(root);

    // Extract edits one lib catalog and adds a locale; compile rewrites one file and another goes away.
    write("libs/ui/locales/ru/messages.po", "ui ru, new message");
    write("libs/app/locales/en/messages.po", "app en");
    write("apps/web/src/app/locales/en.ts", "compiled en, new message");
    rmSync(join(root, "apps/web/src/app/locales/ru.ts"));
    write("apps/mobile/src/locales/en.ts", "compiled mobile en, new message");
    write("libs/ui/src/form.tsx", "source edited");

    expect(changedCatalogs(before, snapshotCatalogs(root))).toEqual([
      "apps/mobile/src/locales/en.ts",
      "apps/web/src/app/locales/en.ts",
      "apps/web/src/app/locales/ru.ts",
      "libs/app/locales/en/messages.po",
      "libs/ui/locales/ru/messages.po",
    ]);
  });
});

describe("positionalPlaceholders", () => {
  it("flags numbered placeholders and plurals in msgids, not named ones or translations", () => {
    const po = [
      'msgid "form.created-at {0}"',
      'msgstr "Created {0}"',
      'msgid "{0, plural, other {review-count}}"',
      'msgstr "{0, plural, one {# review} other {# reviews}}"',
      'msgid "lesson.progress.label {position} {total}"',
      'msgstr "Card {position} of {total}"',
      'msgid "{count, plural, other {used-by-decks}}"',
      'msgstr "Used by {count, plural, one {# deck} other {# decks}}"',
    ].join("\n");
    const snapshot = new Map([
      ["libs/ui/locales/en/messages.po", po],
      ["apps/web/src/app/locales/en.ts", 'msgid "compiled {0}"'],
    ]);

    expect(positionalPlaceholders(snapshot)).toEqual([
      "libs/ui/locales/en/messages.po: form.created-at {0}",
      "libs/ui/locales/en/messages.po: {0, plural, other {review-count}}",
    ]);
  });
});

describe("translationProblems", () => {
  const cards = (forms: string[]) =>
    ["count", "plural", Object.fromEntries(forms.map((form) => [form, ["#", " карточек"]]))] as [
      string,
      string,
      Record<string, string[]>,
    ];
  const allForms = ["one", "few", "many", "other"];

  it.each([
    ["loses an argument", ["Deck ", ["title"]], ["Колода"], /^\{title\} is lost/],
    ["loses a counted argument", [["count"], " cards"], ["карточки"], /^\{count\} is lost/],
    ["invents an argument", ["Deck"], ["Колода ", ["name"]], /^\{name\} is unknown/],
    [
      "lacks a plural form",
      [["count"], " cards"],
      [cards(["one", "few", "other"])],
      /^the plural of \{count\} lacks many/,
    ],
  ])("reports a translation that %s", (_, en, ru, problem) => {
    const problems = translationProblems({ id: en as never }, { id: ru as never });
    expect(problems).toEqual([expect.stringMatching(problem)]);
  });

  it.each([
    ["the same argument in another place", [["title"], " deck"], ["Колода ", ["title"]]],
    ["a plural where English has a plain argument", [["count"], " cards"], [cards(allForms)]],
    ["a plural where English does not count", ["selected"], [cards(allForms)]],
  ])("accepts %s", (_, en, ru) => {
    expect(translationProblems({ id: en as never }, { id: ru as never })).toEqual([]);
  });

  it("finds an argument inside a plural form", () => {
    const en = { id: [["count", "plural", { other: ["#", " in ", ["title"]] }]] };
    expect(translationProblems(en as never, { id: [cards(allForms)] })).toEqual([
      expect.stringMatching(/^\{title\} is lost/),
    ]);
  });
});

describe("parseCompiledCatalog", () => {
  it("reads the messages of a file that Lingui compiled", () => {
    const messages = { "a+1": ["Deck ", ["title"]], b: 'Plain "quoted"' };
    const literal = JSON.stringify(JSON.stringify(messages));
    const file = `import type{Messages}from"@lingui/core";export const messages=JSON.parse(${literal})as Messages;`;
    expect(parseCompiledCatalog(file)).toEqual(messages);
  });
});

describe("unknownDesignSystemIds", () => {
  it("names an id that no lib catalog has, an app's own catalog included", () => {
    root = mkdtempSync(join(tmpdir(), "check-i18n-"));
    write("libs/app-react/locales/en/messages.po", 'msgid "nav.home"\nmsgstr "Home"');
    write("apps/web/locales/en/messages.po", 'msgid "web.only"\nmsgstr "Web"');
    write("apps/design-system/src/components/shell.tsx", "[msg`nav.home`, msg`nav.gone`, msg`web.only`]");

    expect(unknownDesignSystemIds(root, snapshotCatalogs(root))).toEqual([
      "apps/design-system/src/components/shell.tsx: nav.gone",
      "apps/design-system/src/components/shell.tsx: web.only",
    ]);
  });
});

describe("infoPlistProblems", () => {
  it("names a key that one locale lacks", () => {
    root = mkdtempSync(join(tmpdir(), "check-i18n-"));
    write("apps/mobile/locales/en/info-plist.json", '{ "ios": { "Network": "a", "Camera": "b" } }');
    write("apps/mobile/locales/ru/info-plist.json", '{ "ios": { "Network": "c" } }');
    expect(infoPlistProblems(root)).toEqual(["apps/mobile/locales/ru/info-plist.json: ios.Camera"]);

    write("apps/mobile/locales/ru/info-plist.json", '{ "ios": { "Camera": "d", "Network": "c" } }');
    expect(infoPlistProblems(root)).toEqual([]);
  });

  it("names every key for a locale without the file", () => {
    root = mkdtempSync(join(tmpdir(), "check-i18n-"));
    write("apps/mobile/locales/en/info-plist.json", '{ "ios": { "Network": "a" } }');
    write("apps/mobile/locales/ru/messages.po", "");
    expect(infoPlistProblems(root)).toEqual(["apps/mobile/locales/ru/info-plist.json: ios.Network"]);
  });
});
