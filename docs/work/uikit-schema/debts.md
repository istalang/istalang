---
description: debts uikit-schema made or found — each paid before the task is done
status: active
last_updated: 2026-12-19
---
# Debts

- [x] A modal's view instance, once done (responded or dismissed), stays in its browser's store, idle, until its opener is forgotten (the browser forgets a view with every instance named below it, host/browser/browser.ts). A view opening many modals keeps that many done snapshots in `localStorage`. Paying it needs a way for a browser instance to end one it spawned (the server's `retire` isn't bound there); found in P2b. Paid in P2b: `retire` is bound in the browser too (a parent ends what it spawned, with what that spawned), and a modal's opener retires it once answered.
