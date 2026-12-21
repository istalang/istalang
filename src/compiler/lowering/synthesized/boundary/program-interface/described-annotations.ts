/**
 * Annotations as a program's interface describes them (§5.5, §17.3), wherever they stand: on a
 * constant, a host extern, a struct's or an enum's declaration, or a field. One path for all, so
 * every annotation is walked, described and checked alike:
 *
 * - **Walked** for its JSON (constant-export.ts), with the functions it names and the parts it
 *   can't write. A constant's are walked before the starts are listed, since the functions they
 *   name are listed as starts; the others' after, so each function they name must be a start
 *   listed (`unlistedFunctions`), as nothing lists one for them.
 * - **Described** as written: its type as keys spell it, with the schema of its JSON one way.
 */

import type { KeyType } from '../../../../../definition/keys/extern-key.ts';
import type { CheckedAnnotation } from '../../../../checker/surface/declared/annotations/checked-annotation.ts';
import type { JsonDirection } from '../../../../checker/surface/declared/json-form.ts';
import type { Type } from '../../../../checker/types/type/index.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import type { Lowering } from '../../../context.ts';
import type { StartTarget } from '../../../tables/entries.ts';
import { startableOf } from '../starts/starts.ts';
import { type ExportedJson, exportedValue } from './constant-export.ts';
import type { JsonSchema } from './json-schemas.ts';
import { type DescribedProblem, located, locationIn } from './locations.ts';

/** A value walked for its JSON (an exported constant's, an annotation's), of its static type. */
export interface WalkedValue {
  readonly type: Type;
  readonly json: ExportedJson;
}

/** A type as keys spell it, with the schema of its JSON one way. */
export interface TypedJson {
  readonly type: KeyType;
  readonly schema: JsonSchema;
}

/** A value walked for its JSON, its type as keys spell it, with the schema of its JSON as written. */
export interface DescribedValue extends TypedJson {
  readonly json: ExportedJson;
}

/** A type crossing in `direction`, structured, with its schema that way. */
export type Typed = (type: Type, direction: JsonDirection) => TypedJson;

/** A function an annotation names, with where that annotation is written. */
export interface AnnotatedFunction {
  readonly target: StartTarget;
  readonly location: string;
}

/** Annotations walked, or described, as `Value` has them, with what they name and meet. */
export interface AnnotationSet<Value> {
  readonly annotations: readonly Value[];
  readonly functions: readonly AnnotatedFunction[];
  readonly problems: readonly DescribedProblem[];
}

/** `annotations`, written in `module`, each walked for its JSON. */
export function walkedAnnotations(
  lowering: Lowering,
  module: ModuleId,
  annotations: readonly CheckedAnnotation[],
): AnnotationSet<WalkedValue> {
  const walked = annotations.map(({ node, type, form }) => ({
    type,
    value: exportedValue(lowering, { form, type, own: undefined }),
    location: locationIn(lowering, module, node.span),
  }));
  return {
    annotations: walked.map(({ type, value }) => ({ type, json: value.json })),
    functions: walked.flatMap(({ value, location }) =>
      value.functions.map((target) => ({ target, location })),
    ),
    problems: walked.flatMap(({ value, location }) => located(value.problems, () => location)),
  };
}

/** A walked value described as it is written, by `typed`. */
export function describedBy(typed: Typed): (walked: WalkedValue) => DescribedValue {
  return ({ type, json }) => ({ ...typed(type, 'write'), json });
}

/** `annotations`, written in `module`, walked and described by `typed`. */
export function describedAnnotations(
  lowering: Lowering,
  module: ModuleId,
  annotations: readonly CheckedAnnotation[],
  typed: Typed,
): AnnotationSet<DescribedValue> {
  const walked = walkedAnnotations(lowering, module, annotations);
  return { ...walked, annotations: walked.annotations.map(describedBy(typed)) };
}

/** A problem at each of `functions` whose start the build doesn't list, its key not in `listed`. */
export function unlistedFunctions(
  lowering: Lowering,
  functions: readonly AnnotatedFunction[],
  listed: ReadonlySet<string>,
): readonly DescribedProblem[] {
  return functions.flatMap(({ target, location }) => {
    const key = startableOf(lowering, target)?.key;
    return key !== undefined && listed.has(key)
      ? []
      : [{ location, message: 'a function in this annotation is no start of this build' }];
  });
}
