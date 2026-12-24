/**
 * What a build asks of a program checked by what it uses
 * (constructs/declarations/used-code/index.ts).
 */

import type { Diagnostic } from '../../../foundation/diagnostics/diagnostic.ts';
import type { Span } from '../../../foundation/text/span.ts';
import type { ModuleId } from '../../program/module-ids.ts';
import type { Declaration } from '../../syntax/declarations/index.ts';
import type { KeyedDeclaration } from './durable-keys.ts';

/** The code a build has used so far, each item of it checked as it was first used. */
export interface UsedCode {
  /**
   * Uses the item each of `declarations` is or stands in, and every type and constant it names:
   * given together, what they run is followed once.
   */
  readonly use: (...declarations: readonly (KeyedDeclaration | Declaration)[]) => void;
  /**
   * Uses each of `declarations`, items of their modules, and all a build of them could: what a
   * check uses, which lowers nothing.
   */
  readonly useReachable: (...declarations: readonly Declaration[]) => void;
  /**
   * Whether lowering the code of `declaration` could meet a mistake: one in its own item, or in any
   * type used, whose layout or instances might never end.
   */
  readonly isMistaken: (declaration: KeyedDeclaration) => boolean;
  /** Whether an error stands in any item used so far. */
  readonly holdsMistake: () => boolean;
  /** Whether `span` of `module`, in text positions, stands in no item, or in one used. */
  readonly covers: (module: ModuleId, span: Span) => boolean;
  /** The checker's diagnostics in the items used, by module, once everything used is. */
  readonly diagnostics: () => ReadonlyMap<ModuleId, readonly Diagnostic<Span, ModuleId>[]>;
  /**
   * The checker's diagnostics checking the used items reached outside them, by module: why lowering
   * failed, should it with no mistake in what is used.
   */
  readonly diagnosticsBeside: () => ReadonlyMap<ModuleId, readonly Diagnostic<Span, ModuleId>[]>;
}
