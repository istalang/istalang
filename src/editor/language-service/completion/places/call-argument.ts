/**
 * What a `callArgument` place offers: where a call's argument starts, which a name may label.
 *
 * - The parameters the call gives no argument yet, each as the name labelling one (§6.1), read
 *   against every function the call may call, as signature help reads them (call-at.ts), so a call
 *   still being written, which resolves to none, offers them too. A method's `self` is given
 *   before the dot, never by name.
 * - A value, unless an argument up to the cursor is named: named arguments follow the positional
 *   ones (§6.1), so only names may follow one. A value is what an expression starts with, and `...`
 *   where the argument lands in a rest parameter collecting an array, of the function signature
 *   help marks.
 * - A function value's parameters have no names (§6.4), nor does a callee no function was found
 *   for, so such a call offers values alone.
 */

import type { Checker, SignatureParameter } from '../../../../compiler/checker/check.ts';
import { writtenFunctionOf } from '../../../../compiler/checker/surface/calls/resolved-call.ts';
import { nameableField } from '../../../../compiler/checker/surface/fields/checked-keys.ts';
import { constructorField } from '../../../../compiler/checker/surface/fields/named-variants.ts';
import type { ModuleId } from '../../../../compiler/program/module-ids.ts';
import { isMethod } from '../../../../compiler/syntax/declarations/function-roles.ts';
import {
  argumentParameterAt,
  type CallAt,
  type Callee,
  callAt,
  calleesOf,
  writtenParameter,
} from '../../signatures/call-at.ts';
import type { Candidate } from '../candidate.ts';
import type { Cursor } from '../cursor.ts';
import type { ParsedPlace } from '../placeholder/index.ts';
import { expressionCandidates } from './grammar/expression.ts';

export function offerCallArgument(
  cursor: Cursor,
  place: Extract<ParsedPlace, { readonly kind: 'callArgument' }>,
): readonly Candidate[] {
  const at = callAt(cursor, cursor.offset);
  if (at === undefined) {
    return expressionCandidates(cursor, place);
  }
  const { checker } = cursor;
  const callees = at.body.valueCalls.has(at.call) ? [] : calleesOf(at.body, at.call);
  const names = argumentNames(checker, cursor.module, at, callees);
  if (isNamedOnward(at)) {
    return names;
  }
  const spread =
    argumentParameterAt(cursor, cursor.offset)?.rest?.kind === 'array' ? [spreadCandidate] : [];
  return [...names, ...spread, ...expressionCandidates(cursor, place)];
}

const spreadCandidate: Candidate = { name: '...', subject: { kind: 'keyword' } };

/** Whether the argument at the cursor, or one before it, is named. */
function isNamedOnward({ call, argument }: CallAt): boolean {
  return call.arguments.slice(0, argument + 1).some(({ kind }) => kind === 'NamedArgument');
}

/**
 * The names of the parameters `callees` leave to give, each once, in the order declared; a pattern
 * with no `as` name is given only by position (§6.1), so it offers none.
 */
function argumentNames(
  checker: Checker,
  module: ModuleId,
  at: CallAt,
  callees: readonly Callee[],
): readonly Candidate[] {
  const named = new Map<string, Candidate>();
  for (const parameter of callees.flatMap((callee) => ungiven(checker, module, at, callee))) {
    const written = parameter.node.name?.text;
    const name = `${written}:`;
    if (written !== undefined && !named.has(name)) {
      named.set(name, { name, subject: { kind: 'argument', parameter } });
    }
  }
  return [...named.values()];
}

/** The parameters of `callee` that no written argument but the cursor's gives, `self` left out. */
function ungiven(
  checker: Checker,
  module: ModuleId,
  at: CallAt,
  callee: Callee,
): readonly SignatureParameter[] {
  const { call, argument } = at;
  const declaration = writtenFunctionOf(callee);
  const given = new Set(
    call.arguments.flatMap((written, index) =>
      index === argument || written.kind === 'Missing' ? [] : [writtenParameter(callee, at, index)],
    ),
  );
  const receiver =
    isMethod(declaration) || callee.receiver !== undefined ? declaration.parameters[0] : undefined;
  return checker
    .parametersOf(declaration)
    .filter(
      ({ node }) =>
        node !== receiver &&
        !given.has(declaration.parameters.indexOf(node)) &&
        (node.name === undefined ||
          nameableField(checker, module, constructorField(checker, declaration, node.name.text))),
    );
}
