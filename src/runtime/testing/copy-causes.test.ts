/**
 * A test build checks the copies' causes (proposal 25B, rule 3): a test whose write copies an array
 * another holder shares passes where `clone`, called or as a function value, made that holder, and
 * fails where the same program's share carries no cause, a Definition no compiler writes, since the
 * checker demands the `clone` (rule 2).
 */

import { describe, expect, it } from 'vitest';
import type { Definition } from '../../definition/tables/index.ts';
import {
  outcomesOf,
  reportsOfDefinition,
  testDefinitionOf,
  testModule,
} from './testing.test-kit.ts';

/** A test sharing an array, as `share` shares it, then writing through the second holder. */
function shared(share: string): Definition {
  return testDefinitionOf(
    testModule(`
fn written():
  const cloning: fn(Array<Int>) -> Array<Int> = clone
  let xs = [1, 2, 3]
  let ys = ${share}
  ys.push(4)
  assertEq(xs, [1, 2, 3])

@Suite{"copies"}
fn suite() -> Array<Test>: [test("written", written)]
`),
  );
}

/** `definition` with no share recorded as `clone`'s: each made a holder like any other. */
function withoutCauses(definition: Definition): Definition {
  const functions = definition.functions.map((entry) =>
    entry.kind === 'code'
      ? {
          ...entry,
          instructions: entry.instructions.map((each) =>
            each.kind === 'copy' ? { kind: each.kind, dst: each.dst, src: each.src } : each,
          ),
        }
      : entry,
  );
  return { ...definition, functions };
}

/** How the one test of `definition` goes. */
async function outcomeOf(definition: Definition): Promise<string> {
  const [outcome] = outcomesOf(await reportsOfDefinition(definition));
  return outcome ?? '';
}

describe('a test build', () => {
  it.each([
    ['called', 'clone(xs)'],
    ['called as a function value', 'cloning(xs)'],
  ])('passes a write copying an array `clone`, %s, shared', async (_, share) => {
    const definition = shared(share);
    expect(await outcomeOf(definition)).toBe('copies › written: passed');
    expect(await outcomeOf(withoutCauses(definition))).toContain(
      'copies › written: failed: A write copied an array another holder shares',
    );
  });
});
