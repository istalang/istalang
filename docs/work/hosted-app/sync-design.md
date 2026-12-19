---
description: hosted-app's target design for P5 — the app contract (the host's only API), passive views run in the browser, their persisted snapshot synced by JSON diff, the wire and bridge layers; read before building or examining P5
owner: tech-lead
status: active
applies_to: examples/hosted-app
last_verified: 2026-12-19
last_updated: 2026-12-19
tags: [example, hosted-apps, bridge, snapshot, sync, contract]
---

# hosted-app — app contract and snapshot sync

Supersedes design.md §3's wire and the bridge's events; §3's bridge/platform split stands.

Research: `research/bridge-today.md`, `research/snapshot-transfer.md`, `research/json-diff.md`.
Plan review: zamane's points, decided by the human (plan.md § P5).

## The app contract is the host's only API

The host (bridge and platform) relies on one fixed ista package, the **app contract**, and on
nothing else an app or its framework defines. appkit is one library an app may build on; another
appkit, or two versions of it in two apps, needs no host change.

The contract holds exactly:
- **`App` and its slots**: the `const app` value read from the build's interface (`App`, `Page`,
  `Action`, `Schedule`, `Who`, `When`, `Rules`), today `appkit/app.ista`'s types. The slots are the
  only functions the host *starts*.
- **The component format**: the JSON shape of every component's props (today `kit/component.ista`'s
  `Node`) and of an input (which node, what value). The platform's component views render the
  format and send inputs; how a tree of it is built (hooks, computed) is the app's library's.
- **Open**: `open(view, person)`, the one way a view begins for a person, the same for a page and a
  placed view (a page is a view its slot places once per person). The server spawns the view's
  instance there, with the view's latest props.
- **The door**: the one function the host *calls into an existing instance*,
  `door(Input) -> Output` (the drawing, the calls the input made, or why it was refused), whatever the instance is: a view, or a context awaiting
  something. Every click, edit or delivered value is an input; the host tells none apart. What an
  input means (an edit, a respond that resumes the showing code, a call that starts work, closing)
  is the instance's ista code's; a closed view draws a "closed" node like any other drawing.
- **The host externs**: what an app's code calls on the host, declared once: start a slot; deliver an
  input to another instance's door; `place(view, props, audience)` and `update(view, props)`, which
  give the host a shown view's latest props; `dispose(Placed)`, which only takes it off the person's
  listing (closing is props the view draws as closed); the store. The list is
  explicit and closed: each extern is declared in the contract with its contract documented beside
  it (what it does, who may call it, what it refuses), and the host binds exactly these, refusing
  any other extern a build names.

The contract declares types, signatures and externs only; no implementation an app could need to
replace (appkit's rules become a value an app passes to `App.rules`). The host's TypeScript mirrors
the contract and nothing else: no TS type names an appkit type, an event kind or an app's word
(`case-`, `starters`).

## Views are passive state, run only in the browser

A view is an instance the server spawns (so its first state is trusted) and then only stores. It is
passive: its state lives in its context constant and its one execution parks for good; an input is a
door call that updates the state and returns the drawing. No serve loop, no inbox, no `_report`.

Its synced document, one per (view, person), is `{ snapshot, drawing }` (its version travels in the
envelope, never inside the diffed value): the instance's
snapshot exactly as the runtime persists it to resume later, and the drawing the last door call
returned. Nothing else about a view crosses the wire; no TS reads inside a snapshot or an input.
appkit keeps no drawing diff of its own: the generic diff carries the drawing.

- **The browser runs it.** A tab restores the document and calls the door on the user's input, with
  no round trip per keystroke. The server never runs a view after spawning it, so it never runs
  state a browser wrote.
- **One version decides.** The tab posts `{ base, patch, calls }`; the server applies it only on
  the stored version. The only writers of a document are its one person's tabs, so a stale base
  means a second tab of that person committed first: the server answers with the current document,
  and the stale tab adopts it, dropping its unacknowledged inputs and calls, and the outcomes fed
  since its last accepted post: an outcome belongs to the lineage whose instance made the call, and
  its id may name another call in the adopted one (appkit asks its queries again on the next open).
  No replay; each call runs at most once, and only from an accepted post. Props and close are idempotent and lose nothing.
- **Results come back in the reply.** An accepted post answers `{ version, results }`, one
  result per call: the call's outcome when its first activation ends (returned with its value, still
  running, refused, or panicked), a contract type. A query returns at once; an action that starts a
  workflow waiting days is "still running", and the view decides what that draws. The reply never
  waits past a first activation. The tab feeds each result to the door as an input and posts that
  commit as usual.
- **No security in views.** A view's state is untrusted. Its only way to the server is the calls it
  makes, which the tab sends with the post that committed them; the server runs each with the
  session's person, and each target checks that person itself: a slot by its `who`, an instance's
  door by its own code. A `deliver` reaches only a context the server runs (never a view) that was
  shown to the session's person; any other target is refused.
- **New props** go to a view as an input: the host's latest (from `place`/`update`, or a page's
  `load`) is fed when a tab opens it and pushed to tabs that have it open. A view nobody has open
  keeps its last drawing until it is opened. Each open feeds the latest props even when unchanged,
  so it costs one commit and one post: a known cost, kept, since skipping it would mean storing which
  props a document has seen.

| Moment | Who runs it | How it reaches the document |
|---|---|---|
| a view begins for a person | server: `open(view, person)` spawns it | first document stored |
| the person types or clicks | tab: door call | `{ base, patch, calls }` post |
| a call's result | server runs the call; tab feeds the result | reply `results`, then a post |
| new props, closing | showing code: `update`; tab feeds them | SSE push or on open, then a post |
| released | showing code: `dispose` | none: off the listing only |

## Wire

| Route | |
|---|---|
| `GET  .../views/:id` | the document |
| `POST .../views/:id` | `{ base, patch, calls }` → accepted `{ version, results }`, or stale `{ version, document }` |
| `SSE  .../views/:id` | every accepted `{ base, patch }`, and the view's latest props |

`:id` names one (view, person). A tab listens only to its own person's views, so it needs no
ordering across streams: pushes reach a stream in the order the server made them, and no number ties
a post to the pushes it caused elsewhere (decided in P5: the host-wide sequence served only a test
client playing several people at once).

## Bridge layers

```
bridge/
  sync/     JSON documents by version: diff, apply (rfc6902), accept or refuse a base. Knows no Istalang.
  mirror/   an instance as a document: restore, call the door, take snapshot and drawing, adopt on refusal. Browser only.
  http/     the routes above, both ends.
```

- `sync` diffs with `rfc6902` (minimal array patches, RFC 6902 JSON, hardened apply; research
  `json-diff.md`), and of Istalang imports only its JSON codec; applying into a copy the receiver owns; a failed apply is a resync. Documents and
  patches go through the runtime's JSON codec, never `JSON.parse`/`stringify` (snapshot integers
  beyond 2^53 are bigints); the document holds the parsed snapshot, not its text.
- The server binds, for the contexts it runs, only the contract's externs, and runs no view.
- `bridge/` size is measured and reported (design.md §3's count), not a gate: the 400 estimate counted sync, mirror and http only, and each correctness fix since added lines (decisions.md).

## Diff size (separate from correctness)

Raw consecutive snapshots of today's looping view differ by 40–143% of one, mostly the loop's
machinery (research `snapshot-transfer.md`); a passive view should leave mostly view state. Stable
ids or reach-order renumbering in the writer are later work, outside this task, taken up only if a
measurement of the passive view asks for them.
