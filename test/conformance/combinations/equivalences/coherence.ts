/**
 * Coherence (§8.2): where a type meets a condition, generic code calls what that type meets it
 * with, the function a direct call at the type would choose. Each set follows one of §8.2's own
 * examples: a codec at an optional argument, a function declared for a union serving its members,
 * the narrower union's function winning, and a member's own function winning over a union's.
 */

import type { RunEquivalence } from '../equivalences.ts';

export const runSets: readonly RunEquivalence[] = [
  {
    // `json.parse<T?>` at `T = String?` decodes as `json.parse<String?>` does.
    name: 'coherentCodec',
    type: 'String',
    outcome: '"s:a,none"',
    declarations: [
      "import * as json from '/std/json'",
      'fn decodedOptional<T: json.Decodable & Stringable>(text: String) -> String:',
      '  match json.parse<T?>(text):',
      '    case Ok(v): if v is None: "none" else: `s:${v}`',
      '    case Err(_): "err"',
      'fn decodedString(text: String) -> String:',
      '  match json.parse<String?>(text):',
      '    case Ok(v): if v is None: "none" else: `s:${v}`',
      '    case Err(_): "err"',
    ],
    members: {
      generic: '`${decodedOptional<String?>("\\"a\\"")},${decodedOptional<String?>("null")}`',
      direct: '`${decodedString("\\"a\\"")},${decodedString("null")}`',
    },
  },
  {
    // A function declared for a union naming no type parameter is one for each member.
    name: 'unionWitness',
    type: 'String',
    outcome: '"d5,dnone,d5"',
    declarations: [
      'trait Describe { fn describe(self: Self) -> String }',
      'fn describe(self: Int?) -> String: if self is None: "dnone" else: `d${self}`',
      'fn viaTrait<T: Describe>(x: T) -> String: x.describe()',
      'fn absentInt() -> Int?: none',
      'fn presentInt() -> Int?: 5',
    ],
    members: {
      generic: '`${viaTrait(5)},${viaTrait(none)},${viaTrait(presentInt())}`',
      direct: '`${describe(5)},${describe(absentInt())},${describe(presentInt())}`',
    },
  },
  {
    // Of two unions holding a member, the narrower union's function is the member's.
    name: 'narrowerUnionWitness',
    type: 'String',
    outcome: '"opt,opt,wide"',
    declarations: [
      'trait Labelled { fn labelled(self: Self) -> String }',
      'fn labelled(self: Int?) -> String: "opt"',
      'fn labelled(self: Int | String | None) -> String: "wide"',
      'fn viaLabel<T: Labelled>(x: T) -> String: x.labelled()',
    ],
    members: {
      generic: '`${viaLabel(1)},${viaLabel(none)},${viaLabel("s")}`',
      direct:
        '{ const n: Int? = 1; const a: Int? = none; const s: Int | String | None = "s"; `${labelled(n)},${labelled(a)},${labelled(s)}` }',
    },
  },
  {
    // A member's own function is the one for it, beside a union's.
    name: 'memberOwnWitness',
    type: 'String',
    outcome: '"own,union"',
    declarations: [
      'trait OwnTagged { fn ownTagged(self: Self) -> String }',
      'fn ownTagged(self: Int) -> String: "own"',
      'fn ownTagged(self: Int?) -> String: "union"',
      'fn viaOwnTag<T: OwnTagged>(x: T) -> String: x.ownTagged()',
    ],
    members: {
      generic: '`${viaOwnTag(1)},${viaOwnTag(none)}`',
      direct: '{ const a: Int? = none; `${ownTagged(1)},${ownTagged(a)}` }',
    },
  },
  {
    // A requirement through `any` runs the boxed member's own function.
    name: 'anyWitness',
    type: 'String',
    outcome: '"own,union"',
    declarations: [
      'trait Marked { fn marked(self: Self) -> String }',
      'fn marked(self: Int) -> String: "own"',
      'fn marked(self: Int?) -> String: "union"',
      'fn viaAny(xs: Array<any(Marked)>) -> String: xs.map { it.marked() }.join(",")',
      'fn viaGeneric<T: Marked>(x: T) -> String: x.marked()',
    ],
    members: {
      any: 'viaAny([1, none])',
      generic: '`${viaGeneric(1)},${viaGeneric(none)}`',
    },
  },
];
