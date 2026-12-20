/**
 * Lambda nodes (§6.4, §6.5): a function value written where an expression stands, declared with
 * `fn`, or a trailing lambda's block after a call's head (`Call.trailing`).
 *
 * - A block declares no parameters: its one is `it` where the function type expected of it takes
 *   exactly one, which the binder and the checker give it, so its parameters are fixed empty here.
 * - A block is async where its own body awaits, set when it is built (`blockLambda`), so every
 *   reader of its qualifiers reads it as any lambda's; the printers go by its form instead.
 * - The short form, `retry save(x)`, is `retry { save(x) }` written without braces: a block of the
 *   one call, whose form the printers and one diagnostic's wording keep.
 */

import type { Block } from '../../statements/index.ts';
import { type FunctionQualifiers, unqualified } from '../../tokens/words/qualifiers.ts';
import type { SyntaxNode } from '../../tree/index.ts';
import type { Identifier, Invalid, NodeOf } from '../../tree/node.ts';
import type { AnchoredSpan } from '../../tree/positions.ts';
import { bodyChildrenOf } from '../../tree/traversal.ts';
import type { SignatureTail } from '../../types/signatures.ts';
import type { Expression } from '../index.ts';
import type { Parameter } from './parameters.ts';

/** `fn(x): x * 2`, `async fn(msg): …`, and `fn f(n): …`, whose name is visible only inside. */
export interface DeclaredLambda extends NodeOf<'Lambda'>, SignatureTail {
  readonly form: 'declared';
  readonly qualifiers: FunctionQualifiers;
  readonly name: Identifier | undefined;
  readonly parameters: readonly (Parameter | Invalid)[];
  /** Its `__context`, where its `using` clause writes one (§6.3; FunctionDeclaration's twin). */
  readonly context: Parameter | undefined;
  readonly body: Expression;
}

/** How a block is written: in braces, `g { … }`, or as the call after `g`, `g f(x)` (§6.5). */
type BlockForm = 'braces' | 'short';

/** A trailing lambda's block (§6.5), its body run when the function it is given calls it. */
export interface BlockLambda extends NodeOf<'Lambda'> {
  readonly form: BlockForm;
  readonly qualifiers: FunctionQualifiers;
  readonly name: undefined;
  readonly parameters: readonly [];
  readonly context: undefined;
  readonly using: undefined;
  readonly returnType: undefined;
  readonly body: Block;
}

export type Lambda = DeclaredLambda | BlockLambda;

/** Whether `node` is a trailing lambda's block rather than a lambda declared with `fn`. */
export function isBlockLambda(node: Lambda): node is BlockLambda {
  return node.form !== 'declared';
}

/** A block lambda of `form` running `body`, async where `body` itself awaits (§6.5). */
export function blockLambda(span: AnchoredSpan, form: BlockForm, body: Block): BlockLambda {
  const qualifiers = awaitsInside(body) ? { ...unqualified, async: 'async' as const } : unqualified;
  return {
    kind: 'Lambda',
    span,
    form,
    qualifiers,
    name: undefined,
    parameters: [],
    context: undefined,
    using: undefined,
    returnType: undefined,
    body,
  };
}

/** Whether `node` awaits where it runs, not counting the functions nested in it. */
function awaitsInside(node: SyntaxNode): boolean {
  if (node.kind === 'Await' || (node.kind === 'Select' && node.awaits)) {
    return true;
  }
  return bodyChildrenOf(node).some(awaitsInside);
}
