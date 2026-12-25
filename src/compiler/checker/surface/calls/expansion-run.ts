/**
 * What whatever instantiates code asks of the expansion rule (§8.1) before it makes an instance,
 * since following an endless instantiation never ends: a run it adds functions to as it meets them,
 * judged as a module's check judges them (constructs/declarations/expansion/functions.ts). A build
 * asks it of what it uses, a constant's call of what it lowers.
 */

import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { CheckerDiagnostic } from '../../contexts/diagnostic-about.ts';

/** The functions something instantiating code has run so far, judged as they are added (§8.1). */
export interface ExpansionRun {
  /** Every function added, and all they run. */
  readonly functions: ReadonlySet<FunctionDeclaration>;
  /**
   * Adds `functions` and every function they run, at any depth, the witnesses their calls choose
   * among them; the calls that never stop instantiating a module's check would report among the
   * functions run of each module that gained one, by the function each stands in.
   */
  readonly add: (
    functions: Iterable<FunctionDeclaration>,
  ) => ReadonlyMap<FunctionDeclaration, readonly CheckerDiagnostic[]>;
  /** Whether what was added so far holds a call that never stops instantiating. */
  readonly isEndless: () => boolean;
}
