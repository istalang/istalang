/**
 * The error type (index.ts `Type`): what a type is where a diagnostic explains it, apart from the
 * types a program spells. Each way its mistake is reported is a variant of its own, so a reader
 * dispatches on it rather than reconstructing who reports it.
 */

import type { AssociatedUse } from './alias-uses.ts';
import type { RecursiveUse, WrittenThrough } from './index.ts';

/**
 * A use that names no type: one of a type `match` (§4.6), when which case matches its subject runs
 * past its budget (proposal 21, Rule 2), its reduction reaches the use itself before any struct
 * type holds it, so it would be itself, or it is recursive and its values would hold themselves
 * through `field` (§5.2); or an associated type
 * whose body is no type `match`, when expanding it reaches an associated type being expanded
 * again (§5.2), which only a type `match` closes into a recursive type.
 */
export type UnreducedUse =
  | { readonly use: RecursiveUse; readonly cause: 'itself' | 'budget' }
  | { readonly use: RecursiveUse; readonly cause: 'holdsItself'; readonly field: string }
  | { readonly use: AssociatedUse; readonly cause: 'expandsItself' };

/**
 * A type a diagnostic explains, by default one reported where it arose. A use naming no type is
 * one, carrying that use and why, which the check of each instantiation reaching it reports
 * (constructs/declarations/noted-checks/reduction-requirements.ts). One `unsettled`, read only inside
 * settling for a placeholder it couldn't settle, nothing reports (inference/settling/settle.ts).
 */
export interface ErrorType extends WrittenThrough {
  readonly kind: 'error';
  readonly unreduced?: UnreducedUse | undefined;
  readonly unsettled?: true | undefined;
}
