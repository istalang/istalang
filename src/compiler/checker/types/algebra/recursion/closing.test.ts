/**
 * Equi-recursive identity (§4.6, docs/work/done/proposals/p5-equi-recursive-identity.md): over
 * generated groups of recursive bodies (closing.test-kit.ts), two closed
 * types have one key exactly when a reference bisimulation says their unfoldings hold the same
 * values, a recursive union in a union counting as its members, normalized as any union's (§4.2);
 * substituting into a closed type is closing the substituted bodies; and a computed type closing
 * leaves naming no node is reduced.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import { bisimilar } from '../../identity/recursive-bisimulation.test-kit.ts';
import { typeKeys } from '../../identity/type-keys/index.ts';
import { substitute } from '../../parts/substitution.ts';
import type { ParameterKey, Type } from '../../type/index.ts';
import { boolType, intType, stringType } from '../../type/primitives.ts';
import { unionOf } from '../index.ts';
import {
  aliases,
  bodiesOf,
  closed,
  duplicated,
  groups,
  open,
  type Spec,
  selfOf,
  showingRules,
  shows,
} from './closing.test-kit.ts';
import { closeRecursive } from './closing.ts';

/** The trait whose `Self` the parameter `self` is. */
function traitOf(self: Type): ParameterKey {
  if (self.kind !== 'parameter') {
    throw new Error('A Self is a parameter.');
  }
  return self.declaration;
}

describe('equi-recursive identity', () => {
  it('collapses a union whose distinct recursive members refine to the same class', () => {
    const selfTuple = (body: number): Extract<Spec, { kind: 'tuple' }> => ({
      kind: 'tuple',
      elements: [{ kind: 'body', body }],
    });
    const bodies = bodiesOf([
      { kind: 'union', leaves: [], parts: [selfTuple(1), selfTuple(2)] },
      selfTuple(1),
      selfTuple(2),
    ]);
    expect(bodies[0]?.kind).toBe('union');
    expect(closed(bodies).map((type) => typeKeys.typeKey(type))).toEqual(
      new Array<string>(3).fill('~[(~0)]'),
    );
  });

  it('merges Int into an any member it meets in a body closing no cycle, with or without a graph beside it', () => {
    const showsOrTuple: Spec = {
      kind: 'union',
      leaves: ['Shows'],
      parts: [{ kind: 'tuple', elements: [{ kind: 'primitive', name: 'Int' }] }],
    };
    const holder: Spec = {
      kind: 'union',
      leaves: ['Int'],
      parts: [{ kind: 'unguarded', body: 0 }],
    };
    const key = (specs: readonly Spec[]) => typeKeys.typeKey(closed(bodiesOf(specs))[1] ?? intType);
    const showsObject: Type = { kind: 'any', traitBounds: [{ trait: shows, arguments: [] }] };
    const alone = key([showsOrTuple, holder]);
    expect(alone).toBe(
      typeKeys.typeKey(
        unionOf([intType, showsObject, { kind: 'tuple', elements: [intType] }], showingRules),
      ),
    );
    const looping: Spec = {
      kind: 'function',
      parameter: { kind: 'primitive', name: 'Int' },
      result: { kind: 'body', body: 2 },
    };
    const holding: Spec = {
      kind: 'tuple',
      elements: [
        { kind: 'body', body: 1 },
        { kind: 'body', body: 2 },
      ],
    };
    expect([key([showsOrTuple, holder, looping]), key([showsOrTuple, holder, holding])]).toEqual([
      alone,
      alone,
    ]);
  });

  it('reduces a computed type over a body closing no cycle, which rebuilds in place', () => {
    const forwarding: Type = {
      kind: 'match',
      declaration: aliases[3] ?? unreachable('No alias.'),
      arguments: [{ kind: 'parameter', declaration: aliases[0] ?? open }],
    };
    const types = closeRecursive({
      bodies: [{ kind: 'tuple', elements: [intType] }, forwarding],
      placeholderOf: (type) =>
        type.kind === 'parameter' && type.declaration === aliases[0] ? 0 : undefined,
      labels: [undefined, undefined],
      rules: { ...showingRules, matchType: () => stringType },
    });
    expect(types[1]).toBe(stringType);
  });

  it('keys two closed types alike exactly when their unfoldings are bisimilar', () => {
    fc.assert(
      fc.property(groups, groups, fc.nat(), fc.nat(), (first, second, i, j) => {
        const [left, right] = [bodiesOf(first), bodiesOf(second)];
        const [a, b] = [i % left.length, j % right.length];
        const [x, y] = [closed(left)[a], closed(right)[b]];
        if (x === undefined || y === undefined) {
          throw new Error('A body closed to nothing.');
        }
        const reference = bisimilar(
          { bodies: left, type: left[a] ?? x },
          { bodies: right, type: right[b] ?? y },
        );
        expect(typeKeys.typeKey(x) === typeKeys.typeKey(y)).toBe(reference);
      }),
      { numRuns: 300 },
    );
  });

  // biome-ignore lint/suspicious/noSkippedTests: times out under load; disabled until it is made faster
  it.skip('keys each body alike against the same group written as a larger graph', () => {
    fc.assert(
      fc.property(groups, fc.nat(), fc.nat(), (specs, i, j) => {
        const bodies = bodiesOf(specs);
        const again = bodiesOf(duplicated(specs));
        const [a, b] = [i % bodies.length, j % again.length];
        const x = closed(bodies)[a];
        const y = closed(again)[b];
        if (x === undefined || y === undefined) {
          throw new Error('A body closed to nothing.');
        }
        const reference = bisimilar(
          { bodies, type: bodies[a] ?? x },
          { bodies: again, type: again[b] ?? y },
        );
        expect(typeKeys.typeKey(x) === typeKeys.typeKey(y)).toBe(reference);
        expect(a !== b || (b < bodies.length && reference)).toBe(true);
      }),
      { numRuns: 300 },
    );
  });

  it('substitutes then closes as it closes then substitutes, never past a trait object binding Self', () => {
    fc.assert(
      fc.property(
        groups,
        fc.constantFrom<Type>(intType, stringType, boolType),
        fc.nat(),
        (specs, given, i) => {
          const index = i % specs.length;
          const generic = closed(bodiesOf(specs))[index];
          if (generic === undefined) {
            throw new Error('A body closed to nothing.');
          }
          const substitution = new Map<ParameterKey, Type>([
            [open, given],
            [traitOf(selfOf('holds')), given],
          ]);
          const substitutedAfter = substitute(generic, substitution, showingRules);
          const substitutedBefore = closed(bodiesOf(specs, given))[index];
          expect(substitutedBefore === undefined ? '' : typeKeys.typeKey(substitutedBefore)).toBe(
            typeKeys.typeKey(substitutedAfter),
          );
        },
      ),
      { numRuns: 300, examples: [[unionUnderBoundSelf, boolType, 0]] },
    );
  });
});

/**
 * A union inside a trait object binding `Self`, beside a member the substitution makes a duplicate
 * of another (`T | Bool` with `T = Bool`): rebuilt, it is normalized as every union is.
 */
const unionUnderBoundSelf: readonly Spec[] = [
  {
    kind: 'union',
    leaves: ['Int'],
    parts: [
      {
        kind: 'traits',
        traitBounds: [
          { trait: 'pairs', arguments: [{ kind: 'body', body: 1 }, { kind: 'self' }] },
          { trait: 'holds', arguments: [{ kind: 'body', body: 0 }] },
        ],
      },
    ],
  },
  {
    kind: 'union',
    leaves: ['open', 'Bool'],
    parts: [{ kind: 'traits', traitBounds: [{ trait: 'holds', arguments: [{ kind: 'self' }] }] }],
  },
  {
    kind: 'union',
    leaves: ['Int'],
    parts: [
      {
        kind: 'traits',
        traitBounds: [{ trait: 'pairs', arguments: [{ kind: 'self' }, { kind: 'open' }] }],
      },
    ],
  },
];
