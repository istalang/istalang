/**
 * Where a `let` may change (proposal 19, Rule 2), read off the source before checking: what the
 * loop and lambda rules of narrowing need of code checking hasn't reached yet.
 *
 * - A change reaches a value: the `let` whole, or a path of fields and tuple items from it, as
 *   written (paths.ts `writtenPath`), and what lies below it, as a checked change reaches it
 *   (paths.ts `reachOf`). An assignment to it or `&` of it may change it to any value of its type.
 * - A method call on a path may take it by `&self`: as it reads where the call stands, so changing
 *   its parts only, or whole, where only its declared type names the method (method-receivers.ts).
 *   Which, only checking knows, so the change keeps its access (`method`) for what asks before
 *   checking to judge it by (./index.ts). A callable value's call (`op_call`) takes it as it reads.
 *   In a nested function, where a read of the `let` may not be narrowed as here, either changes the
 *   path whole.
 * - A `let` a nested function changes in any way never narrows (paths.ts), so a change there needs
 *   no more than its being nested.
 */

import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { MemberAccess } from '../../../syntax/expressions/access/index.ts';
import type { Expression } from '../../../syntax/expressions/index.ts';
import { unparenthesized } from '../../../syntax/expressions/index.ts';
import type { Block } from '../../../syntax/statements/index.ts';
import type { Loop } from '../../../syntax/statements/loops.ts';
import { destructures, targetParts } from '../../../syntax/statements/targets.ts';
import type { SyntaxNode } from '../../../syntax/tree/index.ts';
import type { Identifier } from '../../../syntax/tree/node.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import { fieldChildrenOf, nestsFunction } from '../../../syntax/tree/traversal.ts';
import { type Reach, reachOf, writtenPath } from './paths.ts';

/** A place in the source a `let` may change at. */
export interface ChangeSite {
  /** Where it is written: in the one body segment it shares with the `let` (positions.ts). */
  readonly at: AnchoredSpan;
  /** What of the `let` it may change. */
  readonly reach: ChangeReach;
  /** The loops around it, within the function declaring the `let`. */
  readonly loops: readonly Loop[];
  /** Whether it stands in a function nested in the one declaring the `let`. */
  readonly nested: boolean;
}

/**
 * What a change may change of the `let` (paths.ts `Reach`), unless the method call `method` takes
 * it whole (the module's banner).
 */
interface ChangeReach extends Reach {
  readonly method?: MemberAccess | undefined;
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
  const visit = (node: SyntaxNode, around: Omit<ChangeSite, 'at' | 'reach'>): void => {
    for (const { name, reach } of changesAt(node, names, around.nested)) {
      sites.push({ ...around, at: name.span, reach });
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

/** A change `node` itself makes to a `let`: the name naming it, and what it may change. */
interface Change {
  readonly name: Identifier;
  readonly reach: ChangeReach;
}

/** The changes `node` itself makes, of the `let`s `names` accepts. */
function changesAt(node: SyntaxNode, names: NamesLet, nested: boolean): readonly Change[] {
  switch (node.kind) {
    case 'Assignment':
      return node.targets.flatMap(wholeTargets).flatMap((target) => reached(target, names, false));
    case 'Reference':
      return reached(node.expression, names, false);
    case 'Call': {
      const callee = unparenthesized(node.callee);
      if (callee.kind !== 'MemberAccess') {
        return reached(callee, names, !nested);
      }
      return reached(callee.target, names, !nested).map((change) => ({
        ...change,
        reach: { ...change.reach, method: callee },
      }));
    }
    default:
      return [];
  }
}

/** The targets an assignment target writes: itself, or the targets it takes apart into. */
function wholeTargets(target: Expression): readonly Expression[] {
  const bare = unparenthesized(target);
  return destructures(bare) ? targetParts(bare).flatMap(wholeTargets) : [bare];
}

/**
 * The change writing `place` makes, where it is a path from a `let` `names` accepts: the path
 * whole, or with `partsOnly` its parts alone; a container's parts past an index.
 */
function reached(place: Expression, names: NamesLet, partsOnly: boolean): readonly Change[] {
  // A `let` is no namespace, so no member of its path names an entity.
  const path = writtenPath(place, () => undefined);
  if (path === undefined || !names(path.root)) {
    return [];
  }
  return [{ name: path.root, reach: reachOf(path, partsOnly) }];
}

function isLoop(node: SyntaxNode): node is Loop {
  return node.kind === 'For' || node.kind === 'While' || node.kind === 'FieldLoop';
}
