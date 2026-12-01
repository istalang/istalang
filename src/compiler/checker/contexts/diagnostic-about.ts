/**
 * What a checker diagnostic is about, which a declaration's hint may word it by (§5.5,
 * rules/annotations/hints/): the types it involves, where an alias instance reduced to `Never`
 * names its alias, or the declaration it is about.
 *
 * - The site making a diagnostic knows what it is about, and the diagnostic travels from there to
 *   its note through many channels typed as plain diagnostics, so it carries what it is about
 *   itself: no channel has to pass it on, and one a later site adds carries it as well.
 * - Hints are read where diagnostics leave the checker, which drops what they are about
 *   (constructs/declarations/module-checks.ts), so reading them demands no annotation while a body
 *   is being checked, and nothing outside the checker sees it.
 */

import type { Diagnostic } from '../../../foundation/diagnostics/diagnostic.ts';
import type { ModuleId } from '../../program/module-ids.ts';
import {
  type GenericDeclaration,
  typeParametersOf,
} from '../../syntax/declarations/type-parameters.ts';
import type { AnchoredSpan } from '../../syntax/tree/positions.ts';
import type { Type } from '../types/type/index.ts';

/** What a diagnostic is about; either part may be missing, and a diagnostic with neither has no hint. */
export interface DiagnosticAbout {
  /** The types it involves: 5001's expected and found, 5002's argument types. */
  readonly involves?: readonly Type[] | undefined;
  /** The declaration it is about: the type 5025 holds, the trait 5101 finds unmet. */
  readonly subject?: DiagnosticSubject | undefined;
}

/** A declaration a diagnostic is about, with what its hint's placeholders stand for there. */
export interface DiagnosticSubject {
  readonly declaration: GenericDeclaration;
  /** Each of its type parameters' types here, and `Self`'s on a trait, by name. */
  readonly typeArguments: ReadonlyMap<string, Type>;
}

/** A diagnostic as the checker reports it: possibly with what it is about. */
export interface CheckerDiagnostic extends Diagnostic<AnchoredSpan, ModuleId> {
  readonly about?: DiagnosticAbout | undefined;
}

/** `diagnostic`, about what `about` says. */
export function concerning<Made extends Diagnostic<AnchoredSpan>>(
  diagnostic: Made,
  about: DiagnosticAbout,
): Made & CheckerDiagnostic {
  return { ...diagnostic, about };
}

/**
 * `declaration` as a diagnostic's subject, its type parameters standing for `typeArguments`, in
 * order, and a trait's `Self` for `self`.
 */
export function subjectOf(
  declaration: GenericDeclaration,
  typeArguments: readonly Type[],
  self?: Type,
): DiagnosticSubject {
  const named = typeParametersOf(declaration.typeParameters).flatMap((parameter, index) => {
    const argument = typeArguments[index];
    return argument === undefined ? [] : [[parameter.name.text, argument] as const];
  });
  return {
    declaration,
    typeArguments: new Map(self === undefined ? named : [['Self', self], ...named]),
  };
}
