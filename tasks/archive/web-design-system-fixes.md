# Web demo and design system fixes

Status: done
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, docs/decisions/APP-ROLES.md, apps/web/README.md, apps/web-e2e/README.md, apps/electron-e2e/README.md, libs/e2e/README.md, apps/design-system/README.md, docs/specs/MEDIA.md, docs/specs/ALGORITHMS.md, agents/CSS.md, agents/I18N.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/VERIFY.md, agents/MARKDOWN.md
Flow: local

## Intent

Settle the open findings about the web demo and the design system app from the audit round of 15-21 Dec 2026.

- The eight findings (WEB, and GCE-4) come from `tmp/audits/koloda-audit-2026-12-15-combined.md`, area 4.
  They were audited at `51e2765a`.
- Triage read the cited code again at `6997db7b`, where this task branches; all eight still hold.
  For WEB-1, a build with `VITE_BASE=/koloda` wrote only `assets`, `index.html`, and `theme-boot.js`.
  Nobody has checked it on the live demo, and no app ran.
- Line numbers below are at `6997db7b`.

This file restates every finding and its evidence, so neither the next session nor the archive reader needs the report.

Done when:

- after the next deploy, reloading or sharing any page of the demo opens that page;
- the deploy's web suite runs at the base path the demo is published under;
- the setup's list of differences covers audio, video, SVG, and the image size limit;
- the design system's cards table fills its review count and time columns, and its card editor takes the path the `Queries`
  contract names for a host without attachments;
- the design system's README matches its navigation and its port.

## Scope

In: every finding below.
Out:

- the other areas of the audit round, including the e2e coverage gaps (GCE-7 to GCE-10);
- the foreground tokens used as backgrounds that the report lists as a loose end and does not judge;
- hash URLs for the demo: they would change every link, and a fallback page is enough;
- running the deploy, which only the human starts.

### Must-fix and Should-fix

- WEB-1. Risk, Must-fix: on GitHub Pages, any URL but the root answers 404.
  Decision: fixed by item 1.
  - The web app passes no `history` (`apps/web/src/main.tsx:16-22`), so `createAppRouter`
    (`libs/app-react/src/lib/app-providers.tsx:29-48`) uses browser history, and every page has its own path.
  - The deploy uploads `dist/apps/web` as built (`.github/workflows/web-github-pages.yml:41-49`).
    Nothing writes a `404.html`, and Pages has no rewrite to `index.html`.
  - Setup itself moves to `/dashboard` (`apps/web/src/components/web-setup.tsx:81`), so the visitor's first reload shows
    GitHub's 404 page. A shared link to a deck or a conversation does too.
  - The suite cannot see it: `vite preview` falls back to `index.html`.
  - APP-ROLES: "A demo app still has to work."
- GCE-4. Risk, Should-fix: the web suite tests a different bundle from the one Pages publishes.
  Decision: fixed by item 2.
  - `apps/web-e2e/README.md:10` calls the suite's build "the bundle the pages deploy publishes".
    The suite builds with base `/` (`apps/web-e2e/playwright.config.ts:37-47`); the workflow then builds again with
    `VITE_BASE: /<repo>` (`web-github-pages.yml:41-44`). No test drives the base path.
  - `e2e-suites-audit` kept base `/` because specs open `/` and build `${origin}/ai` URLs.
    That is five places: `apps/web-e2e/src/helpers.ts:10`, `first-setup.spec.ts:10`, `deck-edit.spec.ts:102-103`, and
    `libs/e2e/src/ui-flows.ts:615-616` and `:623-624`.
    The URL assertions match the end of the path, so they hold under a base.
- WEB-2. Improvement, Should-fix: the design system's cards table shows no review counts or times.
  Decision: fixed by item 4.
  - The table reads `getCardReviewTotalsQuery` (`libs/srs-react/src/lib/cards/cards-table.tsx:89`), and its review
    count, time, and average time columns stay blank until that query answers. They are hidden until the user turns
    them on in the column menu.
  - `apps/design-system/src/app/queries.ts` has no stub for it, so the proxy rejects it.
    `SAMPLE_REVIEWS` (`deck-samples.ts`) is there to fill it, and the README says the reviews are shown.
  - The query came with `b199cd1d`, which added no stub.

### Later

- WEB-3. Risk, Later: the design-system proxy makes the optional attachment queries present.
  Decision: fixed by item 5.
  - `Queries` keeps `getAttachmentQuery` and `addAttachmentMutation` optional, with an INVARIANT that only the web demo
    sets them (`libs/core-react/src/lib/queries.ts:117-123`).
  - The proxy answers every other key ending in `Query` or `Mutation` with a failing function, so both read as set.
    `use-attachment-images.ts:19-25` and `card-content-text-area.tsx:43-46` in `libs/srs-react` branch on presence.
  - An image pasted into the design system's card editor then fails with "no data for …". No sample holds an
    attachment today.
  - Introduced by `448de0e6`.
- WEB-4. Improvement, Later: the setup's "What's different from the desktop app" list predates audio and video.
  Decision: fixed by item 3, per question 1.
  - The only media row says that saving an image from a pasted link is desktop only
    (`apps/web/src/components/web-setup.tsx:57`).
  - MEDIA.md names more limits of the web app: audio and video need the desktop app (`:66`), an SVG shows the format
    error (`:119`), and an image can be at most 5 MB (`:121`).
  - ALGORITHMS.md adds that the web app offers no rescheduling (`:206`).
- WEB-5. Improvement, Later: the design-system nav keeps a "no page" branch nothing uses.
  Decision: fixed by item 6.
  - Every nav item sets `hasPage: true` (`apps/design-system/src/components/shell.tsx:27-36`) since `f1ac16ec`, so
    `preventNavigation` and the wrapper (`:39-54`) never run.
  - The README still says "Nav links without a page render as in the product but do not navigate".
- WEB-6. Improvement, Later: the design system serves on port 3000, not the 3100 its README gives.
  Decision: fixed by item 7, in the README. The report proposes to change the config back to 3100, but `7e56971e` moved
  the dev server to 3000 on purpose and left the README behind.
  - `apps/design-system/README.md:14` says 3100; `vite.config.ts:16` says 3000, and only `preview` uses 3100 (`:23`).
- WEB-7. Improvement, Later: two leftover configuration lines.
  Decision: fixed by item 7.
  - `apps/web/.env.development` sets `VITE_BASE=/`. The config reads `process.env.VITE_BASE`, which Vite does not fill
    from `.env` files, and `/` is the default anyway.
  - `apps/design-system/vite.config.ts:1` references the `vitest` types; the file has no `test` block, and the app has
    no tests.

### Resolved deferred entries

None. `tasks/DEFERRED.md` and `tasks/BACKLOG.md` hold no entry for `apps/web` or `apps/design-system`.

## Open questions

- [x] 1. WEB-4: should the setup's list say that rescheduling is desktop only? — Yes, inside the Optimization row,
  since both belong to tuning an algorithm.

## Plan

- [x] 1. Open the demo's pages from their own URLs (WEB-1)
  Goal: Pages answers a path it has no file for with the app, which then routes to that path.
  - In `web-github-pages.yml`, after Build, copy `dist/apps/web/index.html` to `dist/apps/web/404.html`, with a comment
    that says why: Pages has no rewrite, and serves `404.html` for a missing file.
  - `apps/web/README.md` names the copy where it describes the build.
  Constraints: the workflow, not `vite.config.ts`: only Pages needs the file. Assets resolve at any depth, since
  `<base href>` and the bundle's URLs are absolute. Pages still sends status 404 with the page; browsers show the app.
  Done when: a build with `VITE_BASE=/koloda` and the copy leave a `404.html` equal to `index.html`;
  `bun run check:docs` passes.
  After the next deploy, the human reloads `/koloda/dashboard` and a deck page on the demo.
  Commit: Serve the web demo from every URL on GitHub Pages
  Depends on: none

- [x] 2. Run the deploy's web suite at the published base path (GCE-4)
  Goal: the suite takes its base from `VITE_BASE`, and the deploy sets it for the suite and for the build alike.
  - `playwright.config.ts` derives `baseURL` and `webServer.url` from `VITE_BASE`, `/` when unset, with a trailing
    slash. Its WHY no longer says that the base path is untested.
  - `libs/e2e` gains a helper that builds an app URL from a path: it resolves the page's `<base href>` against the
    origin. That gives `/koloda/` on the deploy, `/` elsewhere on the web, and `/` on desktop, whose `./` must not
    resolve against the current route. The two assistant helpers and both `deck-edit.spec.ts` use it.
  - `helpers.ts` and `first-setup.spec.ts` of `web-e2e` open `./`, which keeps the base; `/` drops it.
  - The workflow sets `VITE_BASE` once, on the job, for Check and Build.
  - `apps/web-e2e/README.md` says which base each run uses: the published one on the deploy, `/` locally and nightly.
  Constraints: the default stays `/`, so the local and nightly runs do not change. The suite keeps building through Vite
  directly, not Nx. The two `deck-edit.spec.ts` stay twins.
  Done when: both e2e projects typecheck, and `bun run check:changed` and `bun run check:docs` pass.
  Running `CI=1 VITE_BASE=/koloda nx run web-e2e:e2e` needs the human's approval. It is the only proof before the
  deploy, which a red suite would block.
  Commit: Run the deploy's web suite at the published base path
  Depends on: 1

- [x] 3. List the demo's media limits at setup (WEB-4)
  Goal: the setup's list of differences covers what a visitor hits today.
  - The Images row becomes Media (`web.setup.diff.media.*`):
    "Audio, video, SVG, and saving an image from a pasted link are desktop only. Images can be up to 5 MB here."
  - Per question 1, the Optimization row becomes: "Fitting an algorithm to your reviews and rescheduling cards are
    desktop only."
  - Both catalogs, extracted and compiled.
  Constraints: copy only; the other rows do not change.
  Done when: `bun run check:i18n` and `bun run check:changed` pass.
  Manual verify: the list in English and Russian, on a blank browser profile.
  Commit: List the web demo's media limits at setup
  Depends on: none

- [x] 4. Show review counts and times in the design system's cards table (WEB-2)
  Goal: a `getCardReviewTotalsQuery` stub counts `SAMPLE_REVIEWS` per card and adds up their time, for the cards of the
  requested deck, under `queryKeys.reviews.deckTotals`. Like the product query, it leaves out ignored reviews and cards
  without a review.
  - The comment above the proxy names the totals among the sample data.
  Constraints: `apps/design-system` only; `SAMPLE_REVIEWS` does not change.
  Done when: `bun run check:changed` passes.
  Manual verify: in the sample deck's cards table, turn on the reviews, time, and average time columns; the studied
  cards show values.
  Commit: Show review counts in the design system's cards table
  Depends on: none

- [x] 5. Leave the attachment queries unset in the design system (WEB-3)
  Goal: the stubs hold `getAttachmentQuery` and `addAttachmentMutation` as `undefined`, so the proxy finds the keys and
  returns that. A WHY points at the INVARIANT in `Queries`.
  Constraints: `apps/design-system/src/app/queries.ts` only.
  Done when: `bun run check:changed` passes.
  Commit: Leave the attachment queries unset in the design system
  Depends on: 4

- [x] 6. Drop the design system's links without a page (WEB-5)
  Goal: `shell.tsx` renders `Layout.NavLink` for each item; `hasPage`, `preventNavigation`, and the wrapper go, and so
  does the README line about links without a page.
  Constraints: the nav looks and works as before.
  Done when: `bun run check:docs` and `bun run check:changed` pass.
  Commit: Drop the design system's unused links without a page
  Depends on: none

- [x] 7. Clean up the demo and design system configuration (WEB-6, WEB-7)
  Goal: the design system's README gives port 3000 for the dev server; `apps/web/.env.development` and the `vitest`
  reference in the design system's `vite.config.ts` are gone.
  Constraints: no port changes.
  Done when: a web build without `VITE_BASE` still writes `<base href="/" />`; `bun run check:docs` and
  `bun run check:changed` pass.
  Commit: Clean up the demo and design system configuration
  Depends on: none

Items 4 and 5 fix bugs already on `main`, so their commits carry `Escapes:`: `b199cd1d` for item 4, `448de0e6` for
item 5.
Item 1's is `2019ba20`, which added the deploy.

## Outcome

All eight findings are settled.

- The Pages deploy publishes its `index.html` as `404.html` too, so every route of the demo can open from its own URL.
  Pages still sends status 404 with it.
- The deploy sets `VITE_BASE` for the web suite and the build alike, so the suite runs at the published base path.
  Local and nightly runs stay at `/`.
  Both suites build route URLs with `appUrl` (`libs/e2e`).
- The setup's list of differences has a Media row for audio, video, SVG, pasted links, and the 5 MB image limit, and
  its Optimization row names rescheduling.
- The design system's cards table has sample review counts and times, and its attachment queries stay unset.
- The design system's unused links without a page, `apps/web/.env.development`, and a leftover types reference are gone.
  Its README gives port 3000.

Checks: the steps of `bun run check:changed` passed on the tip before Archive.
The full web suite passed with `CI=1 VITE_BASE=/koloda` (103 tests, four workers), and so did the desktop
`deck-edit.spec.ts` (2 tests).
`vite preview` has a fallback of its own, so no run covers `404.html`.
The agent's self-review found nothing to change; no independent review ran.
The checks by hand and the one on the live demo are handoffs in `tasks/DEFERRED.md`.

Spec: none — no spec owns the demo's setup list or its hosting, and the design system is a dev tool
Review: not run
Change rounds: 0
