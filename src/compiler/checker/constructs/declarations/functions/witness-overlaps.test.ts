/**
 * What a checker made after an edit checks again of overlapping union witnesses
 * (witness-overlaps.ts): the traits tried are kept per requirement name program-wide, so an edit in
 * another module that leaves them alike, an item added there, checks no other module's overlaps again, and one adding a
 * trait requiring the name does.
 */

import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../../../binder/bind.test-kit.ts';
import { idOf } from '../../../../program/program.test-kit.ts';
import type { Program } from '../../../../program/program.ts';
import { checkedApart } from '../../../check.test-kit.ts';
import type { ProgramChecker } from '../../../wiring/program/program-checker.ts';

const main = idOf('main.ista');

const mainText = [
  "import helper from './other'",
  'trait Describe { fn describe(self: Self) -> String }',
  'struct Red { n: Int }',
  'struct Green { n: Int }',
  'fn describe(self: Red | Green) -> String: "rg"',
  'fn shown() -> Int: helper()',
  '',
].join('\n');

/** The modules whose overlaps a checker of `program` made after `previous` checked again. */
function overlapsCheckedAfter(previous: ProgramChecker, program: Program): readonly unknown[] {
  const checked: unknown[] = [];
  const checker = checkedApart(program, {
    previous,
    observe: (table, key) => {
      if (table === 'witness overlaps') {
        checked.push(key);
      }
    },
  });
  checker.diagnosticsOf(main);
  return checked;
}

/** A checker of `program` made afresh, its main module checked. */
function checkedFirst(program: Program): ProgramChecker {
  const checker = checkedApart(program);
  checker.diagnosticsOf(main);
  return checker;
}

describe('after an edit in another module', () => {
  it("adding an item but leaving the traits requiring each name alike, checks none of main's overlaps again", () => {
    const first = stdProgramOf({ 'main.ista': mainText, 'other.ista': 'fn helper() -> Int: 1\n' });
    const second = stdProgramOf(
      { 'main.ista': mainText, 'other.ista': 'fn helper() -> Int: 1\nfn added() -> Int: 2\n' },
      first,
    );
    expect(overlapsCheckedAfter(checkedFirst(first), second)).not.toContain(main);
  });

  it("adding a trait requiring a name main declares, checks main's overlaps again", () => {
    const first = stdProgramOf({ 'main.ista': mainText, 'other.ista': 'fn helper() -> Int: 1\n' });
    const second = stdProgramOf(
      {
        'main.ista': mainText,
        'other.ista': 'trait Named { fn describe(self: Self) -> String }\nfn helper() -> Int: 1\n',
      },
      first,
    );
    expect(overlapsCheckedAfter(checkedFirst(first), second)).toContain(main);
  });
});
