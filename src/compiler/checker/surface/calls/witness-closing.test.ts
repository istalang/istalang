/**
 * Closing a requirement on a type parameter inside an instance (§8.2): the instance's witnesses for
 * the parameter are per trait bound, found by the requirement's trait bound itself. A parameter the
 * instance holds no witnesses for is another function's, whose call closes the requirement later;
 * an instance holding witnesses for the parameter but none for that trait bound is a broken
 * invariant, never a call left open.
 */

import { describe, expect, it } from 'vitest';
import { Unreachable, unreachable } from '../../../../foundation/structures/unreachable.ts';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { programModule } from '../../../program/modules.ts';
import { idOf } from '../../../program/program.test-kit.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { Checker } from '../../check.ts';
import { checkProgram } from '../../wiring/program/program-checking.ts';
import type { TraitBoundRequirement } from './call-requirements.ts';
import type { ResolvedCall } from './resolved-call.ts';
import { closedInside } from './witness-closing/index.ts';

const declarations = [
  'trait Shows:',
  '  fn show(self: Self) -> String',
  'trait Counts:',
  '  fn count(self: Self) -> Int',
  'fn shown<T: Shows>(x: T) -> String: x.show()',
  'fn counted<U: Counts>(x: U) -> Int: x.count()',
].join('\n');

/** The one call the body of `checker`'s function `name` makes, a requirement's. */
function requirementMadeBy(
  checker: Checker,
  name: string,
): { readonly call: ResolvedCall; readonly origin: TraitBoundRequirement } {
  const declaration = programModule(checker.program, idOf('main.ista')).tree.root.items.find(
    (item): item is FunctionDeclaration =>
      item.kind === 'FunctionDeclaration' && item.name.text === name,
  );
  const [made] =
    (declaration === undefined ? undefined : checker.bodyOf(declaration))?.madeCalls() ?? [];
  const call = made?.call;
  return call?.kind === 'requirement' && call.requirement.kind === 'traitBound'
    ? { call, origin: call.requirement }
    : unreachable(`${name} makes a call through its parameter's trait bound`);
}

describe('closing a requirement on a type parameter', () => {
  const checker = checkProgram(stdProgramOf({ 'main.ista': declarations }));
  const shown = requirementMadeBy(checker, 'shown');
  const counted = requirementMadeBy(checker, 'counted');
  const { on } = shown.origin;
  if (on.kind !== 'TypeBinder') {
    unreachable('A requirement of `shown` is on its type parameter.');
  }

  it('leaves it open inside an instance holding no witnesses for its parameter', () => {
    const within = { substitution: new Map(), witnesses: new Map() };
    expect(closedInside(shown.call, within, checker).kind).toBe('requirement');
  });

  it('throws where the instance holds witnesses for the parameter but none for the trait bound', () => {
    const elsewhere = {
      ...shown.call,
      requirement: { ...shown.origin, traitBound: counted.origin.traitBound },
    };
    const within = {
      substitution: new Map(),
      witnesses: new Map([[on, [[{ kind: 'call' as const, call: counted.call }]]]]),
    };
    expect(() => closedInside(elsewhere, within, checker)).toThrow(Unreachable);
  });
});
