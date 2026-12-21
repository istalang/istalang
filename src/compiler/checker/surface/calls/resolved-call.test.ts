/**
 * The calls code making a call makes (§8.2, proposal 8 Rule 3): a generic callee calls its
 * constraints' witnesses for its caller, a requirement the caller forwards from its own constraints
 * among them, and a requirement call calls the witnesses of its own type arguments' constraints.
 * That every call a corpus program writes is recorded is resolved-call.sweep.test.ts's.
 */

import { describe, expect, it } from 'vitest';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { programModule } from '../../../program/modules.ts';
import { idOf } from '../../../program/program.test-kit.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { Checker } from '../../check.ts';
import { checkProgram } from '../../wiring/program/program-checking.ts';
import { callsMadeWith, functionCallsWithin } from './call-walks.ts';
import type { ResolvedCall } from './resolved-call.ts';

const witnessing = [
  'trait Named:',
  '  fn name(self: Self) -> Int',
  'struct Tag:',
  '  n: Int',
  'fn name(self: Tag) -> Int: self.n',
  'trait Loop:',
  '  fn step<U: Named>(self: Self, u: U) -> Int',
  'fn run<T: Loop>(t: T) -> Int: 1',
  'fn forwards<S: Loop>(s: S) -> Int: run(s)',
  'fn steps<S: Loop>(s: S) -> Int: s.step(Tag{n: 1})',
].join('\n');

/** The one call the body of `checker`'s function `name` makes. */
function madeBy(checker: Checker, name: string): ResolvedCall {
  const declaration = programModule(checker.program, idOf('main.ista')).tree.root.items.find(
    (item): item is FunctionDeclaration =>
      item.kind === 'FunctionDeclaration' && item.name.text === name,
  );
  const [made] =
    (declaration === undefined ? undefined : checker.bodyOf(declaration))?.madeCalls() ?? [];
  return made?.call ?? unreachable(`${name} makes a call`);
}

/** Each call's kind and function's name. */
function named(calls: readonly ResolvedCall[]): readonly string[] {
  return calls.map((call) => `${call.kind} ${call.function.name.text}`);
}

describe('the calls made with a call', () => {
  const checker = checkProgram(stdProgramOf({ 'main.ista': witnessing }));

  it('come from a program checked with no error', () => {
    expect(checker.diagnosticsOf(idOf('main.ista'))).toEqual([]);
  });

  it('take in a requirement the caller passes as a witness from its own constraints', () => {
    expect(named(callsMadeWith(madeBy(checker, 'forwards')))).toEqual([
      'function run',
      'requirement step',
      'requirement name',
    ]);
  });

  it("take in the functions witnessing a requirement call's own type arguments", () => {
    const steps = madeBy(checker, 'steps');
    expect(named(callsMadeWith(steps))).toEqual(['requirement step', 'function name']);
    expect(named(functionCallsWithin(steps))).toEqual(['function name']);
  });
});
