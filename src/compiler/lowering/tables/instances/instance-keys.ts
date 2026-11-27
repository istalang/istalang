/** Instance keys and names: how an instance of an owner or a nested body is keyed and spelled. */

import type { FunctionInstance } from '../../../checker/surface/calls/witness-closing.ts';
import { programModule } from '../../../program/modules.ts';
import { typeParametersOf } from '../../../syntax/declarations/type-parameters.ts';
import type { LoweringChecker } from '../../declared-types.ts';
import { qualifiedNameOf, tableKey } from '../keys/names.ts';
import type { EntryKeys } from './entry-keys.ts';
import { type BodyOwner, type ConversionEntry, hasInstance, type NestedInstance } from './index.ts';
import { isStandIn } from './stencils.ts';

/** A conversion's name: both types' table keys. */
export function conversionName(checker: LoweringChecker, entry: ConversionEntry): string {
  return `${tableKey(checker, entry.from)} as ${tableKey(checker, entry.to)}`;
}

/** The key of a nested function's entry: its owner's, then where its node stands. */
export function nestedKey(keys: EntryKeys, nested: NestedInstance): string {
  return `${ownerKey(keys, nested.owner)}#${keys.node(nested.node.span, nested.owner)}`;
}

function ownerKey(keys: EntryKeys, owner: BodyOwner): string {
  const own = bodyKey(keys, owner);
  const passes = (owner.passes ?? []).map(
    ({ header, field }) => `[${keys.node(header.span, owner)}.${field}]`,
  );
  return `${own}${passes.join('')}`;
}

/** The key of the syntax and specialization a nested body reads. */
function bodyKey(keys: EntryKeys, owner: BodyOwner): string {
  switch (owner.kind) {
    case 'annotation':
      return `annotation ${keys.node(owner.annotation.span, owner)}`;
    case 'constant':
    case 'contextConstant':
      return `${owner.kind} ${keys.declaration(owner.declaration)}`;
    case 'defaults':
      return `${instanceKey(keys, owner.instance)}=`;
    case 'function':
      return instanceKey(keys, owner.instance);
    default: {
      const unhandled: never = owner;
      return unhandled;
    }
  }
}

/** A nested function's name: its owner's, then its own name, or where a lambda stands. */
export function nestedName(
  checker: LoweringChecker,
  nested: NestedInstance,
  where: string,
): string {
  const { node } = nested;
  const own = node.name === undefined ? `lambda@${where}` : node.name.text;
  const passes = (nested.owner.passes ?? []).map(({ field }) => `[${field}]`);
  return `${ownerName(checker, nested.owner)}${passes.join('')}.${own}`;
}

function ownerName(checker: LoweringChecker, owner: BodyOwner): string {
  if (owner.kind === 'annotation') {
    return `${programModule(checker.program, owner.module).name}.annotation`;
  }
  return hasInstance(owner)
    ? instanceName(checker, owner.instance)
    : qualifiedNameOf(checker, owner.declaration);
}

/** The key two instances share exactly when they are one entry. */
export function instanceKey(keys: EntryKeys, instance: FunctionInstance): string {
  const typeArguments = instance.typeArguments.map((type) => keys.type(type));
  return `${keys.declaration(instance.declaration)}<${typeArguments.join(',')}>`;
}

/**
 * An instance's name in the Definition (definition.md, "Names"): the declaration's, with its type
 * arguments' table keys, a stand-in spelled as the parameter it stands for (stencils.ts).
 */
export function instanceName(checker: LoweringChecker, instance: FunctionInstance): string {
  const { declaration, typeArguments } = instance;
  const parameters = typeParametersOf(declaration.typeParameters);
  const spelled = typeArguments.map((type, position) => {
    const parameter = parameters[position];
    return parameter !== undefined && isStandIn(checker, type)
      ? parameter.name.text
      : tableKey(checker, type);
  });
  const generic = spelled.length === 0 ? '' : `<${spelled.join(', ')}>`;
  return `${qualifiedNameOf(checker, declaration)}${generic}`;
}
