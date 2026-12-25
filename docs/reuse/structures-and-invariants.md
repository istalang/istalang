---
description: memoization, kind tables, explicit stacks, cycle components and broken invariants — read before caching, dispatching on kind or walking graphs
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-13
last_updated: 2026-12-25
tags: [reuse, structures, memo, kind-table, invariants]
---

# Structures and invariants

## Units

- dispatch exhaustively over a discriminated union's `kind` → `Handlers`, `handlerOf`; over a union discriminating on another field (the flow IR's operations, on `op`) → `HandlersBy`, `handlerBy`; over some kinds, the rest to one default → `SomeHandlers`, `handlerOrElse` (`src/foundation/structures/kind-table.ts`)
- compute and cache a derived value once per key (including `undefined`) → `memo`, `MemoCache` (`src/foundation/structures/memo/index.ts`)
- cache a value derived from a sequence of objects (a module's items, a list of overloads), kept while they are (`weakly`) or as long as the memo, of any values (`strongly`) → `SequenceMemo` (`src/foundation/structures/memo/index.ts`)
- cache what is derived from an owner that changes in place (an inference system), once per revision the owner names, every member of a cycle answering a stand-in whichever was asked first (as `Entries`) → `RevisionMemo` (`src/foundation/structures/memo/revision-memo.ts`)
- compute results once per key, each recording what it read and the notes it made, with cycles answered by a stand-in whichever member was asked first, and taken over by a later revision whose reads answer alike, held as it is where nothing under it changed → `Entries`, `EntryTable` (`table`), `input`, `release` (`src/foundation/structures/memo/entries/index.ts`); a try whose notes stand only if it is the one kept → `Entries.tentatively`; a table answering a reach itself rather than entering a cycle asks first whether one entry or any is running → `EntryTable.running`, `EntryTable.anyRunning`
- keep entries each asking for the next of their table from computing one inside another, as deep on the host's stack as their chain is long → the table's `askedFirst` (`src/foundation/structures/memo/entries/entry.ts`, how in `asked-first.ts`); only what an entry is sure to ask for
- compare results item by item, entry by entry, member by member or property by property → `sameItems`, `sameEntries`, `sameMembers`, `sameProperties`, `Equality` (`src/foundation/structures/equality.ts`)
- map a list, keeping the very array where nothing changed, so a result rebuilt from unchanged parts is the very result → `mappedItems` (`src/foundation/structures/equality.ts`)
- leave out the items of a list equal to one before them, by a given equality, bucketed by a key equal items share when the list is long → `distinctItems` (`src/foundation/structures/equality.ts`)
- push an active item onto a work stack for the duration of a callback and pop in `finally` → `withPushed` (`src/foundation/structures/collections/stack.ts`)
- push an iterable onto an explicit stack without overflowing the JS call stack → `pushAll` (`src/foundation/structures/collections/stack.ts`)
- join sets of small numbers kept as bits → `joinBits` (`src/foundation/structures/collections/bits.ts`); never `TypedFastBitSet`'s own `union` into a narrower set, which doubles its width
- keep a group of items per key, adding them one at a time → `addToGroup` (`src/foundation/structures/collections/groups.ts`); group a whole list by a key every item has → `Map.groupBy`
- number keys in the order first met and read a number back to its key, renumbering a table into numbers of its own → `FirstMetNumbering` (`src/foundation/structures/first-met.ts`); never a `Map` and an array of your own
- spell a graph of parts (a type, an answer) as text equal exactly where the graphs unfold alike, each distinct part once, so sharing never makes it exponential → `spelledWhole` for one root, `SpelledParts` for many (`src/foundation/structures/spelled-parts.ts`); never a key that spells a part whole wherever it is reached
- find the last of items kept in ascending order whose key is at most a value, by bisection → `lastIndexAtMost` (`src/foundation/structures/collections/sorted.ts`); never a `while (low < high)` loop of your own
- find strongly connected components → `stronglyConnected`, `GraphEdge`; select the labelled edges on cycles in input order and look up their components → `cyclicEdges` (`src/foundation/structures/graphs/strongly-connected.ts`)
- find each node's strongly connected component in a graph known node by node, one entry a node, a chain walked once in all → `componentsIn` (`src/foundation/structures/graphs/components.ts`); never a walk of everything each node reaches
- a set per node closed over a graph's edges, each target's set read through its edge, a cycle closed together in one entry so no answer depends on which node is asked first → `closedSets` (`src/foundation/structures/graphs/closed-sets.ts`); never an entries table reading itself through a cycle, whose stand-in loses the cycle's items
- collect the edges a graph known node by node reaches from some roots, each node's edges once → `edgesReachedFrom`; the nodes it reaches → `nodesReachedFrom` (`src/foundation/structures/graphs/reachable.ts`); the nodes a root reaches, each after all it leads to → `reachedDeepestFirst` (same file)
- visit a graph's nodes until what they compute settles, forward or backward → `visitUntilSettled` (`src/foundation/structures/graphs/settling.ts`); never a stack or queue of what changed last
- order a rooted graph known node by node in reverse postorder, find its dominators (immediate, tree children, `dominates`) or the loops its back edges head and whether it is reducible → `reversePostorder`, `dominatorsOf`, `loopsOf` (`src/foundation/structures/graphs/dominators.ts`); never a walk of your own avoiding a node
- give each of some items a slot it fits, some slots taking one item at most, by a memoized search → `assignedApart`, `Slots` (`src/foundation/structures/assignment.ts`); never a backtracking loop of your own
- copy a value of a type by hand so that a field the type gains fails to compile, never passed on unread as a spread does → `allOf` (`src/foundation/structures/stated-fields.ts`)
- fail on a broken toolchain invariant → `unreachable`, `Unreachable` (`src/foundation/structures/unreachable.ts`)

## One-way rules

- Open dispatches over node or instruction kinds use `Handlers` (`src/foundation/structures/kind-table.ts`), never `switch` with `default` (`docs/arch/architecture.md`).
- Derived caches use `memo` (`src/foundation/structures/memo/index.ts`) keyed by immutable input, or `RevisionMemo` keyed by the revision a mutable owner bumps at every change; never store a copy or invalidate by hand (`docs/arch/architecture.md`).
- A group is filled in place (`addToGroup`, `Map.groupBy`), never copied to append one item (`[...group, item]`), which makes filling it quadratic; only a persistent update, whose old map keeps its group, copies it.
- Recursive walks over unbounded values or heap graphs use an explicit stack (`pushAll`, `stronglyConnected`), never the JS call stack.
- An entry table whose entries ask for others of it along a program's graph (callers their callees) says so with `askedFirst`, never left to compute a chain one inside another (`src/foundation/structures/memo/entries/asked-first.ts`).
- Broken invariant → `unreachable`; invalid host call/text → `Refusal` / `FormatError`; language runtime failure → `Panic` or `Result`.
- Comparing collections, grouping, bisecting, ordering or caching uses the unit here (`sameItems`, `addToGroup`, `lastIndexAtMost`, `compareOrdered`, `memo`), never a loop of your own; `docs/audit/dry-review-2026-11-13.md` finding 19 lists the copies to replace.
- A partial table over node kinds is a `SomeHandlers` (`kind-table.ts`), never `{ [K in Kind]?: … }` with a cast at each site (six in `editor/`, finding 11).
