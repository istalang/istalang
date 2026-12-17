/**
 * The naming rules (foundation/language/names/naming.ts) as the binder reports them: a declared
 * name breaking its convention, taking a built-in type's name or a reserved one; and a name that resolves to
 * nothing: with the reason its scopes noted for missing it (module/scope.ts `Miss`), or as declared
 * nowhere, which, spelled as a primitive was before type names were all PascalCase (`int`), is told
 * the one it became.
 */

import type { Diagnostic } from '../../../foundation/diagnostics/diagnostic.ts';
import {
  type Convention,
  followsConvention,
  isBuiltInTypeName,
  isReservedName,
} from '../../../foundation/language/names/naming.ts';
import { primitiveOnceSpelled } from '../../../foundation/language/primitives.ts';
import { callerParameter } from '../../../foundation/language/well-known/index.ts';
import { type Identifier, isMissingName } from '../../syntax/tree/node.ts';
import type { AnchoredSpan } from '../../syntax/tree/positions.ts';
import { binderDiagnostics } from '../diagnostics.ts';
import type { Miss } from './scope.ts';

/** The diagnostic for a declared name that breaks the naming rules, if it does. */
export function namingViolation(
  name: Identifier,
  convention: Convention,
): Diagnostic<AnchoredSpan> | undefined {
  if (isReservedName(name.text)) {
    return binderDiagnostics.reservedName(name.span, name.text);
  }
  if (convention === 'type' && isBuiltInTypeName(name.text)) {
    return binderDiagnostics.builtInTypeName(name.span, name.text);
  }
  if (isMissingName(name) || followsConvention(name.text, convention)) {
    return;
  }
  return convention === 'type'
    ? binderDiagnostics.typeNameConvention(name.span, name.text)
    : binderDiagnostics.valueNameConvention(name.span, name.text, convention);
}

const missDiagnostics = {
  pending: binderDiagnostics.usedBeforeDeclaration,
  ended: binderDiagnostics.blockEnded,
  underOr: binderDiagnostics.boundUnderOr,
  fenced: binderDiagnostics.transientReads,
} as const satisfies Record<Miss, unknown>;

/** The diagnostic for `name`, which resolves to nothing, its scopes having missed it as `miss`. */
export function unresolvedName(
  name: Identifier,
  isAssigned: boolean,
  miss: Miss | undefined,
): Diagnostic<AnchoredSpan> {
  // Only a named function declares `__caller` (§6.1), whatever a scope missed.
  if (name.text === callerParameter) {
    return binderDiagnostics.callerOutsideFunction(name.span, name.text);
  }
  if (miss !== undefined) {
    return missDiagnostics[miss](name.span, name.text);
  }
  if (isAssigned) {
    return binderDiagnostics.assignmentToUndeclared(name.span, name.text);
  }
  const primitive = primitiveOnceSpelled(name.text);
  return primitive === undefined
    ? binderDiagnostics.undeclared(name.span, name.text)
    : binderDiagnostics.lowercasePrimitive(name.span, name.text, primitive);
}
