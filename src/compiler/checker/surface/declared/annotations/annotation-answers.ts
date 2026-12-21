/**
 * Which annotation answers a call of the prelude's `annotation` (§5.5), once its type arguments are
 * concrete: decided here alone, for lowering, which writes the answer per instance and field loop
 * pass, and for a top-level constant computing one (§5.1).
 *
 * - **A match is identity** of the annotation's type, its declaration's type parameters given the
 *   subject's type arguments, with the type asked for: `@Tag<T>` on `Box<T>` answers
 *   `annotation<Tag<Int>, Box<Int>>()`. A field's annotations name none of them (§5.5).
 * - **A type with no declaration** (a primitive, a union, an anonymous struct) has no annotations:
 *   every query on one has no answer.
 * - **`TypeName`** is no annotation any declaration carries: asked of a declared struct's or
 *   enum's declaration, it is that type's name, as written, its module and type arguments left out.
 * - Each reader makes a type concrete its own way (`concreteIn`): lowering lays it out, the checker
 *   substitutes it as written.
 */

import { wellKnown } from '../../../../../foundation/language/well-known/index.ts';
import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import type { Checker } from '../../../check.ts';
import { sameNormalForm } from '../../../types/identity/identity.ts';
import {
  noSubstitution,
  type Substitution,
  substitutionFor,
} from '../../../types/parts/substitution.ts';
import type { FieldMember, NominalType, Type } from '../../../types/type/index.ts';
import { wellKnownArguments } from '../../../types/type/well-known.ts';
import type { ResolvedCall } from '../../calls/resolved-call.ts';
import type { ConstantForm } from '../constants/constant-form.ts';
import { isLanguageFunction } from '../language-functions.ts';
import type { CheckedAnnotation } from './checked-annotation.ts';

/** What a reader of answers gives: the checker's annotations, and its own reading of types. */
export interface AnswerReaders {
  readonly checker: Pick<Checker, 'annotations' | 'wellKnownType'>;
  /** The fields of the struct type `type`; undefined for a type with none declared. */
  readonly fieldsOf: (type: Type) => readonly FieldMember[] | undefined;
  /** `type` made concrete by `substitution`. */
  readonly concreteIn: (substitution: Substitution, type: Type) => Type;
}

/**
 * The annotation answering a query: its form as declared, and the substitution making the types it
 * names concrete, its declaration's type arguments.
 */
export interface AnnotationAnswer {
  readonly form: ConstantForm;
  readonly substitution: Substitution;
}

/** The annotation answering `query`, its types concrete already; undefined for `none`. */
export function annotationAnswer(
  readers: AnswerReaders,
  { annotation, subject, target }: AnnotationQuery,
): AnnotationAnswer | undefined {
  return target.kind === 'field'
    ? fieldAnswer(readers, annotation, subject, target.key)
    : declarationAnswer(readers, annotation, subject);
}

/** The annotation `annotation` on the field of `struct` that `key`, a literal, names. */
function fieldAnswer(
  readers: AnswerReaders,
  annotation: Type,
  struct: Type,
  key: Type,
): AnnotationAnswer | undefined {
  if (key.kind !== 'literal') {
    return unreachable(`An instantiation makes a field's key a literal, never a ${key.kind}.`);
  }
  const field = readers.fieldsOf(struct)?.find((each) => each.name === key.value);
  const annotations = field === undefined ? [] : readers.checker.annotations.ofField(field);
  return matching(readers, annotations, annotation, noSubstitution);
}

/** The annotation `annotation` on `subject`'s declaration, its `TypeName` its own name. */
function declarationAnswer(
  readers: AnswerReaders,
  annotation: Type,
  subject: Type,
): AnnotationAnswer | undefined {
  if (subject.kind !== 'nominal') {
    return undefined;
  }
  const { checker } = readers;
  const { declaration } = subject.entity;
  if (isTypeName(checker, annotation)) {
    const name: ConstantForm = { kind: 'primitive', value: declaration.name.text };
    return {
      form: { kind: 'struct', type: annotation, fields: [name] },
      substitution: noSubstitution,
    };
  }
  const substitution = substitutionFor(declaration.typeParameters, subject.arguments);
  return matching(readers, checker.annotations.ofDeclarationOf(subject), annotation, substitution);
}

/** The one of `annotations` whose type, given `substitution`, is `annotation`. */
function matching(
  readers: AnswerReaders,
  annotations: readonly CheckedAnnotation[],
  annotation: Type,
  substitution: Substitution,
): AnnotationAnswer | undefined {
  const found = annotations.find((each) =>
    sameNormalForm(readers.concreteIn(substitution, each.type), annotation),
  );
  return found && { form: found.form, substitution };
}

function isTypeName(
  checker: AnswerReaders['checker'],
  annotation: Type,
): annotation is NominalType {
  return (
    annotation.kind === 'nominal' &&
    wellKnownArguments(checker, wellKnown.typeName, annotation) !== undefined
  );
}

/**
 * What `call` asks when it calls the prelude's `annotation`, of its type arguments `A`, `S` and
 * `K`; undefined for a call of anything else.
 */
export function annotationQueryOf(
  checker: Pick<Checker, 'languageFunctions'>,
  call: ResolvedCall,
): AnnotationQuery | undefined {
  if (
    call.kind !== 'function' ||
    !isLanguageFunction(checker, wellKnown.annotation, call.function)
  ) {
    return undefined;
  }
  const [annotation, subject, key] = call.typeArguments;
  return annotation === undefined || subject === undefined
    ? unreachable('A call of `annotation` resolves with its type arguments.')
    : {
        kind: 'annotation',
        annotation,
        subject,
        target: key === undefined ? { kind: 'declaration' } : { kind: 'field', key },
      };
}

/** A call of the prelude's `annotation`: the annotation `annotation` asked of `subject`'s `target`. */
export interface AnnotationQuery {
  readonly kind: 'annotation';
  readonly annotation: Type;
  readonly subject: Type;
  readonly target: AnnotationTarget;
}

/** What of its struct an `annotation` call asks of: the field its key names, or the declaration. */
type AnnotationTarget =
  | { readonly kind: 'field'; readonly key: Type }
  | { readonly kind: 'declaration' };
