/**
 * The field a shape's entry written in braces declares (proposal 22, Rule 1). A shape is no type,
 * so no type's fields list it: it is found by its own `declared` link (`FieldSource`) in what the
 * condition holding the braces resolved to, a shape declaration's shape, a binder's condition or
 * an `any` type's converted bounds. Its type is the upper bound its condition gives; where that
 * bounds no type (`{ id: Int }?` reads as a shape or `None`), the keyed type a read through it
 * gives, `S["meta"]`, from the subject the binder's parameter is. A shape declaration's entries
 * and an `any` type's have no such subject, so only their bounds answer.
 */

import type { ModuleId } from '../../../program/module-ids.ts';
import type { SyntaxNode } from '../../../syntax/tree/index.ts';
import type { FieldEntry } from '../../../syntax/types/conditions.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { distributedOf } from '../../types/conditions/reading/distributed.ts';
import { upperBoundOf } from '../../types/conditions/reading/guarantees.ts';
import type { Condition, ShapeEntry } from '../../types/type/conditions/conditions.ts';
import { type FieldMember, parameterType, type Type } from '../../types/type/index.ts';
import { literalType } from '../../types/type/literals.ts';
import type { TypeRules } from '../../types/type/type-rules.ts';

/** The field `entry` of `module`, a shape's, declares; `holders` hold it, innermost first. */
export function shapeEntryField(
  checker: CheckerContext,
  module: ModuleId,
  entry: FieldEntry,
  holders: readonly SyntaxNode[],
): FieldMember | undefined {
  if (entry.field.kind !== 'Identifier') {
    return undefined;
  }
  for (const holder of holders) {
    const type = typeIn(checker, holder, entry);
    if (type !== undefined) {
      return {
        name: entry.field.text,
        type,
        declared: { kind: 'structural', node: entry, module, type },
      };
    }
  }
  return undefined;
}

/** The type a read through `entry` gives, found in what `holder` resolved to. */
function typeIn(checker: CheckerContext, holder: SyntaxNode, entry: FieldEntry): Type | undefined {
  switch (holder.kind) {
    case 'ShapeDeclaration':
      return typeInEntries(
        { rules: checker.typeRules, subject: () => undefined },
        checker.declaredShapeOf(holder).entries,
        entry,
      );
    case 'TypeBinder':
      return typeInCondition(
        { rules: checker.typeRules, subject: () => parameterType(holder) },
        checker.conditionOf(holder),
        entry,
      );
    case 'AnyType': {
      const type = checker.resolvedTypeOf(holder);
      const bound =
        type?.kind === 'any'
          ? type.traitBounds.find(({ declared }) => declared?.node === entry)
          : undefined;
      return bound?.arguments[0];
    }
    default:
      return undefined;
  }
}

/**
 * What a walk through nested shapes reads by: the type rules, and the type of the value read, if
 * known. The subject is computed only where a bound is missing: a keyed read of a large condition
 * costs far more than the walk.
 */
interface Reading {
  readonly rules: Pick<TypeRules, 'fieldType'>;
  readonly subject: () => Type | undefined;
}

/** What `reading` reads through `field` of its subject: its keyed field type. */
function readThrough({ rules, subject }: Reading, field: string): Reading {
  return {
    rules,
    subject: () => {
      const of = subject();
      return of && rules.fieldType(of, literalType(field));
    },
  };
}

/** The type a read through `entry` gives, in `condition`'s shapes at any depth. */
function typeInCondition(
  reading: Reading,
  condition: Condition,
  entry: FieldEntry,
): Type | undefined {
  for (const { shape } of distributedOf(condition)) {
    const found = shape === undefined ? undefined : typeInEntries(reading, shape.entries, entry);
    if (found !== undefined) {
      return found;
    }
  }
  return undefined;
}

/** The type a read through `entry` gives, among `entries` or the shapes their conditions hold. */
function typeInEntries(
  reading: Reading,
  entries: readonly ShapeEntry[],
  entry: FieldEntry,
): Type | undefined {
  for (const { field, condition, declared } of entries) {
    const read = readThrough(reading, field);
    const found =
      declared?.node === entry
        ? (upperBoundOf(condition) ?? read.subject())
        : typeInCondition(read, condition, entry);
    if (found !== undefined) {
      return found;
    }
  }
  return undefined;
}
