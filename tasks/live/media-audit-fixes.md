# Media audit fixes, second round

Status: draft
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, docs/specs/MEDIA.md, docs/specs/CARDS.md, docs/decisions/MEDIA-STORAGE.md, docs/decisions/TS-RUST-DOMAIN-MIRRORING.md, docs/decisions/HOST-COMMANDS.md, docs/decisions/MOBILE-HOST.md, docs/decisions/CACHE-REFRESH.md, agents/RUST.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/I18N.md, agents/VERIFY.md, agents/FUNCTIONAL-SPECIFICATIONS.md, agents/DECISIONS.md, agents/MARKDOWN.md, apps/electron/README.md, apps/electron/IPC.md, apps/mobile/README.md, crates/koloda-host/README.md, libs/native-host/README.md
Flow: local

## Intent

Settle every finding of the second media audit as one task.

- The audit covered the behavior owned by `docs/specs/MEDIA.md` and the storage rules in
  `docs/decisions/MEDIA-STORAGE.md`, on web, desktop, and the phone.
  How media moves between devices was out of its scope.
- The audit report (`media` in the audit round of 15-16 Dec 2026) was written at `5137e7bb` (`main`).
- Findings of other audits in that round that are the same defect, or that live in the same lines, are taken here
  too, so the later tasks for those areas skip them as fixed here.
  They are `host-commands` HOST-1, HOST-3, and HOST-9; `mobile-rust` MOBR-1 and MOBR-2;
  `mobile-app` MOB-3 and MOB-7; and `cards` CARD-5.

This file restates every finding and its evidence, so neither the next session nor the archive reader needs the report.

Done when:

- card images, audio, and video can be added on the Windows desktop build;
- a download resumed after a restart is not lost to the startup sweep;
- the phone sweeps card media, reads card files through the shared data command, and shows card media as alt text
  in the assistant;
- the format and size errors tell the truth on each host, and paste takes the same files drop takes;
- IPC.md, MEDIA-STORAGE.md, and the media comments and READMEs say what the code does.
