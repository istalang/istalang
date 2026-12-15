/**
 * Uses of type `match`es as instantiations reach them (§8.1, §4.6): a recursive use stays one
 * type when its arguments are substituted, recursive or not as the substituted use decides; a use
 * with fixed arguments in its own case is a finite recursive type; a literal matches a case naming
 * its base only matched whole; and a `struct{…}` literal passed as an argument takes its type from
 * the parameter, as a typed one would. A use no case matches, however an instantiation reaches it,
 * is `Never`, which only a value meeting it refuses: test/conformance/04-types/06-type-aliases/invalid-type-match.ista.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { typeKeys } from '../../src/compiler/checker/types/identity/type-keys.ts';
import { substitute, substituteKept } from '../../src/compiler/checker/types/parts/substitution.ts';
import { unfoldRecursive } from '../../src/compiler/checker/types/type/computed-types.ts';
import { intType } from '../../src/compiler/checker/types/type/primitives.ts';
import type { FunctionDeclaration } from '../../src/compiler/syntax/declarations/functions.ts';
import { slowTestTimeout } from '../timeouts.ts';
import { codesOf, resolveWrittenTypes, runMain, spelledTypeOf } from '../written-types.test-kit.ts';

/** `Data<D>` is recursive for a `Node`, which holds nodes, and plain for a `Leaf`. */
const dataDecls = [
  'struct Node<T> { value: T, next: Array<Node<T>> }',
  'struct Leaf<T> { value: T }',
  'type Data<D> = match D:',
  '  case Node<infer T>: { value: T, next: Array<Data<D>> }',
  '  case Leaf<infer T>: { value: T }',
];

describe('recursive type `match` uses under substitution', () => {
  it('keep one identity whichever way a recursive use is substituted', () => {
    const { checker } = resolveWrittenTypes(
      ['Int'],
      [...dataDecls, 'fn gen<T>(x: Data<Node<T>>): ()'],
    );
    const module = [...checker.program.modules.values()].find((each) =>
      each.tree.root.items.some((item) => item.kind === 'FunctionDeclaration'),
    );
    const gen = module?.tree.root.items.find(
      (item): item is FunctionDeclaration =>
        item.kind === 'FunctionDeclaration' && item.name.text === 'gen',
    );
    const [parameter] = gen === undefined ? [] : checker.parametersOf(gen);
    const [typeParameter] = gen?.typeParameters ?? [];
    expect(parameter?.type.kind).toBe('recursive');
    if (parameter?.type.kind !== 'recursive' || typeParameter?.kind !== 'TypeBinder') {
      return;
    }
    const rules = checker.typeRules;
    const substitution = new Map([[typeParameter, intType]]);
    const shape = unfoldRecursive(parameter.type);
    if (shape.kind !== 'anonymous') {
      throw new Error('A recursive type match use stands for a shape.');
    }
    expect(typeKeys.typeKey(substituteKept(shape, substitution, rules))).toBe(
      typeKeys.typeKey(substitute(parameter.type, substitution, rules)),
    );
  });

  it('agree with the program written for the arguments, recursive or not', async () => {
    const generic = [
      ...dataDecls,
      'fn firstOf<D>(d: Data<D>, read: fn(Data<D>) -> Int) -> Int: read(d)',
    ];
    const recursive =
      'firstOf<Node<Int>>(struct{value: 4, next: []}, fn(d): d.value + d.next.length())';
    const plain = 'firstOf<Leaf<Int>>(struct{value: 7}, fn(d): d.value)';
    expect(await runMain('Int', `${recursive} + ${plain}`, generic)).toBe(11);
    const written = [
      ...dataDecls,
      'fn nodeFirst(d: Data<Node<Int>>) -> Int: d.value + d.next.length()',
      'fn leafFirst(d: Data<Leaf<Int>>) -> Int: d.value',
    ];
    expect(
      await runMain(
        'Int',
        'nodeFirst(struct{value: 4, next: []}) + leafFirst(struct{value: 7})',
        written,
      ),
    ).toBe(11);
  });
});

describe('a type `match` using itself with fixed arguments', () => {
  const selfDecls = ['type T1<T> = match T:', '  case _: { next: Array<T1<Int>> }'];

  it('is one finite recursive type, whatever its own argument', async () => {
    const { types, diagnosticCodes } = resolveWrittenTypes(['T1<String>', 'T1<Int>'], selfDecls);
    expect(diagnosticCodes).toEqual([]);
    expect(types.map((type) => type.kind)).toEqual(['recursive', 'recursive']);
    expect(new Set(types.map((type) => typeKeys.typeKey(type))).size).toBe(1);
    expect(
      await runMain(
        'Int',
        'const v: T1<String> = struct{next: [struct{next: []}, struct{next: []}]}\n  v.next.length()',
        selfDecls,
      ),
    ).toBe(2);
  });

  it('stays opaque over a type parameter, which may be `Never`, a union of no members', () => {
    expect(codesOf(...selfDecls, 'fn f<T>(x: T1<T>) -> Int: x.next.length()')).not.toEqual([]);
  });
});

describe('a literal matching a case naming its base type', () => {
  const decls = [
    'struct Box<T> { v: T }',
    'type M<D> = match D:',
    '  case String: "base"',
    '  case Box<String>: "boxed"',
    '  case _: "other"',
  ];
  const reduced = (written: string) => {
    const { checker, types } = resolveWrittenTypes([written], decls);
    const [type] = types;
    return type === undefined ? undefined : checker.typeKeys.typeKey(type);
  };

  it('matches it matched whole, as the subject or a member a union distributes', () => {
    expect(reduced('M<"a">')).toBe(reduced('"base"'));
    expect(reduced('M<"a" | Int>')).toBe(reduced('"base" | "other"'));
    expect(spelledTypeOf('M<"a">', decls)).toBe('M<"a">');
  });

  it('matches inside another type by its variance, a part within the one written', () => {
    expect(reduced('M<Box<"a">>')).toBe(reduced('"boxed"'));
    expect(reduced('M<Box<String>>')).toBe(reduced('"boxed"'));
  });
});

describe('a `struct{…}` literal passed as a call argument', () => {
  it('takes its type from the parameter, as a typed literal would', async () => {
    expect(
      codesOf('fn g(x: { a: Array<Int> }) -> Int: 1', 'fn h() -> Int: g(struct{a: []})'),
    ).toEqual([]);
    expect(
      await runMain(
        'Int',
        'g(struct{a: [], b: struct{c: none}}) + g(struct{a: [1, 2], b: struct{c: none}})',
        ['fn g(x: { a: Array<Int>, b: { c: Int? } }) -> Int: x.a.length() + (x.b.c ?? 1)'],
      ),
    ).toBe(4);
  });

  it('builds the recursive type a parameter expects', async () => {
    const decls = [
      'struct Field<T> { value: T? }',
      'struct Many<Row> { rows: Array<Row> }',
      'type TreeOf<D> = match D:',
      '  case Field<infer T>: T',
      '  case Many<infer R>: Array<TreeOf<R>>',
      '  case {}: { [F in keyof(D)]: TreeOf<D[F]> }',
      'struct Tree { label: Field<String>, children: Many<Tree> }',
      'fn count(t: TreeOf<Tree>) -> Int:',
      '  let total = 1',
      '  for child in t.children:',
      '    total += count(child)',
      '  total',
    ];
    const tree =
      'struct{label: "root", children: [struct{label: "a", children: []}, struct{label: "b", children: []}]}';
    expect(await runMain('Int', `count(${tree})`, decls)).toBe(3);
  });

  it('agrees with the literal given the parameter type, for any fields a call decides', {
    timeout: slowTestTimeout,
  }, async () => {
    const field = fc.constantFrom(
      { type: 'Array<Int>', literal: '[]', length: 'x.f.length()' },
      { type: 'Int?', literal: 'none', length: '(x.f ?? 0)' },
      { type: 'Array<String>', literal: '["a"]', length: 'x.f.length()' },
    );
    await fc.assert(
      fc.asyncProperty(
        fc.uniqueArray(fc.tuple(fc.constantFrom('p', 'q', 'r'), field), {
          minLength: 1,
          maxLength: 3,
          selector: ([name]) => name,
        }),
        async (fields) => {
          const shape = `{ ${fields.map(([name, f]) => `${name}: ${f.type}`).join(', ')} }`;
          const literal = `struct{${fields.map(([name, f]) => `${name}: ${f.literal}`).join(', ')}}`;
          const total = fields.map(([name, f]) => f.length.replace('x.f', `x.${name}`)).join(' + ');
          const decls = [`fn g(x: ${shape}) -> Int: ${total}`];
          expect(await runMain('Int', `g(${literal})`, decls)).toBe(
            await runMain('Int', `const typed: ${shape} = ${literal}\n  g(typed)`, decls),
          );
        },
      ),
      { numRuns: 20 },
    );
  });
});

describe('a use no case matches, reached by an instantiation', () => {
  const dataOf = [
    'struct Field<T> { value: T }',
    'type DataOf<D> = match D:',
    '  case Field<infer T>: T',
  ];

  it('is `Never`, however the instantiation reaches it, with nothing reported', () => {
    expect(
      codesOf(
        ...dataOf,
        'struct Repeat<R> { row: R }',
        'type Nested<D> = match D:',
        '  case Repeat<infer R>: Array<DataOf<R>>',
        'struct Holds<D> { data: DataOf<D> }',
        'type Rows<D> = Array<DataOf<D>>',
        'fn takes<D>(x: DataOf<D>?) -> Int: 0',
        'fn writes<D>(x: D) -> Int:',
        '  const kept: DataOf<D>? = none',
        '  0',
        'fn passes<E>(x: E) -> Int: takes<E>(none)',
        'fn calls() -> Int: takes<Int>(none) + writes<Int>(1) + passes<String>("a")',
        'fn types(holds: Holds<Int>, rows: Rows<Int>, nested: Nested<Repeat<Int>>): ()',
      ),
    ).toEqual([]);
  });

  it('is `Never` through a witness, a struct without fields and a variant’s associated type', () => {
    expect(
      codesOf(
        ...dataOf,
        'struct Wrap<T> { inner: T }',
        'trait Shows { fn show(self: Self) -> String }',
        'fn show<T>(self: Wrap<T>) -> String:',
        '  const kept: DataOf<T>? = none',
        '  "wrap"',
        'fn display<S: Shows>(x: S) -> String: x.show()',
        'fn passed() -> String: display(Wrap{inner: 1})',
        'struct Tag<D> { type Data = DataOf<D> }',
        'struct Tagged<D> { tag = Tag<D> }',
        'fn made<D>(x: D) -> D:',
        '  const _ = Tag<D>',
        '  x',
        'fn bare() -> Int:',
        '  const tagged = Tagged<Int>{}',
        '  made(1)',
        'enum Picked<T>:',
        '  Full(value: T)',
        '  type Data = match T:',
        '    case Int: String',
        'fn picked() -> Picked<String>: Picked.Full("x")',
      ),
    ).toEqual([]);
  });

  it('is `Never` where a field default reaches it, as a field type would be', () => {
    const helper = [
      'type OnlyBox<D> = match D:',
      '  case Box<infer T>: T',
      'struct Box<T> { value: T }',
      'fn helper<D>() -> Int:',
      '  const _: OnlyBox<D>? = none',
      '  0',
    ];
    expect(
      codesOf(
        ...helper,
        'struct Wrapper<D>:',
        '  x: Int = helper<D>()',
        'fn g() -> Int: Wrapper<Int>{}.x',
        'enum Choice<D>:',
        '  Held(x: Int = helper<D>())',
        'fn h(c: Choice<Int>): ()',
      ),
    ).toEqual([]);
  });

  it('lowers as a phantom type argument, whether a case matches or none does', async () => {
    const tagged = [
      'type RowOf<W> = match (W,):',
      '  case (infer T | None,): "optional"',
      'struct Tagged<W, R> { work: Fn<(), W> }',
      'fn tagged<W>(esc work: Fn<(), W>) -> Tagged<W, RowOf<W>>: Tagged<W, RowOf<W>>{work}',
    ];
    const body = [
      'const optional = tagged { [1].at(0) }',
      'const plain = tagged { 5 }',
      '`${optional.work() ?? 0}|${plain.work()}`',
    ];
    expect(await runMain('String', body.join('\n  '), tagged)).toBe('1|5');
  });
});
