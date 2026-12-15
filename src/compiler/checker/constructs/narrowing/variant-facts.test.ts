/**
 * A variant fact (proposal 19, Rule 3) another module reads stays right across an edit of the enum:
 * the incremental check answers as a fresh one does. What variant facts a program proves is the
 * conformance tree's (test/conformance/11-control-flow-and-patterns/03-patterns/variant-facts.ista).
 */

import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { ownModules } from '../../../program/program.test-kit.ts';
import { checkedApart } from '../../check.test-kit.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import { answered, checkedRevision } from '../../revisions.test-kit.ts';
import { unknownField } from './narrowing.test-kit.ts';

const {
  nonExhaustiveMatch: { code: nonExhaustive },
} = checkerDiagnostics;

describe('an edit of an enum another module reads a variant fact of', () => {
  const header = "import Decision from '/pkg/lib'\n";
  const library = 'enum Decision { Approved, Rejected(by: String) }\n';
  const rows: readonly {
    readonly rule: string;
    readonly main: string;
    readonly edit: readonly [before: string, after: string];
    readonly reports: readonly number[];
  }[] = [
    {
      rule: 'a field renamed is no field of the proven variant',
      main: 'fn f(d: Decision) -> String:\n  if d is Rejected(...): d.by\n  else: ""\n',
      edit: ['Rejected(by: String)', 'Rejected(who: String)'],
      reports: [unknownField],
    },
    {
      rule: 'a variant added is one more a match after a test must take',
      main: 'fn f(d: Decision) -> String:\n  if d is Approved: return ""\n  match d:\n    case Rejected(by): by\n',
      edit: ['Rejected(by: String) }', 'Rejected(by: String), Expired }'],
      reports: [nonExhaustive],
    },
  ];
  it.each(rows)('$rule', ({ main, edit: [before, after], reports }) => {
    const first = stdProgramOf({ 'main.ista': header + main, lib: library });
    const second = stdProgramOf(
      { 'main.ista': header + main, lib: library.replace(before, after) },
      first,
    );
    const previous = checkedRevision(first, ownModules);
    const incremental = answered(checkedApart(second, { previous }));
    expect(incremental).toEqual(answered(checkedApart(second)));
    const seen = [...incremental.diagnostics.values()].flat().map(({ code }) => code);
    expect(seen).toEqual(expect.arrayContaining([...reports]));
  });
});
