# @koloda/srs

SRS domain logic: zod schemas, FSRS integration, lesson/review rules,
and markdown helpers.
Framework-agnostic — no React, no DB access, no conversation state.

## Where it sits

Consumed by `@koloda/db-sqlite` (repo validation), `@koloda/srs-react`,
`@koloda/assistant-react`, `@koloda/core-react` (query types), and app query layers.
Depends on `@koloda/app`.
Desktop mirrors live in `crates/koloda/src/domain/`; keep TS and Rust aligned when fields change.

## Architectural Map

- Algorithms: `algorithms.ts` — entity schemas and CRUD/clone DTOs, plus the desktop optimizer's result and apply
  types (`docs/decisions/FSRS-OPTIMIZER.md`); `algorithms-fsrs.ts` — FSRS params,
  `createFSRSScheduler()`, learning-step units/grades (`ts-fsrs`).
- Templates & decks: `templates.ts`, `decks.ts` — fields/layout validation and entity DTOs.
- Cards: `cards.ts` — content schema from template fields, FSRS state fields, insert/update/delete DTOs.
- Reviews & lessons: `reviews.ts` — review logs and daily-limit helpers;
  `lessons.ts` — lesson types, filters, session DTOs, and the amount and result checks (twins of `koloda`).
- Progress: `progress.ts` — shared progress-field bounds, error-code maps, and validation for cards and reviews.
- Attachments: `attachments.ts` — attachment meta and add schemas, magic-byte format sniffing, size cap, ref pattern.
- Markdown: `markdown.ts` — `markdownToHtml` (marked + DOMPurify); attachment refs render as `<img data-attachment-id>`.
  It has an entry of its own, `@koloda/srs/markdown-html`, so the phone does not load KaTeX and DOMPurify.
  `markdown-text.ts` — `markdownToPlainText` reads the same markdown without formatting, for the cards table.
- Math: `math.ts` — the `marked` rules that read formulas, for every host; `math-html.ts` — KaTeX, for `markdownToHtml`.
- Code blocks: `code-highlight.ts` — token runs and span HTML from `@tanstack/highlight`,
  for `markdownToHtml` and the phone's native renderer.

### Does NOT own (prevent scope creep)

- DB access or schema — `@koloda/db-sqlite`, `koloda`
- React screens or conversation/run state — `@koloda/srs-react`, `@koloda/assistant-react`
- AI streaming / providers — `@koloda/ai`

## Read next

- `docs/decisions/TS-RUST-DOMAIN-MIRRORING.md` — why TS and Rust domain stay duplicated
- `agents/DB.md` — update domain here when schema fields change
- `docs/specs/ASSISTANT-CARD-GENERATION.md` — card generation behavior this lib serves
