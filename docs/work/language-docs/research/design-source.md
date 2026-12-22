---
description: what the claude.ai landing and docs design contains, which of it is out of date, and what is kept — read before building the website
owner: tech-lead
status: active
applies_to: website
last_verified: 2026-12-22
last_updated: 2026-12-22
tags: [research, design, website]
---

# The design

Source: https://claude.ai/artifact/C7DPQun9FqeDSVegpvcvkG (artifact slug `59f29f0c-4835-44c8-a03f-c569bbfa58a9`), files
`project/IstaLang Landing.dc.html` and `project/IstaLang Docs.dc.html`; its tokens are under `project/_ds/…/tokens/`.
It is read-only to us. Its text is a visual reference, never a source of facts about the language.

## Kept

- Dark surfaces, and these colours: ice `oklch(0.80 0.11 220)`, amber `oklch(0.80 0.11 70)`, ink `oklch(0.95 0.008 240)`, muted `oklch(0.62 0.015 250)`, surface `oklch(0.21 0.014 250)`, error `oklch(0.72 0.14 25)`.
- Landing sections: hero with old way and new way, the snapshot animation, the language grid with "coming from", capability tabs with a `select` race and a cleanup demo, four use cases, integration and testing, docs.
- Docs layout: sidebar, page, table of contents; a mode label per page; tutorial steps; concept key terms; how-to recipes with a goal and a short answer; reference member tables; "watch out" notes.

## Out of date or dropped

- `defer`, `disposing()`, `crashEveryAwait`: today `hold onExit …`, `try { … } catch fn(e): …` and `spawnCrashingEveryAwait`.
- `ista run --resume`: today the same `ista run --store <dir>` again.
- The `curl … ista.dev/install` installer and "no other dependencies": neither exists. The domain is `istalang.com`, and it installs from npm.
- "The snapshot interpreter": compiled code runs, not an interpreter.
- The quickstart's `async fn main`: a program starts at `live async fn main()`.
- `ista.json`: the manifest is `package.ista`.
- "Backed by Wise Ventures", its mark and links: removed on request.
- Playground pages and links: out of scope.
- "v0.1" labels: the version comes from `package.json`.
