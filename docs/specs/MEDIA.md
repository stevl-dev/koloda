# Media

## Scope

Covers media in card content, images, audio, and video: inserting files, embedding links, accepted files, where media
shows, and cleanup.
What rendered markdown may contain in general is in RENDERED-MARKDOWN.md (§Allowed Content).
Card content, adding, and editing are in ENTRIES.md.
How media reaches the user's other devices, including when a missing file shows up, is in SYNC.md.

## What it is

A card can show images.
The user inserts an image into a markdown field while adding or editing a card.
The app keeps its own copy of the image.
The image shows without a network connection and does not change when the original file changes or disappears.
The field's text holds a short reference to that copy, written as a markdown image.
In the desktop app, a card can also hold audio and video files, inserted, stored, and referenced the same way.

## Core model

- **Image** — a picture the app stored from a file the user inserted
- **Image reference** — the markdown image in a field's text that points at a stored image
- **Alt text** — the text an image reference carries; it shows wherever the image cannot
- **Audio and video** — sound and video files the desktop app stored from files the user inserted; their references
  are written like an image's

### Relationships

- Identical files are stored once; inserting the same file again reuses the stored image.
- A stored image never changes after it is stored.
- An image reference works in any card's markdown field, including one it was copied into.

## Inserting Images

Only markdown fields offer image insertion, in the add-card dialog and on the card details view.

The user can:

- paste image data, such as a screenshot or an image copied in a browser
- drop one or more image files onto the field
- pick one or more image files with the field's insert image button

Each accepted image is stored, and its reference is inserted at the cursor, replacing any selected text.
Images inserted together keep the order they were pasted, dropped, or picked, one per line.
The cursor ends up after the last inserted reference.

The alt text of a dropped or picked image is its file name without the extension.
A pasted image gets empty alt text.

The clipboard can hold an image together with other content, as when a browser copies an image from a page.
Then the image is inserted and the rest is ignored.
Pasting plain text and dropping files that are not images, audio, or video behave as in any text field.

An image is stored when it is inserted, before the card is saved.
If the card is never saved, the image is removed later; see §Cleanup.

### Audio and Video

In the desktop app, pasting, dropping, and picking insert audio and video files too, by the same rules.
There the button is named insert file, and its picker offers images, audio, and video.
An audio or video reference is written like an image's, and gets its alt text the same way.
The app copies the file without loading it whole, so a large video does not slow the editor.
In the desktop app an image is copied the same way, so a large image does not slow the editor either.

In the web app, an audio or video file shows an error that says audio and video need the desktop app, and inserts
nothing; its picker offers images only.

## Embedding Images From Links

In the desktop app, the user can turn a pasted image link into a stored image.

- Pasting a single web link (http or https) into a markdown field pastes it as text, as usual.
- An embed image action then appears on that field until the field is edited again.
- Embedding downloads the image once and stores it like an inserted image.
  The pasted link is replaced with the image's reference.
  The alt text is the last part of the link's path, without the extension.
- A link to something that is not an accepted image shows the format or size error; the link stays as text.
- A link that cannot be downloaded shows a download error; the link stays as text.
  That covers no connection, no answer in time, and an error from the site.
- The download sends none of the app's own data, such as cookies.
- Once embedded, showing the image never contacts the site again.

In the web app, a pasted link always stays text, and no embed action appears.
Embedding takes images only: a link to an audio or video file shows the format error.

## Formats and Size

Accepted formats:

- PNG
- JPEG
- GIF
- WebP
- AVIF
- SVG, in the desktop app

Audio, in the desktop app:

- MP3
- M4A (AAC)
- AAC
- Ogg (Vorbis or Opus)
- WAV
- FLAC
- WebM with sound alone

Video, in the desktop app:

- MP4
- WebM
- MOV

The format is recognized from the file's contents, never from its name.
Video formats not listed, such as MKV or AVI, are not accepted.
A WebM is audio when it holds sound tracks alone; one with a video track, or one the app cannot tell, is a video.
An SVG is accepted only as a drawing of its own, in the SVG namespace.
A web page that holds an SVG, an SVG without that namespace, and a compressed SVG (`.svgz`) are not accepted.
In the web app, an SVG shows the format error.
In the desktop app, an image can be at most 100 MB, an audio file 100 MB, and a video 500 MB.
In the web app, an image can be at most 5 MB.

A rejected file shows an error on that field and inserts nothing.
The error says whether the format is not accepted or the file is too large.
When several files are inserted together, the accepted ones are inserted and an error shows for the rest.

The app stores the original file unchanged; it does not resize, recompress, or convert it.
The stored copy keeps the file's metadata, such as where and when a photo was taken.

## Where Media Shows

An image reference shows its image in card preview and in lessons.
The mobile app's card view shows it too.
While the image loads, its place stays empty.
If the stored image is missing or cannot be read, the alt text shows instead.
An SVG stays sharp at any size.
Showing it runs none of its scripts and loads nothing from another site.
On the phone, an SVG may look different from the desktop app: some filters, styles, and fonts are not drawn there.
On the phone, an image that has not downloaded yet shows its alt text until it arrives, and then the image replaces
it; SYNC.md (§Platform Availability) says when images download.

Elsewhere the reference does not show an image:

- In the card editor, it shows as the raw text of the field.
- In the cards table, it shows as an icon of its kind, without its alt text: an image, audio, or video icon.
  A reference whose file the device does not have yet shows the image icon.
- In assistant messages, it shows its alt text.

In the desktop app, an audio or video reference shows a player in card preview and in lessons:

- Audio gets a sound player, and video a video player no wider than the field.
- The player is labeled with the reference's alt text.
- Nothing plays until the user presses play.
  Space, Enter, and the grade keys keep their lesson meaning while the player has focus; see LESSONS.md (§Hotkeys).
- A file that is missing, or one the app cannot play, such as a video codec it cannot decode, shows the alt text.
- A file sync brings in later replaces the alt text with its player, as an image does.

On the phone, an audio or video reference shows a player in the card view, in its preview, and in lessons:

- Audio gets a play and pause button, with the alt text and how far it has played out of its length.
  Once it has played to its end, play starts it over.
- Video gets a player with the phone's own controls, as wide as the card and shaped like the video.
- Nothing plays until the user presses play.
- A file that has not downloaded yet shows its alt text until it arrives, and then the player replaces it; SYNC.md
  (§Platform Availability) says when audio and video download.
- A file the phone cannot play shows the alt text.

In the web app, an audio or video reference shows its alt text.

Showing media never contacts another site and works offline.
Other images follow RENDERED-MARKDOWN.md (§Allowed Content).

## Cleanup

Only entry text keeps a stored image.
Once per app session, shortly after the app opens, the app removes stored images that no entry references.

- Only images inserted more than 24 hours earlier are removed; inserting a stored image again restarts its day.
  An image inserted into a card not saved yet, in this window or another tab, is kept for at least a day.
- Nothing is removed while the app is still downloading a synced space; the next session after that cleans up.
- Removing a reference, or deleting its entry, does not remove the image right away.
- Assistant conversations do not keep a card image.
  Files attached in the assistant are stored apart; see ASSISTANT-CONVERSATIONS.md (§What Doesn't Get Saved).
- A reference to a removed image shows its alt text.
- Cleanup happens without any notice; if it fails, nothing is shown and it runs again next session.
