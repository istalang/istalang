/**
 * The commutation law of a recursive alias use and what it unfolds to (§4.6, proposal 5 note 11),
 * over every kind a body can be (a tuple, a function, a nominal type, an anonymous struct, a
 * union): the two are one type by key, and a literal of generated nesting built against the alias
 * runs to the value the same literal built against the body written out gives, passed where the
 * alias is expected.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { slowTestTimeout } from '../../../../../test/timeouts.ts';
import { wellKnown } from '../../../../foundation/language/well-known/index.ts';
import { mainGives } from '../../../../stdlib/prelude/prelude.test-kit.ts';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { lines } from '../../../parser/parse.test-kit.ts';
import { programModule } from '../../../program/modules.ts';
import { idOf } from '../../../program/program.test-kit.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import { type Checker, checkProgram } from '../../check.ts';
import { unfoldRecursive } from '../type/computed-types.ts';
import type { Type } from '../type/index.ts';
import { wellKnownArguments } from '../type/well-known.ts';
import { sameNormalForm } from './identity.ts';
import { typeKeys } from './type-keys.ts';

/**
 * A recursive alias `R` of one body kind: its body, a literal of `depth` levels, and its measure.
 */
interface BodyKind {
  readonly name: string;
  readonly body: string;
  readonly literal: (depth: number) => string;
  /** A function `measure(r: R) -> Int` counting the levels a value of `R` has. */
  readonly measure: string;
}

/** `depth` levels of `wrap`, around `innermost`. */
function nested(depth: number, innermost: string, wrap: (inner: string) => string): string {
  return depth === 0 ? innermost : wrap(nested(depth - 1, innermost, wrap));
}

const kinds: readonly BodyKind[] = [
  {
    name: 'tuple',
    body: '(Int, R?)',
    literal: (depth) => nested(depth, '(1, none)', (inner) => `(1, ${inner})`),
    measure: lines(
      'fn measure(r: R) -> Int:',
      '  match r.1:',
      '    case None: return 1',
      '    case R as next: return 1 + measure(next)',
    ),
  },
  {
    name: 'nominal',
    body: 'Array<R>',
    literal: (depth) => nested(depth, '[]', (inner) => `[${inner}]`),
    measure: lines(
      'fn measure(r: R) -> Int:',
      '  for item in r:',
      '    return 1 + measure(item)',
      '  return 1',
    ),
  },
  {
    name: 'shape',
    body: '{ head: Int, tail: R? }',
    literal: (depth) =>
      nested(depth, 'struct{head: 1, tail: none}', (inner) => `struct{head: 1, tail: ${inner}}`),
    measure: lines(
      'fn measure(r: R) -> Int:',
      '  match r.tail:',
      '    case None: return 1',
      '    case R as next: return 1 + measure(next)',
    ),
  },
  {
    name: 'union',
    body: 'Int | Array<R>',
    literal: (depth) => nested(depth, '1', (inner) => `[${inner}]`),
    measure: lines(
      'fn measure(r: R) -> Int:',
      '  match r:',
      '    case Int: return 1',
      '    case Array<R> as items:',
      '      for item in items:',
      '        return 1 + measure(item)',
      '      return 1',
    ),
  },
];

/** `main.ista`'s checker, and the parameter types of its first function. */
function checkedParameters(main: string): {
  readonly checker: Checker;
  readonly types: readonly Type[];
} {
  const program = stdProgramOf({ 'main.ista': main });
  const checker = checkProgram(program);
  const check = programModule(program, idOf('main.ista')).tree.root.items.find(
    (item): item is FunctionDeclaration => item.kind === 'FunctionDeclaration',
  );
  return {
    checker,
    types: check === undefined ? [] : checker.parametersOf(check).map((p) => p.type),
  };
}

describe('a recursive use and what it unfolds to', () => {
  it('are one type by key, whatever the body kind, alone and inside a container', () => {
    const bodies = [...kinds.map((kind) => kind.body), 'fn(Int) -> R'];
    for (const body of bodies) {
      const [use, array] = checkedParameters(
        `type R = ${body}\nfn check(r: R, rs: Array<R>): ()`,
      ).types;
      if (use?.kind !== 'recursive' || array?.kind !== 'nominal') {
        throw new Error(`Expected a recursive use and an array of it for ${body}`);
      }
      const unfolding = unfoldRecursive(use);
      expect(sameNormalForm(unfolding, use)).toBe(true);
      expect(typeKeys.typeKey(unfolding)).toBe(typeKeys.typeKey(use));
      const ofUnfolding = { ...array, arguments: [unfolding] };
      expect(typeKeys.typeKey(ofUnfolding)).toBe(typeKeys.typeKey(array));
    }
  });

  it("read as the well-known type it unfolds to, with that type's arguments", () => {
    const { checker, types } = checkedParameters('type R = Array<R>\nfn check(r: R): ()');
    const [use] = types;
    if (use?.kind !== 'recursive') {
      throw new Error('Expected a recursive use');
    }
    const [element] = wellKnownArguments(checker, wellKnown.array, use) ?? [];
    expect(element !== undefined && sameNormalForm(element, use)).toBe(true);
  });

  it("run the well-known type's ordinary operations through a recursive alias of it", async () => {
    const declarations = lines(
      'type A = Array<A | Int>',
      'type M = Map<String, M | Int>',
      'type F = Future<F | Int, "ista">',
      'type R = Result<R | Int>',
      'ista async fn one() -> F | Int: 1',
      'fn unwrapped(r: R) -> Result<Int>:',
      '  match r?:',
      '    case Int as n: return Ok(n)',
      '    case R: return Ok(-1)',
    );
    const body = lines(
      'let a: A = [1, [2]]',
      'a.push(3)',
      'a[0] = 5',
      'const first = match a[0]:',
      '  case Int as n: n',
      '  case A: -1',
      'let m: M = [:]',
      'm["a"] = 1',
      'm["b"] = [:]',
      'const f: F = one()',
      'const awaited = match await f:',
      '  case Int as n: n',
      '  case F: -1',
      'const ok: R = Ok(7)',
      'const failed: R = Err(Error{message: "m", code: "c"})',
      'const fromOk = match unwrapped(ok):',
      '  case Ok(value): value',
      '  case Err(_): -1',
      'const fromErr = match unwrapped(failed):',
      '  case Ok(_): 0',
      '  case Err(_): -2',
      'return (a.length(), first, m.size(), awaited, fromOk, fromErr)',
    );
    expect(await mainGives('(Int, Int, Int, Int, Int, Int)', body, declarations)).toEqual([
      3, 5, 2, 1, 7, -2,
    ]);
  });

  it('build a literal of any nesting to one value, against the alias or its body written out', {
    timeout: slowTestTimeout,
  }, async () => {
    await fc.assert(
      fc.asyncProperty(fc.constantFrom(...kinds), fc.nat({ max: 3 }), async (kind, depth) => {
        const literal = kind.literal(depth);
        const declarations = lines(
          `type R = ${kind.body}`,
          kind.measure,
          `fn asAlias() -> R: ${literal}`,
          `fn asBody() -> ${kind.body}: ${literal}`,
        );
        const measured = await mainGives(
          '(Int, Int)',
          'return (measure(asAlias()), measure(asBody()))',
          declarations,
        );
        expect(measured).toEqual([depth + 1, depth + 1]);
      }),
      { numRuns: 24 },
    );
  });

  it('build a literal mixing items only checking types with items of other types, wherever it goes', {
    timeout: slowTestTimeout,
  }, async () => {
    await fc.assert(
      fc.asyncProperty(mixedItems, async (literal) => {
        const declarations = lines(
          'type R = Int | String | Array<R>',
          'fn one() -> Int: 1',
          'fn ints() -> Array<Int>: [1, 2]',
          'fn weight(r: R) -> Int:',
          '  match r:',
          '    case Int as n: return n',
          '    case String: return 1',
          '    case Array<R> as items:',
          '      let total = 0',
          '      for item in items:',
          '        total += weight(item)',
          '      return total',
          `fn asAlias() -> R: ${literal.text}`,
          `fn asBody() -> Int | String | Array<R>: ${literal.text}`,
          'fn passed(r: R) -> R: r',
          `fn asArgument() -> R: passed(${literal.text})`,
          'fn asConstant() -> R:',
          `  const r: R = ${literal.text}`,
          '  return r',
        );
        const built = ['asAlias()', 'asBody()', 'asArgument()', 'asConstant()'];
        const weights = await mainGives(
          `(${built.map(() => 'Int').join(', ')})`,
          `return (${built.map((each) => `weight(${each})`).join(', ')})`,
          declarations,
        );
        expect(weights).toEqual(built.map(() => literal.weight));
      }),
      { numRuns: 24 },
    );
  });
});

/** A literal of `R = Int | String | Array<R>` as written, and what `weight` counts of its value. */
interface Mixed {
  readonly text: string;
  readonly weight: number;
}

/**
 * Arrays nesting items of every kind: a literal Int or String, which have types of their own, and
 * arithmetic, a call or a spread of a call's array, whose types only checking tells, side by side
 * at any depth.
 */
const mixedItems: fc.Arbitrary<Mixed> = fc.letrec<{ item: Mixed; array: Mixed }>((tie) => ({
  item: fc.oneof(
    { depthSize: 'small', withCrossShrink: true },
    fc.constant({ text: '2', weight: 2 }),
    fc.constant({ text: '"s"', weight: 1 }),
    fc.constant({ text: '1 + 1', weight: 2 }),
    fc.constant({ text: 'one()', weight: 1 }),
    fc.constant({ text: '...ints()', weight: 3 }),
    tie('array'),
  ),
  array: fc.array(tie('item'), { minLength: 1, maxLength: 3 }).map((items) => ({
    text: `[${items.map((item) => item.text).join(', ')}]`,
    weight: items.reduce((total, item) => total + item.weight, 0),
  })),
})).array;
