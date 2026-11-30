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
 * - on a block's `lines`, with no delimiters around them, where line breaks count again.
 */
type Standing = 'outside' | 'brackets' | 'braces' | 'lines';

/** Where `child` of `parent` stands (`Standing`). */
export function standingIn(parent: SyntaxNode, child: SyntaxNode): Standing {
  return clarifies(parent, child) ? 'brackets' : syntaxStanding(parent, child);
}

/** Where `child` of `parent` stands among the delimiters its syntax writes. */
function syntaxStanding(parent: SyntaxNode, child: SyntaxNode): Standing {
  switch (parent.kind) {
    case 'Block':
      return 'lines';
    case 'BlockExpression':
    case 'StructType':
    case 'StructConstraint':
    case 'TemplateLiteral':
      return 'braces';
    case 'ArrayLiteral':
    case 'MapLiteral':
    case 'Comprehension':
    case 'FieldComprehension':
    case 'Tuple':
    case 'Parenthesized':
    case 'TuplePattern':
    case 'ParenthesizedPattern':
    case 'ArrayPattern':
    case 'TupleType':
    case 'ParenthesizedType':
      return 'brackets';
    case 'StructLiteral':
    case 'NewStructLiteral':
    case 'StructPattern':
      return child === parent.type ? 'outside' : 'brackets';
    case 'IndentedValue':
      return child === parent.type ? 'outside' : 'lines';
    case 'Call':
      return callStanding(parent, child);
    case 'Lambda':
      return lambdaStanding(parent, child);
    case 'VariantCallPattern':
      return child === parent.callee ? 'outside' : 'brackets';
    case 'Index':
      return child === parent.index ? 'brackets' : 'outside';
    case 'IndexedType':
    case 'StructComprehension':
      return child === parent.key ? 'brackets' : 'outside';
    case 'MappedField':
      return child === parent.parameter ? 'brackets' : 'outside';
    case 'ExportDeclaration':
    case 'ImportDeclaration':
      return listedIn(parent.isParenthesized ? parent.items : [], child);
    case 'FunctionDeclaration':
    case 'FunctionType':
      return listedIn(parent.parameters, child);
    case 'Variant':
      return listedIn(parent.fields, child);
    default:
      return 'outside';
  }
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
