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

## A host runtime without the emitter

A tab deploys only built programs, which bring their code, yet importing `istalang/runtime` ships
codegen's emitter to the browser too, since the same runtime deploys Definitions, compiled in-process
(src/live/browser-bundle.test.ts). A host runtime taking how it compiles a Definition as a seam, or
an entry deploying built programs only, would keep the emitter out of a tab's bundle.

## Rules and wiring the host reads

The host starts the app library's rules (`Rules` on `App`) one `live.start` each, every extern bound
to refuse, since a run binds every extern its program declares. A start of a pure function binding
none, and one start answering several questions at once, would cut what `me` costs per person.

## One build for a program and its constants

A host builds the app twice (host/server/build-folder.ts): naming constants (`--const app --const
doors`) keeps only their functions as starts, while the host deploys the whole program, every
function kept. A build exporting constants beside every start would make it one.

## An enum case's ordinal

`When`'s `Month` and `Weekday` are enums, yet a schedule's next occurrence needs their numbers
(appkit/app.ista `occursAfter`), so the app library lists each enum's cases in an array only to find
a case's index in it. An ordinal of a payload-less enum case (and the case at an ordinal) would
replace both arrays.
