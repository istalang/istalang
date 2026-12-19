---
description: debts uikit-schema made or found — each paid before the task is done
status: active
last_updated: 2026-12-19
---
# Debts

- [ ] A modal's view instance, once it ended (responded or dismissed), stays in its browser's store until its opener is forgotten (the browser forgets a view with every instance named below it, host/browser/browser.ts). A view opening many modals keeps that many ended snapshots in `localStorage`. Paying it needs the executor to tell an ended instance (or the runtime to drop one no one awaits); found in P2b.
