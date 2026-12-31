import {
  ATTACHMENT_REF_PATTERN,
  CLOZE_MARK_CLOSE,
  CLOZE_MARK_OPEN,
  CLOZE_MARK_SPLIT,
  getMathTex,
  mathMarkdown,
  tokenizeCode,
} from "@koloda/srs";
import type { MathToken } from "@koloda/srs";
import { Marked } from "marked";
import type { Token, Tokens } from "marked";
import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import { Linking, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import type { StyleProp, TextStyle } from "react-native";
import { getTexMetrics, RaTeXView } from "ratex-react-native";
import { CardAttachment } from "./card-attachment";
import { SideScroll } from "./side-scroll";
import type { AppColors } from "../colors";
import { useAppColors } from "../colors";

// INVARIANT: only the math rules and default options, as `libs/srs` parses card markdown, so the phone reads the same tokens as desktop.
const cardMarkdown = new Marked(mathMarkdown);

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

// WHY: marked keeps entities as written, and a browser decodes them on display; native text does not.
function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (entity, name: string) => {
    if (name[0] === "#") {
      const code = name[1] === "x" || name[1] === "X" ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
      // WHY: `String.fromCodePoint` throws past the last code point; such an entity shows as written.
      return Number.isNaN(code) || code > 0x10ffff ? entity : String.fromCodePoint(code);
    }
    return ENTITIES[name.toLowerCase()] ?? entity;
  });
}

// INVARIANT: raw HTML shows as its text with the tags dropped; nothing in it renders or loads.
function stripTags(html: string): string {
  return decodeEntities(html.replace(/<[^>]*>/g, ""));
}

// WHY: only web links leave the app (docs/specs/CARDS.md §Rendered Markdown); other schemes do nothing.
function isWebLink(href: string): boolean {
  return /^https?:\/\//i.test(href.trim());
}

function attachmentId(token: Token): string | null {
  if (token.type !== "image") return null;
  return ATTACHMENT_REF_PATTERN.exec((token as Tokens.Image).href)?.[1] ?? null;
}

const APP_LINK_SCHEME = "koloda:";

type Context = {
  colors: AppColors;
  resolveAppLink?: CardMarkdownProps["resolveAppLink"];
  shouldShowAttachments: boolean;
  // WHY: a deletion's marks can sit in different tokens, so the walk, which reads in text order, carries this.
  cloze: { isInside: boolean };
  fontSize: number;
  /** The width the text has, which an inline formula must fit. */
  width: number;
};

// The text with `getClozeMarkdown`'s marks taken out and what is between them highlighted.
function paintCloze(text: string, { cloze, colors }: Context): ReactNode {
  const parts = text.split(CLOZE_MARK_SPLIT);
  if (parts.length === 1 && !cloze.isInside) return text;
  return parts.map((part, i) => {
    if (part === CLOZE_MARK_OPEN || part === CLOZE_MARK_CLOSE) {
      cloze.isInside = part === CLOZE_MARK_OPEN;
      return null;
    }
    if (!cloze.isInside || !part) return part;
    return (
      <Text key={i} style={[styles.strong, { color: colors.link }]}>
        {part}
      </Text>
    );
  });
}

// The formula, or its source when RaTeX cannot read it.
function renderMath(token: MathToken, context: Context, key: number): ReactNode {
  const { colors, cloze, fontSize } = context;
  const { isDisplay } = token;
  const isScrolling = isScrollingMath(token, context);
  const tex = getMathTex(token.raw, cloze.isInside, colors.link);
  // WHY: RaTeX does not take the color of the text around it.
  const color = tex.isWholeDeletion ? colors.link : colors.text;
  // WHY: the metrics are null at once for TeX that RaTeX cannot read; its error event would come a frame late.
  const latex = [tex.highlighted, tex.plain].find(
    (candidate) => candidate !== null && getTexMetrics(candidate, fontSize, isDisplay, color),
  );
  if (!latex) {
    const source = paintCloze(token.raw.trim(), context);
    return isScrolling ? (
      <Text key={key} style={[styles.body, { color: colors.text }]}>
        {source}
      </Text>
    ) : (
      source
    );
  }
  cloze.isInside = tex.isInsideCloze;
  const formula = { latex, fontSize, color, displayMode: isDisplay };
  if (!isScrolling) return <RaTeXView key={key} {...formula} style={styles.inlineMath} />;
  return (
    <SideScroll key={key} contentContainerStyle={isDisplay && styles.displayMath}>
      <View accessible accessibilityLabel={tex.plain.trim()}>
        <RaTeXView {...formula} />
      </View>
    </SideScroll>
  );
}

function renderInline(tokens: Token[], context: Context): ReactNode[] {
  const { colors } = context;
  return tokens.map((token, i) => {
    switch (token.type) {
      case "text": {
        const { tokens: children, text } = token as Tokens.Text;
        return children ? renderInline(children, context) : paintCloze(decodeEntities(text), context);
      }
      case "math":
        return renderMath(token as MathToken, context, i);
      case "escape":
        return paintCloze((token as Tokens.Escape).text, context);
      case "strong":
        return (
          <Text key={i} style={styles.strong}>
            {renderInline((token as Tokens.Strong).tokens, context)}
          </Text>
        );
      case "em":
        return (
          <Text key={i} style={styles.em}>
            {renderInline((token as Tokens.Em).tokens, context)}
          </Text>
        );
      case "del":
        return (
          <Text key={i} style={styles.del}>
            {renderInline((token as Tokens.Del).tokens, context)}
          </Text>
        );
      case "codespan":
        return (
          <Text key={i} style={[styles.code, { backgroundColor: colors.codeBackground }]}>
            {paintCloze((token as Tokens.Codespan).text, context)}
          </Text>
        );
      case "link": {
        const { href, tokens: children } = token as Tokens.Link;
        const linkContext = { ...context, colors: { ...colors, text: colors.link } };
        // WHY: app-screen links show only in assistant replies; elsewhere such a link is its text (CARDS.md
        // §Rendered Markdown).
        if (href.startsWith(APP_LINK_SCHEME)) {
          const open = context.resolveAppLink?.(href.slice(APP_LINK_SCHEME.length));
          if (!open) return renderInline(children, context);
          return (
            <Text key={i} accessibilityRole="link" style={{ color: colors.link }} onPress={open}>
              {renderInline(children, linkContext)}
            </Text>
          );
        }
        return (
          <Text
            key={i}
            accessibilityRole="link"
            style={{ color: colors.link }}
            onPress={isWebLink(href) ? () => void Linking.openURL(href.trim()) : undefined}
          >
            {renderInline(children, linkContext)}
          </Text>
        );
      }
      case "image":
        // WHY: `renderRuns` lifts a card attachment out of the run unless attachments show as alt text; any other image
        // never loads, so its alt shows.
        return decodeEntities((token as Tokens.Image).text);
      case "html":
        return paintCloze(stripTags((token as Tokens.HTML).text), context);
      case "br":
        return "\n";
      default:
        return paintCloze(
          "text" in token && typeof token.text === "string" ? decodeEntities(token.text) : token.raw,
          context,
        );
    }
  });
}

// WHY: RaTeX shrinks an inline formula wider than its line, and the line still cuts it off, so a wide one scrolls on a
// line of its own.
function isScrollingMath(token: Token, { fontSize, width }: Context): token is MathToken {
  if (token.type !== "math") return false;
  const { raw, isDisplay } = token as MathToken;
  if (isDisplay) return true;
  const metrics = getTexMetrics(getMathTex(raw, false, "").plain, fontSize, false);
  return metrics !== null && metrics.width > width;
}

// WHY: a drawn formula is a blank to a screen reader, so a run that holds one is read with its TeX.
function mathLabel(run: Token[]): string | undefined {
  let hasMath = false;
  // The text `renderInline` shows. The source of a token does not tell it: a parent that `liftBlocks` split keeps all of
  // its own in every part.
  const read = (token: Token): string => {
    if (token.type === "math") {
      hasMath = true;
      return (token as MathToken).text;
    }
    if (token.type === "br") return "\n";
    if (token.type === "html") return stripTags((token as Tokens.HTML).text);
    if (token.type !== "image" && "tokens" in token && token.tokens) return token.tokens.map(read).join("");
    return "text" in token && typeof token.text === "string" ? decodeEntities(token.text) : token.raw;
  };
  const label = run.map(read).join("").replaceAll(CLOZE_MARK_OPEN, "").replaceAll(CLOZE_MARK_CLOSE, "");
  return hasMath ? label : undefined;
}

// WHY: a card image, audio, or video reference, or a scrolling formula, may sit inside emphasis or a link, where native
// text cannot hold it.
// Its parent splits into the part before it and the part after it, so the block reaches the run's top level.
function liftBlocks(tokens: Token[], isBlock: (token: Token) => boolean): Token[] {
  return tokens.flatMap((token) => {
    if (isBlock(token) || !("tokens" in token) || !token.tokens) return [token];
    const children = liftBlocks(token.tokens, isBlock);
    if (!children.some(isBlock)) return [token];
    const parts: Token[] = [];
    let run: Token[] = [];
    const flush = () => {
      if (run.length > 0) parts.push({ ...token, tokens: run } as Token);
      run = [];
    };
    for (const child of children) {
      if (isBlock(child)) {
        flush();
        parts.push(child);
      } else {
        run.push(child);
      }
    }
    flush();
    return parts;
  });
}

// WHY: native text cannot hold an image, a player, or a scrolling formula, so each splits its paragraph into text runs
// around it.
function renderRuns(tokens: Token[], outer: Context, style: StyleProp<TextStyle>): ReactNode {
  const context = { ...outer, fontSize: StyleSheet.flatten(style)?.fontSize ?? outer.fontSize };
  const isBlock = (token: Token) =>
    isScrollingMath(token, context) || (context.shouldShowAttachments && attachmentId(token) !== null);
  const parts: ReactNode[] = [];
  let run: Token[] = [];
  const flush = () => {
    if (run.length === 0) return;
    parts.push(
      <Text key={parts.length} style={[{ color: context.colors.text }, style]} accessibilityLabel={mathLabel(run)}>
        {renderInline(run, context)}
      </Text>,
    );
    run = [];
  };
  for (const token of liftBlocks(tokens, isBlock)) {
    if (!isBlock(token)) {
      run.push(token);
      continue;
    }
    flush();
    if (isScrollingMath(token, context)) {
      parts.push(renderMath(token, context, parts.length));
      continue;
    }
    parts.push(
      <CardAttachment
        key={parts.length}
        id={attachmentId(token)!}
        alt={decodeEntities((token as Tokens.Image).text)}
        color={context.colors.text}
      />,
    );
  }
  flush();
  return parts.length === 1 ? parts[0] : <View style={styles.runs}>{parts}</View>;
}

function renderBlocks(tokens: Token[], context: Context): ReactNode[] {
  const { colors } = context;
  return tokens.map((token, i) => {
    switch (token.type) {
      case "space":
      case "def":
      case "checkbox":
        return null;
      case "heading": {
        const { depth, tokens: children } = token as Tokens.Heading;
        return <View key={i}>{renderRuns(children, context, [styles.heading, HEADING_SIZES[depth - 1]])}</View>;
      }
      case "paragraph":
        return <View key={i}>{renderRuns((token as Tokens.Paragraph).tokens, context, styles.body)}</View>;
      case "text": {
        const { tokens: children, text } = token as Tokens.Text;
        return <View key={i}>{renderRuns(children ?? [{ type: "text", raw: text, text }], context, styles.body)}</View>;
      }
      case "code": {
        const { text, lang } = token as Tokens.Code;
        return (
          <View key={i} style={[styles.codeBlock, { backgroundColor: colors.codeBackground }]}>
            <Text style={[styles.mono, { color: colors.text }]}>
              {tokenizeCode(text, lang).map(({ className, value }, n) =>
                className ? (
                  <Text key={n} style={{ color: colors.syntax[className] }}>
                    {paintCloze(value, context)}
                  </Text>
                ) : (
                  paintCloze(value, context)
                ),
              )}
            </Text>
          </View>
        );
      }
      case "blockquote":
        return (
          <View key={i} style={[styles.quote, { borderLeftColor: colors.border }]}>
            {renderBlocks((token as Tokens.Blockquote).tokens, {
              ...context,
              colors: { ...colors, text: colors.muted },
              width: context.width - QUOTE_INSET,
            })}
          </View>
        );
      case "list": {
        const { items, ordered, start } = token as Tokens.List;
        const first = typeof start === "number" ? start : 1;
        return (
          <View key={i} style={styles.list}>
            {items.map((item, n) => (
              <View key={n} style={styles.item}>
                <Text style={[styles.body, styles.marker, { color: colors.text }]}>
                  {item.task ? (item.checked ? "☑" : "☐") : ordered ? `${first + n}.` : "•"}
                </Text>
                <View style={styles.itemBody}>
                  {renderBlocks(item.tokens, { ...context, width: context.width - LIST_INSET })}
                </View>
              </View>
            ))}
          </View>
        );
      }
      case "table": {
        const { header, rows } = token as Tokens.Table;
        return (
          <View key={i} style={[styles.table, { borderColor: colors.border }]}>
            {[header, ...rows].map((cells, r) => (
              <View key={r} style={[styles.row, r > 0 && { borderTopColor: colors.border, borderTopWidth: 1 }]}>
                {cells.map((cell, c) => (
                  <View key={c} style={styles.cell}>
                    {renderRuns(cell.tokens, { ...context, width: context.width / cells.length - CELL_INSET }, [
                      styles.body,
                      r === 0 && styles.strong,
                    ])}
                  </View>
                ))}
              </View>
            ))}
          </View>
        );
      }
      case "math":
        return renderMath(token as MathToken, context, i);
      case "hr":
        return <View key={i} testID="markdown-rule" style={[styles.hr, { backgroundColor: colors.border }]} />;
      case "html": {
        const text = stripTags((token as Tokens.HTML).text).trim();
        return text ? (
          <Text key={i} style={[styles.body, { color: colors.text }]}>
            {paintCloze(text, context)}
          </Text>
        ) : null;
      }
      default:
        return (
          <Text key={i} style={[styles.body, { color: colors.text }]}>
            {token.raw}
          </Text>
        );
    }
  });
}

export type CardMarkdownProps = {
  text: string;
  /** Opens a `koloda:` link's target; null, or no resolver, shows the link as its text. */
  resolveAppLink?: (target: string) => (() => void) | null;
  /** False shows a card image, audio, or video reference as its alt text, as assistant messages do (MEDIA.md §Where
   * Media Shows). */
  shouldShowAttachments?: boolean;
};

export function CardMarkdown({ text, resolveAppLink, shouldShowAttachments = true }: CardMarkdownProps) {
  const colors = useAppColors();
  const tokens = useMemo(() => cardMarkdown.lexer(text), [text]);
  // WHY: the window's width stands in for one frame, until the layout gives the card's own.
  const window = useWindowDimensions();
  const [width, setWidth] = useState(window.width);
  const context = {
    colors,
    width,
    resolveAppLink,
    shouldShowAttachments,
    cloze: { isInside: false },
    fontSize: styles.body.fontSize,
  };
  return (
    <View style={styles.root} onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}>
      {renderBlocks(tokens, context)}
    </View>
  );
}

// What each block takes of the width, from its styles below.
const QUOTE_INSET = 13;
const LIST_INSET = 24;
const CELL_INSET = 14;

const HEADING_SIZES = [
  { fontSize: 26 },
  { fontSize: 22 },
  { fontSize: 19 },
  { fontSize: 17 },
  { fontSize: 16 },
  {
    fontSize: 15,
  },
];

const styles = StyleSheet.create({
  root: { gap: 10 },
  runs: { gap: 8 },
  body: { fontSize: 16, lineHeight: 24 },
  heading: { fontWeight: "700" },
  strong: { fontWeight: "700" },
  em: { fontStyle: "italic" },
  del: { textDecorationLine: "line-through" },
  mono: { fontFamily: "monospace", fontSize: 14 },
  code: { fontFamily: "monospace", fontSize: 14 },
  codeBlock: { padding: 10, borderRadius: 6 },
  quote: { borderLeftWidth: 3, paddingLeft: 10, gap: 8 },
  list: { gap: 4 },
  item: { flexDirection: "row", gap: 6 },
  marker: { minWidth: 18 },
  itemBody: { flex: 1, gap: 4 },
  table: { borderWidth: 1, borderRadius: 4 },
  row: { flexDirection: "row" },
  cell: { flex: 1, padding: 6 },
  hr: { height: 1 },
  inlineMath: { alignSelf: "baseline" },
  displayMath: { flexGrow: 1, justifyContent: "center" },
});
