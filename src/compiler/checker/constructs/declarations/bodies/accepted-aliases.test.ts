/**
 * A program the checker accepts lowers (§5.2, §4.6): with no error reported, no type it uses is
 * the error type or a type `match` use left unreduced, whatever its aliases forward to, recurse
 * through or reduce to, so lowering never meets a type a diagnostic should have explained.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { batchOf } from '../../../../../../test/conformance/harness/batch.ts';
import { programRunning } from '../../../../../../test/main-runs.test-kit.ts';
import { longTestTimeout } from '../../../../../../test/timeouts.ts';
import { programModule } from '../../../../program/modules.ts';
import { idOf } from '../../../../program/program.test-kit.ts';
import type { Program } from '../../../../program/program.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import { checkProgram } from '../../../check.ts';
import { computedTypesIn, errorIn } from '../../../types/parts/type-parts.ts';
import type { Type } from '../../../types/type/index.ts';

/**
 * Aliases to build `A`, `B` and `S.Data` from: transparent, forwarding, union-making and matching.
 */
const helpers = [
  'type Id<T> = T',
  'type OrInt<T> = T | Int',
  'type IdMatch<T> = match T:',
  '  case _: T',
  'type Wrap<T> = match T:',
  '  case _: Int | Array<T>',
  'struct Box<T> { value: T }',
];

/** A type built from `X`, guarded or not, through each kind of alias and type. */
const shapes = [
  'X',
  'Id<X>',
  'OrInt<X>',
  'IdMatch<X>',
  'Wrap<X>',
  'Int | Array<X>',
  'Array<X>',
  'Box<X>',
  'X?',
  '{ v: X }',
];

const typeBuilt = fc
  .tuple(fc.constantFrom(...shapes), fc.constantFrom('A', 'B', 'Int'))
  .map(([shape, inner]) => shape.replace('X', inner));

const dataBuilt = fc
  .tuple(fc.constantFrom(...shapes), fc.constantFrom('S.Data', 'Int'))
  .map(([shape, inner]) => shape.replace('X', inner));

/** A program of the helpers, `A`, `B` and a struct whose `Data` is a type `match`, all used. */
function programText(a: string, b: string, data: string): string {
  return programRunning(
    'Int',
    '0',
    ...helpers,
    'struct S:',
    '  x: Int',
    '  type Data = match Int:',
    `    case Int: ${data}`,
    `type A = ${a}`,
    `type B = ${b}`,
    'fn f(a: A, b: B, d: S.Data) -> Int: 0',
  );
}

/** Why a type lowering would meet is none: the error type, or a type `match` use not reduced. */
function unexplained(type: Type): string | undefined {
  if (errorIn(type) !== undefined) {
    return 'the error type';
  }
  return computedTypesIn(type).some((computed) => computed.kind === 'match')
    ? 'an unreduced type match'
    : undefined;
}

/** A program each draw: its `A`, `B` and `S.Data` built through the aliases. */
const programBuilt = fc
  .tuple(typeBuilt, typeBuilt, dataBuilt)
  .map(([a, b, data]) => programText(a, b, data));

/** The parameter types of `f` in case `key` of `program`. */
function parameterTypesOf(program: Program, key: string): readonly Type[] {
  const f = programModule(program, idOf(key)).tree.root.items.find(
    (item): item is FunctionDeclaration =>
      item.kind === 'FunctionDeclaration' && item.name.text === 'f',
  );
  return f === undefined
    ? []
    : checkProgram(program)
        .parametersOf(f)
        .map(({ type }) => type);
}

describe('a program the checker accepts', () => {
  // A draw is a batch of programs, each a case, so the std modules are checked and lowered once
  // per batch rather than once per program; the accepted cases lower as a batch of their own.
  it('uses no type a diagnostic should have explained, and lowers', {
    timeout: longTestTimeout,
  }, () => {
    fc.assert(
      fc.property(fc.array(programBuilt, { minLength: 1, maxLength: 30, size: 'max' }), (texts) => {
        const files = Object.fromEntries(texts.map((text, at) => [`case${at}`, text]));
        const checked = batchOf(files);
        const accepted = Object.keys(files).filter(
          (key) =>
            !checked.diagnostics(key).diagnostics.some(({ severity }) => severity === 'error'),
        );
        const lowered = batchOf(files, accepted);
        for (const key of accepted) {
          const types = parameterTypesOf(lowered.compiled(key).program, key);
          expect(types.map(unexplained)).toEqual(types.map(() => undefined));
        }
      }),
      { numRuns: 20 },
    );
  });
});
