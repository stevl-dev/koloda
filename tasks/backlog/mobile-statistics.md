# Statistics on the phone

The mobile app has no Statistics page (`docs/specs/STATISTICS.md` §Mobile App).
Its assistant already reads the figures through the `get_statistics` host command
(`crates/koloda-host/src/commands.rs`), so the data path exists and no data changes.
On the phone, an assistant link to the Statistics screen shows as plain text
(`apps/mobile/src/components/app-links.ts`).

## Shape

- A Statistics screen with the desktop's filters and sections: activity, retention, forecast, collection, time.
- Charts drawn with native components; the desktop's charts render to the DOM and do not run on the phone.
- The assistant's Statistics link opens it.

## Open questions

- Chart library, or charts drawn by hand; bundle size and theme colors.
- Which sections fit a narrow screen, and in what order.
- Order against `statistics-parity`: build the phone page before or after the new figures,
  so the figures are designed once for both screens.
