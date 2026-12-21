/**
 * Whether a named function's body reads `__caller` (§6.1), a field of the context it takes. Binding
 * holds that context (binder/entities/implicit-parameters.ts `contextEntity`); the parser only
 * decides, as it reads the body, whether `__caller` is among its fields.
 *
 * - Only a module's function, a static, a method or a trait's function holds `__caller`. A local
 *   function or a lambda naming it reads its named function's, captured. An extern's code is the
 *   host's, so it takes no context.
 * - Its body reads `__caller` where a name in it, a nested lambda's or local function's included,
 *   is `__caller`, but for a named argument's name, which reads nothing. No code may declare the
 *   name (binder), so every other such name is a read.
 *
 * A bounded interim: once a function's context is inferred from its body, `__caller` is one
 * inferred field, and this text scan goes.
 */

import { callerParameter } from '../../../../foundation/language/well-known/index.ts';
import type { SyntaxNode as Node } from '../../../syntax/tree/index.ts';
import { nodesUnder } from '../../../syntax/tree/traversal.ts';
import type { Parser } from '../../parser.ts';

/** What decides whether a function may hold `__caller`, as the parser read its head. */
export interface CallerHead {
  readonly isExtern: boolean;
  /** Whether it is a function declared in a body, not a module's or a trait's. */
  readonly isLocal: boolean;
}

/** Whether the function `head` heads, running `body`, reads `__caller` (the banner). */
export function readsCaller(parser: Parser, head: CallerHead, body: Node | undefined): boolean {
  if (head.isExtern || head.isLocal || body === undefined) {
    return false;
  }
  const nodes = nodesUnder({ bodies: parser.bodies.recorded }, body);
  const argumentNames = new Set(
    nodes.flatMap((node) => (node.kind === 'NamedArgument' ? [node.name] : [])),
  );
  return nodes.some(
    (node) =>
      node.kind === 'Identifier' && node.text === callerParameter && !argumentNames.has(node),
  );
}
