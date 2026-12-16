/**
 * A union subject meets a condition member by member (Rule 3, ./members.ts `heldApart`): judged
 * against a judge whose answers are a table, so what the search finds is the table's own assignment,
 * it judges into copies of the question it was given, and it asks each member of each alternative a
 * bounded number of times; and judged by what a program reports, the whole agreeing with its members
 * judged alone.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { distinctCodesOf } from '../../check.test-kit.ts';
import type { Asking } from '../../contexts/goals.ts';
import { UnfoldingPairs } from '../../types/identity/unfolding-pairs.ts';
import { yesAnswer } from '../../types/type/answers.ts';
import type { Conjunction, Shape } from '../../types/type/conditions/conditions.ts';
import type { Type } from '../../types/type/index.ts';
import { literalType } from '../../types/type/literals.ts';
import { type Judged, lacking, type Matching } from './matching.ts';
import { type AlternativeJudge, heldApart } from './members.ts';

const unmet: Judged = lacking({ kind: 'noStruct' });

/** An alternative asking nothing of the subject whole; a shape one is met by one member at most. */
function alternativeOf(key: string, holdsShape: boolean): Conjunction {
  const shape: Shape = { entries: [], others: undefined, self: undefined, key };
  return { traits: [], variables: [], shape: holdsShape ? shape : undefined };
}

/** A question binding nothing yet; `heldApart` reads no asking, so none is given. */
function emptyMatching(): Matching {
  return {
    asking: {} as Asking,
    variables: new Set(),
    bound: new Map(),
    unfolding: new UnfoldingPairs(),
  };
}

/** A judge answering from `meets[member][alternative]`, counting how often it is asked. */
function tableJudge(
  meets: readonly (readonly boolean[])[],
  alternatives: readonly Conjunction[],
): { judge: AlternativeJudge<Type>; asked: () => number } {
  let asked = 0;
  const judge: AlternativeJudge<Type> = (_matching, alternative, member) => {
    asked += 1;
    const row = member.kind === 'literal' ? meets[Number(member.value)] : undefined;
    return row?.[alternatives.indexOf(alternative)] ? yesAnswer : unmet;
  };
  return { judge, asked: () => asked };
}

const membersOf = (count: number) =>
  Array.from({ length: count }, (_, i) => literalType(BigInt(i)));

/** Whether some assignment exists: each member an alternative it meets, a shape one used once. */
function assignable(meets: readonly (readonly boolean[])[], shapes: readonly boolean[]): boolean {
  const from = (member: number, taken: ReadonlySet<number>): boolean => {
    const row = meets[member];
    if (row === undefined) {
      return true;
    }
    return row.some((holds, index) => {
      const next = shapes[index] ? new Set([...taken, index]) : taken;
      return holds && !taken.has(index) && from(member + 1, next);
    });
  };
  return from(0, new Set());
}

describe('the assignment of union members to alternatives', () => {
  const table = fc.integer({ min: 1, max: 4 }).chain((alternativeCount) =>
    fc.record({
      shapes: fc.array(fc.boolean(), { minLength: alternativeCount, maxLength: alternativeCount }),
      meets: fc.array(
        fc.array(fc.boolean(), { minLength: alternativeCount, maxLength: alternativeCount }),
        { minLength: 1, maxLength: 7 },
      ),
    }),
  );

  it('exists exactly where each member can take an alternative it meets', () => {
    fc.assert(
      fc.property(table, ({ shapes, meets }) => {
        const alternatives = shapes.map((holdsShape, i) => alternativeOf(`s${i}`, holdsShape));
        const { judge } = tableJudge(meets, alternatives);
        const found = heldApart(emptyMatching(), membersOf(meets.length), alternatives, judge);
        expect(found !== undefined).toBe(assignable(meets, shapes));
      }),
    );
  });

  it('judges each member into a copy of the question, never the question itself', () => {
    fc.assert(
      fc.property(table, ({ shapes, meets }) => {
        const alternatives = shapes.map((holdsShape, i) => alternativeOf(`s${i}`, holdsShape));
        const { judge } = tableJudge(meets, alternatives);
        const matching = emptyMatching();
        const judgedOn = new Set<Matching>();
        heldApart(matching, membersOf(meets.length), alternatives, (on, alternative, member) => {
          judgedOn.add(on);
          return judge(on, alternative, member);
        });
        expect(judgedOn.has(matching)).toBe(false);
      }),
    );
  });

  it('asks each member of each alternative once per set of shapes taken, however the rest fails', () => {
    const count = 40;
    const alternatives = [alternativeOf('a', false), alternativeOf('b', false)];
    const meets = [...Array.from({ length: count - 1 }, () => [true, true]), [false, false]];
    const { judge, asked } = tableJudge(meets, alternatives);
    expect(heldApart(emptyMatching(), membersOf(count), alternatives, judge)).toBeUndefined();
    expect(asked()).toBeLessThanOrEqual(count * alternatives.length);
  });
});

describe('a union subject meeting an `or` in a program', () => {
  const declarations = [
    'trait A { fn a(self: Self) -> Int }',
    'trait B { fn b(self: Self) -> Int }',
    'struct Z { n: Int }',
  ];

  /** `S<i>` meeting both traits, for each `i` below `count`. */
  const meetingBoth = (count: number) =>
    Array.from({ length: count }, (_, i) => [
      `struct S${i} { n: Int }`,
      `fn a(self: S${i}) -> Int: 1`,
      `fn b(self: S${i}) -> Int: 2`,
    ]).flat();

  /** What passing a value of `members` to `f<T: A or B>` reports, `S<i>` meeting both. */
  const passedCodes = (members: readonly string[]) =>
    distinctCodesOf(
      [
        ...declarations,
        ...meetingBoth(members.length),
        'fn f<T: A or B>(t: T) -> Int: 0',
        `fn g(x: ${members.join(' | ')}) -> Int: f(x)`,
        '',
      ].join('\n'),
    );

  it('meets where every member meets some alternative', () => {
    expect(passedCodes(['S0', 'S1', 'S2'])).toEqual([]);
  });

  it('is refused where one member meets none, however many meet before it', () => {
    expect(passedCodes([...Array.from({ length: 30 }, (_, i) => `S${i}`), 'Z'])).not.toEqual([]);
  });
});
