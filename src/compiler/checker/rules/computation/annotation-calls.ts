/**
 * A call of the prelude's `annotation` computed at compile time (§5.1, §5.5): a value its type
 * arguments decide, so a constant holds it as it holds a literal. The answer is the one lowering
 * writes into code (`annotationAnswer`), its types substituted as written, as a constant's are
 * before lowering lays them out. Its type arguments are made concrete as the body computing it makes
 * them (a field default's instance); one left open needs an instantiation compile time doesn't
 * make, so the call is refused.
 */

import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { Call } from '../../../syntax/expressions/calls/index.ts';
import type { AnnotationQuery } from '../../surface/declared/annotations/annotation-answers.ts';
import {
  annotationAnswer,
  annotationQueryOf,
} from '../../surface/declared/annotations/annotation-answers.ts';
import type { ConstantForm } from '../../surface/declared/constants/constant-form.ts';
import { withTypesMapped } from '../../surface/declared/constants/form-types.ts';
import { unitForm } from '../../surface/declared/constants/literal-forms.ts';
import { substitute } from '../../types/parts/substitution.ts';
import { openKeysIn } from '../../types/parts/type-parts.ts';
import type { Type } from '../../types/type/index.ts';
import { noneType } from '../../types/type/primitives.ts';
import { unfolded } from '../../types/type/recursive-types.ts';
import { computed, type Outcome, refused } from './forms.ts';
import type { ComputationScope } from './scope.ts';

/** What compile time makes of `node` when it calls `annotation`; undefined for any other call. */
export function annotationCall(scope: ComputationScope, node: Call): Outcome | undefined {
  const { body, checker } = scope;
  const call = body.resolved.get(node);
  const asked = call === undefined ? undefined : annotationQueryOf(checker, call);
  if (asked === undefined) {
    return undefined;
  }
  // An error type is reported where it arose, so the walk never computes the call.
  const holder = unfolded(body.typeOf(node) ?? noneType);
  if (holder.kind !== 'union') {
    return unreachable(`A call of \`annotation\` is an optional, never a ${holder.kind}.`);
  }
  const { target } = asked;
  const query: AnnotationQuery = {
    ...asked,
    annotation: body.concrete(asked.annotation),
    subject: body.concrete(asked.subject),
    target: target.kind === 'field' ? { kind: 'field', key: body.concrete(target.key) } : target,
  };
  const types = [
    query.annotation,
    query.subject,
    ...(query.target.kind === 'field' ? [query.target.key] : []),
  ];
  if (types.some((type) => openKeysIn(type).length > 0)) {
    return refused(node);
  }
  const answer = annotationAnswer(
    {
      checker,
      fieldsOf: (type) => checker.fieldsOf(type),
      concreteIn: (substitution, type) => substitute(type, substitution, checker.typeRules),
    },
    query,
  );
  const member: Type = answer === undefined ? noneType : query.annotation;
  const value: ConstantForm =
    answer === undefined
      ? unitForm
      : withTypesMapped(answer.form, (type) =>
          substitute(type, answer.substitution, checker.typeRules),
        );
  return computed({ kind: 'member', holder, member, value });
}
