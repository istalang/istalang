/**
 * Expression nodes (spec §2–§11): the Expression and ExpressionPart unions every phase dispatches
 * on, with the readings that cross constructs. Each construct's nodes and readings live in its own
 * folder, mirroring checker/constructs/expressions/.
 *
 * The parser decides only what the syntax decides; meaning is left to the checker. So `[...m]`
 * is an ArrayLiteral even when `m` is a map, `P{x}` names a field `x` whatever `P` declares, and
 * `T(x)` is an ordinary Call that the checker resolves as a conversion.
 *
 * Some nodes appear only inside other nodes (Spread, MapEntry, the struct literal's items,
 * Parameter). They are listed in ExpressionPart rather than Expression, so a field typed
 * Expression can't hold them.
 *
 * `if`, `match` and `select` are expressions (§10.1), and so is a `{…}` block. Their bodies are
 * Blocks (statements/index.ts), whatever form was written: indented, on the same line, or in
 * braces.
 *
 * Parentheses are kept as Parenthesized nodes: the `??` mixing rule depends on them, and the
 * formatter must not lose them. `&x` is a Reference expression wherever it is written; the parser
 * reports it everywhere except as a whole call argument (§7.3), so the tree still shows what
 * was written.
 */

import type { Block } from '../statements/index.ts';
import type { Identifier, Invalid, Missing, NodeOf } from '../tree/node.ts';
import type { TypeNode } from '../types/index.ts';
import type { Dereference, Index, MemberAccess, Unwrap } from './access/index.ts';
import type { Call, NamedArgument, Reference, TypeApplication } from './calls/index.ts';
import type { Lambda } from './closures/lambdas.ts';
import type { Parameter } from './closures/parameters.ts';
import type {
  ArrayLiteral,
  Comprehension,
  FieldComprehension,
  FieldHeader,
  MapEntry,
  MapLiteral,
  Spread,
} from './collections.ts';
import type { Await, ConditionalBranch, ElseClause, If, Propagate } from './control/index.ts';
import type { Is, IsNot, Match, MatchCase } from './control/match.ts';
import type { Select, SelectCase } from './control/select.ts';
import type { IndentedItem, IndentedValue, QuotedEntry } from './indented-values/index.ts';
import type { Literal, RegexLiteral } from './literals/literals.ts';
import type { TemplateLiteral, TemplateText } from './literals/templates.ts';
import type { Tuple, TupleElement } from './literals/tuples.ts';
import type { Binary, ChainedComparison, Range, Unary } from './operators/nodes.ts';
import type {
  FieldInitializer,
  NewStructLiteral,
  PositionalInitializer,
  StructComprehension,
  StructLiteral,
} from './structs/index.ts';

interface Parenthesized extends NodeOf<'Parenthesized'> {
  readonly expression: Expression;
}

/**
 * `x as T`: `x` read as the wider type `T` it fits (§10.2), so what is known of `x` doesn't narrow
 * the value; it never narrows `x` to a type `x` doesn't already fit.
 */
export interface Upcast extends NodeOf<'Upcast'> {
  readonly expression: Expression;
  readonly type: TypeNode;
}

/** `{ a; b }` in an expression: its value is the block's (§10.1). */
export interface BlockExpression extends NodeOf<'BlockExpression'> {
  readonly block: Block;
}

export type Expression =
  | Identifier
  | Literal
  | RegexLiteral
  | ArrayLiteral
  | MapLiteral
  | Comprehension
  | FieldComprehension
  | Tuple
  | Parenthesized
  | StructLiteral
  | NewStructLiteral
  | IndentedValue
  | Lambda
  | Call
  | TypeApplication
  | Reference
  | MemberAccess
  | TupleElement
  | Index
  | Propagate
  | Unwrap
  | Dereference
  | Unary
  | Await
  | Binary
  | ChainedComparison
  | Is
  | IsNot
  | Upcast
  | Range
  | TemplateLiteral
  | BlockExpression
  | If
  | Match
  | Select
  | Missing
  | Invalid;

/** Nodes that occur only as parts of an expression. */
export type ExpressionPart =
  | Spread
  | NamedArgument
  | TemplateText
  | MapEntry
  | FieldInitializer
  | PositionalInitializer
  | Parameter
  | ConditionalBranch
  | MatchCase
  | SelectCase
  | ElseClause
  | FieldHeader
  | StructComprehension
  | QuotedEntry
  | IndentedItem;

/** `node` without the parentheses written around it, which change nothing about it. */
export function unparenthesized(node: Expression): Expression {
  return node.kind === 'Parenthesized' ? unparenthesized(node.expression) : node;
}
/**
 * Whether `node` is a literal of items naming no type: a tuple, an array or map literal, a
 * `struct{…}` or an indented value naming no type, maybe parenthesized. Its type is its items',
 * so it converts as they do (§3.3); a literal naming its type is that type.
 */
export function isItemsLiteral(node: Expression): boolean {
  switch (node.kind) {
    case 'Tuple':
    case 'ArrayLiteral':
    case 'MapLiteral':
      return true;
    case 'StructLiteral':
    case 'IndentedValue':
      return node.type === undefined;
    case 'Parenthesized':
      return isItemsLiteral(node.expression);
    default:
      return false;
  }
}
