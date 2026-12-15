/**
 * How a type written in an alias's body stands where it is written (§4.6), which decides whether a
 * reference to an alias there may close a recursive group:
 *
 * - Guarded inside a type built from others: a nominal type's argument, a trait's argument in an
 *   `any` type, a field of an anonymous struct, a tuple element, a function type's parameter or
 *   result.
 * - Unguarded as the whole body, a union's member, an optional's inner type or in parentheses.
 * - Blocking where what it names must be known first, guarded or not: `A.Data`, `A[K]`,
 *   `keyof(A)`. Closing a group resolves its bodies with each use a placeholder
 *   (recursive-bodies.ts), which nothing can be asked of.
 */

import {
  type ConditionNode,
  type FieldsNode,
  partsOf,
} from '../../../../syntax/types/conditions.ts';
import type { FunctionType, NamedType, TypeNode } from '../../../../syntax/types/index.ts';

/** How a type stands where it is written: guarded or not, and whether it must be known first. */
export interface Standing {
  readonly guards: boolean;
  readonly blocks: boolean;
}

export const guardedStanding: Standing = { guards: true, blocks: false };
export const unguardedStanding: Standing = { guards: false, blocks: false };
const blockingStanding: Standing = { guards: false, blocks: true };

/** A type node one level down, with how it stands there. */
interface TypeChild extends Standing {
  readonly child: TypeNode;
}

/** How a parameter used where `uses` stand stands: guarded only where every use is. */
export function jointStanding(uses: readonly Standing[]): Standing {
  return {
    guards: uses.every((use) => use.guards),
    blocks: uses.some((use) => use.blocks),
  };
}

/**
 * The type nodes `node` is built from, one level down, each with whether it stands guarded there,
 * and whether what it names must be known first (the banner).
 */
export function typeChildrenOf(
  node: TypeNode,
  argumentStandings: (node: NamedType) => readonly Standing[],
): readonly TypeChild[] {
  const guarded = (children: readonly TypeNode[]) => standingAs(children, guardedStanding);
  const unguarded = (children: readonly TypeNode[]) => standingAs(children, unguardedStanding);
  const blocking = (children: readonly TypeNode[]) => standingAs(children, blockingStanding);
  switch (node.kind) {
    case 'NamedType': {
      const standings = argumentStandings(node);
      return node.typeArguments.map((child, index) => ({
        child,
        ...(standings[index] ?? guardedStanding),
      }));
    }
    case 'OptionalType':
    case 'ParenthesizedType':
      return unguarded([node.inner]);
    case 'ReferenceType':
      return unguarded([node.referent]);
    case 'WordedType':
      return unguarded([node.item]);
    case 'UnionType':
      return unguarded(node.members);
    case 'MeetType':
      return unguarded(node.parts);
    case 'DifferenceType':
      return unguarded([node.of, node.minus]);
    case 'TupleType':
      return guarded(node.elements);
    case 'FunctionType':
      return guarded(functionTypeParts(node));
    case 'Fields':
      return guarded(node.entries.flatMap(entryTypesOf));
    case 'MemberType':
    case 'KeyofType':
      return blocking([node.owner]);
    case 'IndexedType':
      return blocking([node.owner, node.key]);
    case 'AnyType':
      return guarded(node.operands);
    case 'ConditionType':
      return guarded(writtenOperands(node.condition));
    case 'LiteralType':
    case 'InferType':
    case 'TypeofType':
    case 'Missing':
    case 'Invalid':
      return [];
    default: {
      const unhandled: never = node;
      return unhandled;
    }
  }
}

/** The types a function type writes: its parameters', a rest's included, and its result's. */
function functionTypeParts(node: FunctionType): readonly TypeNode[] {
  return [
    ...node.parameters.map((parameter) =>
      parameter.kind === 'RestType' ? parameter.type : parameter,
    ),
    ...(node.returnType === undefined ? [] : [node.returnType]),
  ];
}

/** `children`, each standing as `standing` says. */
function standingAs(children: readonly TypeNode[], standing: Standing): readonly TypeChild[] {
  return children.map((child) => ({ child, ...standing }));
}

/** The types a field entry writes: its condition's operands, or a mapped entry's field type. */
function entryTypesOf(entry: FieldsNode['entries'][number]): readonly TypeNode[] {
  switch (entry.kind) {
    case 'FieldEntry':
      return writtenOperands(entry.condition);
    case 'MappedField':
      return [entry.type];
    default:
      return [];
  }
}

/** Every operand `condition` writes, whatever its relation: what a recursion or standing walks. */
function writtenOperands(condition: ConditionNode): readonly TypeNode[] {
  return partsOf(condition).map((part) => part.operand);
}
