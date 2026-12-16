/**
 * A trait bound's type arguments (§8.1, proposal 22 Rule 6): each is judged against its parameter's
 * bounds, as a type's are. A member parameter takes one member wherever its trait mentions it, a
 * union suggesting `within`; `DataKind<Live>` is one type within `Persistence`.
 */

import { describe, expect, it } from 'vitest';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { diagnosedAt } from '../../../compile.test-kit.ts';
import { parameterTypesOf } from '../../check.test-kit.ts';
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
    const exactInt = conditionOf([{ exactly: intType }], rules);
    expect(judged(int, exactInt)).toEqual(met);
    expect(judged(none, exactInt)).toEqual(unmet);
    const entry = conditionOf([{ exactly: optionalInt }], rules);
    const exactX = conditionOf(
      [{ shape: shapeOf([{ field: 'x', condition: entry }], undefined, rules) }],
      rules,
    );
    expect(judged(xOptional, exactX)).toEqual(met);
    expect(judged(xInt, exactX)).toEqual(unmet);
  });

  it('asks within', () => {
    const withinOptional = conditionOf([{ within: optionalInt }], rules);
    expect(judged(int, withinOptional)).toEqual(met);
    expect(judged(none, withinOptional)).toEqual(met);
    expect(judged(string, withinOptional)).toEqual(unmet);
  });

  it('is met by either alternative of or, and failing both, reported once', () => {
    const withinInt = conditionOf([{ within: intType }], rules);
    const entry = conditionOf([{ within: intType }], rules);
    const hasX = conditionOf(
      [{ shape: shapeOf([{ field: 'x', condition: entry }], undefined, rules) }],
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

// A trait asked at a nested position is met by the type standing there, so its shortfall names that
// type, never the whole argument holding it.
describe('a trait unmet at a nested position', () => {
  it('names the type standing where the trait is asked, not the argument holding it', () => {
    const main = [
      'trait Named { fn name(self: Self) -> String }',
      'struct Box<T> { v: T }',
      'fn f<T: Box<Named>>(t: T) -> Int: 0',
      'fn g() -> Int: f(Box{v: 1})',
    ].join('\n');
    const { diagnostics } = diagnosedAt(stdProgramOf({ main }), 'main');
    expect(diagnostics.map(({ code, message }) => [code, message])).toEqual([
      [
        checkerDiagnostics.notConforming.code,
        "Int doesn't satisfy Named: it needs 'name' as Named declares it.",
      ],
    ]);
  });
});
