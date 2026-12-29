# Architectural Decisions

A file under `docs/decisions/` is current law, not an ADR log: no serial numbers, no superseded copies.

## What belongs here

A ruling that spans two or more packages, layers, or languages,
and that no code comment, package README, or spec can be the one home of.
Otherwise use a tagged comment, a README, a spec, or the task file.

Name the file after the topic, `docs/decisions/<TOPIC>.md`, and route it from `agents/INDEX.md`.
Change it in the same change as the architecture, and delete it, with its pointers, when the ruling ends.

## Template

```markdown
# <Short title>

## Ruling

- <must / must-not bullets — normative force only>

## Why

<One short paragraph: why this over the obvious alternative. Not a history.>

## Applies when

- <change types / packages / INDEX rows that must load this file>
- <what does *not* need this file>

## Rejected designs

<!-- Optional. Prohibitions agents would otherwise propose again, not open options. -->

- No <design> — <one line why>
```

Omit Rejected designs when no rejected design is likely to come back.
