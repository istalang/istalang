/** Only the standard role's own plain, fieldless extern declaration denotes an intrinsic type.
 * A re-export preserves the declaration's identity. A same-named imported type cannot define it. */
import { type PrimitiveName, primitiveHomes } from '../../../foundation/language/primitives.ts';
import type { ModuleId } from '../../program/module-ids.ts';
import type { Program } from '../../program/program.ts';
import type { TypeEntity } from '../entities/types.ts';
import type { ModuleBindings } from '../module/module-bindings.ts';

export function primitiveDeclarations(
  program: Program,
  locals: ReadonlyMap<ModuleId, ModuleBindings>,
): (name: PrimitiveName) => TypeEntity | undefined {
  return (name) => {
    const module = program.roles[primitiveHomes[name]];
    const entity = module === undefined ? undefined : locals.get(module)?.exports.get(name);
    if (entity?.kind !== 'type' || entity.declaration.kind !== 'ExternStructDeclaration') {
      return;
    }
    const { handle, typeParameters, fields, associatedTypes } = entity.declaration;
    return handle === undefined &&
      typeParameters.length === 0 &&
      fields.length === 0 &&
      associatedTypes.length === 0
      ? entity
      : undefined;
  };
}
