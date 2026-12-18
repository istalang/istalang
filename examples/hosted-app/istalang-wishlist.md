---
description: Istalang features the hosted-app example would improve with, noted as the example meets them; read before proposing a language or toolchain feature for hosted apps, and append each new need found while building the example
owner: tech-lead
status: active
applies_to: examples/hosted-app
last_updated: 2026-12-18
tags: [hosted-apps, wishlist]
---

# Istalang wishlist from hosted-app

Not planned work: each entry is a feature the example would use, with why.

## A browser projection of the build

A browser projection of the same build. It would keep the full program's tables and identity, so snapshots still resume, but strip the bodies of everything the browser never runs. A simple rule fits this design:
- kept: the view instance's reach, minus live code (the loop, the kit and the views);
- stripped: live code, because only the server's copy runs queries, plus every ista function the view instance can't reach, which is the case logic and actions.

The query function is captured by query(...), so the browser bundle sees that it exists, but not its body. The runtime would accept a snapshot under a projection of the program it names.

## States and computeds in their scopes

P24, and a check that a `state`/`computed` is created and read only in the scope it belongs to.
