/** An annotation's struct head can be known before its value. Checking an unrelated constant's callbacks during call resolution can introduce an artificial cycle. */
import type { Entity } from '../../../binder/entities/index.ts';
import type { TypeEntity } from '../../../binder/entities/types.ts';
import type { VariableEntity } from '../../../binder/entities/variables.ts';
import type { ModuleId } from '../../../program/module-ids.ts';
import { annotationPath } from '../../../syntax/expressions/access/index.ts';
import type { Expression } from '../../../syntax/expressions/index.ts';
import { unparenthesized } from '../../../syntax/expressions/index.ts';
import type { VariableDeclaration } from '../../../syntax/statements/index.ts';
import { wholeBindingName } from '../../../syntax/statements/targets.ts';
import { lastName } from '../../../syntax/tree/node.ts';
import type { CheckerContext } from '../../contexts/context.ts';

/** A struct type supplied by a written name, a constant's type, or its initialized value's head. */
export function annotationTypeHead(
  checker: CheckerContext,
  origin: ModuleId,
  value: Expression,
): TypeEntity | undefined {
  let module = origin;
  let path = annotationPath(value);
  const seen = new Set<VariableDeclaration>();
  while (path !== undefined) {
    const entity = checker.bindings.entityOf(module, lastName(path));
    if (entity?.kind === 'type') {
      return entity.declaration.kind === 'StructDeclaration' ? entity : undefined;
    }
    if (!isWholeConstant(entity) || seen.has(entity.owner)) {
      return undefined;
    }
    const { owner: declaration, module: declaringModule } = entity;
    seen.add(declaration);
    module = declaringModule;
    if (declaration.type !== undefined) {
      const declared = checker.resolveType(module, declaration.type);
      return declared.kind === 'nominal' ? declared.entity : undefined;
    }
    path = annotationPath(unparenthesized(declaration.initializer));
  }
  return undefined;
}

/** Destructuring names one part, whose type need not be the initializer's type. */
function isWholeConstant(
  entity: Entity | undefined,
): entity is VariableEntity & { readonly owner: VariableDeclaration; readonly module: ModuleId } {
  return (
    entity?.kind === 'variable' &&
    entity.module !== undefined &&
    entity.owner.kind === 'VariableDeclaration' &&
    wholeBindingName(entity.owner) !== undefined
  );
}
