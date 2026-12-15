/**
 * Conditions met member by member (§8.5): `in` and a union condition at a union argument, a shape
 * and a trait met together, and a value filling a union member written with a type parameter (§4.2,
 * §8.1), each generic call beside its instance written out. Each relation × each union member ×
 * each instantiation was its own escape (research/bug-history.md, P2: the conditions series).
 * `exactly` on a binder alone names its type twice and is refused (5832): no set here.
 */

import type { RunEquivalence } from '../equivalences.ts';

export const runSets: readonly RunEquivalence[] = [
  {
    // `in U` takes one member, at each member of `U`.
    name: 'memberEach',
    type: 'String',
    outcome: '"draft:5,sent:4"',
    declarations: [
      'type Stage = "draft" | "sent"',
      'fn sized<S in Stage>(s: S) -> String: `${s}:${s.length()}`',
      'fn sizedDraft(s: "draft") -> String: `${s}:${s.length()}`',
      'fn sizedSent(s: "sent") -> String: `${s}:${s.length()}`',
    ],
    members: {
      inferred: '`${sized("draft")},${sized("sent")}`',
      given: '`${sized<"draft">("draft")},${sized<"sent">("sent")}`',
      substituted: '`${sizedDraft("draft")},${sizedSent("sent")}`',
    },
  },
  {
    // A union condition is met member by member: `Item | None` meets `{ id: Int } | None`.
    name: 'unionCondition',
    type: 'String',
    outcome: '"7,-"',
    declarations: [
      'struct Item { id: Int, label: String }',
      'fn idOr<S: { id: Int } | None>(s: S) -> String: if s is None: "-" else: `${s.id}`',
      'fn idOrItem(s: Item?) -> String: if s is None: "-" else: `${s.id}`',
      'fn noItem() -> Item?: none',
    ],
    members: {
      given: '`${idOr<Item?>(Item{id: 7, label: "a"})},${idOr<Item?>(noItem())}`',
      substituted: '`${idOrItem(Item{id: 7, label: "a"})},${idOrItem(noItem())}`',
    },
  },
  {
    // A closure fills `Thunk<T>`, so `T` is its result; a constant fills `T` (§4.2, §8.1).
    name: 'unionFill',
    type: 'String',
    outcome: '"3,4"',
    declarations: [
      'type Thunk<T> = inert fn() -> T',
      'fn forced<T: Stringable>(e: T | Thunk<T>) -> String: if e is Thunk<T>: String(e()) else: String(e)',
      'fn forcedInt(e: Int | Thunk<Int>) -> String: if e is Thunk<Int>: String(e()) else: String(e)',
    ],
    members: {
      inferred: '`${forced(fn(): 3)},${forced(4)}`',
      given: '`${forced<Int>(fn(): 3)},${forced<Int>(4)}`',
      substituted: '`${forcedInt(fn(): 3)},${forcedInt(4)}`',
    },
  },
  {
    // A shape condition and a trait condition met together, read through both.
    name: 'shapeAndTrait',
    type: 'String',
    outcome: '"p3:3"',
    declarations: [
      'struct Pin { n: Int }',
      'fn toString(self: Pin) -> String: `p${self.n}`',
      'fn both<T: { n: Int } & Stringable>(t: T) -> String: `${t}:${t.n}`',
      'fn bothPin(t: Pin) -> String: `${t}:${t.n}`',
    ],
    members: {
      inferred: 'both(Pin{n: 3})',
      given: 'both<Pin>(Pin{n: 3})',
      substituted: 'bothPin(Pin{n: 3})',
    },
  },
];
