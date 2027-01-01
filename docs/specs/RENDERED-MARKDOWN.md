# Rendered Markdown

## Scope

Covers what rendered markdown may contain, wherever the app renders it.
Does not cover formulas (MATH.md), or images, audio, and video in card content (MEDIA.md).
How the cards table shows a markdown field without formatting is in CARDS-TABLE.md (§Cells).

## What it is

Markdown is rendered in card preview, in lessons, and in assistant messages, including reasoning.
Rendering keeps the formatting and drops anything that could run code or reach the network on its own.

## Core model

- **Rendered markdown** — a markdown field or an assistant message, shown with its formatting
- **Card image** — an image kept by the app and placed in a card's content; see MEDIA.md

### Relationships

- Which fields are markdown is set by the template; see TEMPLATES.md.
- The stored text stays as it was written; rendering does not change it.

## Allowed Content

- Scripts and other active content are removed.
- Styles written into the content are removed; rendered markdown uses the app's own styles.
- Images show only when they are card images or come from the app itself.
  Where card images, audio, and video show is in MEDIA.md (§Where Media Shows).
  Images from other sites or embedded in the text are not shown; their alt text shows instead.
  Showing a card or a reply never contacts another site.
- Links stay clickable.
  In the desktop app, a web link opens in the system browser and the app window stays on the app.
  Other kinds of links do nothing in the desktop app.
  In the web app, a link follows normal browser behavior and leaves the app in the current tab.
  In the mobile app, a web link opens in the system browser, and other kinds of links do nothing.
- The HTML tags `<u>`, `<sub>`, `<sup>`, and `<ruby>` with `<rt>` and `<rp>` work in every app.
  Other HTML may look different in each app; the mobile app shows only its text.
  There, a base stays on one line with its reading, and a screen reader reads both.
- A fenced code block shows its syntax in color when its fence names a language the app knows.
  The language is the first word after the opening fence, such as `ts` or `python`.
  The app knows about eighty languages, and common short names such as `bash` and `py` count as their language.
  A block in markup such as HTML also colors the scripts and styles inside it.
  A block with no language, or one the app does not know, shows plain, and the app does not guess a language.
  The colors come from the color theme, light or dark, in every app.
  In assistant reasoning, code shows in the reasoning's muted color.
- Math written in TeX shows as formulas; see MATH.md.
- Links to app screens show only in assistant replies; see ASSISTANT-MESSAGES.md (§Message Content).
  Elsewhere such a link shows as its text.
