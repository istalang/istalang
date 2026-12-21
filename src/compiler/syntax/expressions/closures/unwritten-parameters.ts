/**
 * The parameters no text declares, which binding makes (binder/entities/implicit-parameters.ts): a
 * block's `it` (§6.5), and the `__context` every function and lambda holds its context in (§6.1).
 * They are nodes so every phase reads them as it reads a written parameter, their names and the
 * pattern a `__context` binds its fields bare by, with nothing of one written.
 */

import type { FunctionDeclaration } from '../../declarations/functions.ts';
import type { StructPattern } from '../../patterns/structs.ts';
import type { Identifier, NodeOf } from '../../tree/node.ts';
import type { Lambda } from './lambdas.ts';

/** A function or a lambda, which holds its context in a `__context`. */
export type ContextTaker = FunctionDeclaration | Lambda;

/** A parameter of `function` no text declares (the banner). */
export interface UnwrittenParameter extends NodeOf<'UnwrittenParameter'> {
  readonly function: ContextTaker;
  readonly name: Identifier | undefined;
  /** The fields a `__context` binds bare; never a block's `it`'s. */
  readonly pattern: StructPattern | undefined;
  readonly type: undefined;
  readonly defaultValue: undefined;
  readonly isRest: false;
}
