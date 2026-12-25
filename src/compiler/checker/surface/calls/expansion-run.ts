/**
 * What whatever instantiates code asks of the expansion rule (§8.1) before it makes an instance,
 * since following an endless instantiation never ends: a run it adds functions to as it meets them,
 * judged as a module's check judges them (constructs/declarations/expansion/functions.ts). A build
 * asks it of what it uses, a constant's call of what it lowers.
 */

import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { ContextConstantDeclaration } from '../../../syntax/declarations/index.ts';
import type { VariableDeclaration } from '../../../syntax/statements/index.ts';
import type { CheckerDiagnostic } from '../../contexts/diagnostic-about.ts';

/** A top-level constant, a `const` or a context's, whose initializer is code a program runs. */
export type TopConstant = VariableDeclaration | ContextConstantDeclaration;

/**
 * A declaration whose code makes instances: a function, or a top-level constant, whose initializer
 * calls and converts as a body does, though nothing calls it.
 */
export type RunCode = FunctionDeclaration | TopConstant;

/** The code something instantiating code has run so far, judged as it is added (§8.1). */
export interface ExpansionRun {
  /** Every function added, and all they run. */
  readonly functions: ReadonlySet<FunctionDeclaration>;
  /**
   * Adds `code` and every function it runs, at any depth, the witnesses its calls choose and its
   * values carry into an `any` among them; the calls that never stop instantiating a module's check
   * would report among the code run of each module that gained some, by the declaration each
   * stands in.
   */
  readonly add: (code: Iterable<RunCode>) => ReadonlyMap<RunCode, readonly CheckerDiagnostic[]>;
  /** Whether what was added so far holds a call that never stops instantiating. */
  readonly isEndless: () => boolean;
}
