/**
 * A generic body read for one instantiation records no type of its own type parameters, over every
 * corpus run program: every type it records for each instantiation a program calls is substituted.
 * The hand-written cases are instantiation.test.ts's.
 */

import { describe, expect, it } from 'vitest';
import { runPrograms } from '../../../../../../test/conformance/harness/tree.ts';
import { stdProgramOf } from '../../../../binder/bind.test-kit.ts';
import { programModule } from '../../../../program/modules.ts';
import { idOf } from '../../../../program/program.test-kit.ts';
import { type TypeBinder, typeParametersOf } from '../../../../syntax/declarations/binders.ts';
import type { Expression } from '../../../../syntax/expressions/index.ts';
import type { Pattern } from '../../../../syntax/patterns/index.ts';
import { bodyOf, type SyntaxNode } from '../../../../syntax/tree/index.ts';
import { nodesUnder } from '../../../../syntax/tree/traversal.ts';
import type { CheckedBody } from '../../../surface/body/checked-body.ts';
import { substitutionFor } from '../../../types/parts/substitution-building.ts';
import { openKeysIn } from '../../../types/parts/type-parts.ts';
import { checkProgram } from '../../program/program-checking.ts';

/**
 * Every value `value` holds, outside syntax: a node keeps no type of its instance. Nor does where a
 * field is declared, which keeps its type there, before any substitution (types/type/index.ts
 * `FieldMember`), as an anonymous struct written in the generic function's own signature does.
 */
function valuesIn(value: unknown, seen = new Set<unknown>()): readonly unknown[] {
  if (typeof value !== 'object' || value === null || seen.has(value) || 'span' in value) {
    return [];
  }
  seen.add(value);
  const held = Object.entries(value).flatMap(([key, each]) =>
    key === 'declared' ? [] : valuesIn(each, seen),
  );
  return [value, ...held];
}

/** What each typed table of `body` records at `node`. */
function typedTablesAt(body: CheckedBody, node: SyntaxNode): readonly unknown[] {
  const expression = node as Expression;
  return [
    body.typeOf(expression),
    body.fitsAt(expression),
    body.chainOf(expression),
    body.patternOf(node as Pattern),
    node.kind === 'MemberAccess' ? body.fieldReadOf(node) : undefined,
    node.kind === 'Identifier' ? [body.declaredTypeOf(node), body.fieldGivenBy(node)] : undefined,
    node.kind === 'Lambda' || node.kind === 'FunctionDeclaration'
      ? body.functionOf(node)
      : undefined,
    node.kind === 'VariableDeclaration' || node.kind === 'For' || node.kind === 'SelectCase'
      ? body.targetsOf(node)
      : undefined,
    node.kind === 'For' || node.kind === 'Comprehension' || node.kind === 'Spread'
      ? body.iterationOf(node)
      : undefined,
    node.kind === 'Assignment' ? body.assignedOf(node) : undefined,
  ];
}

describe('a generic function instantiated as lowering reads it', () => {
  it.each(runPrograms)('names none of its type parameters in $name', ({ text }) => {
    const program = stdProgramOf({ 'main.ista': text });
    const checker = checkProgram(program);
    const items = program.modules.get(idOf('main.ista'))?.tree.root.items ?? [];
    const functions = items.filter((item) => item.kind === 'FunctionDeclaration');
    const calls = functions.flatMap((each) => checker.bodyOf(each)?.madeCalls() ?? []);
    const leaking = calls.flatMap(({ call }) => {
      const generic = call.function;
      const body = checker.bodyOf(generic);
      const parameters = typeParametersOf(generic.typeParameters);
      if (
        call.kind !== 'function' ||
        body === undefined ||
        parameters.length === 0 ||
        call.typeArguments.some((type) => openKeysIn(type).length > 0)
      ) {
        return [];
      }
      const instance = body.instantiated(
        substitutionFor(generic.typeParameters, call.typeArguments),
        checker,
      );
      const { tree } = programModule(program, checker.moduleOf(generic));
      const written = bodyOf(tree, generic);
      const nodes = written === undefined ? [] : nodesUnder(tree, written);
      return [instance.result, ...nodes.flatMap((node) => typedTablesAt(instance, node))]
        .flatMap((each) => valuesIn(each))
        .filter(
          (each) =>
            (each as { kind?: unknown }).kind === 'parameter' &&
            parameters.includes((each as { declaration: TypeBinder }).declaration),
        )
        .map(() => generic.name.text);
    });
    expect(leaking).toEqual([]);
  });
});
