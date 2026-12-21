/**
 * A type's spelled key (checker/types/identity/type-keys/index.ts) holds everything the type is
 * spelled with, so a result kept by it never answers one spelling with another's
 * (incremental-checking.md §1): every way of writing one type differently — through an alias, an
 * associated type or keys, at another node, with an `any`'s traits or a union's members in another
 * order, or reduced from a type `match` use spelled so — keys apart, while the type's key stays
 * one; and a type resolved from the same nodes by another checker keys alike. A recursive type
 * closed again from one spelling keys alike, so a revision reuses what reads it.
 */

import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../src/compiler/binder/bind.test-kit.ts';
import { checkedApart } from '../../src/compiler/checker/check.test-kit.ts';
import { typeKeys } from '../../src/compiler/checker/types/identity/type-keys/index.ts';
import {
  sameNormalFormSpelled,
  unaliased,
} from '../../src/compiler/checker/types/parts/spellings.ts';
import { idOf } from '../../src/compiler/program/program.test-kit.ts';
import type { FunctionDeclaration } from '../../src/compiler/syntax/declarations/functions.ts';
import { resolveWrittenTypes } from '../written-types.test-kit.ts';

/** One type written two ways after `declarations`. */
interface Spelling {
  readonly name: string;
  readonly declarations: readonly string[];
  readonly first: string;
  readonly second: string;
}

const spellings: readonly Spelling[] = [
  { name: 'through an alias', declarations: ['type A = Int'], first: 'A', second: 'Int' },
  {
    name: 'through an associated type',
    declarations: ['struct F { type Data = Int }'],
    first: 'F.Data',
    second: 'Int',
  },
  {
    name: 'as keys',
    declarations: ['struct S { a: Int }'],
    first: 'keyof(S)',
    second: '"a"',
  },
  {
    name: 'as a shape at another node',
    declarations: [],
    first: '{ x: Int }',
    second: '{ x: Int }',
  },
  {
    name: "with an any's traits in another order",
    declarations: [
      'trait P:',
      '  fn p(self: Self) -> Int',
      'trait Q:',
      '  fn q(self: Self) -> Int',
    ],
    first: 'any(P & Q)',
    second: 'any(Q & P)',
  },
  {
    name: "with a union's members in another order",
    declarations: [],
    first: 'Int | String',
    second: 'String | Int',
  },
  {
    name: "with an alias's arguments at other nodes",
    declarations: ['type Many<T> = Array<T>'],
    first: 'Many<{ x: Int }>',
    second: 'Many<{ x: Int }>',
  },
  {
    name: 'as a mapped type',
    declarations: [],
    first: '{ [K in "a"]: Int }',
    second: '{ a: Int }',
  },
  {
    name: 'reduced from a type match use spelled at other nodes',
    declarations: [
      'struct Wrap<S> { s: S }',
      'struct Out<S> { s: S }',
      'type Choose<D> = match D:',
      '  case Wrap<infer S>: Out<S>',
    ],
    first: 'Choose<Wrap<{ x: Int }>>',
    second: 'Choose<Wrap<{ x: Int }>>',
  },
  { name: 'nested', declarations: ['type A = Int'], first: 'Array<A>', second: 'Array<Int>' },
];

describe('a spelled key', () => {
  it.each(spellings)('keys one type written $name apart', ({ declarations, first, second }) => {
    const { types, diagnosticCodes } = resolveWrittenTypes([first, second], declarations);
    const [one, other] = types;
    expect(diagnosticCodes).toEqual([]);
    expect(one && other && typeKeys.typeKey(one)).toBe(other && typeKeys.typeKey(other));
    expect(one && other && sameNormalFormSpelled(one, other)).toBe(false);
  });

  it.each(spellings)(
    'keys a type written $name alike when another checker resolves the same nodes',
    ({ declarations, first }) => {
      const { checker, types } = resolveWrittenTypes([first], declarations);
      const again = checkedApart(checker.program);
      const probe = [...again.program.modules.values()]
        .flatMap((module) => module.tree.root.items)
        .find(
          (item): item is FunctionDeclaration =>
            item.kind === 'FunctionDeclaration' && item.name.text === '_probe',
        );
      const [resolved] = probe === undefined ? [] : again.parametersOf(probe);
      const [type] = types;
      expect(type && resolved && typeKeys.spelledKey(type)).toBe(
        resolved && typeKeys.spelledKey(resolved.type),
      );
    },
  );
});

describe('a spelled key of a type written through nested aliases', () => {
  /** `type`'s spelled key length, written as `depth` uses of an alias nested in each other. */
  const keyLength = (depth: number): number => {
    const written = `${'N<'.repeat(depth)}Int${'>'.repeat(depth)}`;
    const { types } = resolveWrittenTypes([written], ['type N<T> = (Int, T)']);
    const [type] = types;
    return type === undefined ? 0 : typeKeys.spelledKey(type).length;
  };

  it("grows with its distinct parts, though each alias's argument is in its expansion too", () => {
    expect(keyLength(20)).toBeLessThan(3 * keyLength(10));
  });
});

describe('a spelled key of a deep type written without repeats', () => {
  /** The spelled key lengths of `depth` structs nested in each other, outermost first. */
  const levelKeyLengths = (depth: number): readonly number[] => {
    const written = `${'B<'.repeat(depth)}Int${'>'.repeat(depth)}`;
    const { types } = resolveWrittenTypes([written], ['struct B<T> { v: T }']);
    const lengths: number[] = [];
    let [type] = types;
    while (type !== undefined) {
      lengths.push(typeKeys.spelledKey(type).length);
      [type] = type.kind === 'nominal' ? type.arguments : [];
    }
    return lengths;
  };

  it('grows with its depth, each level nested in it keyed by what that level holds', () => {
    const lengths = levelKeyLengths(160);
    const [halfAsDeep = 0] = levelKeyLengths(80);
    expect(lengths[0]).toBeLessThan(3 * halfAsDeep);
    expect(
      lengths.every((length, level) => level === 0 || length < (lengths[level - 1] ?? 0)),
    ).toBe(true);
  });
});

describe('a result kept for a type, computed from it as spelled', () => {
  it('answers each spelling with its own, as a JSON form does', () => {
    const { checker, types } = resolveWrittenTypes([
      'Array<{ x: Int }>',
      '{ x: Int }',
      '{ x: Int }',
    ]);
    const [, one, other] = types;
    for (const type of [one, other]) {
      const form = type === undefined ? undefined : checker.json.formOf(type);
      expect(
        type !== undefined &&
          form !== undefined &&
          sameNormalFormSpelled(form.type, unaliased(type)),
      ).toBe(true);
    }
  });
});

describe("a recursive type's spelled key", () => {
  const declarations = ['type Tree<T> = T | Array<Tree<T>>'];

  it('is one for one spelling written twice, though each closes a graph of its own', () => {
    const { types } = resolveWrittenTypes(['Tree<Int>', 'Tree<Int>'], declarations);
    const [one, other] = types;
    expect(one !== undefined && other !== undefined && sameNormalFormSpelled(one, other)).toBe(
      true,
    );
  });

  it('is one when another checker resolves the same nodes', () => {
    const { checker, types } = resolveWrittenTypes(['Tree<Int>'], declarations);
    const again = checkedApart(checker.program);
    const probe = [...again.program.modules.values()]
      .flatMap((module) => module.tree.root.items)
      .find(
        (item): item is FunctionDeclaration =>
          item.kind === 'FunctionDeclaration' && item.name.text === '_probe',
      );
    const [resolved] = probe === undefined ? [] : again.parametersOf(probe);
    const [type] = types;
    expect(type && typeKeys.spelledKey(type)).toBe(resolved && typeKeys.spelledKey(resolved.type));
  });

  it('lets an unrelated edit reuse a body reading one, closed again', () => {
    const text = [
      ...declarations,
      'fn f() -> Tree<Int>: 1',
      'fn g() -> Int:',
      '  const tree: Tree<Int> = f()',
      '  0',
    ].join('\n');
    const first = stdProgramOf({ main: text });
    const previous = checkedApart(first);
    previous.diagnosticsOf(idOf('main'));
    const second = stdProgramOf({ main: `${text}\nfn appended(x: Int) -> Int: x + 1\n` }, first);
    const checked: string[] = [];
    checkedApart(second, {
      previous,
      observe: (table, key) => {
        if (table === 'bodies') {
          checked.push((key as FunctionDeclaration).name.text);
        }
      },
    }).diagnosticsOf(idOf('main'));
    expect(checked).toEqual(['appended']);
  });

  it('keys apart two recursive aliases of one structure whose shapes stand at other nodes', () => {
    const { types } = resolveWrittenTypes(
      ['A', 'B'],
      ['type A = { head: Int, tail: A? }', 'type B = { head: Int, tail: B? }'],
    );
    const [one, other] = types;
    expect(one && other && typeKeys.typeKey(one)).toBe(other && typeKeys.typeKey(other));
    expect(one !== undefined && other !== undefined && sameNormalFormSpelled(one, other)).toBe(
      false,
    );
  });
});
