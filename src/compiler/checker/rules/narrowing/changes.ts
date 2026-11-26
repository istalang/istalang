/**
 * Where a `let` may change (proposal 19, Rule 2), read off the source before checking: what the
 * loop and lambda rules of narrowing need of code checking hasn't reached yet.
 *
 * - A change is an assignment to the whole `let` (`=`, compound, a destructuring target) or passing
 *   it by `&`. A part written (`b.v = 2`) acts on the value as narrowed and keeps its type, so it is
 *   none.
 * - In a nested function, a method or call on the `let` may take it by `&self` at its declared type,
 *   which no read there narrows, so it counts as a change too. In the function declaring the `let`,
 *   checking resolves such a call on the narrowed type, which it then keeps.
 * - A `let` a nested function changes never narrows (paths.ts), so a change there needs no more
 *   than its being nested.
 */

import type { FunctionDeclaration } from '../../../syntax/declarations/index.ts';
import type { Expression } from '../../../syntax/expressions/index.ts';
import { unparenthesized } from '../../../syntax/expressions/readings.ts';
import type { Block, Loop } from '../../../syntax/statements/index.ts';
import { destructures, targetParts } from '../../../syntax/statements/targets.ts';
import { fieldChildrenOf, nestsFunction, type SyntaxNode } from '../../../syntax/tree/index.ts';
import type { Identifier } from '../../../syntax/tree/node.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';

/** A place in the source a `let` may change at. */
export interface ChangeSite {
  /** Where it is written: in the one body segment it shares with the `let` (positions.ts). */
  readonly at: AnchoredSpan;
  /** The loops around it, within the function declaring the `let`. */
  readonly loops: readonly Loop[];
  /** Whether it stands in a function nested in the one declaring the `let`. */
  readonly nested: boolean;
}

/** What the pre-scan reads of a body: whether a name is the `let` it is scanning for. */
export type NamesLet = (name: Identifier) => boolean;

/** A local function's body, which its declaration holds apart from its fields. */
export type BodyOf = (declaration: FunctionDeclaration) => Block | undefined;

/** Every place in `scope`, the function declaring a `let` (as `names` tells it), it may change. */
export function changeSitesIn(
  bodyOf: BodyOf,
  scope: SyntaxNode,
  names: NamesLet,
): readonly ChangeSite[] {
  const sites: ChangeSite[] = [];
  const visit = (node: SyntaxNode, around: Omit<ChangeSite, 'at'>): void => {
    for (const name of changesAt(node, names, around.nested)) {
      sites.push({ ...around, at: name.span });
    }
    const inner = {
      loops: isLoop(node) ? [...around.loops, node] : around.loops,
      nested: around.nested || (node !== scope && nestsFunction(node)),
    };
    const body = node.kind === 'FunctionDeclaration' ? bodyOf(node) : undefined;
    for (const child of body === undefined
      ? fieldChildrenOf(node)
      : [...fieldChildrenOf(node), body]) {
      visit(child, inner);
    }
  };
  visit(scope, { loops: [], nested: false });
  return sites;
}

/** The names `node` itself changes, of those `names` accepts. */
function changesAt(node: SyntaxNode, names: NamesLet, nested: boolean): readonly Identifier[] {
  switch (node.kind) {
    case 'Assignment':
      return node.targets.flatMap(wholeNames).filter(names);
    case 'Reference':
      return named(node.expression, names);
    case 'Call': {
      if (!nested) {
        return [];
      }
      const callee = unparenthesized(node.callee);
      return named(callee.kind === 'MemberAccess' ? callee.target : callee, names);
    }
    default:
      return [];
  }
}

/** The names an assignment target assigns whole: itself, or the targets it takes apart into. */
function wholeNames(target: Expression): readonly Identifier[] {
  const bare = unparenthesized(target);
  if (destructures(bare)) {
    return targetParts(bare).flatMap(wholeNames);
  }
  return bare.kind === 'Identifier' ? [bare] : [];
}

/** `node`, where it is a name `names` accepts. */
function named(node: Expression, names: NamesLet): readonly Identifier[] {
  const bare = unparenthesized(node);
  return bare.kind === 'Identifier' && names(bare) ? [bare] : [];
}

function isLoop(node: SyntaxNode): node is Loop {
  return node.kind === 'For' || node.kind === 'While' || node.kind === 'FieldLoop';
}
