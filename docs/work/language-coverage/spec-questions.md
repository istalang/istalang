---
description: spec questions the language-coverage phases met, each with an example, its readings and a recommendation — read before writing an expectation the spec may not settle
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-15
last_updated: 2026-12-15
tags: [spec, questions, language-coverage]
---

# Spec questions

# p3c

## Qp3c-1 · §6.1 · Does passing a parameter to a requirement's `esc` parameter keep it?

```ista
trait SelfLinker:
  fn linkSelf(esc self: Self)

fn runSelfLink<T: SelfLinker>(esc x: T):    # warned today: 5183, 'x' is never kept
  x.linkSelf()
```

The checker warns that `x` is never kept, so `esc` should go; without `esc` the call is accepted.
For a known function it reads the callee's actual keeps (`fn one(esc self: Arr): ()` keeps
nothing, so a plain argument is fine), but a requirement's body is unknown.

- (a) A requirement's words are claims its callers trust, as a native's are (§6.1, "A native's
  words are its claims"): `x` is kept, the warning is wrong, and a plain `x` passed there is an
  error offering `esc`.
- (b) Only what a body does keeps: a requirement keeps nothing until a witness does, and the
  warning stands.

Recommended: (a). A witness's words must fit the requirement's (§6.1), so the requirement's
`esc` is the only fact the generic body has. No conformance file states either reading: the case
it came from (`invalid-cycles-at-instantiation.ista`, a requirement linking two fields of `self`)
is written without the words, and 5183 stays listed as uncovered.

## Qp3c-2 · §16 · Does a frame's hold of a value read through `WeakRef.deref()` close a cycle?

```ista
shared struct Keeper:
  running: Future<Unit, Ista>? = none
ista fn dispose(self: Keeper): ()

ista async fn stops(keeper: WeakRef<Keeper>):
  await runtime.commit()
  if keeper.deref() is Keeper as k: k->running = none    # releases its own future
  await runtime.commit()

ista async fn _main():
  const keeper = new Keeper{}
  keeper->running = stops(WeakRef(keeper))              # 5720 here from an async caller
```

The same write is accepted from a sync `ista fn` caller and refused (5720, a cycle holding
`Keeper`) from an async one. It is the only construction found for §16's "a call that releases the
last holder of its own future runs on, and is stopped at its next `await`": every other way of
letting a call reach its own future's holder is a cycle.

- (a) A frame holds what its variables hold while it runs, `k` included, so the future may hold
  its keeper: a cycle, refused from either caller.
- (b) A value read through `deref()` into a variable no `await` outlives is no hold the cycle rule
  counts, as the parent-pointer example (`child->parent = WeakRef(node)`, read with `deref()`)
  relies on: accepted from either caller.

Recommended: (b), making the rule above testable; either way the two callers must agree.

## Qp3c-3 · §16, §18 · Does `/std/testing`'s transient count against a test program's futures?

The cycle rule takes every async call's future to hold every transient of the program (§16).
`/std/testing` declares one, `_metCalls`'s `transient let met: Shared<Array<A>?>`, generic, so it
may reach any future. A program importing `/std/testing` therefore has every async future holding
a transient that may reach any future, and a write of a future into a handle its call may reach
(as Qp3c-2's) can be refused in a test build where the same program alone is accepted. The same
holds for conformance batches: one module's transient changes another module's verdict, since the
batch is one program.

- (a) As written: the std's transients are the program's, and a test build is checked as stricter.
- (b) A std transient whose type a program can't reach (a generic one instantiated only by the
  std's own calls) counts only at its instances, so importing `/std/testing` changes no verdict.

Recommended: (b): a test must check the program it tests.
