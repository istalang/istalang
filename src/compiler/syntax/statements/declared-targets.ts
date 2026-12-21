/**
 * What declares targets: a declaration, a loop, a comprehension, a field loop's header or a
 * parameter, a `__context` no text declares included, so the binder, the checker and lowering read
 * one list.
 */

import type { Parameter } from '../expressions/closures/parameters.ts';
import type { UnwrittenParameter } from '../expressions/closures/unwritten-parameters.ts';
import type { Comprehension, FieldHeader } from '../expressions/collections.ts';
import type { Pattern } from '../patterns/index.ts';
import type { VariableDeclaration } from './index.ts';
import type { For } from './loops.ts';

/** What declares targets (`declaredTargets`). */
export type TargetOwner =
  | VariableDeclaration
  | For
  | Comprehension
  | FieldHeader
  | Parameter
  | UnwrittenParameter;

/** Whether `node` declares targets, which `declaredTargets` reads. */
export function ownsTargets<Node extends { readonly kind: string }>(
  node: Node,
): node is Extract<Node, TargetOwner> {
  return targetOwnerKinds.has(node.kind);
}

/**
 * The targets `owner` declares, which take its value apart (§4.5): a declaration's or loop's, a
 * field loop's key and value, which take apart the pair of a field's name and value, or a
 * parameter's pattern, which takes its argument apart (§6.1).
 */
export function declaredTargets(owner: TargetOwner): readonly Pattern[] {
  switch (owner.kind) {
    case 'FieldHeader':
      return [owner.key, owner.value];
    case 'Parameter':
    case 'UnwrittenParameter':
      return owner.pattern === undefined ? [] : [owner.pattern];
    default:
      return owner.targets;
  }
}

const targetOwnerKinds: ReadonlySet<string> = new Set<TargetOwner['kind']>([
  'VariableDeclaration',
  'For',
  'Comprehension',
  'FieldHeader',
  'Parameter',
  'UnwrittenParameter',
]);
