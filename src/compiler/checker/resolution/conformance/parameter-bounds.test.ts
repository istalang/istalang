/**
 * A trait bound's type arguments (§8.1, proposal 22 Rule 6): each is judged against its parameter's
 * bounds, as a type's are. A member parameter takes one member wherever its trait mentions it, a
 * union suggesting `within`; `DataKind<"live" | "simple">` is one type within `Mark`.
 */

import { describe, expect, it } from 'vitest';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { parameterTypesOf, reported } from '../../check.test-kit.ts';
import { isFailure } from '../../contexts/goals.ts';
import { searchSite } from '../../contexts/use-site.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import { unionOf } from '../../types/algebra/index.ts';
import { conditionOf, eitherOf, shapeOf } from '../../types/conditions/condition/index.ts';
import type { Condition } from '../../types/type/conditions/conditions.ts';
import type { Type } from '../../types/type/index.ts';
import { intType, noneType } from '../../types/type/primitives.ts';
import { ProgramChecker } from '../../wiring/program/program-checker.ts';
import { argumentWitnesses } from './parameter-bounds.ts';
import { rootGoalsAt } from './witnesses/root-goals.ts';

const { notConforming, notMemberArgument, unionForMember } = checkerDiagnostics;

/** The codes reported for `lines`, after a union of statuses and two traits over one. */
function codesOf(...lines: readonly string[]): readonly number[] {
  return reported(
    [
      'type Status = "draft" | "sent"',
      'trait Tagged<S in Status> { fn tag(self: Self) -> S }',
      'trait Named<S in Status> { fn name(self: Self) -> String }',
      ...lines,
    ].join('\n'),
  ).codes;
}

describe('a member parameter in a trait bound', () => {
  it('takes one member, a union of them suggesting within, mentioned or not', () => {
    expect(codesOf('fn f<T: Tagged<"draft">>(x: T) -> T: x')).toEqual([]);
    for (const refused of [
      'fn f<T: Named<"draft" | "sent">>(x: T) -> T: x',
      'fn f<T: Tagged<"draft" | "sent">>(x: T) -> T: x',
      'fn f(x: any(Named<"draft" | "sent">)) -> Int: 1',
      'struct Hold<T: Tagged<"draft" | "sent">> { v: T }',
      'fn f<T: Tagged<Status>>(x: T) -> T: x',
    ]) {
      expect(codesOf(refused), refused).toEqual([unionForMember.code]);
    }
  });

  it('takes one member where a requirement is of its mark', () => {
    const producer = 'trait Producer<K in Persistence> { K fn produce(self: Self) -> Int }';
    expect(codesOf(producer, 'fn f<T: Producer<"live">>(x: T) -> T: x')).toEqual([]);
    expect(codesOf(producer, 'fn f<T: Producer<"live" | "ista">>(x: T) -> T: x')).toEqual([
      unionForMember.code,
    ]);
  });

  it('takes no type outside its union, alone or in a union', () => {
    expect(codesOf('fn f<T: Tagged<Int>>(x: T) -> T: x')).toEqual([notMemberArgument.code]);
    expect(codesOf('fn f<T: Named<"draft" | "lost">>(x: T) -> T: x')).toEqual([
      notMemberArgument.code,
    ]);
  });

  it('takes a member parameter of its union, which each instantiation makes one member', () => {
    expect(codesOf('fn f<S in Status, T: Tagged<S>>(x: T) -> T: x')).toEqual([]);
  });
});

describe('DataKind takes one type within Mark (P22 Rule 6)', () => {
  it('a union of marks among them, met by a kind within it, covariantly', () => {
    expect(
      codesOf(
        'struct Doc { n: Int }',
        'fn g<T: DataKind<"live" | "simple">>(x: T) -> T: x',
        'fn h<T: DataKind<"simple">>(x: T) -> T: g(x)',
        'fn main() -> Int:',
        '  _ = g(Doc{n: 2})',
        '  1',
      ),
    ).toEqual([]);
  });
});

describe("a trait bound's other arguments", () => {
  it("meet their parameters' constraints", () => {
    const shown = 'trait Shown<T: Stringable> { fn shown(self: Self) -> T }';
    expect(codesOf(shown, 'fn f<X: Shown<Int>>(x: X) -> X: x')).toEqual([]);
    expect(codesOf(shown, 'struct Bar { n: Int }', 'fn f<X: Shown<Bar>>(x: X) -> X: x')).toEqual([
      notConforming.code,
    ]);
  });

  it('meet them after any and in a struct bound too (§8.1: wherever it appears)', () => {
    const shown = 'trait Shown<T: Stringable> { fn shown(self: Self) -> T }';
    for (const use of [
      'fn f(x: any(Shown<Bar>)) -> Int: 1',
      'struct Hold<X: Shown<Bar>> { v: X }',
    ]) {
      expect(codesOf(shown, 'struct Bar { n: Int }', use), use).toEqual([notConforming.code]);
    }
  });
});

describe("a type argument's condition, judged through the record", () => {
  const program = stdProgramOf({
    'main.ista': [
      'fn generic<T>(t: T): ()',
      'fn shown<T: Stringable>(t: T): ()',
      'fn subjects(a: Int, b: String, c: None, d: struct { x: Int }, e: struct { x: Int? }): ()',
    ].join('\n'),
  });
  const checker = new ProgramChecker(program);
  const rules = checker.typeRules;
  const [parameterT] = parameterTypesOf(checker, program, 'generic');
  const [shownT] = parameterTypesOf(checker, program, 'shown');
  const [int, string, none, xInt, xOptional] = parameterTypesOf(checker, program, 'subjects');
  const optionalInt = unionOf([intType, noneType], rules);

  /** How many unmet conditions `argument` meeting `condition` reports, and whether it fails. */
  function judged(argument: Type | undefined, condition: Condition) {
    const reports: unknown[] = [];
    const site = { ...searchSite(checker), report: (report: unknown) => reports.push(report) };
    const parameter =
      parameterT?.kind === 'parameter' && parameterT.declaration.kind === 'TypeBinder'
        ? parameterT.declaration
        : unreachable('generic declares a type parameter.');
    const found = argumentWitnesses(
      argument ?? unreachable('subjects declares every argument.'),
      { parameter, condition },
      rootGoalsAt(site),
    );
    return { failed: isFailure(found), reports: reports.length };
  }

  const met = { failed: false, reports: 0 };
  const unmet = { failed: true, reports: 1 };

  it('asks exactly, of the argument and in an entry, which a type within it fails', () => {
    const exactInt = conditionOf([{ kind: 'exactly', type: intType }], rules);
    expect(judged(int, exactInt)).toEqual(met);
    expect(judged(none, exactInt)).toEqual(unmet);
    const entry = conditionOf([{ kind: 'exactly', type: optionalInt }], rules);
    const exactX = conditionOf(
      [{ kind: 'shape', shape: shapeOf([{ field: 'x', condition: entry }], undefined, rules) }],
      rules,
    );
    expect(judged(xOptional, exactX)).toEqual(met);
    expect(judged(xInt, exactX)).toEqual(unmet);
  });

  it('asks within', () => {
    const withinOptional = conditionOf([{ kind: 'within', type: optionalInt }], rules);
    expect(judged(int, withinOptional)).toEqual(met);
    expect(judged(none, withinOptional)).toEqual(met);
    expect(judged(string, withinOptional)).toEqual(unmet);
  });

  it('is met by either alternative of or, and failing both, reported once', () => {
    const withinInt = conditionOf([{ kind: 'within', type: intType }], rules);
    const entry = conditionOf([{ kind: 'within', type: intType }], rules);
    const hasX = conditionOf(
      [{ kind: 'shape', shape: shapeOf([{ field: 'x', condition: entry }], undefined, rules) }],
      rules,
    );
    const either = eitherOf([withinInt, hasX], rules);
    expect(judged(int, either)).toEqual(met);
    expect(judged(xInt, either)).toEqual(met);
    expect(judged(string, either)).toEqual(unmet);
    expect(judged(xOptional, either)).toEqual(unmet);
  });

  it('fails as endless where the silent judge finds a trait unmet that its reporting search meets', () => {
    const binder =
      shownT?.kind === 'parameter' && shownT.declaration.kind === 'TypeBinder'
        ? shownT.declaration
        : unreachable('shown declares a type parameter.');
    const goals = rootGoalsAt(searchSite(checker));
    // The judge searching a level deeper than the reporting search can fail by depth alone.
    const failedDeeper = { ...goals, asking: { ...goals.asking, trait: () => 'failed' as const } };
    const condition = checker.conditionOf(binder);
    const found = argumentWitnesses(
      int ?? unreachable('subjects declares every argument.'),
      { parameter: binder, condition },
      failedDeeper,
    );
    expect(found).toBe('endless');
  });
});
