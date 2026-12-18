/**
 * The type algebra as written (§4.2, §8.3): unions, meets, `any` types and differences, each part
 * resolved by the caller's resolution (resolve-type.ts), normalized by the algebra and spelled as
 * written (keys/literal-key.ts `operatorSpelling`).
 */

import type { SyntaxTree } from '../../../syntax/tree/index.ts';
import { parentOf } from '../../../syntax/tree/traversal.ts';
import type { DifferenceType, MeetType, UnionType } from '../../../syntax/types/algebra.ts';
import type { AnyType as AnyTypeNode } from '../../../syntax/types/any-types.ts';
import type { TypeNode } from '../../../syntax/types/index.ts';
import { differenceOf, meetOfAll } from '../algebra/index.ts';
import type { Type } from '../type/index.ts';
import { errorType } from '../type/primitives.ts';
import { operatorSpelling, writtenUnion } from './keys/literal-key.ts';
import { bareJoins } from './names/operand-kinds.ts';
import { writtenInOf } from './names/written-in.ts';
import { patternCoverOf } from './patterns/pattern-forms.ts';
import { anyGroupingOf } from './spellings/any-grouping.ts';
import { reportWritten, type Written } from './written.ts';

/** How a part of a written type resolves, in the resolution of the whole. */
type Resolve = (node: TypeNode) => Type;

/**
 * The union `node` writes (§4.2), normalized: a member another one holds whole merges into it, an
 * `any` member taking every type meeting its traits.
 */
export function unionTypeOf(written: Written, node: UnionType, resolve: Resolve): Type {
  const members = node.members.map(resolve);
  return writtenUnion(members, written.checker.typeRules);
}

/** The meet `node` writes (§4.2): the values of every part, reduced by the algebra. */
export function meetTypeOf(written: Written, node: MeetType, resolve: Resolve): Type {
  const { checker, module } = written;
  const parts = node.parts.map(resolve);
  const meet = writtenMeet(written, parts);
  // Whether some instantiation fills it is asked once the module is checked, its parts' conditions
  // known by then (noted-checks/); one a condition reads part by part is that condition's to judge
  // whole (5834), as `ista fmt` respells `and` as `&`.
  if (!joinsCondition(checker.inputs.treeOf(module), node)) {
    checker.noteCheck(module, { kind: 'inhabited', at: node.span, meet, parts });
  }
  return meet;
}

/** Whether `node` is a condition's operand or a part of one through the joins a condition reads. */
function joinsCondition(tree: SyntaxTree, node: MeetType): boolean {
  const joins: ReadonlySet<string> = bareJoins;
  let holder = parentOf(tree, node);
  while (holder !== undefined && joins.has(holder.kind)) {
    holder = parentOf(tree, holder);
  }
  return holder?.kind === 'ConditionPart';
}

function writtenMeet(written: Written, parts: readonly Type[]): Type {
  return operatorSpelling(meetOfAll(parts, written.checker.typeRules), '&', parts);
}

/**
 * The type an `any` node writes (§8.3): `any` of its traits. A bare one's names after the first
 * that isn't a trait meet it, `any X & T` being `any(X) & T`, split as `ista fmt` groups it; where
 * the grouping isn't known, a name not resolving, every name is the `any`'s, as written.
 */
export function writtenAny(written: Written, node: AnyTypeNode, resolve: Resolve): Type {
  const { checker, module } = written;
  const taken =
    node.form === 'bare' ? anyGroupingOf(writtenInOf(checker, module), node) : node.operands.length;
  const operands = node.operands.slice(0, taken);
  const any = checker.anyTypeOf(module, operands, resolve);
  const met = node.operands.slice(operands.length).map(resolve);
  return writtenMeet(written, [any, ...met]);
}

/**
 * The difference `node` writes (§4.2): the values of its left side a test of its right side
 * refuses, the right side covering what a type pattern written alike covers of the left side (Rule
 * 6, patterns/pattern-forms.ts); the error type where it covers none, reported as it says why.
 */
export function differenceTypeOf(written: Written, node: DifferenceType, resolve: Resolve): Type {
  const of = resolve(node.of);
  const minus = patternCoverOf({ ...written, resolve }, of, node.minus);
  if (minus.kind === 'refused') {
    reportWritten(written, minus.why);
    return errorType;
  }
  return minus.type.kind === 'error'
    ? minus.type
    : operatorSpelling(differenceOf(of, minus.type, written.checker.typeRules), '-', [
        of,
        minus.type,
      ]);
}
