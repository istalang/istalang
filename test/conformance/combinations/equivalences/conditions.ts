/**
 * §8.5: conditions. Every spelling the compiler reads one way ("Spellings": the bare form and each
 * keyword form `ista fmt` rewrites to it) is one generic function per spelling over one body
 * (../spellings.ts), every one called alike, its refusals alike. Conditions met member by member
 * (`in`, a union condition, a shape beside a trait, a value filling a union member written with a
 * type parameter) are each one generic function beside its instance. A spelling read otherwise,
 * and each relation × union member × instantiation, were escapes (research/bug-history.md, P2 and
 * P4: the conditions series). `exactly` on a binder alone names its type twice and is refused
 * (5832), so it has no set.
 */

import type { CheckedEquivalence, RunEquivalence } from '../equivalences.ts';
import { instantiationSet, type Spelling, spelledSet } from '../spellings.ts';

/** Each binder spelling of one condition, every one over the same parameter names. */
function binders(spellings: Readonly<Record<string, string>>): Readonly<Record<string, Spelling>> {
  return Object.fromEntries(
    Object.entries(spellings).map(([name, written]) => [name, { binders: written, types: {} }]),
  );
}

export const runSets: readonly RunEquivalence[] = [
  spelledSet({
    // `T extends C` and `<T: extends C>` are `T: C` for a trait `C`.
    name: 'traitBound',
    type: 'String',
    outcome: '"b,9"',
    spellings: binders({
      bare: '<T: Comparable>',
      keyword: '<T extends Comparable>',
      binderKeyword: '<T: extends Comparable>',
    }),
    head: () => '(a: T, b: T) -> T',
    body: () => ['if a > b: a else: b'],
    use: (f) => `${f}("a", "b") + "," + String(${f}(9, 2))`,
  }),
  spelledSet({
    // `T within U` is `T: U` for a type `U`.
    name: 'withinBound',
    type: 'String',
    outcome: '"draft:sent"',
    declarations: ['type Stage = "draft" | "sent"'],
    spellings: binders({ bare: '<T: Stage>', keyword: '<T within Stage>' }),
    head: () => '(a: T, b: Stage) -> String',
    body: () => ['`${a}:${b}`'],
    use: (f) => `${f}("draft", "sent")`,
  }),
  spelledSet({
    // `T: A and B` of bare parts is `T: A & B`.
    name: 'meetBound',
    type: 'String',
    outcome: '"9>2"',
    spellings: binders({
      meet: '<T: Comparable & Stringable>',
      conjoined: '<T: Comparable and Stringable>',
    }),
    head: () => '(a: T, b: T) -> String',
    body: () => ['if a > b: `${a}>${b}` else: `${b}>${a}`'],
    use: (f) => `${f}(2, 9)`,
  }),
  spelledSet({
    // `T: A or B` of bare parts is `T: A | B`.
    name: 'unionBound',
    type: 'String',
    outcome: '"i:1,s:a"',
    spellings: binders({ joined: '<T: Int | String>', disjoined: '<T: Int or String>' }),
    head: () => '(x: T) -> String',
    body: () => ['match x:', '  case Int: `i:${x}`', '  case String: `s:${x}`'],
    use: (f) => `${f}(1) + "," + ${f}("a")`,
  }),
  spelledSet({
    // `<T: in U>` is `<T in U>`: a member parameter either way.
    name: 'memberBound',
    type: 'String',
    outcome: '"sent!"',
    declarations: ['type Stage = "draft" | "sent"'],
    spellings: binders({ bare: '<T in Stage>', colon: '<T: in Stage>' }),
    head: () => '(s: T) -> String',
    body: () => ['s + "!"'],
    use: (f) => `${f}("sent")`,
  }),
  spelledSet({
    // `T: _` is no condition at all.
    name: 'emptyBound',
    type: 'Array<Int>',
    outcome: '[3]',
    spellings: binders({ unbound: '<T>', blank: '<T: _>' }),
    head: () => '(x: T) -> Array<T>',
    body: () => ['[x]'],
    use: (f) => `${f}(3)`,
  }),
  spelledSet({
    // A shape bound: the bare braces and `extends` with them read the same fields.
    name: 'shapeBound',
    type: 'Int',
    outcome: '7',
    declarations: ['struct Spot { x: Int, y: Int }'],
    spellings: binders({ bare: '<S: { x: Int }>', keyword: '<S extends { x: Int }>' }),
    head: () => '(s: S) -> Int',
    body: () => ['s.x'],
    use: (f) => `${f}(Spot{x: 7, y: 1})`,
  }),
  {
    // `case _ extends C:` is `case extends C:` in a type `match`.
    name: 'matchCaseKeyword',
    type: 'String',
    outcome: '"text"',
    declarations: [
      'type BareCase<T> = match T:',
      '  case extends Stringable: String',
      '  case _: Int',
      'type BlankedCase<T> = match T:',
      '  case _ extends Stringable: String',
      '  case _: Int',
      'fn viaBareCase(x: BareCase<Bool>) -> BareCase<Bool>: x',
      'fn viaBlankedCase(x: BlankedCase<Bool>) -> BlankedCase<Bool>: x',
    ],
    members: { bare: 'viaBareCase("text")', blanked: 'viaBlankedCase("text")' },
  },
  instantiationSet({
    // `in U` takes one member.
    name: 'memberEach',
    type: 'String',
    outcome: '"sent:4"',
    declarations: ['type Stage = "draft" | "sent"'],
    binders: '<S in Stage>',
    typeArguments: [['S', '"sent"']],
    head: ({ S }) => `(s: ${S}) -> String`,
    body: () => ['`${s}:${s.length()}`'],
    use: (f) => `${f}("sent")`,
  }),
  instantiationSet({
    // A union condition is met member by member: `Item | None` meets `{ id: Int } | None`.
    name: 'unionCondition',
    type: 'String',
    outcome: '"7,-"',
    declarations: ['struct Item { id: Int, label: String }', 'fn noItem() -> Item?: none'],
    binders: '<S: { id: Int } | None>',
    typeArguments: [['S', 'Item?']],
    head: ({ S }) => `(s: ${S}) -> String`,
    body: () => ['if s is None: "-" else: `${s.id}`'],
    use: (f) => `${f}(Item{id: 7, label: "a"}) + "," + ${f}(noItem())`,
  }),
  instantiationSet({
    // A closure fills `Thunk<T>`, so `T` is its result; a constant fills `T` (§4.2, §8.1).
    name: 'unionFill',
    type: 'String',
    outcome: '"3,4"',
    declarations: ['type Thunk<T> = inert fn() -> T'],
    binders: '<T: Stringable>',
    typeArguments: [['T', 'Int']],
    head: ({ T }) => `(e: ${T} | Thunk<${T}>) -> String`,
    body: ({ T }) => [`if e is Thunk<${T}>: String(e()) else: String(e)`],
    use: (f) => `${f}(fn(): 3) + "," + ${f}(4)`,
  }),
  instantiationSet({
    // A shape condition and a trait condition met together, read through both.
    name: 'shapeAndTrait',
    type: 'String',
    outcome: '"p3:3"',
    declarations: ['struct Pin { n: Int }', 'fn toString(self: Pin) -> String: `p${self.n}`'],
    binders: '<T: { n: Int } & Stringable>',
    typeArguments: [['T', 'Pin']],
    head: ({ T }) => `(t: ${T}) -> String`,
    body: () => ['`${t}:${t.n}`'],
    use: (f) => `${f}(Pin{n: 3})`,
  }),
];

export const checkedSets: readonly CheckedEquivalence[] = [
  {
    // A call the condition refuses is refused alike under every spelling of it.
    name: 'traitBoundRefused',
    codes: [5101],
    declarations: ['struct Opaque { n: Int }'],
    members: {
      bare: [
        'fn bareRefusing<T: Comparable>(a: T, b: T) -> Bool: a > b',
        'fn subject() -> Bool: bareRefusing(Opaque{n: 1}, Opaque{n: 2})',
      ],
      keyword: [
        'fn keywordRefusing<T extends Comparable>(a: T, b: T) -> Bool: a > b',
        'fn subject() -> Bool: keywordRefusing(Opaque{n: 1}, Opaque{n: 2})',
      ],
    },
  },
  {
    // A value outside a `within` bound is refused under both spellings.
    name: 'withinBoundRefused',
    codes: [5134],
    declarations: ['type Stage = "draft" | "sent"'],
    members: {
      bare: ['fn bareWithin<T: Stage>(a: T) -> T: a', 'fn subject() -> String: bareWithin("lost")'],
      keyword: [
        'fn keywordWithin<T within Stage>(a: T) -> T: a',
        'fn subject() -> String: keywordWithin("lost")',
      ],
    },
  },
];
