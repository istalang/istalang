/**
 * Which values narrowing can know of (proposal 19, Rule 2): a name only the code in view can change
 * between a test and a use, and the paths from it.
 *
 * - A `const`, a module constant (named bare or through its module's namespace, `lib.limit`, as
 *   in TypeScript), a by-value parameter, `it`, a loop's or a pattern's name, and a `let` no
 *   nested function changes (`isNarrowable`). Not a `&` parameter, nor a constant read through an
 *   accessor, an extern or a context one, nor a function's name, nor a transient, which every call
 *   nested in the outermost one shares (§7.1), so any call may change it.
 * - A `const` a sugar holds an operand in (checker/constructs/desugaring/core-nodes.ts
 *   `heldConstant`) is that operand, which changes no more than the constant does: `none != n < 3`
 *   teaches of `n` what it tests of the constant holding it, and a read of either reads it.
 * - A path goes on through a stored field, by its name, and a tuple's item, by its position (§7.2:
 *   a value is copied whole, so its parts change only where it does). A getter and a keyed member
 *   are calls, so a path ends before them, as at an index, a call, a handle and an optional chain.
 *   Which read a member is, checking says (`storedField`), so `pathOf` reads checked nodes only.
 * - Before a node is checked, its path as written (`writtenPath`, `writtenPathOf`) reads its
 *   members as fields: facts only ever know of stored ones, so asking them by it is safe, and what
 *   may change a value is read off the source by it (changes.ts).
 */

import type { Entity } from '../../../binder/entities/index.ts';
import type { VariableEntity, VariableOwner } from '../../../binder/entities/variables.ts';
import type { MemberAccess } from '../../../syntax/expressions/access/index.ts';
import type { Expression } from '../../../syntax/expressions/index.ts';
import type { Identifier } from '../../../syntax/tree/node.ts';
import type { PathStep, ValuePath } from '../../contexts/narrowing-facts.ts';
import { originOf } from '../../contexts/synthesized.ts';
import type { AlgebraRules } from '../../types/algebra/algebra-rules.ts';
import { laidOutElementsOf } from '../../types/algebra/layout.ts';
import type { Type } from '../../types/type/index.ts';
import { literalType } from '../../types/type/literals.ts';
import type { TypeRules } from '../../types/type/type-rules.ts';

/** What finding a value's path reads of the body. */
export interface PathReads {
  readonly entityOf: (name: Identifier) => Entity | undefined;
  /** Whether only the code in view changes `variable`, so what a test there proves of it holds. */
  readonly isNarrowable: (variable: VariableEntity) => boolean;
  /** The name of the stored field `access`, checked, reads; undefined for any other read. */
  readonly storedField: (access: MemberAccess) => string | undefined;
}

/** The name of the field `access` reads, as a path's step; undefined where it reads none. */
type StepReading = (access: MemberAccess) => string | undefined;

/** A member read as written, a field: what a path as written reads every member as. */
const asWritten: StepReading = (access) => access.member.text;

/**
 * A path as written: the name it starts at, a variable's or a namespace's member, and its steps; one
 * ending at an index, or at a member naming a key (`indexed`), reaches the container's path, past which no path goes.
 */
export interface WrittenPath {
  readonly root: Identifier;
  readonly steps: readonly PathStep[];
  readonly indexed: boolean;
}

/**
 * `node`'s path as written, each member read by `fieldOf` (as written, by default), one naming an
 * entity (`entityOf`) being a namespace's, so the path's root; undefined past an optional chain, a
 * call, a handle or a member `fieldOf` reads no field of.
 */
export function writtenPath(
  node: Expression,
  entityOf: (name: Identifier) => Entity | undefined,
  fieldOf: StepReading = asWritten,
): WrittenPath | undefined {
  const along = (inner: Expression) => writtenPath(inner, entityOf, fieldOf);
  switch (node.kind) {
    case 'Parenthesized':
      return along(node.expression);
    case 'Identifier':
      return { root: node, steps: [], indexed: false };
    case 'MemberAccess': {
      if (node.isOptional) {
        return undefined;
      }
      // A member naming an entity is a namespace's or a type's, never a field (which names none).
      if (entityOf(node.member) !== undefined) {
        return { root: node.member, steps: [], indexed: false };
      }
      const name = fieldOf(node);
      const target = along(node.target);
      if (name !== undefined) {
        return stepped(target, { kind: 'field', name });
      }
      // A member that is no field is a key its target's index takes (§10.2), as `x["k"]` is.
      return target === undefined ? undefined : { ...target, indexed: true };
    }
    case 'TupleElement':
      return node.isOptional
        ? undefined
        : stepped(along(node.target), { kind: 'position', index: node.element });
    case 'Index': {
      const container = node.isOptional ? undefined : along(node.target);
      return container === undefined ? undefined : { ...container, indexed: true };
    }
    default:
      return undefined;
  }
}

/**
 * What changing a place changes: the value its steps reach, and what lies below it; with
 * `partsOnly`, below it alone. Past an index, what changes is an element, which no path reaches, so
 * only its container's parts (proposal 19, Rule 2: an element write passes its container by `&`).
 */
export interface Reach {
  readonly steps: readonly PathStep[];
  readonly partsOnly: boolean;
}

/** What changing the place `written` changes, whole or with `partsOnly` its parts alone. */
export function reachOf(written: WrittenPath, partsOnly: boolean): Reach {
  return { steps: written.steps, partsOnly: partsOnly || written.indexed };
}

/**
 * What changing the place `node`, checked, changes of a value narrowing can know of, whole or with
 * `partsOnly` its parts alone: the value, and whether only its parts change; undefined where it
 * reaches none.
 */
export function changedPath(
  reads: PathReads,
  node: Expression,
  partsOnly: boolean,
): { readonly path: ValuePath; readonly partsOnly: boolean } | undefined {
  const written = writtenPath(node, reads.entityOf, reads.storedField);
  const root = written === undefined ? undefined : namedPath(reads, written.root);
  if (written === undefined || root === undefined) {
    return undefined;
  }
  const reach = reachOf(written, partsOnly);
  return {
    path: { root: root.root, steps: [...root.steps, ...reach.steps] },
    partsOnly: reach.partsOnly,
  };
}

/** The value `node`, checked, reads, where narrowing can know of it; undefined otherwise. */
export function pathOf(reads: PathReads, node: Expression): ValuePath | undefined {
  return valuePath(reads, writtenPath(node, reads.entityOf, reads.storedField));
}

/**
 * The value `node` reads as written, its members read as fields whether checked or not (the
 * module's banner); undefined where it reads none narrowing can know of.
 */
export function writtenPathOf(reads: PathReads, node: Expression): ValuePath | undefined {
  return valuePath(reads, writtenPath(node, reads.entityOf));
}

/** The value `written` reaches, from a variable narrowing can know of, and through no index. */
function valuePath(reads: PathReads, written: WrittenPath | undefined): ValuePath | undefined {
  if (written === undefined || written.indexed) {
    return undefined;
  }
  const root = namedPath(reads, written.root);
  return root === undefined
    ? undefined
    : { root: root.root, steps: [...root.steps, ...written.steps] };
}

/** `path` stepped on by `step`, unless it ended at an index already. */
function stepped(path: WrittenPath | undefined, step: PathStep): WrittenPath | undefined {
  return path === undefined || path.indexed ? path : { ...path, steps: [...path.steps, step] };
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
    case 'VariableDeclaration':
      return !owner.isTransient;
    case 'ExternConstantDeclaration':
    case 'ContextConstantDeclaration':
    case 'FunctionDeclaration':
    case 'Lambda':
      return false;
    default:
      return true;
  }
}

/**
 * The type the value `path` reaches is declared with, its root declared as `declared`: then each
 * field's and item's in it; undefined where a step reaches none.
 */
export function declaredAt(
  { steps }: ValuePath,
  declared: Type,
  rules: AlgebraRules & TypeRules,
): Type | undefined {
  let type: Type | undefined = declared;
  for (const step of steps) {
    type =
      type &&
      (step.kind === 'field'
        ? rules.fieldType(type, literalType(step.name))
        : laidOutElementsOf(type, rules)?.[step.index]);
  }
  return type;
}
