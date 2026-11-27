/**
 * Externs a host implements (§17.2, §17.3), as the checker's surface (check.ts) and lowering read
 * them: which externs and extern types are the host's rather than the runtime's, the one rule
 * being who declares them, a program's module or a std one. Whether what they take and give can
 * cross is rules/boundary/host-boundary.ts's.
 */

import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { ExternConstantDeclaration } from '../../../syntax/declarations/index.ts';
import type { Checker } from '../../check.ts';
import type { NominalType, Type } from '../../types/type/index.ts';

/** Whether `declaration` is an extern its host implements, rather than the runtime. */
export function isHostExtern(
  checker: Pick<Checker, 'isStd' | 'moduleOf'>,
  declaration: FunctionDeclaration | ExternConstantDeclaration,
): boolean {
  return (
    (declaration.kind === 'ExternConstantDeclaration' || declaration.isExtern) &&
    !checker.isStd(checker.moduleOf(declaration))
  );
}

/** Whether `type` is one its host provides (§17.2): an extern type no std module declares. */
export function isHostType(
  checker: Pick<Checker, 'isStd' | 'bindings'>,
  type: Type,
): type is NominalType {
  return (
    type.kind === 'nominal' &&
    type.entity.declaration.kind === 'ExternStructDeclaration' &&
    !checker.isStd(checker.bindings.moduleOf(type.entity))
  );
}
