---
description: Istalang features the hosted-app example would improve with, noted as the example meets them; read before proposing a language or toolchain feature for hosted apps, and append each new need found while building the example
owner: tech-lead
status: active
applies_to: examples/hosted-app
last_updated: 2026-12-19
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

A host builds the app twice (bridge/program/node.ts `buildApp`): naming a constant (`--const app`)
keeps only its functions as starts, while the host deploys the whole program, every
function kept. A build exporting constants beside every start would make it one.

## An enum case's ordinal

`When`'s `Month` and `Weekday` are enums, yet a schedule's next occurrence needs their numbers
(appkit/app.ista `occursAfter`), so the app library lists each enum's cases in an array only to find
a case's index in it. An ordinal of a payload-less enum case (and the case at an ordinal) would
replace both arrays.

## An instance that only waits for calls

A view's instance is passive (appkit/views.ista `hold`): it mounts once, then every input is a call
into it, so its one execution has nothing to do but never end. It parks on a receive from an inbox
nothing sends to, which leaves a future and a waiter in every snapshot. A way to end an instance's
execution while keeping the instance callable, or a std `park()`, would say what it means.

## A call that reads an instance without committing

Every call into an instance commits and writes its snapshot, so the only way to read a view's drawing
is a door call that changes it, and the host keeps the drawing beside the snapshot in the document.
A call that runs and returns but commits nothing would let a host read what an instance shows from
its snapshot alone.

## A library filling an app's slots with a call

A top-level constant may hold no call, so a library can't offer `rules<R>()` or `page<R, P>(title,
who)` for an app's `App` value: the leave app spells out its `Rules` and each `Page` field by field
(leave/app.ista). Compile-time calls of pure generic functions in a constant would let a library fill
them.

## One copy of a shared dependency without spelling it

An app linking appkit and the contract, which appkit links too, gets two copies of the contract with
distinct types until its manifest symlinks appkit's to its own (leave/package.ista). `ista add` writes
that symlink; a manifest written by hand needs it spelled, as both apps here do.

