/**
 * A function a host names to start (§17.3, `ista build --start 'wrap<Int>'`), and the instance the
 * checker closes it to (checker/rules/boundary/start-instances.ts): what lowering asks the checker,
 * and what it gives back.
 */

import type { ModuleId } from '../../../program/module-ids.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { Identifier } from '../../../syntax/tree/node.ts';
import type { TypeNode } from '../../../syntax/types/index.ts';
import type { CheckerDiagnostic } from '../../contexts/diagnostic-about.ts';
import type { FunctionInstance } from './witness-closing/index.ts';

/**
 * A function a host names, with the type arguments it writes: as the entry module's source would,
 * for the parameters its head writes (`name`); or as its key spells them, every one, a mark's
 * implicit one included, each named type qualified by its module (`key`).
 */
export type StartName =
  | (StartNamed & { readonly form: 'name' })
  | (StartNamed & {
      readonly form: 'key';
      /** The first name of each path, read as declared by the module qualifying it. */
      readonly qualified: ReadonlyMap<Identifier, QualifiedName>;
    });

/** What both forms of a start name give. */
interface StartNamed {
  /** The module whose top level reads an unqualified name: the program's entry module. */
  readonly module: ModuleId;
  readonly declaration: FunctionDeclaration;
  /** Parsed apart from every module; none when it writes no `<…>`. */
  readonly typeArguments: readonly TypeNode[];
}

/** A type's name as a module qualifies it: `Approval` of `/pkg/views`, spelled so. */
export interface QualifiedName {
  readonly module: ModuleId;
  readonly name: string;
  readonly text: string;
}

/** The instance a host starts by a name, or the checker's reasons it starts none. */
export type StartInstance =
  | { readonly kind: 'instance'; readonly instance: FunctionInstance }
  | { readonly kind: 'refused'; readonly diagnostics: readonly CheckerDiagnostic[] };
