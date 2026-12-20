/**
 * A named function whose body reads `__caller` takes it from its context (§6.1, proposal 24): its
 * one hidden parameter `__context`, a struct of its context's fields, holds `__caller`, which a
 * direct or constrained call fills with its caller's key and any other call with `none`. The parser
 * puts that parameter in the tree as the struct pattern `{__caller}`, so every phase binds, types
 * and lowers an ordinary pattern parameter, keeping no rule of its own but where a rule asks for
 * written parameters. It stands in the declaration's own field (`context`), after the written ones,
 * so what reads a head as written, or asks for its last parameter (a rest, a trailing lambda),
 * never meets it.
 *
 * - Only a module's function, a static, a method or a trait's function with a body takes one. A
 *   local function is a lambda bound to a name (§6.4), whose values only a value call reaches;
 *   naming `__caller` in it reads its named function's, captured. An extern's code is the host's.
 * - Its body reads it where a name in it, a nested lambda's or local function's included, is
 *   `__caller`, but for a named argument's name, which reads nothing. No code may declare the name
 *   (binder), so every other such name is a read.
 * - Its type is the struct of its context, given by the checker rather than written: a type written
 *   here would resolve as the module names it, which a declaration of its own may shadow.
 * - Its nodes are empty, at the end of the written parameters: an empty node holds no offset
 *   (syntax/tree/traversal.ts `nodesAt`), so nothing at a position finds it.
 */

import { callerParameter } from '../../../../foundation/language/well-known/index.ts';
import type { Parameter } from '../../../syntax/expressions/closures/parameters.ts';
import type { Block } from '../../../syntax/statements/index.ts';
import type { Identifier } from '../../../syntax/tree/node.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import { nodesUnder } from '../../../syntax/tree/traversal.ts';
import type { Parser } from '../../parser.ts';

/** What decides whether a function takes a context, as the parser read its head. */
export interface ContextHead {
  readonly isExtern: boolean;
  /** Whether it is a function declared in a body, not a module's or a trait's. */
  readonly isLocal: boolean;
}

/**
 * Where a function's `__context` would stand, at the end of its written parameters, while the
 * parser is still in its header; undefined for a head that takes none.
 */
export function contextPlace(parser: Parser, head: ContextHead): AnchoredSpan | undefined {
  if (head.isExtern || head.isLocal) {
    return undefined;
  }
  const at = parser.cursor.previousEnd;
  return parser.anchor({ start: at, end: at });
}

/** The `__context` parameter of a function whose `body` reads `__caller`, empty at `place`. */
export function implicitContext(
  parser: Parser,
  place: AnchoredSpan | undefined,
  body: Block | undefined,
): Parameter | undefined {
  if (place === undefined || body === undefined || !readsCaller(parser, body)) {
    return undefined;
  }
  const field: Identifier = { kind: 'Identifier', span: place, text: callerParameter };
  return {
    kind: 'Parameter',
    span: place,
    words: undefined,
    isRest: false,
    isImplicit: true,
    name: undefined,
    pattern: {
      kind: 'StructPattern',
      span: place,
      type: undefined,
      isShort: true,
      fields: [{ kind: 'BindFieldPattern', span: place, field, alias: undefined }],
      rest: undefined,
    },
    type: undefined,
    defaultValue: undefined,
  };
}

/** Whether `body` names `__caller` other than as a named argument's name (the banner). */
function readsCaller(parser: Parser, body: Block): boolean {
  const nodes = nodesUnder({ bodies: parser.bodies.recorded }, body);
  const argumentNames = new Set(
    nodes.flatMap((node) => (node.kind === 'NamedArgument' ? [node.name] : [])),
  );
  return nodes.some(
    (node) =>
      node.kind === 'Identifier' && node.text === callerParameter && !argumentNames.has(node),
  );
}
