/**
 * Which nodes stand in brackets, where the printer may break a line inside an item (spec §2.1):
 * inside `()`, `[]` and a struct literal's or pattern's `{}`. A break it makes after an operator or
 * an opening bracket continues the item, since only one before a token that starts an item
 * separates two. A block nested there makes line breaks count again (parser/cursor/), a field list
 * is printed an entry per line, never broken inside one, and a template's `${…}` keeps a
 * single-line template on its line.
 *
 * Derived once per tree, from the tree alone, so a printer asks instead of being told by its
 * caller. Which delimiters enclose which children is listed once (`standingIn`), which bodies.ts
 * also reads: an `else` can't continue a body standing inside any of them.
 */

import type { Call } from '../../compiler/syntax/expressions/calls/index.ts';
import type { Lambda } from '../../compiler/syntax/expressions/closures/lambdas.ts';
import type { SyntaxNode, SyntaxTree } from '../../compiler/syntax/tree/index.ts';
import { childrenOf } from '../../compiler/syntax/tree/traversal.ts';
import { handlerOrElse, type SomeHandlers } from '../../foundation/structures/kind-table.ts';
import { clarifies } from '../expressions/clarifying-parentheses.ts';

/**
 * Where a child stands in its parent, the one list of which delimiters enclose which children:
 * - `outside` its parent's delimiters, standing as its parent does: a call's callee, an index's
 *   target, a struct literal's or pattern's type, a function's result and body, any child of a
 *   node with no delimiters;
 * - in `brackets`, `()`, `[]` or a struct literal's or pattern's `{}`, an import's parenthesized
 *   names and the clarifying parentheses the formatter adds among them, where a line break may
 *   stand inside an item;
 * - in `braces` that hold lines again: a braced block's `{}`, a field list's, a template's `${…}`;
 * - on a block's `lines`, with no delimiters around them, where line breaks count again: a
 *   `match`'s or `select`'s cases among them, an indented block in brackets too (§2.1).
 */
type Standing = 'outside' | 'brackets' | 'braces' | 'lines';

/** Where `child` of `parent` stands (`Standing`). */
export function standingIn(parent: SyntaxNode, child: SyntaxNode): Standing {
  return clarifies(parent, child) ? 'brackets' : syntaxStanding(parent, child);
}

/** Where `child` of `parent` stands among the delimiters its syntax writes. */
function syntaxStanding(parent: SyntaxNode, child: SyntaxNode): Standing {
  return handlerOrElse(standings, parent, standsOutside)(undefined, parent, child);
}

/** Where a child stands in a node of each kind that writes delimiters around some children. */
// biome-ignore-start lint/style/useNamingConvention: the keys are the tree's node kinds.
const standings: SomeHandlers<undefined, SyntaxNode, [child: SyntaxNode], Standing> = {
  Block: () => 'lines',
  Select: () => 'lines',
  Match: (_, parent, child) => besideHead(parent.subject, child, 'lines'),
  IndentedValue: (_, parent, child) => besideHead(parent.type, child, 'lines'),
  BlockExpression: () => 'braces',
  Fields: () => 'braces',
  TemplateLiteral: () => 'braces',
  ArrayLiteral: () => 'brackets',
  MapLiteral: () => 'brackets',
  Comprehension: () => 'brackets',
  FieldComprehension: () => 'brackets',
  Tuple: () => 'brackets',
  Parenthesized: () => 'brackets',
  TuplePattern: () => 'brackets',
  ParenthesizedPattern: () => 'brackets',
  ArrayPattern: () => 'brackets',
  TupleType: () => 'brackets',
  ParenthesizedType: () => 'brackets',
  StructLiteral: (_, parent, child) => besideHead(parent.type, child, 'brackets'),
  NewStructLiteral: (_, parent, child) => besideHead(parent.type, child, 'brackets'),
  StructPattern: (_, parent, child) => besideHead(parent.type, child, 'brackets'),
  VariantCallPattern: (_, parent, child) => besideHead(parent.callee, child, 'brackets'),
  Call: (_, parent, child) => callStanding(parent, child),
  Lambda: (_, parent, child) => lambdaStanding(parent, child),
  Index: (_, parent, child) => listedIn([parent.index], child),
  IndexedType: (_, parent, child) => listedIn([parent.key], child),
  StructComprehension: (_, parent, child) => listedIn([parent.key], child),
  MappedField: (_, parent, child) => listedIn([parent.parameter], child),
  ExportDeclaration: (_, parent, child) =>
    listedIn(parent.isParenthesized ? parent.items : [], child),
  ImportDeclaration: (_, parent, child) =>
    listedIn(parent.isParenthesized ? parent.items : [], child),
  FunctionDeclaration: (_, parent, child) => listedIn(parent.parameters, child),
  FunctionType: (_, parent, child) => listedIn(parent.parameters, child),
  Variant: (_, parent, child) => listedIn(parent.fields, child),
};
// biome-ignore-end lint/style/useNamingConvention: the keys are the tree's node kinds.

/** A child of a node with no delimiters of its own stands as its parent does. */
const standsOutside = (): Standing => 'outside';

/** Outside its parent's delimiters for `head`, written before them; as `rest` for any other child. */
function besideHead(head: SyntaxNode | undefined, child: SyntaxNode, rest: Standing): Standing {
  return child === head ? 'outside' : rest;
}

/** Where `child` of the call `parent` stands: its head and trailing lambda outside its brackets. */
function callStanding(parent: Call, child: SyntaxNode): Standing {
  return child === parent.callee || child === parent.trailing ? 'outside' : 'brackets';
}

/**
 * Where `child` of the lambda `parent` stands: a block's braces hold lines again, the short form's
 * call stands on its head's line (§6.5), and a declared one lists its parameters.
 */
function lambdaStanding(parent: Lambda, child: SyntaxNode): Standing {
  if (parent.form === 'declared' || child !== parent.body) {
    return listedIn(parent.parameters, child);
  }
  return parent.form === 'braces' ? 'braces' : 'outside';
}

/** In the brackets around `list` for a child it lists; outside them for any other child. */
function listedIn(list: readonly SyntaxNode[], child: SyntaxNode): Standing {
  return list.includes(child) ? 'brackets' : 'outside';
}

/** Whether a child standing so stands in brackets, given whether its parent does. */
const inBracketsAs: Readonly<Record<Standing, (parentInBrackets: boolean) => boolean>> = {
  outside: (parentInBrackets) => parentInBrackets,
  brackets: () => true,
  braces: () => false,
  lines: () => false,
};

/** Every node of `tree` that stands in brackets. */
export function nodesInBrackets(tree: SyntaxTree): ReadonlySet<SyntaxNode> {
  const found = new Set<SyntaxNode>();
  const visit = (node: SyntaxNode, inBrackets: boolean): void => {
    if (inBrackets) {
      found.add(node);
    }
    for (const child of childrenOf(tree, node)) {
      visit(child, inBracketsAs[standingIn(node, child)](inBrackets));
    }
  };
  visit(tree.root, false);
  return found;
}
