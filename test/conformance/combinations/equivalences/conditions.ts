/**
 * Every spelling of a condition the compiler reads one way (§8.5, "Spellings"): the bare form and
 * each keyword form `ista fmt` rewrites to it. Each set declares one generic function per spelling,
 * every one called alike, so a spelling the checker or lowering reads otherwise gives another value
 * or verdict (research/bug-history.md, P2 and P4).
 */

import type { CheckedEquivalence, RunEquivalence } from '../equivalences.ts';

export const runSets: readonly RunEquivalence[] = [
  {
    // `T extends C` and `<T: extends C>` are `T: C` for a trait `C`.
    name: 'traitBound',
    type: 'String',
    outcome: '"b,9"',
    declarations: [
      'fn traitBoundBare<T: Comparable>(a: T, b: T) -> T: if a > b: a else: b',
      'fn traitBoundKeyword<T extends Comparable>(a: T, b: T) -> T: if a > b: a else: b',
      'fn traitBoundBinderKeyword<T: extends Comparable>(a: T, b: T) -> T: if a > b: a else: b',
    ],
    members: {
      bare: '`${traitBoundBare("a", "b")},${traitBoundBare(9, 2)}`',
      keyword: '`${traitBoundKeyword("a", "b")},${traitBoundKeyword(9, 2)}`',
      binderKeyword: '`${traitBoundBinderKeyword("a", "b")},${traitBoundBinderKeyword(9, 2)}`',
    },
  },
  {
    // `T within U` is `T: U` for a type `U`.
    name: 'withinBound',
    type: 'String',
    outcome: '"draft:sent"',
    declarations: [
      'type Stage = "draft" | "sent"',
      'fn withinBoundBare<T: Stage>(a: T, b: Stage) -> String: `${a}:${b}`',
      'fn withinBoundKeyword<T within Stage>(a: T, b: Stage) -> String: `${a}:${b}`',
    ],
    members: {
      bare: 'withinBoundBare("draft", "sent")',
      keyword: 'withinBoundKeyword("draft", "sent")',
    },
  },
  {
    // `T: A and B` of bare parts is `T: A & B`, as is `T within A and within B` for types.
    name: 'meetBound',
    type: 'String',
    outcome: '"9>2"',
    declarations: [
      'fn meetBoundMeet<T: Comparable & Stringable>(a: T, b: T) -> String: if a > b: `${a}>${b}` else: `${b}>${a}`',
      'fn meetBoundConjoined<T: Comparable and Stringable>(a: T, b: T) -> String: if a > b: `${a}>${b}` else: `${b}>${a}`',
    ],
    members: {
      meet: 'meetBoundMeet(2, 9)',
      conjoined: 'meetBoundConjoined(2, 9)',
    },
  },
  {
    // `T: A or B` of bare parts is `T: A | B`.
    name: 'unionBound',
    type: 'String',
    outcome: '"i:1,s:a"',
    declarations: [
      'fn unionBoundJoined<T: Int | String>(x: T) -> String:',
      '  match x:',
      '    case Int: `i:${x}`',
      '    case String: `s:${x}`',
      'fn unionBoundDisjoined<T: Int or String>(x: T) -> String:',
      '  match x:',
      '    case Int: `i:${x}`',
      '    case String: `s:${x}`',
    ],
    members: {
      joined: '`${unionBoundJoined(1)},${unionBoundJoined("a")}`',
      disjoined: '`${unionBoundDisjoined(1)},${unionBoundDisjoined("a")}`',
    },
  },
  {
    // `<T: in U>` is `<T in U>`: a member parameter either way.
    name: 'memberBound',
    type: 'String',
    outcome: '"sent!"',
    declarations: [
      'type Stage = "draft" | "sent"',
      'fn memberBoundBare<T in Stage>(s: T) -> String: s + "!"',
      'fn memberBoundColon<T: in Stage>(s: T) -> String: s + "!"',
    ],
    members: {
      bare: 'memberBoundBare("sent")',
      colon: 'memberBoundColon("sent")',
    },
  },
  {
    // `T: _` is no condition at all.
    name: 'emptyBound',
    type: 'Array<Int>',
    outcome: '[3]',
    declarations: [
      'fn emptyBoundUnbound<T>(x: T) -> Array<T>: [x]',
      'fn emptyBoundBlank<T: _>(x: T) -> Array<T>: [x]',
    ],
    members: {
      unbound: 'emptyBoundUnbound(3)',
      blank: 'emptyBoundBlank(3)',
    },
  },
  {
    // A shape bound: the bare braces, and `extends` with them, read the same fields.
    name: 'shapeBound',
    type: 'Int',
    outcome: '7',
    declarations: [
      'struct Spot { x: Int, y: Int }',
      'fn shapeBoundBare<S: { x: Int }>(s: S) -> Int: s.x',
      'fn shapeBoundKeyword<S extends { x: Int }>(s: S) -> Int: s.x',
    ],
    members: {
      bare: 'shapeBoundBare(Spot{x: 7, y: 1})',
      keyword: 'shapeBoundKeyword(Spot{x: 7, y: 1})',
    },
  },
  {
    // `case _ extends C:` is `case extends C:` in a type `match`.
    name: 'matchCaseKeyword',
    type: 'String',
    outcome: '"text"',
    declarations: [
      'type Bare<T> = match T:',
      '  case extends Stringable: String',
      '  case _: Int',
      'type Blanked<T> = match T:',
      '  case _ extends Stringable: String',
      '  case _: Int',
      'fn matchCaseKeywordViaBare(x: Bare<Bool>) -> Bare<Bool>: x',
      'fn matchCaseKeywordViaBlanked(x: Blanked<Bool>) -> Blanked<Bool>: x',
    ],
    members: {
      bare: 'matchCaseKeywordViaBare("text")',
      blanked: 'matchCaseKeywordViaBlanked("text")',
    },
  },
];

export const checkedSets: readonly CheckedEquivalence[] = [
  {
    // A call the condition refuses is refused alike under every spelling of it.
    name: 'traitBoundRefused',
    codes: [5101],
    declarations: ['struct Opaque { n: Int }'],
    members: {
      bare: [
        'fn traitBoundRefusedBare<T: Comparable>(a: T, b: T) -> Bool: a > b',
        'fn subject() -> Bool: traitBoundRefusedBare(Opaque{n: 1}, Opaque{n: 2})',
      ],
      keyword: [
        'fn traitBoundRefusedKeyword<T extends Comparable>(a: T, b: T) -> Bool: a > b',
        'fn subject() -> Bool: traitBoundRefusedKeyword(Opaque{n: 1}, Opaque{n: 2})',
      ],
    },
  },
  {
    // A value outside a `within` bound is refused under both spellings.
    name: 'withinBoundRefused',
    codes: [5134],
    declarations: ['type Stage = "draft" | "sent"'],
    members: {
      bare: [
        'fn withinBoundRefusedBare<T: Stage>(a: T) -> T: a',
        'fn subject() -> String: withinBoundRefusedBare("lost")',
      ],
      keyword: [
        'fn withinBoundRefusedKeyword<T within Stage>(a: T) -> T: a',
        'fn subject() -> String: withinBoundRefusedKeyword("lost")',
      ],
    },
  },
];
