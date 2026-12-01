/**
 * What a checker diagnostic is about, which a declaration's hint may word it by (§5.5,
 * rules/hints/): the types it involves, where an alias instance reduced to `Never` names its alias,
 * or the declaration it is about.
 *
 * - The site making a diagnostic knows what it is about, and the diagnostic travels from there to
 *   its note through many channels typed as plain diagnostics, so it carries what it is about
 *   itself: no channel has to pass it on, and one a later site adds carries it as well.
 * - Hints are read where diagnostics leave the checker, which drops what they are about
 *   (constructs/declarations/module-checks.ts), so reading them demands no annotation while a body
 *   is being checked, and nothing outside the checker sees it.
 */

import type { Diagnostic } from '../../../foundation/diagnostics/diagnostic.ts';
import type { TypeEntity } from '../../binder/entities/types.ts';
import type { ModuleId } from '../../program/module-ids.ts';
import type { AnchoredSpan } from '../../syntax/tree/positions.ts';
import type { Type } from '../types/type/index.ts';

/** What a diagnostic is about; either part may be missing, and a diagnostic with neither has no hint. */
interface DiagnosticAbout {
  /** The types it involves: 5001's expected and found, 5002's argument types. */
  readonly involves?: readonly Type[] | undefined;
  /** The declaration it is about: the type 5025 holds, the trait 5101 finds unmet. */
  readonly subject?: DiagnosticSubject | undefined;
}

/** A declaration a diagnostic is about, with what its hint's placeholders stand for there. */
interface DiagnosticSubject {
  readonly declaration: TypeEntity['declaration'];
  /** Each of its type parameters' types here, and `Self`'s on a trait, by name. */
  readonly typeArguments: ReadonlyMap<string, Type>;
}

/** A diagnostic as the checker reports it: possibly with what it is about. */
export interface CheckerDiagnostic extends Diagnostic<AnchoredSpan, ModuleId> {
  readonly about?: DiagnosticAbout | undefined;
}
