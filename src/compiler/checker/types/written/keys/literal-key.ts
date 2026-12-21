/**
 * A literal names fields only through a written key domain (§5.2). Read each alias at the
 * arguments given there. A union offers alternative spellings, while a meet imposes every
 * operand and a difference only removes values from its left side. Fitting decides membership.
 */

import type { ModuleId } from '../../../../program/module-ids.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { declaredFieldAtKey } from '../../../surface/fields/checked-field.ts';
import {
  distinctFields,
  type KeySource,
  type LiteralKey,
  nameableField,
} from '../../../surface/fields/checked-keys.ts';
import { unionOf } from '../../algebra/index.ts';
import { unionStoodFor } from '../../conditions/reading/open-bounds.ts';
import { awaitsInstantiation } from '../../parts/knowing.ts';
import {
  type AssociatedUse,
  aliasedAs,
  type DeclaredAliasUse,
  type KeysUse,
  type OperatorUse,
} from '../../type/alias-uses.ts';
import { opaqueKeysOf, ownAssociatedType } from '../../type/computed/computed-types.ts';
import type { Type } from '../../type/index.ts';
import { literalType } from '../../type/literals.ts';
import type { TypeRules } from '../../type/type-rules.ts';
import { aliasAtArguments } from '../matches/type-match.ts';

const text: LiteralKey = { nameable: true, fields: [] };

/** Concrete operands written as themselves have no further spelling an instantiation could expose. */
export function operatorSpelling(
  value: Type,
  operator: OperatorUse['operator'],
  operands: readonly Type[],
): Type {
  return operands.some((part) => part.alias !== undefined || awaitsInstantiation(part))
    ? aliasedAs(value, { kind: 'operator', operator, operands })
    : value;
}

/** Selected cases and written alternatives use the canonical union and retain their source operands. */
export function writtenUnion(members: readonly Type[], rules: TypeRules): Type {
  const value = unionOf(members, rules);
  if (members.length === 1) {
    return aliasedAs(value, members[0]?.alias);
  }
  return operatorSpelling(value, '|', members);
}

/** The literal's access and navigation targets, both read from its contextual spelling. */
export function literalKey(
  checker: CheckerContext,
  module: ModuleId,
  source: KeySource,
  name: string,
): LiteralKey {
  const field = (keys: Pick<KeysUse, 'of' | 'storage'>): LiteralKey | undefined => {
    const found = declaredFieldAtKey(checker, keys.of, name);
    return (
      found && {
        nameable: nameableField(checker, module, found, keys.storage),
        fields: [found],
      }
    );
  };
  if (source.kind === 'keyof') {
    return field(source) ?? text;
  }

  const literal = literalType(name);
  const fits = (type: Type) => checker.fitOf(literal, type) !== undefined;
  const expanding = new Set<string>();
  const read = (type: Type): LiteralKey | undefined => {
    const { alias } = type;
    const opaque = alias === undefined ? opaqueKeysOf(type) : undefined;
    if (opaque !== undefined) {
      return field(opaque.keys);
    }
    switch (alias?.kind) {
      case 'keyof':
        return field(alias);
      case 'operator':
        return fits(type) ? operatorKey(alias, fits, read) : undefined;
      case 'shape':
        // A context's struct, which names no keys.
        return undefined;
      default:
    }
    const next =
      alias === undefined ? unionStoodFor(type, checker.typeRules) : expandedAlias(checker, alias);
    if (next === undefined) {
      return;
    }
    const key = checker.typeKeys.spelledKey(type);
    if (expanding.has(key)) {
      return;
    }
    expanding.add(key);
    const reading = read(next);
    expanding.delete(key);
    return reading;
  };
  return read(source) ?? text;
}

/** Union arms offer alternatives. Every field domain in a meet still constrains the spelling. */
function operatorKey(
  use: OperatorUse,
  fits: (type: Type) => boolean,
  read: (type: Type) => LiteralKey | undefined,
): LiteralKey | undefined {
  const { operator, operands } = use;
  if (operator === '-' || operator === 'in') {
    const [of] = operands;
    return of === undefined ? undefined : read(of);
  }
  const alternatives = operator === '|';
  const domains = (alternatives ? operands.filter(fits) : operands).map(read);
  if (alternatives && domains.includes(undefined)) {
    return;
  }
  const keys = domains.filter((domain) => domain !== undefined);
  if (keys.length === 0) {
    return;
  }
  const allowed = (reading: LiteralKey) => reading.nameable;
  return {
    nameable: alternatives ? keys.some(allowed) : keys.every(allowed),
    fields: distinctFields(keys.flatMap((reading) => reading.fields)),
  };
}

/** The declaration's value before its use gives it a display name. */
function expandedAlias(
  checker: CheckerContext,
  alias: DeclaredAliasUse | AssociatedUse,
): Type | undefined {
  if (alias.kind === 'associated') {
    if (alias.of.kind !== 'nominal') {
      return;
    }
    const declaration = ownAssociatedType(alias.of, alias.name);
    if (declaration === undefined) {
      return;
    }
    return aliasAtArguments(checker, declaration, alias.of);
  }
  const { declaration } = alias;
  const body = checker.aliasedType(declaration);
  // A recursive group closes into a value-layout graph. Its declaration still has the written operands.
  const written =
    body.kind === 'recursive' && declaration.type.kind !== 'TypeMatch'
      ? checker.resolveType(checker.moduleOf(declaration), declaration.type)
      : body;
  return aliasAtArguments(checker, declaration, alias, written);
}
