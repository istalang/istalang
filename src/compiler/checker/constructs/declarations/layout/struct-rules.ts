/**
 * Rules a struct declaration, and a recursive alias or default, must keep (§5.2, §4.6, §8.1): every value of it
 * must be finite, so no field may hold another value of the same type by value
 * (types/properties/finiteness.ts, the one rule, which holds a recursive type `match` use's values
 * too). A recursive alias's shape is reported at the field, any other body at the alias.
 */

import type { StructDeclaration } from '../../../../syntax/declarations/structs.ts';
import type { TypeAliasDeclaration } from '../../../../syntax/declarations/type-declarations.ts';
import type { TypeParameter } from '../../../../syntax/declarations/type-parameters.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { holdsItself, selfHoldingField } from '../../../types/properties/finiteness.ts';
import { typeText } from '../../../types/text/type-text.ts';
import { unfoldRecursive } from '../../../types/type/computed-types.ts';

/** Reports each field of `declaration` that makes its values hold themselves. */
export function checkFiniteFields(checker: CheckerContext, declaration: StructDeclaration): void {
  const module = checker.moduleOf(declaration);
  const written = declaration.fields.filter((field) => field.kind === 'DeclaredField');
  checker.declaredFieldsOf(declaration).forEach((field, index) => {
    const node = written[index];
    if (node !== undefined && selfHoldingField(checker, [field], declaration) !== undefined) {
      const name = declaration.name.text;
      checker.report(module, checkerDiagnostics.recursiveField(node.name.span, name, field.name));
    }
  });
}

/**
 * Reports a recursive body whose values would hold themselves by value: an alias's, or a type
 * parameter's default (§8.1), `struct Tag<T = Tag> { t: T }`.
 */
export function checkFiniteBody(
  checker: CheckerContext,
  owner: TypeAliasDeclaration | TypeParameter,
): void {
  const use =
    owner.kind === 'TypeParameter' ? checker.defaultTypeOf(owner) : checker.aliasedType(owner);
  if (use.kind !== 'recursive') {
    return;
  }
  const body = unfoldRecursive(use);
  const name = owner.name.text;
  const module = checker.moduleOf(owner);
  if (body.kind === 'anonymous') {
    const field = selfHoldingField(checker, body.fields, use);
    if (field !== undefined) {
      const at = field.declared?.node.name.span ?? owner.name.span;
      checker.report(module, checkerDiagnostics.recursiveField(at, name, field.name));
    }
  } else if (holdsItself(checker, body, use)) {
    checker.report(
      module,
      checkerDiagnostics.recursiveField(owner.name.span, name, typeText(body)),
    );
  }
}
