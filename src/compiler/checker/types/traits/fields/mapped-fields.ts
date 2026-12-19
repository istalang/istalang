/**
 * A mapped record (§5.2) has written entries and a family indexed by its key domain. These
 * projections share the same partition for lookup, materialization and the field constraint.
 * Key enumeration retains the original domain's order and alias. Enumerating a constraint
 * reads each listed key through the checker's reduction, which can still await inference.
 */
import type { CheckerContext } from '../../../contexts/context.ts';
import { unionOf } from '../../algebra/index.ts';
import { shapeOf } from '../../conditions/condition/index.ts';
import { unionStoodFor } from '../../conditions/reading/open-bounds.ts';
import { noSubstitution, type Substitution, substitute } from '../../parts/substitution.ts';
import { mentions } from '../../parts/type-parts.ts';
import {
  isOpaque,
  type MappedConstruction,
  type MappedParts,
  type MappedType,
} from '../../type/computed/computed-types.ts';
import type { Condition, Shape } from '../../type/conditions/conditions.ts';
import { anonymousStructType } from '../../type/fields/anonymous-structs.ts';
import { type FieldMember, keyParameter, type Type } from '../../type/index.ts';
import { keyName } from '../../type/literals.ts';
import { errorType, isPrimitive } from '../../type/primitives.ts';
import { typeChildren } from '../../type/type-children.ts';
import { keyedFieldType } from '../../type/type-rules.ts';
import { isKeyWithin, partitionKeys, rowKeys, withoutKeys } from './struct-keys.ts';

/** Outer arguments and the selected key are substituted together, before resolving any index. */
function fieldValue(
  checker: CheckerContext,
  of: MappedParts,
  key: Type,
  outer = noSubstitution,
): Type {
  return substitute(of.value, new Map([...outer, [of.parameter, key]]), checker.typeRules);
}

/**
 * The written fields, then one field per literal in the mapping, evaluated in that order, each
 * declared where `declaredAt` says.
 */
function* namedFields(
  of: MappedParts,
  keys: ReturnType<typeof partitionKeys>['named'],
  valueAt: (key: Type) => Type,
  declaredAt: (name: string) => Pick<FieldMember, 'declared'> = () => ({}),
): Iterable<FieldMember> {
  yield* of.named;
  for (const { name, key } of keys) {
    yield { name, type: valueAt(key), ...declaredAt(name) };
  }
}

/**
 * Where the field `name` a mapping makes is declared: by the struct its keys are the keys of
 * (`[K in keyof(S)]: Int`), and by another type's field its value reads at the key mapped, at any
 * depth (`S[K]`, `S[K].Data`, `Array<S[K]>`), as navigation finds it, so renaming that field
 * renames the reads of the mapped one; keys written otherwise, with a value reading none, or
 * fields declared apart, are declared nowhere. The value is read as written, `outer` not yet
 * applied, since a read whose key is known reduces to the field's type; the key sources are
 * substituted with the keys.
 */
function declaredRead(
  checker: CheckerContext,
  { parameter, value, keySources }: MappedConstruction,
  outer: Substitution,
  name: string,
): Pick<FieldMember, 'declared'> {
  const sources = [
    ...keySources,
    ...readsAtKey(value, parameter).map((source) => substitute(source, outer, checker.typeRules)),
  ];
  const declared = sources.flatMap((source) => {
    const read = checker.fieldsOf(source)?.find((field) => field.name === name)?.declared;
    return read === undefined ? [] : [read];
  });
  const [first] = declared;
  return first !== undefined && declared.every(({ node }) => node === first.node)
    ? { declared: first }
    : {};
}

/** The types `type` reads a field of at the key `parameter` stands for, at any depth. */
function readsAtKey(type: Type, parameter: MappedParts['parameter']): readonly Type[] {
  const inner = typeChildren(type).flatMap((child) => readsAtKey(child, parameter));
  return type.kind === 'field' &&
    type.key.kind === 'parameter' &&
    type.key.declaration === parameter
    ? [type.of, ...inner]
    : inner;
}

/** A record whose remaining keys are still symbolic, as read or required by a struct bound. */
export function mappedFields(checker: CheckerContext, of: MappedType) {
  const domain = partitionKeys(checker, of.keys);
  return {
    keys: (without: readonly string[]) =>
      rowKeys(
        checker,
        of.named.map((field) => field.name),
        without,
        withoutKeys(checker, of.keys, without),
      ),
    at: (key: Type) => {
      const name = keyName(key);
      const explicit =
        name === undefined ? undefined : of.named.find((field) => field.name === name);
      if (explicit !== undefined) {
        return { fixed: true, type: explicit.type };
      }
      if (
        (name === undefined && unionStoodFor(key, checker.typeRules) === undefined) ||
        !isKeyWithin(checker, key, of.keys)
      ) {
        return;
      }
      return {
        fixed: domain.named.some((entry) => entry.name === name),
        type: fieldValue(checker, of, key),
      };
    },
    shape: (entry: (value: Type) => Condition): Shape => {
      const fields = namedFields(of, domain.named, (key) =>
        keyedFieldType(checker.typeRules, of, key),
      );
      const entries = Array.from(fields, ({ name, type }) => ({
        field: name,
        condition: entry(type),
      }));
      const rest = unionOf(domain.remaining, checker.typeRules);
      if (isPrimitive(rest, 'Never')) {
        return shapeOf(entries, undefined, checker.typeRules);
      }
      const value = fieldValue(checker, of, keyParameter(of.parameter, rest));
      const varies = mentions(value, of.parameter) && !isOpaque(value);
      return shapeOf(entries, varies ? undefined : entry(value), checker.typeRules);
    },
  };
}

/** Close a mapped record as soon as each key names a field. */
export function mappedTypeOf(
  checker: CheckerContext,
  parts: MappedConstruction,
  outer: Substitution = noSubstitution,
): Type {
  const { named, remaining } = partitionKeys(checker, parts.keys);
  if (remaining.some((key) => key.kind === 'error')) {
    return errorType;
  }
  if (remaining.length > 0) {
    const { keySources: _, ...open } = parts;
    return { kind: 'mapped', ...open, value: substitute(parts.value, outer, checker.typeRules) };
  }
  return anonymousStructType(parts.origin, [
    ...namedFields(
      parts,
      named,
      (key) => fieldValue(checker, parts, key, outer),
      (name) => declaredRead(checker, parts, outer, name),
    ),
  ]);
}
