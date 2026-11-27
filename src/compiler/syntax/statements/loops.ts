/**
 * Loop nodes: `for`, field loops, `while` and `loop`.
 */

import type { FieldLoopHeader } from '../expressions/collections/index.ts';
import type { Expression } from '../expressions/index.ts';
import type { Annotatable } from '../items.ts';
import type { Pattern } from '../patterns/index.ts';
import type { Identifier, NodeOf } from '../tree/node.ts';
import type { Block } from './index.ts';

/**
 * `for x in xs: …`, or `outer: for …` labelled; its targets are a declaration's
 * (VariableDeclaration).
 */
export interface For extends NodeOf<'For'>, Annotatable {
  readonly label: Identifier | undefined;
  readonly targets: readonly Pattern[];
  readonly iterable: Expression;
  readonly body: Block;
}

/**
 * `for key, value in ...x: …`, or `outer: for …` labelled: its body once per field of `x`, in name
 * order (§10.1), as the body written out once per field.
 */
export interface FieldLoop extends NodeOf<'FieldLoop'>, Annotatable {
  readonly label: Identifier | undefined;
  readonly header: FieldLoopHeader;
  readonly body: Block;
}

/** `while c: …`, or `outer: while …` labelled. */
export interface While extends NodeOf<'While'>, Annotatable {
  readonly label: Identifier | undefined;
  readonly condition: Expression;
  readonly body: Block;
}

/** A loop (§11.1), which `break` and `continue` leave. */
export type Loop = For | FieldLoop | While;
