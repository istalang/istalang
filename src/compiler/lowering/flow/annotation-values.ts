/**
 * A call of the prelude's `annotation` as its code runs it (§5.5): the constant the call's type
 * arguments decide in the instance and field loop pass being written, never a run-time lookup, so
 * a loop re-rolled at run time or instances folded into one entry read it as any constant they
 * differ in (tables/folding/operands.ts).
 *
 * - **Decided here alone.** Checking only types the call `A?`; which annotation answers it is known
 *   once the struct and the key are concrete, which only lowering sees.
 * - **A match is identity** of the annotation's type, its declaration's type parameters given the
 *   struct's type arguments, with the type asked for: `@Tag<T>` on `Box<T>` answers
 *   `annotation<Tag<Int>, Box<Int>>()`. A field's annotations name none of them (§5.5).
 * - **`TypeName`** is no annotation any declaration carries: asked of a declared struct's
 *   declaration, it is that struct's name, as written, its module and type arguments left out.
 */

import type { Register } from '../../../definition/operands.ts';
import { wellKnown } from '../../../foundation/language/well-known/index.ts';
import { unreachable } from '../../../foundation/structures/unreachable.ts';
import type { CheckedAnnotation } from '../../checker/surface/declared/checked-annotation.ts';
import type { ConstantForm } from '../../checker/surface/declared/constant-form.ts';
import type { Computation } from '../../checker/surface/flow/flow-ir.ts';
import { sameNormalForm } from '../../checker/types/identity/identity.ts';
import {
  noSubstitution,
  type Substitution,
  substitutionFor,
} from '../../checker/types/parts/substitution.ts';
import type { NominalType, Type } from '../../checker/types/type/index.ts';
import { noneType } from '../../checker/types/type/primitives.ts';
import { unfolded } from '../../checker/types/type/recursive-types.ts';
import { wellKnownArguments } from '../../checker/types/type/well-known.ts';
import type { AnchoredSpan } from '../../syntax/tree/positions.ts';
import type { FunctionContext } from '../context.ts';
import { constantValue } from '../tables/constants.ts';
import { memberConstant } from '../values/variant-values.ts';
import { concreteType } from './variables.ts';

type AnnotationQuery = Extract<Computation, { readonly kind: 'annotation' }>;

/** What answers a query: a form, and how the types it names are laid out. */
interface Answer {
  readonly form: ConstantForm;
  readonly concrete: (type: Type) => Type;
}

/** The value of `query` in a register of `type`, the call's `A?` as this instance has it. */
export function annotationValue(
  context: FunctionContext,
  query: AnnotationQuery,
  type: Type,
  span: AnchoredSpan,
): Register {
  const annotation = concreteType(context, query.annotation);
  const answer = answerOf(context, annotation, query);
  // `none` too is a constant, so the passes and instances reading it fold with those reading one.
  const member = answer === undefined ? noneType : annotation;
  const value = answer && constantValue(context, answer.form, answer.concrete);
  const holder = unfolded(type);
  if (holder.kind !== 'union') {
    return unreachable(`An optional is a union, never a ${holder.kind}.`);
  }
  const constant = memberConstant(context.tables, { holder, member }, value);
  return context.constant(constant, type, span);
}

function answerOf(
  context: FunctionContext,
  annotation: Type,
  query: AnnotationQuery,
): Answer | undefined {
  const subject = concreteType(context, query.subject);
  const { checker, tables } = context;
  if (query.key !== undefined) {
    const key = concreteType(context, query.key);
    const name = key.kind === 'literal' ? key.value : undefined;
    const field = tables.declared.fieldsOf(subject)?.find((each) => each.name === name);
    return (
      field && matching(context, checker.annotations.ofField(field), annotation, noSubstitution)
    );
  }
  if (subject.kind !== 'nominal') {
    return undefined;
  }
  const { declaration } = subject.entity;
  if (isTypeName(checker, annotation)) {
    const name: ConstantForm = { kind: 'primitive', value: declaration.name.text };
    // `annotation` is laid out already, and the form names no other type.
    return { form: { kind: 'struct', type: annotation, fields: [name] }, concrete: (each) => each };
  }
  const substitution = substitutionFor(declaration.typeParameters, subject.arguments);
  return matching(context, checker.annotations.ofDeclarationOf(subject), annotation, substitution);
}

/** The one of `annotations` whose type, given `substitution`, is `annotation`. */
function matching(
  context: FunctionContext,
  annotations: readonly CheckedAnnotation[],
  annotation: Type,
  substitution: Substitution,
): Answer | undefined {
  const concrete = (type: Type) => context.tables.declared.concreteIn(substitution, type);
  const found = annotations.find((each) => sameNormalForm(concrete(each.type), annotation));
  return found && { form: found.form, concrete };
}

function isTypeName(
  checker: FunctionContext['checker'],
  annotation: Type,
): annotation is NominalType {
  return (
    annotation.kind === 'nominal' &&
    wellKnownArguments(checker, wellKnown.typeName, annotation) !== undefined
  );
}
