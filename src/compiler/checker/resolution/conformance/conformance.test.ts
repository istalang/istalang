/**
 * Meeting constraints (§8.1, §8.2): a required field is met by a struct's field of the same name
 * and type, a required function by a function declared beside the type or the trait, with the
 * required result, the same wherever the constraint is met, Sendable is derived from what a type
 * holds (§7.4), and a recursive struct or union meets a struct constraint or member trait
 * coinductively while non-contractive witness cycles report 5114.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { decodeJson } from '../../../../definition/formats/codec.ts';
import { startToEnd, testRuntime } from '../../../../runtime/runtime.test-kit.ts';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { directFunction } from '../../../binder/function-names.ts';
import { compiledEncoded, diagnosedAt } from '../../../compile.test-kit.ts';
import { idOf } from '../../../program/program.test-kit.ts';
import { checkedApart, reported } from '../../check.test-kit.ts';
import { checkProgram } from '../../check.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import { intType, stringType } from '../../types/type/primitives.ts';
import { callWithTypes } from '../applying/silent-choice.ts';
import { formNodeLibrary } from './conformance.test-kit.ts';

const { endlessConformance, notConforming, unmetCondition } = checkerDiagnostics;

function unmet(text: string, others: Readonly<Record<string, string>> = {}): boolean {
  const { codes } = reported(text, others);
  if (codes.some((code) => code !== notConforming.code)) {
    throw new Error(`Unexpected diagnostics ${codes.join(', ')} in:\n${text}`);
  }
  return codes.length > 0;
}

async function runSource(source: string): Promise<unknown> {
  const state = await startToEnd(testRuntime(), compiledEncoded(source));
  return state.kind === 'finished' ? decodeJson(String(state.outcome)) : state;
}

const fieldTypes = [
  ['Int', '1'],
  ['String', '"a"'],
  ['Int?', 'none'],
  ['(Int, Int)', '(1, 2)'],
] as const;

const fields = fc.record({
  name: fc.constantFrom('cents', 'label'),
  type: fc.constantFrom(...fieldTypes),
});

describe('a required field', () => {
  it("is met by a struct's field of the same name whose type is within the required one, named or not (proposal 22, Rule 1)", () => {
    fc.assert(
      fc.property(fields, fields, fc.boolean(), (required, declared, isNamed) => {
        const [declaredType, value] = declared.type;
        const field = `${declared.name}: ${declaredType}`;
        const type = isNamed ? 'Item' : `struct { ${field} }`;
        const text = [
          `trait Priced { ${required.name}: ${required.type[0]} }`,
          `struct Item { ${field} }`,
          'fn priceOf<T is Priced>(item: T) -> Int: 1',
          'fn main() -> Int:',
          `  const item: ${type} = ${isNamed ? 'Item' : 'struct'}{${declared.name}: ${value}}`,
          '  priceOf(item)',
        ].join('\n');
        // Of the field types, only `Int` is within another: `Int?`.
        const within =
          required.type === declared.type ||
          (declared.type[0] === 'Int' && required.type[0] === 'Int?');
        expect(unmet(text)).toBe(!(required.name === declared.name && within));
      }),
      { numRuns: 40 },
    );
  });
});

const monoid = [
  'trait Monoid:',
  '  fn Self.zero() -> Self',
  '  fn op_add(left: Self, right: Self) -> Self',
  'fn sum<T is Monoid>(a: T, b: T) -> T:',
  '  T.zero() + a + b',
].join('\n');

describe('a required function', () => {
  it.each([
    [
      'is met by a static and a prelude function in scope',
      'fn Int.zero() -> Int: 0',
      'sum(1, 2)',
      false,
    ],
    ['is unmet when no function of its name is visible', '', 'sum(1, 2)', true],
    [
      'is unmet by a function giving another result',
      'fn Int.zero() -> String: "0"',
      'sum(1, 2)',
      true,
    ],
    [
      'is unmet by a function taking the type only wrapped into an optional',
      [
        'struct Money { cents: Int }',
        'fn Money.zero() -> Money: Money{cents: 0}',
        'fn op_add(left: Money?, right: Money?) -> Money: panic("unreached")',
      ].join('\n'),
      'sum(Money{cents: 1}, Money{cents: 2}).cents',
      true,
    ],
    [
      "is met by a type parameter's own constraint",
      'fn Int.zero() -> Int: 0\nfn twice<U is Monoid>(a: U) -> U: sum(a, a)',
      'twice(1)',
      false,
    ],
  ])('%s', (_, declared, call, isUnmet) => {
    expect(unmet(`${monoid}\n${declared}\nfn main() -> Int: ${call}`)).toBe(isUnmet);
  });

  it('is met through the module declaring the trait, without importing the functions', () => {
    const lib = [
      'trait Named { fn name(self: Self) -> String, fn Self.anonymous() -> Self }',
      'fn name(self: Int) -> String: "int"',
      'fn Int.anonymous() -> Int: 0',
    ].join('\n');
    const main = [
      "import Named from '/pkg/lib'",
      'fn named<T is Named>(value: T) -> String: value.name()',
      'fn main() -> String: named(1)',
    ].join('\n');
    expect(unmet(main, { lib })).toBe(false);
  });

  it('is met through the module declaring the type, without importing the functions', () => {
    const lib = [
      'struct Money { cents: Int }',
      'fn Money.zero() -> Money: Money{cents: 0}',
      'fn op_add(left: Money, right: Money) -> Money: Money{cents: left.cents + right.cents}',
    ].join('\n');
    const call = 'sum(Money{cents: 1}, Money{cents: 2}).cents';
    const main = `import Money from '/pkg/lib'\n${monoid}\nfn main() -> Int: ${call}`;
    expect(unmet(main, { lib })).toBe(false);
  });

  it.each([
    ['money', 'money', false],
    ['main', 'money', true],
    ['money', 'main', true],
    ['main', 'main', true],
  ])(
    'with zero in %s and add in %s, is met only by functions beside the type or the trait: unmet %s',
    (zeroIn, addIn, isUnmet) => {
      const zero = 'fn Money.zero() -> Money: Money{cents: 0}';
      const add =
        'fn op_add(left: Money, right: Money) -> Money: Money{cents: left.cents + right.cents}';
      const placed = (module: string) =>
        [zeroIn === module ? zero : '', addIn === module ? add : ''].join('\n');
      const money = `struct Money { cents: Int }\n${placed('money')}`;
      const main = [
        "import Money from '/pkg/money'",
        "import sum from '/pkg/monoid'",
        placed('main'),
        'fn main() -> Int: sum(Money{cents: 1}, Money{cents: 2}).cents',
      ].join('\n');
      expect(unmet(main, { money, monoid })).toBe(isUnmet);
    },
  );
});

describe('a required static function', () => {
  it.each([
    ['dec', false],
    ['main', true],
  ])(
    'taking a type declared in dec, with the function declared in %s, is unmet: %s',
    (declaredIn, isUnmet) => {
      const from = 'fn Money.from(value: Dec) -> Money: Money{cents: value.units}';
      const placed = (module: string) => (declaredIn === module ? from : '');
      const dec = `import Money from '/pkg/money'\nstruct Dec { units: Int }\n${placed('dec')}`;
      const main = [
        "import Money from '/pkg/money'\nimport Dec from '/pkg/dec'",
        placed('main'),
        'fn convert<T is Convertible<Dec>>(value: Dec) -> T: T(value)',
        'fn main() -> Int: { const money: Money = convert(Dec{units: 2}); money.cents }',
      ].join('\n');
      expect(unmet(main, { money: 'struct Money { cents: Int }', dec })).toBe(isUnmet);
    },
  );
});

describe('Sendable', () => {
  const declarations = [
    'struct Envelope<T is Sendable> { value: T }',
    'struct Money { cents: Int }',
    'struct Handler { run: fn() -> Int }',
    'struct Tree { children: Array<Tree> }',
  ].join('\n');

  it.each([
    ['Int', true],
    ['(Int, String)', true],
    ['Money', true],
    ['Tree', true],
    ['Int?', true],
    ['Handler', false],
    ['fn() -> Int', false],
    ['Array<fn() -> Int>', false],
    ['Slot<Int>', false],
  ])('holds for %s: %s', (type, isSendable) => {
    const text = `${declarations}\nista fn open(envelope: Envelope<${type}>) -> Int: 1`;
    expect(unmet(text)).toBe(!isSendable);
  });

  it.each([
    ['a type parameter constrained Sendable', '<T is Sendable>', false],
    ['an unconstrained type parameter', '<T>', true],
  ])('holds for %s only', (_, parameters, isUnmet) => {
    const text = `${declarations}\nfn wrap${parameters}(value: T) -> Envelope<T>: Envelope{value}`;
    expect(unmet(text)).toBe(isUnmet);
  });
});

describe('a derived trait', () => {
  function needs(text: string): readonly string[] {
    const main = `import * as json from "/std/json"\n${text}`;
    const { diagnostics } = diagnosedAt(stdProgramOf({ 'main.ista': main }), 'main.ista');
    return diagnostics.map(({ code, message }) => {
      const needed = message.slice(message.indexOf('it needs ') + 'it needs '.length, -1);
      return code === notConforming.code ? needed : `${code}: ${message}`;
    });
  }

  it.each([
    [
      'Sendable, of a function',
      'struct Sent<T is Sendable> { value: T }\nfn f(x: Sent<fn() -> Int>): ()',
      'every value inside it to be sendable',
    ],
    [
      'Encodable, of a handle, as Sendable first',
      'ista fn f(x: Slot<Int>) -> String: json.stringify(x)',
      'every value inside it to be sendable',
    ],
    [
      'Encodable, of a sendable function',
      'fn f(x: sendable fn() -> Int) -> String: json.stringify(x)',
      'a JSON form, which no function has',
    ],
    [
      'Encodable, of a struct holding one',
      'struct Job { run: sendable fn() -> Int }\nfn f(x: Job) -> String: json.stringify(x)',
      "its field 'run' to be Encodable",
    ],
    [
      'Encodable, of a type parameter',
      'fn f<T is Sendable>(x: T) -> String: json.stringify(x)',
      "'toJson' as Encodable declares it",
    ],
    [
      'Decodable, of a type parameter',
      'fn f<T is Sendable>() -> Result<T>: json.parse("1")',
      "'fromJson' as Decodable declares it",
    ],
  ])('%s says what it needs', (_, text, needed) => {
    expect(needs(text)).toEqual([needed]);
  });
});

describe('declared witness constraints and typed calls', () => {
  it('reports the unmet constraint on a declared witness instead of reporting the witness missing', () => {
    const text = [
      'import * as json from "/std/json"',
      'struct Point { x: Int, y: Int }',
      'struct Box<T> { value: T }',
      'fn toJson<T is Stringable>(self: Box<T>) -> json.Json: json.encodeText(self.value)',
      'fn main() -> String: json.stringify(Box{value: Point{x: 1, y: 2}})',
    ].join('\n');
    const diagnostics = stdProgramOf({ 'main.ista': text });
    const checked = checkProgram(diagnostics).diagnosticsOf(idOf('main.ista'));
    expect(checked.map((each) => each.message)).toEqual([
      expect.stringContaining('Point') && expect.stringContaining('Stringable'),
    ]);
  });

  it('callWithTypes sizes arguments per candidate when overloads differ in arity', () => {
    const program = stdProgramOf({
      'main.ista': ['fn pick<T>(a: T) -> T: a', 'fn pick<T, U>(a: T, b: U) -> U: b'].join('\n'),
    });
    const checker = checkedApart(program);
    const entity = checker.bindings.exportsOf(idOf('main.ista')).get('pick');
    const overloads = entity?.kind === 'functions' ? entity.overloads : [];
    const candidates = overloads.map(directFunction);
    const chosen = callWithTypes(checker, candidates, [intType, stringType]);
    expect(chosen?.function).toBe(overloads[1]);
  });
});

describe('coinductive struct-constraint and union-member conformance', () => {
  const formBuilderBase = [
    formNodeLibrary,
    'struct CategoryModel { name: Field<String>, children: List<Group<CategoryModel>> }',
    'fn categoryModel() -> Group<CategoryModel>:',
    '  Group{fields: CategoryModel{name: new Field<String>{}, children: new List<Group<CategoryModel>>{make: fn(): categoryModel()}}}',
  ].join('\n');

  it('checks and runs recursive CategoryModel through List<Group<CategoryModel>> and struct { [_] is FormNode }', async () => {
    const source = [
      formBuilderBase,
      "import * as runtime from '/std/runtime'\nlive async fn main() -> String: await runtime.run(runtime.id()) _main()\nista async fn _main() -> String:",
      '  const root = categoryModel()',
      '  root.load(struct{name: "Hardware", children: [struct{name: "Bolts", children: []}]})',
      '  match root.read():',
      '    case Ok(d): `${d.name}:${d.children.length()}`',
      '    case Err(error): error.message',
    ].join('\n');
    expect(reported(source).codes).toEqual([]);
    expect(await runSource(source)).toBe('Hardware:1');
  });

  it('checks and runs a recursive union meeting a user trait through its members', async () => {
    const source = [
      'trait Pretty { fn pretty(self: Self) -> String }',
      'fn pretty(self: String) -> String: self',
      'fn pretty(self: None) -> String: "none"',
      'struct Group<S is struct { [_] is Pretty }> { fields: S }',
      'fn pretty<S is struct { [_] is Pretty }>(self: Group<S>) -> String:',
      '  `{${[for k, v in ...self.fields: `${k}=${v.pretty()}`].join(",")}}`',
      'struct Node { label: String, next: Group<Node> | None }',
      'fn showUnion(u: Group<Node> | None) -> String: u.pretty()',
      "import * as runtime from '/std/runtime'\nlive async fn main() -> String: await runtime.run(runtime.id()) _main()\nista async fn _main() -> String:",
      '  const leaf: Group<Node> | None = Group{fields: Node{label: "b", next: none}}',
      '  const root: Group<Node> | None = Group{fields: Node{label: "a", next: leaf}}',
      '  showUnion(root)',
    ].join('\n');
    expect(reported(source).codes).toEqual([]);
    expect(await runSource(source)).toBe('{label=a,next={label=b,next=none}}');
  });

  it('still refuses blanket, mutual-blanket and expanding witness cycles with 5114, and reports 5134 on a truly failing field', () => {
    const single =
      'trait Bad { fn act(self: Self) -> Int }\nfn act<T is Bad>(self: T) -> Int: self.act()\nfn main() -> Int: 1.act()';
    const mutual =
      'trait A { fn a(self: Self) -> Int }\ntrait B { fn b(self: Self) -> Int }\nfn a<T is B>(self: T) -> Int: self.b()\nfn b<T is A>(self: T) -> Int: self.a()\nfn main() -> Int: 1.a()';
    const expanding =
      'trait Bad<U> { fn act(self: Self, u: U) -> Int }\nstruct Box<T> { value: T }\nfn act<T, U is Bad<Box<U>>>(self: Box<T>, u: U) -> Int: u.act(Box{value: u})\nfn main() -> Int: Box{value: 1}.act(Box{value: 2})';
    const endlessInStruct =
      'trait Show { fn show(self: Self) -> String }\nstruct Badge { label: String }\nfn show<T is Show>(self: T) -> String: "?"\nstruct Group<S is struct { [_] is Show }> { fields: S }\nfn main(g: Group<{ badge: Badge }>) -> Int: 0';
    expect(reported(single).codes).toEqual([endlessConformance.code]);
    expect(reported(mutual).codes).toEqual([endlessConformance.code]);
    expect(reported(expanding).codes).toEqual([endlessConformance.code]);
    expect(reported(endlessInStruct).codes).toEqual([endlessConformance.code]);
    fc.assert(
      fc.property(fc.constantFrom('Field<Int>', 'Int'), (extraType) => {
        const { codes } = reported(
          `${formBuilderBase}\nstruct Rec { children: List<Group<Rec>>, extra: ${extraType} }\nfn check(g: Group<Rec>): ()`,
        );
        expect(codes).toEqual(
          extraType === 'Field<Int>' ? [] : expect.arrayContaining([unmetCondition.code]),
        );
      }),
      { numRuns: 4 },
    );
  });
});

// Ranking two overloads as declared judges their bounds, never by a witness search that chooses
// between the same two again.
describe('two overloads bounded by the trait they witness', () => {
  it('rank without searching for their witness forever', () => {
    const declarations = [
      'trait Bad { fn act(self: Self) -> Int }',
      'struct Box<T> { value: T }',
      'fn act<T is Bad>(self: T) -> Int: 0',
      'fn act<U is Bad>(self: Box<U>) -> Int: 1',
    ].join('\n');
    expect(reported(declarations).codes).toEqual([]);
  });
});

describe('a type a requirement names exactly', () => {
  // Equivalent types may be laid out apart, and a met requirement's value is used as it is.
  const pairs = '(Int, Bool) | (String, Bool)';
  const box = 'struct Box { held: (Int | String, Bool) }';

  it.each([
    [
      "a witness's result",
      `trait Pairs { fn pair(self: Self) -> ${pairs} }\n${box}\nfn pair(self: Box) -> (Int | String, Bool): self.held\nfn via<T is Pairs>(t: T) -> ${pairs}: t.pair()`,
      notConforming.code,
    ],
    [
      'a stored field meeting a required one',
      `trait Held { held: ${pairs} }\n${box}\nfn via<T is Held>(t: T) -> ${pairs}: t.held`,
      notConforming.code,
    ],
    [
      "a struct constraint's field",
      `${box}\nfn via<S is struct { held: ${pairs} }>(s: S) -> ${pairs}: s.held`,
      unmetCondition.code,
    ],
  ])('is no equivalent one laid out apart: %s', (_, declarations, code) => {
    const source = `${declarations}\nfn main() -> Int:\n  _ = via(Box{held: ("x", true)})\n  1`;
    expect(reported(source).codes).toEqual([code]);
  });
});
