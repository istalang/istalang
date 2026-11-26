/**
 * Which values narrowing can know of (proposal 19, Rule 2): a name only the code in view can change
 * between a test and a use, and the paths from it.
 *
 * - A `const`, a module constant (named bare or through its module's namespace, `lib.limit`, as
 *   in TypeScript), a by-value parameter, `it`, a loop's or a pattern's name, and a `let` no
 *   nested function changes (`isNarrowable`). Not a `&` parameter, nor a constant read through an
 *   accessor, an extern or a context one, nor a function's name.
 * - A `const` a sugar holds an operand in (checker/desugaring/core-nodes.ts `heldConstant`) is that
 *   operand, which changes no more than the constant does: `none != n < 3` teaches of `n` what it
 *   tests of the constant holding it, and a read of either reads it.
 */

import type { Entity, VariableEntity, VariableOwner } from '../../../binder/entities.ts';
import type { Expression } from '../../../syntax/expressions/index.ts';
import type { Identifier } from '../../../syntax/tree/node.ts';
import type { ValuePath } from '../../contexts/narrowing.ts';
import { originOf } from '../../contexts/synthesized.ts';

/** What finding a value's path reads of the body. */
export interface PathReads {
  readonly entityOf: (name: Identifier) => Entity | undefined;
  /** Whether only the code in view changes `variable`, so what a test there proves of it holds. */
  readonly isNarrowable: (variable: VariableEntity) => boolean;
}

/** The value `node` reads, where narrowing can know of it; undefined for any other expression. */
export function pathOf(reads: PathReads, node: Expression): ValuePath | undefined {
  switch (node.kind) {
    case 'Parenthesized':
      return pathOf(reads, node.expression);
    case 'Identifier':
      return namedPath(reads, node);
    case 'MemberAccess':
      // A member naming an entity is a namespace's or a type's, never a field (which names none).
      return namedPath(reads, node.member);
    default:
      return undefined;
  }
}

/** The value `name` names, where it names a variable narrowing can know of. */
function namedPath(reads: PathReads, name: Identifier): ValuePath | undefined {
  const entity = reads.entityOf(name);
  return entity?.kind === 'variable' ? variablePath(reads, entity) : undefined;
}

/** The value `variable` names, where narrowing can know of it. */
export function variablePath(reads: PathReads, variable: VariableEntity): ValuePath | undefined {
  const { owner } = variable;
  if (owner.kind === 'VariableDeclaration' && !owner.isMutable && originOf(owner) !== undefined) {
    const held = owner.initializer === undefined ? undefined : pathOf(reads, owner.initializer);
    if (held !== undefined) {
      return held;
    }
  }
  return isStable(owner) && reads.isNarrowable(variable)
    ? { root: variable, steps: [] }
    : undefined;
}

/** Whether a variable `owner` declares holds one value wherever it is read. */
function isStable(owner: VariableOwner): boolean {
  switch (owner.kind) {
    case 'ExternConstantDeclaration':
    case 'ContextConstantDeclaration':
    case 'OwnCall':
    case 'FunctionDeclaration':
    case 'Lambda':
      return false;
    default:
      return true;
  }
}
