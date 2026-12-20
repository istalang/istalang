/**
 * A function's one hidden parameter `__context` (§6.1, proposal 24): the struct of its context,
 * the fields its `using` clause writes and `__caller` where a named function's body reads it (§6.1),
 * which a call fills by name. The parser puts it in the tree as an ordinary pattern parameter, so
 * every phase binds, types and lowers it as one, keeping no rule of its own but where a rule asks
 * for written parameters. It stands in the function's own field (`context`), after the written
 * ones, so what reads a head as written, or asks for its last parameter, never meets it.
 *
 * - It binds the clause's `as` name to the whole, and else each field braces name, bare, the whole
 *   named `__context`, which no code may write: a call reads a field it provides through the
 *   whole. A shape's or a type parameter's fields are not known to the parser, so such a clause
 *   binds them only through `as`; it provides them to its calls all the same.
 * - Only a module's function, a static, a method or a trait's function holds `__caller`. A local
 *   function or a lambda naming it reads its named function's, captured. An extern's code is the
 *   host's, so it takes no context.
 * - Its body reads `__caller` where a name in it, a nested lambda's or local function's included,
 *   is `__caller`, but for a named argument's name, which reads nothing. No code may declare the
 *   name (binder), so every other such name is a read.
 * - Its type is the struct of its context, given by the checker rather than written: `__caller`'s
 *   type written here would resolve as the module names it, which a declaration may shadow.
 * - Its nodes are empty, at the end of the written parameters: an empty node holds no offset
 *   (syntax/tree/traversal.ts `nodesAt`), so nothing at a position finds it.
 */

import {
  callerParameter,
  contextParameter,
} from '../../../../foundation/language/well-known/index.ts';
import type { Parameter } from '../../../syntax/expressions/closures/parameters.ts';
import type { StructPattern } from '../../../syntax/patterns/structs.ts';
import type { SyntaxNode as Node } from '../../../syntax/tree/index.ts';
import type { Identifier } from '../../../syntax/tree/node.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import { nodesUnder } from '../../../syntax/tree/traversal.ts';
import type { UsingClause } from '../../../syntax/types/signatures.ts';
import type { Parser } from '../../parser.ts';

/** What decides whether a function takes a context, as the parser read its head. */
export interface ContextHead {
  readonly isExtern: boolean;
  /** Whether it is a function declared in a body, not a module's or a trait's. */
  readonly isLocal: boolean;
}

/**
 * Where a function's `__context` would stand, at the end of its written parameters, while the
 * parser is still in its header; undefined for an extern's, which takes none.
 */
export function contextPlace(parser: Parser, head: ContextHead): ContextPlace | undefined {
  if (head.isExtern) {
    return undefined;
  }
  const at = parser.cursor.previousEnd;
  return { span: parser.anchor({ start: at, end: at }), readsCaller: !head.isLocal };
}

/** Where a function's `__context` stands, and whether it may hold `__caller` (the banner). */
export interface ContextPlace {
  readonly span: AnchoredSpan;
  readonly readsCaller: boolean;
}

/**
 * The `__context` parameter of a function at `place` written with `using` and `body`, where it
 * takes one: binding the clause's whole by its `as` name, or else each field braces name, and
 * `__caller` where the body reads it.
 */
export function implicitContext(
  parser: Parser,
  place: ContextPlace | undefined,
  { using, body }: { readonly using: UsingClause | undefined; readonly body: Node | undefined },
): Parameter | undefined {
  if (place === undefined) {
    return undefined;
  }
  const caller = place.readsCaller && body !== undefined && readsCaller(parser, body);
  if (using === undefined && !caller) {
    return undefined;
  }
  const { span } = place;
  const bound = [...boundFieldsOf(using), ...(caller ? [callerParameter] : [])];
  // A node of its own, empty, as the parameter's every node is: the clause holds the one written.
  const name: Identifier = {
    kind: 'Identifier',
    span,
    text: using?.alias?.text ?? contextParameter,
  };
  return {
    kind: 'Parameter',
    span,
    words: undefined,
    isRest: false,
    isImplicit: true,
    name,
    pattern: bound.length === 0 ? undefined : fieldsPattern(span, bound),
    type: undefined,
    defaultValue: undefined,
  };
}

/** The fields `using` binds bare: those its braces name, where it binds no `as` name. */
function boundFieldsOf(using: UsingClause | undefined): readonly string[] {
  if (using === undefined || using.alias !== undefined || using.shape.kind !== 'Fields') {
    return [];
  }
  // Each name once: a repeated one is the braces' to report, as a struct type's is.
  const names = using.shape.entries.flatMap((entry) =>
    entry.kind === 'FieldEntry' && entry.field.kind === 'Identifier' ? [entry.field.text] : [],
  );
  return [...new Set(names)];
}

/** The short struct pattern `{a, b}` binding each of `names`, empty at `span`. */
function fieldsPattern(span: AnchoredSpan, names: readonly string[]): StructPattern {
  return {
    kind: 'StructPattern',
    span,
    type: undefined,
    isShort: true,
    fields: names.map((text) => {
      const field: Identifier = { kind: 'Identifier', span, text };
      return { kind: 'BindFieldPattern', span, field, alias: undefined };
    }),
    rest: undefined,
  };
}

/** Whether `body` names `__caller` other than as a named argument's name (the banner). */
function readsCaller(parser: Parser, body: Node): boolean {
  const nodes = nodesUnder({ bodies: parser.bodies.recorded }, body);
  const argumentNames = new Set(
    nodes.flatMap((node) => (node.kind === 'NamedArgument' ? [node.name] : [])),
  );
  return nodes.some(
    (node) =>
      node.kind === 'Identifier' && node.text === callerParameter && !argumentNames.has(node),
  );
}
