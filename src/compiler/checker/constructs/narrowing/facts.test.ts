/**
 * What facts know of a value's paths (facts.ts): each step spelled apart, so a field and a tuple
 * item never meet, and a value's parts are the paths extending it by whole steps.
 */

import { describe, expect, it } from 'vitest';
import { entityOfName, stdProgramOf } from '../../../binder/bind.test-kit.ts';
import type { VariableEntity } from '../../../binder/entities/variables.ts';
import type { PathStep } from '../../contexts/narrowing-facts.ts';
import { intType } from '../../types/type/primitives.ts';
import { noProgramRules } from '../../types/type/type-rules.test-kit.ts';
import { assume, forgettingPath, knownOf, noFacts } from './facts.ts';

/** A variable to root paths at: `b`, of a module declaring it. */
function root(): VariableEntity {
  const program = stdProgramOf({ 'main.ista': 'const b = 1' });
  const entity = entityOfName(program, 'main.ista', 'b', 0);
  if (entity?.kind !== 'variable') {
    throw new Error('b is no variable');
  }
  return entity;
}

const field = (name: string): PathStep => ({ kind: 'field', name });
const position = (index: number): PathStep => ({ kind: 'position', index });

describe('facts on paths', () => {
  const b = root();
  const knowing = (...paths: (readonly PathStep[])[]) =>
    paths.reduce(
      (facts, steps) =>
        assume(facts, { root: b, steps }, { learned: { type: intType }, rules: noProgramRules }),
      noFacts,
    );
  const knows = (facts: ReturnType<typeof knowing>, steps: readonly PathStep[]) =>
    knownOf(facts, { root: b, steps }) !== undefined;

  it('tells a field named 0 from the item at position 0', () => {
    const facts = knowing([field('0')]);
    expect(knows(facts, [field('0')])).toBe(true);
    expect(knows(facts, [position(0)])).toBe(false);
  });

  it('forgets a value with its parts, and no field whose name merely starts as its does', () => {
    const facts = forgettingPath(knowing([field('v')], [field('v'), position(1)], [field('vw')]), {
      root: b,
      steps: [field('v')],
    });
    expect(
      [[field('v')], [field('v'), position(1)], [field('vw')]].map((steps) => knows(facts, steps)),
    ).toEqual([false, false, true]);
  });

  it('forgets only the parts, keeping the value, where asked to', () => {
    const facts = forgettingPath(
      knowing([field('v')], [field('v'), field('w')]),
      { root: b, steps: [field('v')] },
      true,
    );
    expect([knows(facts, [field('v')]), knows(facts, [field('v'), field('w')])]).toEqual([
      true,
      false,
    ]);
  });
});
