/**
 * How a named type's path splits (§5.2, §13.1): the one home every reader of a `NamedType`'s path
 * goes through, so a name a module's namespace qualifies (`lib.OrInt`) is read as what it names
 * everywhere, never by its first part.
 *
 * - The name is the last part the binder resolved: namespaces qualifying it resolve too, to the
 *   module they name.
 * - The parts past it are the associated types read through what it names (`T.Data`, §5.2), which
 *   the binder leaves unresolved, since only checking knows the type. A namespace has none: a part
 *   past one is an export its module lacks, which the binder reported, so the path names nothing.
 */

import type { Bindings } from '../../../../binder/bindings.ts';
import type { Entity } from '../../../../binder/entities/index.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import type { TypeParameter } from '../../../../syntax/declarations/type-parameters.ts';
import type { Identifier } from '../../../../syntax/tree/node.ts';
import type { NamedType, TypeNode } from '../../../../syntax/types/index.ts';

/** A named type's path split: its name and what that denotes, and the associated types past it. */
interface NamedPath {
  /** The last part the binder resolved; undefined when the path names nothing (the banner). */
  readonly name: Identifier | undefined;
  readonly entity: Entity | undefined;
  readonly members: readonly Identifier[];
}

/** How `node`'s path in `module` splits (the banner). */
export function namedPathOf(bindings: Bindings, module: ModuleId, node: NamedType): NamedPath {
  const unresolved = node.path.findIndex((part) => bindings.entityOf(module, part) === undefined);
  const named = unresolved === -1 ? node.path.length : unresolved;
  const name = node.path[named - 1];
  const entity = name === undefined ? undefined : bindings.entityOf(module, name);
  return entity?.kind === 'namespace' && named < node.path.length
    ? { name: undefined, entity: undefined, members: [] }
    : { name, entity, members: node.path.slice(named) };
}

/**
 * Whether `node`, written in `module`, is a bare use of `parameter`: its name alone, with no type
 * arguments and no associated type read past it.
 */
export function namesBare(
  bindings: Bindings,
  module: ModuleId,
  node: TypeNode,
  parameter: TypeParameter,
): boolean {
  if (node.kind !== 'NamedType' || node.typeArguments.length > 0) {
    return false;
  }
  const { entity, members } = namedPathOf(bindings, module, node);
  return members.length === 0 && entity?.kind === 'type' && entity.declaration === parameter;
}
