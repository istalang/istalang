/**
 * A call of the prelude's `annotation` computed at compile time (§5.1, §5.5): a value its type
 * arguments decide, so a constant holds it as it holds a literal, the one lowering writes into code
 * (`annotationForm`), its types substituted as written, as a constant's are before lowering lays
 * them out. Its type arguments are made concrete as the body computing it makes them (a field
 * default's instance); one left open needs an instantiation compile time doesn't make, so the call
 * is refused.
 */

import type { Call } from '../../../syntax/expressions/calls/index.ts';
import {
  annotationForm,
  annotationQueryOf,
  askedTypes,
  concreteQuery,
} from '../../surface/declared/annotations/annotation-answers.ts';
import { substitute } from '../../types/parts/substitution.ts';
import { openKeysIn } from '../../types/parts/type-parts.ts';
import { computed, type Outcome, refused, unknown } from './forms.ts';
import type { ComputationScope } from './scope.ts';

/** What compile time makes of `node` when it calls `annotation`; undefined for any other call. */
export function annotationCall(scope: ComputationScope, node: Call): Outcome | undefined {
  const { body, checker } = scope;
  const call = body.resolved.get(node);
  const asked = call === undefined ? undefined : annotationQueryOf(checker, call);
  if (asked === undefined) {
    return undefined;
  }
  const query = concreteQuery(asked, body.concrete);
  const optional = body.typeOf(node);
  if (askedTypes(query).some((type) => openKeysIn(type).length > 0)) {
    return refused(node);
  }
  // An error type is reported where it arose, so the walk never computes the call.
  if (optional === undefined) {
    return unknown;
  }
  const readers = {
    checker,
    fieldsOf: (type) => checker.fieldsOf(type),
    concreteIn: (substitution, type) => substitute(type, substitution, checker.typeRules),
  } satisfies Parameters<typeof annotationForm>[0];
  return computed(annotationForm(readers, query, body.concrete(optional)));
}
