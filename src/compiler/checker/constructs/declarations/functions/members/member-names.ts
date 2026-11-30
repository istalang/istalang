/**
 * One meaning per name (§5.2) where a method is declared: on a receiver of a concrete type, what a
 * use of the name would find is known already, so a clash every use would meet is reported at the
 * declaration (resolution/choosing/members/member-clashes.ts): a getter beside a field or a method
 * of its name, and a method beside a field of its name, a getter beside it being the getter's. A
 * keyed index serving the name is left to each use, as a generic receiver's members are, known only
 * per use.
 */

import type { ModuleId } from '../../../../../program/module-ids.ts';
import { isMethod } from '../../../../../syntax/declarations/function-roles.ts';
import type { FunctionDeclaration } from '../../../../../syntax/declarations/functions.ts';
import type { CheckerContext } from '../../../../contexts/context.ts';
import {
  fieldBesideMethod,
  getterClash,
} from '../../../../resolution/choosing/members/member-clashes.ts';
import { membersNamed } from '../../../../resolution/choosing/members/member-meaning.ts';
import { openKeysIn } from '../../../../types/parts/type-parts.ts';

/** Reports the name `declaration`, a method of `module`, clashes with on its concrete receiver. */
export function checkMemberName(
  checker: CheckerContext,
  module: ModuleId,
  declaration: FunctionDeclaration,
): void {
  const [self] = checker.parametersOf(declaration);
  if (!isMethod(declaration) || self === undefined || openKeysIn(self.type).length > 0) {
    return;
  }
  const { name } = declaration;
  const members = membersNamed(checker, module, name.text, { type: self.type });
  const clash = declaration.isGetter
    ? getterClash(name, self.type, members)
    : fieldBesideMethod(name, self.type, members);
  if (clash !== undefined) {
    checker.report(module, clash);
  }
}
