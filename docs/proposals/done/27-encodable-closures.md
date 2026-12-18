---
description: proposal 27 of docs/proposals — encodable closures: an `encodable fn` qualifier whose values have a JSON form (a build-independent function key plus captures through their own codecs), so a tree holding handlers can cross between a host, a browser and the server; what exists today, what is new, the risks, and a feasibility verdict; read before giving function types a JSON form
owner: tech-lead
status: rejected
applies_to: istalang
last_verified: 2026-12-16
last_updated: 2026-12-16
tags: [proposal, functions, closures, json, codecs, host]
---

# Proposal 27: encodable closures

A function value has no JSON form today (§17.2): "A function type, even a sendable one, has no JSON form, so it
never crosses." This proposal gives one to a function type that asks for it. A closure then crosses as data: the
function it runs and its captures, each through its own codec. The question here is **feasibility**. The design
is minimal, and what to decide before building is in §5.

## 1. Motivation

A host library draws UI trees whose controls hold handlers (`onPress`, a form's `then`). The same tree must be
built in the browser, and again on the server from a saved value, to check a press. Today the handler must be
replaced by data the library invents: a start key plus a JSON argument, or a path back into a tree the instance
holds. That works for named top-level functions only. A closure over component state, such as
`fn(): count.set(count.read() + 1)`, can't be part of the saved value.

**Verified on main (`b813e4931`):**
- `json.encode` of `struct Leaf { onPress: sendable fn(Int) -> Int }` is error 5101: "Leaf doesn't satisfy
  Encodable: it needs its field 'onPress' to be Encodable". Decoding fails alike.
- `runtime.keyOf(f)` is `none` for a closure with captures, by design (proposal 26 §5).

## 2. What exists already

- **Closures are persisted.** A snapshot writes a closure as `{kind: 'closure', function: <function id>,
  captures: [...], dictionary?}` (`definition/values/values.ts`) and restores it across runtimes. Verified: a
  closure over a local, kept in an `ista const` map, ran correctly after a fresh runtime read the snapshot back.
- **Lambdas have source names.** Traces already spell them, for example
  `/pkg/main.register<Int, String>.lambda@10:23`.
- **Sendability is checked where a lambda is made** (§6.4, §7.4). A `sendable fn` captures only sendable values,
  which is the shape a qualifier for encodability would follow.
- **Equality** already compares a closure by the body it runs (`definition/values/equality.ts`).

## 3. Design sketch

```ista
struct Button<E> { label: String, onPress: encodable fn() -> E }      # a field the tree can encode

fn counter(count: Source<Int>) -> Button<Int>:
  Button{label: "+", onPress: fn(): count.read() + 1}                 # error: Source isn't Encodable

fn pick(value: Did) -> Button<Did>:
  Button{label: "Approve", onPress: fn(): value}                      # ok: captures `value: Did`

json.encode(pick(Did.Yes))
# {"label": "Approve", "onPress": {"fn": "/pkg/views.pick(/pkg/views.Did).lambda@4:37",
#                                  "captures": [{"_type": "Yes"}], "program": "<content hash>"}}
```

1. **The qualifier `encodable`** on a function type, beside `sendable` and `inert` (§6.4). `encodable` implies
   `sendable`. A lambda converts to an `encodable fn` type only if every capture is `Encodable` and `Decodable`.
   This is checked where the lambda is written, as sendability is. A named top-level function or a static
   converts with no captures.
2. **The JSON form:** `{"fn": key, "captures": [...], "program": hash}`.
   - `key` is build-independent. For a named function, it is its start key. For a lambda, it is its enclosing
     function's key plus its source position, with the enclosing function's type arguments.
   - `captures` are written in order, each through its own codec.
   - `program` is the content hash (`runtime.version()`).
3. **Decoding** checks three things, in order. Any failure is a decode error, never a panic:
   - the program hash is the running program's;
   - the key names a function or lambda of this program whose type fits the expected `encodable fn` type;
   - the captures decode as that lambda's capture types.
4. **Builds.** Every build of one program keeps the same keys, whatever `--start` names, so a browser build and a
   server build read each other's closures. A function reachable only through a decoded closure must still be
   kept. This is the open cost in §4.

## 4. Feasibility

| Part                                            | Verdict                                                                                                                                                                                                                                                                                                                                                            |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Writing a closure: function plus captures       | **Small.** The snapshot writer does it already; JSON needs captures through their codecs, not the store's value form.                                                                                                                                                                                                                                              |
| The `encodable` qualifier and its capture check | **Medium.** It mirrors `sendable`'s check (where a lambda is made, through aliases, generics and conversions), and adds a trait condition on captures.                                                                                                                                                                                                             |
| Build-independent lambda keys                   | **Medium.** Function ids are local to a definition, and a browser `--start` build numbers them differently from the server's whole build. A key from source position plus the enclosing key exists in traces, but must become a table the module carries, keyed both ways.                                                                                         |
| Keeping lambdas a decode may name               | **Medium.** A pruned build (`--start`) must keep every `encodable` lambda reachable from its starts, and the interface could list them. Otherwise decode fails at run time with "not in this build".                                                                                                                                                               |
| Version pinning                                 | **Small,** but strict: a closure written by release N doesn't decode in release N+1, because lambda positions move. Drafts holding closures are lost across releases, unless a key survives an edit, which positions don't.                                                                                                                                        |
| Security                                        | **The real question.** Decoding runs app code chosen by data. A forged key can pick any lambda of the program whose type fits, with forged captures that pass their codecs. That is the same trust as a host starting any start today. But a browser now supplies the data, so a host must treat a decoded closure as untrusted input, not as a handler it served. |

**Verdict: feasible as a language feature in a few phases, with no runtime redesign.** For a UI tree, though, it
doesn't remove the server's need to re-derive what a press means. A decoded `onPress` proves only that *some*
lambda of the right type, with *some* valid captures, was sent, not that the server's tree offered it. So a host
would still re-run the tree to check that the closure matches the one it would build, and at that point the
closure in the JSON adds nothing.

## 5. To decide before building

1. **Need.** Is there a use beyond UI trees, where a decoded closure is trusted because the host wrote it? For
   example, a host keeping work for later and handing it back unchanged. If not, a host-side registry of served
   handlers keyed by tree position is simpler: it is what Chysta's sample does now, with no language change.
2. **Key stability across releases.** Do positions suffice, or does a lambda need a name (`@Key{"cancel"}`) to
   survive edits?
3. **`encodable` as a qualifier** versus a trait condition on function types (`F: Encodable`), which would need
   function types to carry their capture types.
4. **Builds.** Should a pruned build keep every `encodable` lambda in reach, or only those the interface marks?
