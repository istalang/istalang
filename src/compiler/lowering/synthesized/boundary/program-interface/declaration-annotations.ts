/**
 * The annotations of the structs and enums a program's interface writes the schemas of (§5.5,
 * §17.3), so a host-side tool, such as a migrator reading `@PrimaryKey` off a row type, reads them
 * beside the schema they annotate.
 *
 * - **One per declaration**, keyed by its key name with no type arguments: a field's annotations
 *   name none of its declaration's type parameters, so every instance has the same; a
 *   declaration's may, and are written as declared, each such parameter a `parameter` type.
 * - **Which:** every named type whose schema `types` holds, as its derived form shows it, walked to
 *   a fixpoint: describing an annotation writes its type's schema, and that type's annotations then
 *   belong here too. One with no annotation anywhere is left out.
 * - **A field by one meaning:** one crossing by its JSON key, as its schema's `properties` name it;
 *   one `@JsonSkip` leaves out, having no key, by its name, apart, so the two never collide.
 */

import type { CheckedAnnotation } from '../../../../checker/surface/declared/checked-annotation.ts';
import type { DerivedForm, JsonField } from '../../../../checker/surface/declared/json-form.ts';
import { qualifiedNameOf } from '../../../../checker/surface/qualified-names.ts';
import type { NominalType, Type } from '../../../../checker/types/type/index.ts';
import type { Lowering } from '../../../context.ts';
import {
  type AnnotatedFunction,
  type DescribedValue,
  describedAnnotations,
  type Typed,
} from './described-annotations.ts';
import type { JsonSchemas } from './json-schemas.ts';
import type { DescribedProblem } from './locations.ts';

/*
 * Arrays here are mutable in type only, so a filled declaration is the format's own type
 * (definition/formats/interface.ts); none is changed once built.
 */

/** A declaration's fields' annotations, as `Value` has each: by JSON key, and the skipped by name. */
interface FieldAnnotations<Value> {
  readonly fields: Readonly<Record<string, Value[]>>;
  readonly skipped: Readonly<Record<string, Value[]>>;
}

/** A struct's or an enum's annotations, as `Value` has each. */
export type DeclarationAnnotations<Value> = { readonly declaration: Value[] } & (
  | FieldAnnotations<Value>
  | { readonly variants: Readonly<Record<string, FieldAnnotations<Value>>> }
);

/** `declaration` with each of its annotations as `map` gives it. */
export function mappedDeclaration<From, To>(
  declaration: DeclarationAnnotations<From>,
  map: (value: From) => To,
): DeclarationAnnotations<To> {
  const mapped = { declaration: declaration.declaration.map(map) };
  return 'variants' in declaration
    ? {
        ...mapped,
        variants: Object.fromEntries(
          Object.entries(declaration.variants).map(([name, fields]) => [
            name,
            mappedFields(fields, map),
          ]),
        ),
      }
    : { ...mapped, ...mappedFields(declaration, map) };
}

function mappedFields<From, To>(
  { fields, skipped }: FieldAnnotations<From>,
  map: (value: From) => To,
): FieldAnnotations<To> {
  const each = (byName: FieldAnnotations<From>['fields']) =>
    Object.fromEntries(Object.entries(byName).map(([name, values]) => [name, values.map(map)]));
  return { fields: each(fields), skipped: each(skipped) };
}

/** Every annotation of `declaration`, its own and its fields'. */
export function valuesOfDeclaration<Value>(
  declaration: DeclarationAnnotations<Value>,
): readonly Value[] {
  const fieldSets = 'variants' in declaration ? Object.values(declaration.variants) : [declaration];
  return [
    ...declaration.declaration,
    ...fieldSets.flatMap(({ fields, skipped }) =>
      [...Object.values(fields), ...Object.values(skipped)].flat(),
    ),
  ];
}

/** The annotations found, by declaration, with what they name and meet. */
export interface DescribedDeclarations {
  readonly annotations: Readonly<Record<string, DeclarationAnnotations<DescribedValue>>>;
  readonly functions: readonly AnnotatedFunction[];
  readonly problems: readonly DescribedProblem[];
}

/** The annotations of every declaration `schemas` write a named type of, to a fixpoint. */
export function describedDeclarations(
  lowering: Lowering,
  schemas: readonly JsonSchemas[],
  typed: Typed,
): DescribedDeclarations {
  const annotations: Record<string, DeclarationAnnotations<DescribedValue>> = {};
  const functions: AnnotatedFunction[] = [];
  const problems: DescribedProblem[] = [];
  const described = (type: NominalType, checked: readonly CheckedAnnotation[]) => {
    const module = lowering.checker.moduleOf(type.entity.declaration);
    const set = describedAnnotations(lowering, module, checked, typed);
    functions.push(...set.functions);
    problems.push(...set.problems);
    return [...set.annotations];
  };
  // A worklist over the named types the schemas write, which describing an annotation adds to.
  const seen = new Set<string>();
  const taken = schemas.map(() => 0);
  const next = (): Type | undefined => {
    for (const [index, each] of schemas.entries()) {
      const type = each.named[taken[index] ?? 0];
      if (type !== undefined) {
        taken[index] = (taken[index] ?? 0) + 1;
        return type;
      }
    }
    return undefined;
  };
  for (let type = next(); type !== undefined; type = next()) {
    const found = annotatedFormOf(lowering, type);
    if (found !== undefined && !seen.has(found.name)) {
      seen.add(found.name);
      const { form } = found;
      const read = readDeclaration(lowering, form, (checked) => described(form.type, checked));
      if (read !== undefined) {
        annotations[found.name] = read;
      }
    }
  }
  return { annotations, functions, problems };
}

/** A derived form of a declared type, whose declaration and fields may be annotated. */
type AnnotatedForm = Extract<DerivedForm, { readonly kind: 'record' | 'enum' | 'host' }> & {
  readonly type: NominalType;
};

/** `type`'s derived form, by its declaration's key name, where it is a declared type's. */
function annotatedFormOf(
  lowering: Lowering,
  type: Type,
): { readonly name: string; readonly form: AnnotatedForm } | undefined {
  const { checker } = lowering;
  const form = checker.json.derivedFormOf(type);
  return form !== undefined && isAnnotatedForm(form)
    ? { name: qualifiedNameOf(checker, form.type.entity.declaration), form }
    : undefined;
}

function isAnnotatedForm(form: DerivedForm): form is AnnotatedForm {
  return (
    (form.kind === 'record' || form.kind === 'enum' || form.kind === 'host') &&
    form.type.kind === 'nominal'
  );
}

/** Annotations checked, described. */
type Describe = (checked: readonly CheckedAnnotation[]) => DescribedValue[];

/** `form`'s declaration's annotations and its fields'; undefined where none has any. */
function readDeclaration(
  lowering: Lowering,
  form: AnnotatedForm,
  describe: Describe,
): DeclarationAnnotations<DescribedValue> | undefined {
  const declaration = describe(lowering.checker.annotations.ofDeclarationOf(form.type));
  if (form.kind === 'enum') {
    const variants = Object.fromEntries(
      form.variants.flatMap((variant) => {
        const read = readFields(lowering, variant.fields, describe);
        return read === undefined ? [] : [[variant.name, read]];
      }),
    );
    return declaration.length === 0 && Object.keys(variants).length === 0
      ? undefined
      : { declaration, variants };
  }
  const fields = readFields(lowering, form.kind === 'record' ? form.fields : [], describe);
  return declaration.length === 0 && fields === undefined
    ? undefined
    : { declaration, ...(fields ?? { fields: {}, skipped: {} }) };
}

/** `fields`' annotations, crossing ones by key, skipped ones by name; undefined where none has any. */
function readFields(
  lowering: Lowering,
  fields: readonly JsonField[],
  describe: Describe,
): FieldAnnotations<DescribedValue> | undefined {
  const annotated = fields.flatMap((field) => {
    const described = describe(lowering.checker.annotations.ofField(field));
    return described.length === 0 ? [] : [{ field, described }];
  });
  const named = (kind: JsonField['kind'], name: (field: JsonField) => string) =>
    Object.fromEntries(
      annotated
        .filter(({ field }) => field.kind === kind)
        .map(({ field, described }) => [name(field), described]),
    );
  return annotated.length === 0
    ? undefined
    : { fields: named('key', ({ key }) => key), skipped: named('skipped', ({ name }) => name) };
}
