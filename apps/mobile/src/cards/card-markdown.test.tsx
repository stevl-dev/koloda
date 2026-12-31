import { DEFAULT_INTERFACE_SETTINGS } from "@koloda/app";
import { queryKeys } from "@koloda/core-react";
import { getClozeMarkdown } from "@koloda/srs";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import type * as ExpoImage from "expo-image";
import { Linking, Platform, StyleSheet } from "react-native";
import { LIGHT_PALETTES } from "../colors";
import { createMobileQueries } from "../host/queries";
import { MobileQueriesContext } from "../host/queries-context";
import { fakeFacade } from "../test/fake-facade";
import type { FakeFacadeOverrides } from "../test/fake-facade";
import { CardMarkdown } from "./card-markdown";
import type { CardMarkdownProps } from "./card-markdown";

let mockDecoded: { width: number; height: number } | null = null;

// WHY: jest-expo mocks expo-image's native module, so nothing decodes; the decode's result is faked here.
jest.mock("expo-image", () => ({
  ...jest.requireActual<typeof ExpoImage>("expo-image"),
  useImage: jest.fn(() => mockDecoded),
}));

const { useImage } = jest.requireMock<typeof ExpoImage>("expo-image");

const IMAGE_ID = "a".repeat(64);

// The stored file's path of an attachment, or undefined when the database lacks it.
type FilePath = (id: string) => Promise<string | undefined>;

async function renderCard(
  text: string,
  filePath: FilePath = jest.fn(),
  props: Omit<CardMarkdownProps, "text"> = {},
  overrides: FakeFacadeOverrides = {},
) {
  const getAttachmentFile = async (args: string) => {
    const path = await filePath((JSON.parse(args) as { id: string }).id);
    return JSON.stringify(path === undefined ? null : { path, mime: "image/png" });
  };
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  await render(
    <QueryClientProvider client={client}>
      <MobileQueriesContext.Provider value={createMobileQueries(fakeFacade({ getAttachmentFile, ...overrides }))}>
        <CardMarkdown text={text} {...props} />
      </MobileQueriesContext.Provider>
    </QueryClientProvider>,
  );
  return client;
}

describe("CardMarkdown", () => {
  beforeEach(() => {
    mockDecoded = { width: 640, height: 480 };
    jest.mocked(useImage).mockClear();
  });

  it("renders each block and inline token kind as native text", async () => {
    await renderCard(
      [
        "# Title",
        "",
        "Some *em*, **strong**, ~~gone~~, and `code` with an \\*escape\\* &amp; entity.",
        "",
        "- first",
        "- [x] done",
        "  1. nested",
        "",
        "> quoted",
        "",
        "| Word | Meaning |",
        "| --- | --- |",
        "| uno | one |",
        "",
        "---",
        "",
        "```",
        "block code",
        "```",
      ].join("\n"),
    );

    expect(screen.getByText("Title")).toBeTruthy();
    expect(screen.getByText("em")).toBeTruthy();
    expect(screen.getByText("strong")).toBeTruthy();
    expect(screen.getByText("gone")).toBeTruthy();
    expect(screen.getByText("code")).toBeTruthy();
    expect(screen.getByText(/with an \*escape\* & entity\./)).toBeTruthy();
    expect(screen.getByText("•")).toBeTruthy();
    expect(screen.getByText("first")).toBeTruthy();
    expect(screen.getByText("☑")).toBeTruthy();
    expect(screen.getByText("done")).toBeTruthy();
    expect(screen.getByText("1.")).toBeTruthy();
    expect(screen.getByText("nested")).toBeTruthy();
    expect(screen.getByText("quoted")).toBeTruthy();
    expect(screen.getByText("Meaning")).toBeTruthy();
    expect(screen.getByText("uno")).toBeTruthy();
    expect(screen.getByTestId("markdown-rule")).toBeTruthy();
    expect(screen.getByText("block code")).toBeTruthy();
  });

  it("opens a web link in the system browser only when tapped, leaves other links inert, and shows an app link as text", async () => {
    const openURL = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
    await renderCard("[site](https://example.com), [mail](mailto:a@b.c), and [decks](koloda:decks)");

    expect(screen.getAllByRole("link").map((link) => link.props.children)).toEqual([["site"], ["mail"]]);
    expect(openURL).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByText("site"));
    expect(openURL).toHaveBeenCalledWith("https://example.com");

    await fireEvent.press(screen.getByText("mail"));
    expect(openURL).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/, and decks/)).toBeTruthy();
    openURL.mockRestore();
  });

  it("opens an app link through its resolver, and shows one the resolver refuses as plain text", async () => {
    const open = jest.fn();
    const resolveAppLink = jest.fn((target: string) => (target === "decks" ? open : null));
    await renderCard("[Decks](koloda:decks) and [Hotkeys](koloda:settings/hotkeys)", jest.fn(), { resolveAppLink });

    expect(screen.getAllByRole("link").map((link) => link.props.children)).toEqual([["Decks"]]);
    await fireEvent.press(screen.getByText("Decks"));
    expect(open).toHaveBeenCalledTimes(1);
    expect(resolveAppLink).toHaveBeenCalledWith("settings/hotkeys");
    expect(screen.getByText(/and Hotkeys/)).toBeTruthy();
  });

  it("shows a card image from its stored file", async () => {
    const filePath = jest.fn((_id: string) => Promise.resolve(`/media/${IMAGE_ID}`));
    await renderCard(`Before\n\n![a cat](attachment:${IMAGE_ID})`, filePath);

    expect(await screen.findByTestId("card-image")).toBeTruthy();
    expect(useImage).toHaveBeenCalledWith(`file:///media/${IMAGE_ID}`, expect.anything());
    expect(filePath).toHaveBeenCalledWith(IMAGE_ID);
  });

  it("sizes a card image to its decoded size, no wider than the card", async () => {
    mockDecoded = { width: 800, height: 200 };
    await renderCard(`![a banner](attachment:${IMAGE_ID})`, () => Promise.resolve(`/media/${IMAGE_ID}`));

    const image = await screen.findByTestId("card-image");
    expect(StyleSheet.flatten(image.props.style)).toMatchObject({ width: 800, maxWidth: "100%", aspectRatio: 4 });
  });

  it("keeps a card image's place empty until it decodes", async () => {
    mockDecoded = null;
    await renderCard(`![a cat](attachment:${IMAGE_ID})`, () => Promise.resolve(`/media/${IMAGE_ID}`));

    expect(await screen.findByTestId("card-image-pending")).toBeTruthy();
    expect(screen.queryByTestId("card-image")).toBeNull();
    expect(screen.queryByText("a cat")).toBeNull();
  });

  it("shows the alt text of a card image that fails to decode", async () => {
    mockDecoded = null;
    await renderCard(`![a broken cat](attachment:${IMAGE_ID})`, () => Promise.resolve(`/media/${IMAGE_ID}`));
    // WHY: the empty place also shows while the file path loads, before any decode; the options are the decode's.
    await waitFor(() => expect(useImage).toHaveBeenCalled());

    const options = jest.mocked(useImage).mock.lastCall?.[1];
    await act(() => options?.onError?.(new Error("cannot decode"), () => {}));

    expect(screen.getByText("a broken cat")).toBeTruthy();
    expect(screen.queryByTestId("card-image-pending")).toBeNull();
  });

  it("shows a card image nested in emphasis, a link, or a table cell", async () => {
    const filePath = jest.fn((_id: string) => Promise.resolve(`/media/${IMAGE_ID}`));
    const image = `![a cat](attachment:${IMAGE_ID})`;
    await renderCard(
      [
        `*before ${image} after*`,
        "",
        `[linked ${image}](https://example.com)`,
        "",
        "| Picture |",
        "| --- |",
        `| ${image} |`,
      ].join("\n"),
      filePath,
    );

    expect(await screen.findAllByTestId("card-image")).toHaveLength(3);
    expect(screen.getByText("before")).toBeTruthy();
    expect(screen.getByText("after")).toBeTruthy();
    expect(screen.getByText("linked")).toBeTruthy();
  });

  it("shows an entity past the last code point as written", async () => {
    await renderCard("Bad &#99999999; and &#x110000; stay, &#65; decodes.");

    expect(screen.getByText("Bad &#99999999; and &#x110000; stay, A decodes.")).toBeTruthy();
  });

  it("shows the alt text of a card image the database lacks", async () => {
    await renderCard(`![a missing cat](attachment:${IMAGE_ID})`, () => Promise.resolve(undefined));

    expect(await screen.findByText("a missing cat")).toBeTruthy();
    expect(screen.queryByTestId("card-image")).toBeNull();
  });

  it("asks the engine for a missing image's bytes, and shows the image once they arrive", async () => {
    let path: string | undefined;
    const filePath = jest.fn((_id: string) => Promise.resolve(path));
    const syncRequestImages = jest.fn();
    const client = await renderCard(
      `![a cat](attachment:${IMAGE_ID})`,
      filePath,
      {},
      {
        syncRequestImages,
      },
    );

    expect(await screen.findByText("a cat")).toBeTruthy();
    expect(syncRequestImages).toHaveBeenCalledWith([IMAGE_ID]);

    path = `/media/${IMAGE_ID}`;
    await act(() => client.invalidateQueries({ queryKey: queryKeys.attachments.file(IMAGE_ID) }));

    expect(await screen.findByTestId("card-image")).toBeTruthy();
    expect(screen.queryByText("a cat")).toBeNull();
  });

  it("asks for no bytes of an image its stored file holds", async () => {
    const syncRequestImages = jest.fn();
    await renderCard(
      `![a cat](attachment:${IMAGE_ID})`,
      () => Promise.resolve(`/media/${IMAGE_ID}`),
      {},
      {
        syncRequestImages,
      },
    );

    expect(await screen.findByTestId("card-image")).toBeTruthy();
    expect(syncRequestImages).not.toHaveBeenCalled();
  });

  it("shows a card attachment as its alt text, asking for no file, where attachments do not show", async () => {
    const filePath = jest.fn((_id: string) => Promise.resolve(`/media/${IMAGE_ID}`));
    const syncRequestImages = jest.fn();
    await renderCard(
      `*See ![a cat](attachment:${IMAGE_ID}) here*`,
      filePath,
      { shouldShowAttachments: false },
      { syncRequestImages },
    );

    expect(screen.getByText("See a cat here")).toBeTruthy();
    expect(screen.queryByTestId("card-image")).toBeNull();
    expect(screen.queryByTestId("card-image-pending")).toBeNull();
    expect(filePath).not.toHaveBeenCalled();
    expect(syncRequestImages).not.toHaveBeenCalled();
  });

  it("never loads a remote or embedded image, and shows its alt text", async () => {
    const filePath = jest.fn();
    await renderCard("![remote](https://example.com/cat.png) ![embedded](data:image/png;base64,AAAA)", filePath);

    expect(screen.getByText(/remote/)).toBeTruthy();
    expect(screen.getByText(/embedded/)).toBeTruthy();
    expect(screen.queryByTestId("card-image")).toBeNull();
    expect(filePath).not.toHaveBeenCalled();
  });

  it("colors a code block's tokens by their kind, and leaves an unknown language plain", async () => {
    const { syntax } = LIGHT_PALETTES[DEFAULT_INTERFACE_SETTINGS.lightTheme]!;
    await renderCard(["```ts", 'const a = "x";', "```", "", "```klingon", "let b = 1;", "```"].join("\n"));

    expect(screen.getByText("const")).toHaveStyle({ color: syntax.keyword });
    expect(screen.getByText('"x"')).toHaveStyle({ color: syntax.string });
    expect(screen.getByText("let b = 1;")).toBeTruthy();
    expect(screen.queryByText("let")).toBeNull();
  });

  describe("math", () => {
    type Formula = { latex: string; color: string; fontSize: number; displayMode: boolean };
    const formulas = () =>
      screen
        .root!.queryAll((node) => typeof node.props.latex === "string")
        .map((node) => node.props as unknown as Formula);
    const { text, link } = LIGHT_PALETTES[DEFAULT_INTERFACE_SETTINGS.lightTheme]!;

    it("draws formulas in the size and color of the text around them", async () => {
      await renderCard(String.raw`# T \(a\)` + "\n\n" + String.raw`x \(b_1*c*d\) [\(e\)](https://a.example)`);

      expect(formulas()).toEqual([
        expect.objectContaining({ latex: "a", fontSize: 26, color: text, displayMode: false }),
        expect.objectContaining({ latex: "b_1*c*d", fontSize: 16, color: text, displayMode: false }),
        expect.objectContaining({ latex: "e", fontSize: 16, color: link, displayMode: false }),
      ]);
    });

    it("takes a display formula out of its text, even where attachments do not show", async () => {
      await renderCard("one **two $$x$$ three**\n\n\\[\ny\n\\]", undefined, { shouldShowAttachments: false });

      expect(formulas().map(({ latex, displayMode }) => [latex.trim(), displayMode])).toEqual([
        ["x", true],
        ["y", true],
      ]);
      expect(screen.getByText("one two ")).toBeTruthy();
      expect(screen.getByText(" three")).toBeTruthy();
    });

    it("scrolls an inline formula wider than the card on a line of its own", async () => {
      await renderCard(String.raw`a \(bcdefghijk\) z`);
      expect(screen.queryByLabelText("bcdefghijk")).toBeNull();

      const root = screen.root!;
      await fireEvent(root, "layout", { nativeEvent: { layout: { width: 99 } } });

      expect(screen.getByLabelText("bcdefghijk")).toBeTruthy();
      expect(formulas().map(({ latex, displayMode }) => [latex, displayMode])).toEqual([["bcdefghijk", false]]);
    });

    it("reads a formula to a screen reader as its TeX", async () => {
      await renderCard(getClozeMarkdown(String.raw`so **\(a_1\)** is {{c1::\(b\)}}` + "\n\n$$c$$", 1, "back"));

      expect(screen.getByLabelText("so a_1 is b")).toBeTruthy();
      expect(screen.getByLabelText("c")).toBeTruthy();
    });

    it("reads each part of a line with formulas once, as it shows", async () => {
      await renderCard(
        [
          String.raw`## 2. The \(L\) norm`,
          String.raw`**a \(b\) $$c$$ d \(e\)**`,
          String.raw`\(f\) &lt; <i>g</i> ![h](attachment:${IMAGE_ID})`,
        ].join("\n\n"),
        undefined,
        { shouldShowAttachments: false },
      );

      for (const label of ["2. The L norm", "a b ", "c", " d e", "f < g h"]) {
        expect(screen.getByLabelText(label)).toBeTruthy();
      }
    });

    it("shows a formula it cannot read as its source", async () => {
      await renderCard(String.raw`see \(\frac{a\) and \(b\)`);

      expect(screen.getByText(/\\\(\\frac\{a\\\)/)).toBeTruthy();
      expect(formulas().map(({ latex }) => latex)).toEqual(["b"]);
    });

    it("colors a cloze deletion inside a formula, and one around it", async () => {
      await renderCard(getClozeMarkdown(String.raw`\(x={{c1::y}}\) {{c1::a \(z\) b}}`, 1, "back"));

      expect(formulas().map(({ latex, color }) => [latex, color])).toEqual([
        [String.raw`x=\textcolor{${link}}{y}`, text],
        ["z", link],
      ]);
    });
  });

  it("drops raw HTML tags and shows their text, with no blank lines around a block", async () => {
    await renderCard("Inline <b>bold</b> tag.\n\n<div>\n  <p>Block <i>html</i></p>\n</div>\n");

    expect(screen.getByText("Inline bold tag.")).toBeTruthy();
    // WHY: the default normalizer trims the blank lines this looks for.
    expect(screen.getByText("Block html", { normalizer: (text) => text })).toBeTruthy();
  });

  describe("inline tags", () => {
    const hidden = { includeHiddenElements: true };
    const styleOf = (text: string) => StyleSheet.flatten(screen.getByText(text, hidden).props.style);
    const palette = LIGHT_PALETTES[DEFAULT_INTERFACE_SETTINGS.lightTheme]!;
    const { link } = palette;

    afterEach(() => jest.restoreAllMocks());

    it("underlines, and keeps a strikethrough around the underline", async () => {
      await renderCard("<u>under</u> and ~~gone <U>both</U>~~");

      expect(styleOf("under").textDecorationLine).toBe("underline");
      expect(styleOf("both").textDecorationLine).toBe("underline line-through");
    });

    it("draws scripts smaller and shifted, in the style of the text around them", async () => {
      await renderCard("**H<sub>2</sub>O** and [x<sup>3</sup>](https://example.com)\n\n# y<sup>4</sup>");

      const shift = (text: string) =>
        StyleSheet.flatten(screen.getByText(text, hidden).parent!.props.style).transform[0].translateY;
      expect(styleOf("2")).toMatchObject({ fontSize: 12, fontWeight: "700" });
      expect(styleOf("3")).toMatchObject({ fontSize: 12, color: link });
      expect(styleOf("4")).toMatchObject({ fontSize: 19.5, fontWeight: "700" });
      expect(shift("2")).toBeGreaterThan(0);
      expect(shift("3")).toBeLessThan(0);
    });

    it("draws each reading above its own base, in taller lines", async () => {
      await renderCard("<ruby>漢<rp>(</rp><rt>かん</rt><rp>)</rp>字<rt>じ</ruby>です\n\nplain");

      const rows = (text: string) =>
        screen.getByText(text, hidden).parent!.children.map((row) => (typeof row === "string" ? row : row.children));
      expect(rows("漢")).toEqual([["かん"], ["漢"]]);
      expect(rows("字")).toEqual([["じ"], ["字"]]);
      expect(styleOf("かん").fontSize).toBe(8);
      expect(StyleSheet.flatten(screen.getByLabelText("漢かん字じです").props.style).lineHeight).toBe(32);
      expect(styleOf("plain").lineHeight).toBe(24);
    });

    it("leaves the height of lines with ruby to the font where Android enlarges text", async () => {
      jest.replaceProperty(Platform, "OS", "android");
      // WHY: nothing sets the text size, since Jest's window already has a font scale of 2.
      await renderCard("<ruby>漢<rt>かん</rt></ruby>");

      expect(StyleSheet.flatten(screen.getByLabelText("漢かん").props.style).lineHeight).toBeUndefined();
    });

    it.each([
      ["a list item", "- <ruby>漢<rt>かん</rt></ruby>", "•"],
      ["a task", "- [x] <ruby>漢<rt>かん</rt></ruby>", "☑"],
    ])("sets the marker of %s on the baseline of its ruby", async (_name, markdown, marker) => {
      await renderCard(markdown);

      expect(StyleSheet.flatten(screen.getByText(marker).parent!.props.style).alignItems).toBe("baseline");
    });

    it("reads a line with scripts or ruby once, as its text", async () => {
      await renderCard("**H<sub>2</sub>O**, <ruby>水<rp>(</rp><rt>みず</rt><rp>)</rp></ruby> &amp; <u>ice</u>");

      expect(screen.getByLabelText("H2O, 水みず & ice")).toBeTruthy();
      expect(screen.queryByText("2")).toBeNull();
      expect(screen.queryByText("みず")).toBeNull();
    });

    it.each([
      ["a tag left open", "a <sub>b *c*", "abc"],
      ["a closing tag alone", "a</sup> b</ruby> c", "abc"],
      ["tags that cross", "a <sub>b <sup>c</sub> d</sup> e", "abcde"],
      ["tags that cross emphasis", "**<u>a** b</u> c", "abc"],
      ["a ruby and a parenthesis left open", "<ruby>a<rp>(b c", "a(bc"],
      ["a reading outside a ruby", "a <rt>b</rt> c", "abc"],
      ["a reading without a base", "<ruby><rt>a</rt></ruby> b", "ab"],
    ])("loses no text to %s", async (_name, markdown, text) => {
      await renderCard(markdown);

      const read = (node: unknown): string => {
        if (typeof node === "string") return node;
        if (Array.isArray(node)) return node.map(read).join("");
        return node ? read((node as { children: unknown }).children) : "";
      };
      expect(read(screen.toJSON()).replace(/\s/g, "")).toBe(text);
    });

    it("highlights a cloze deletion in a base alone, and one around a script", async () => {
      await renderCard(
        getClozeMarkdown("<ruby>{{c1::漢字}}<rt>かんじ</rt></ruby> {{c1::x<sup>2</sup>}} end", 1, "back"),
      );

      expect(styleOf("漢字").color).toBe(link);
      expect(styleOf("かんじ").color).toBe(palette.text);
      expect(styleOf("2").color).toBe(link);
      expect(screen.getByLabelText("漢字かんじ x2 end")).toBeTruthy();
    });

    it.each([
      ["all of it", "{{c1::<ruby>\n漢字\n<rt>かんじ</rt>\n</ruby>}}"],
      ["its reading", "<ruby>\n漢字\n{{c1::<rt>かんじ</rt>}}\n</ruby>"],
    ])("drops the line breaks in a ruby where a cloze deletion holds %s", async (_name, source) => {
      await renderCard(getClozeMarkdown(source, 1, "back"));

      expect(screen.getByLabelText("漢字かんじ")).toBeTruthy();
      expect(styleOf("かんじ").color).toBe(link);
    });

    it("shows a card image inside a tag, with the text on both sides", async () => {
      await renderCard(`<u>before ![pic](attachment:${IMAGE_ID}) after</u>`, () => Promise.resolve("/media/pic"));

      expect(await screen.findByLabelText("pic")).toBeTruthy();
      expect(styleOf("before ").textDecorationLine).toBe("underline");
      expect(styleOf(" after").textDecorationLine).toBe("underline");
    });

    it("draws the tags in a block of raw HTML", async () => {
      await renderCard("<ruby>\n漢字\n<rt>かんじ</rt>\n</ruby>\n\n<div>H<sub>2</sub>O</div>");

      expect(styleOf("かんじ").fontSize).toBe(8);
      expect(styleOf("2").fontSize).toBe(12);
    });
  });
});
