/**
 * The revisions kit asks a checker only the modules a test owns: the std modules are checked once,
 * by their own tests (stdlib/std-modules.test.ts), and asking every module of a program checks the
 * whole std again, seconds per test (docs/work/language-coverage/plan.md, P1b: no kit checks the
 * whole std).
 */

import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../binder/bind.test-kit.ts';
import { isStdModule, programModule } from '../program/modules.ts';
import { ownModules } from '../program/program.test-kit.ts';
import { everyModule } from './revisions.test-kit.ts';

describe('the modules a revisions test asks a checker', () => {
  it('include no std module', () => {
    const program = stdProgramOf({ 'main.ista': 'fn main() -> Int: 1', lib: 'fn f() -> Int: 2' });
    const asked = everyModule(program);
    const stdAsked = asked.filter((id) => isStdModule(program, id));
    expect(stdAsked.map((id) => programModule(program, id).tree.source.path)).toEqual([]);
    expect(asked).toEqual(ownModules(program));
  });
});
