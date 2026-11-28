/**
 * Checks an app makes of a module's constant, as plain data, beside the language's own: the seam
 * through which tooling validates a value the type system can't state (proposal 18: a manifest's
 * `version` must be semver). An app passes them in with the program's loaders; the coordinator
 * (compile.ts) reads the constant and reports a check's diagnostics with the module's own, so every
 * app that diagnoses a module (`ista check`, a build, the language server) reports them alike.
 */

import type { Diagnostic } from '../../foundation/diagnostics/diagnostic.ts';
import type { ConstantData, DataPath } from '../../foundation/language/values/constant-data.ts';
import type { Span } from '../../foundation/text/span.ts';
import type { ModuleId } from './module-ids.ts';

/** What checking found of the constant: its value, or why there is none. */
type ConstantValueReading =
  /** The module declares no top-level constant of that name. */
  | { readonly kind: 'undeclared' }
  /** Checking computed no value, and its diagnostics say why. */
  | { readonly kind: 'uncomputed' }
  | {
      readonly kind: 'computed';
      readonly data: ConstantData;
      /** Where the code writing the part at `path` is: the nearest written part's. */
      readonly spanOf: (path: DataPath) => Span;
    };

/** A module's constant as a check reads it. */
export interface ConstantReading {
  readonly value: ConstantValueReading;
  /** Each import or re-export of the module that resolves, by the module it names. */
  readonly imports: readonly { readonly target: ModuleId; readonly span: Span }[];
  /** Where the module starts, for a problem with the module as a whole. */
  readonly start: Span;
}

/** A check of the constant `constant` of `module`. */
export interface ConstantCheck {
  readonly module: ModuleId;
  readonly constant: string;
  readonly check: (reading: ConstantReading) => readonly Diagnostic[];
}
