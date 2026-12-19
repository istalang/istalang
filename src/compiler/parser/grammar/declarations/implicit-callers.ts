/**
 * A named function whose body reads `__caller` takes it as a parameter (§6.1): `fn f(): __caller`
 * reads as `fn f(__caller: Caller? = none): __caller`, a call that knows its target passing its
 * caller's key (compiler/lowering). The parser puts that parameter in the tree, so every phase
 * binds, types, fills and lowers an ordinary defaulted parameter, keeping no rule of its own but
 * where a rule asks for written parameters. It stands in the declaration's own field (`caller`),
 * after the written ones, so what reads a head as written, or asks for its last parameter (a rest,
 * a trailing lambda), never meets it.
 *
 * - Only a module's function, a static, a method or a trait's function with a body takes one. A
 *   local function is a lambda bound to a name (§6.4), whose values only a value call reaches,
 *   which passes nothing; naming `__caller` in it reads its named function's, captured. An extern's
 *   code is the host's.
 * - Its body reads it where a name in it, a nested lambda's or local function's included, is
 *   `__caller`, but for a named argument's name: `f(__caller: key)` gives one without reading this
 *   function's. No code may declare the name (binder), so every other such name is a read.
 *   Defaults see only the parameters before theirs (§6.1), which this one never is.
 * - Its type is the prelude's `Caller?`, given by the checker rather than written: a type written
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

/** What decides whether a function takes `__caller`, as the parser read its head. */
export interface CallerHead {
  readonly isExtern: boolean;
  /** Whether it is a function declared in a body, not a module's or a trait's. */
  readonly isLocal: boolean;
}

/**
 * Where a function's `__caller` would stand, at the end of its written parameters, while the
 * parser is still in its header; undefined for a head that takes none.
 */
export function callerPlace(parser: Parser, head: CallerHead): AnchoredSpan | undefined {
  if (head.isExtern || head.isLocal) {
    return undefined;
  }
  const at = parser.cursor.previousEnd;
  return parser.anchor({ start: at, end: at });
}

/** The `__caller` parameter of a function whose `body` reads it, empty at `place`. */
export function implicitCaller(
  parser: Parser,
  place: AnchoredSpan | undefined,
  body: Block | undefined,
): Parameter | undefined {
  if (place === undefined || body === undefined || !readsCaller(parser, body)) {
    return undefined;
  }
  const name: Identifier = { kind: 'Identifier', span: place, text: callerParameter };
  return {
    kind: 'Parameter',
    span: place,
    words: undefined,
    isRest: false,
    isImplicit: true,
    name,
    pattern: undefined,
    type: undefined,
    defaultValue: { kind: 'NoneLiteral', span: place },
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
