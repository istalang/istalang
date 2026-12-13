/**
 * What kind of holder each value of a flow is (holder-kinds.ts), the one answer to which values let
 * go before their scope's end that lowering and the checker's demands read alike.
 */

import { describe, expect, it } from 'vitest';
import { checkedSubject } from '../../rules/flow/build/flow.test-kit.ts';
import { ownsParameter } from '../declared/owned-parameters.ts';
import { heldReads, readFactsOf } from './held-reads.ts';
import { type HolderKind, holderKindOf } from './holder-kinds.ts';

/** The kind of each named variable of `subject`, by name. */
function kindsOf(source: string): Readonly<Record<string, HolderKind>> {
  const { flow, checker, subject } = checkedSubject(source);
  const parameters = checker.parametersOf(subject);
  const held = heldReads(flow, readFactsOf(flow, checker, new Set()));
  const ownership = {
    ownsParameter: (index: number) => {
      const parameter = parameters[index];
      return parameter !== undefined && ownsParameter(parameter);
    },
    holds: (read: number) => held.has(read),
  };
  return Object.fromEntries(
    flow.values.flatMap((value, id) =>
      value.kind === 'variable'
        ? [[value.entity.name.text, holderKindOf(flow, id, ownership)]]
        : [],
    ),
  );
}

describe('a holder of a flow', () => {
  it('is outside the flow where a parameter is taken plain, its own where taken esc', () => {
    expect(
      kindsOf(`fn subject(plain: Array<Int>, esc owned: Array<Int>) -> Int:
  let local = [1]
  plain.length() + owned.length() + local.length()`),
    ).toEqual({ plain: 'outside', owned: 'variable', local: 'variable' });
  });

  it('is a cell where a closure changes the variable, holding to its scope end', () => {
    const kinds = kindsOf(`fn subject() -> Int:
  let n = 0
  let bump = fn(): n = n + 1
  bump()
  n`);
    expect(kinds.n).toBe('cell');
  });
});
